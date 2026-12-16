//! Tauri2-style NetEase HTTP backend for the Kasumi host plugin.
//!
//! The Tauri2 build used `reqwest` with `rustls-tls` and `redirect::Policy::none()`
//! for every NetEase request. Kasumi's WinHTTP host uses Schannel, which NetEase
//! risk control treats differently (803 responses can lose MUSIC_U and devices can
//! be flagged). This crate exposes the same reqwest/rustls behavior through a small
//! C ABI so the Windows plugin can use it without changing the rest of the host.

use std::ffi::{CStr, CString};
use std::os::raw::c_char;
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::time::Duration;

use reqwest::blocking::Client;
use reqwest::header::{
    HeaderMap, HeaderName, HeaderValue, CONTENT_TYPE, COOKIE, REFERER, USER_AGENT,
};
use reqwest::Method;
use serde_json::json;

fn c_str(value: *const c_char) -> String {
    if value.is_null() {
        return String::new();
    }
    unsafe { CStr::from_ptr(value) }
        .to_string_lossy()
        .into_owned()
}

fn into_c_string(value: String) -> *mut c_char {
    match CString::new(value) {
        Ok(text) => text.into_raw(),
        Err(_) => CString::new("{\"ok\":false,\"error\":\"response contains NUL\"}")
            .map(|text| text.into_raw())
            .unwrap_or(std::ptr::null_mut()),
    }
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(25))
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|error| format!("创建 HTTP 客户端失败: {error}"))
}

fn request_blocking(
    method: &str,
    url: &str,
    body: &str,
    cookie: &str,
    user_agent: &str,
    referer: &str,
    origin: &str,
    real_ip: &str,
) -> Result<String, String> {
    let trimmed_url = url.trim();
    if trimmed_url.is_empty() {
        return Err("请求 URL 为空".into());
    }
    if !(trimmed_url.starts_with("https://music.163.com")
        || trimmed_url.starts_with("https://interface.music.163.com")
        || trimmed_url.starts_with("https://interface3.music.163.com")
        || trimmed_url.starts_with("https://interfacepc.music.163.com")
        || trimmed_url.starts_with("https://api.miomoe.cn/"))
    {
        return Err("不允许的网易云/外部 API 请求域名".into());
    }
    let verb = match method.trim().to_ascii_uppercase().as_str() {
        "GET" => Method::GET,
        "POST" => Method::POST,
        other => return Err(format!("不支持的请求方法: {other}")),
    };

    let client = build_client()?;
    let mut headers = HeaderMap::new();
    headers.insert(
        CONTENT_TYPE,
        HeaderValue::from_static("application/x-www-form-urlencoded"),
    );
    if !user_agent.is_empty() {
        if let Ok(value) = HeaderValue::from_str(user_agent) {
            headers.insert(USER_AGENT, value);
        }
    }
    if !referer.is_empty() {
        if let Ok(value) = HeaderValue::from_str(referer) {
            headers.insert(REFERER, value);
        }
    }
    if !origin.is_empty() {
        if let Ok(value) = HeaderValue::from_str(origin) {
            headers.insert(HeaderName::from_static("origin"), value);
        }
    }
    if !cookie.is_empty() {
        if let Ok(value) = HeaderValue::from_str(cookie) {
            headers.insert(COOKIE, value);
        }
    }
    if !real_ip.is_empty() {
        if let Ok(value) = HeaderValue::from_str(real_ip) {
            headers.insert(HeaderName::from_static("x-real-ip"), value.clone());
            headers.insert(HeaderName::from_static("x-forwarded-for"), value);
        }
    }

    let mut request = client.request(verb, trimmed_url).headers(headers);
    if !body.is_empty() {
        request = request.body(body.to_string());
    }
    let response = request
        .send()
        .map_err(|error| format!("网易云请求失败: {error}"))?;
    let status = response.status().as_u16();
    let mut cookies = Vec::new();
    for value in response.headers().get_all(reqwest::header::SET_COOKIE) {
        if let Ok(text) = value.to_str() {
            let first = text.split(';').next().unwrap_or(text).trim();
            if !first.is_empty() {
                cookies.push(first.to_string());
            }
        }
    }
    let text = response
        .text()
        .map_err(|error| format!("读取响应失败: {error}"))?;
    if text.len() > 8 * 1024 * 1024 {
        return Err("响应过大".into());
    }
    Ok(json!({
        "ok": true,
        "status": status,
        "body": text,
        "cookies": cookies,
    })
    .to_string())
}

/// C ABI entry used by `windows/musicstorm_plugin.h`.
///
/// Any non-null string argument may be null/empty. The returned UTF-8 JSON
/// string must be released with [`ksm_http_free`].
#[no_mangle]
pub extern "C" fn ksm_http_request(
    method: *const c_char,
    url: *const c_char,
    body: *const c_char,
    cookie: *const c_char,
    user_agent: *const c_char,
    referer: *const c_char,
    origin: *const c_char,
    real_ip: *const c_char,
) -> *mut c_char {
    let result = catch_unwind(AssertUnwindSafe(|| {
        let method = c_str(method);
        let url = c_str(url);
        let body = c_str(body);
        let cookie = c_str(cookie);
        let user_agent = c_str(user_agent);
        let referer = c_str(referer);
        let origin = c_str(origin);
        let real_ip = c_str(real_ip);
        match request_blocking(
            &method,
            &url,
            &body,
            &cookie,
            &user_agent,
            &referer,
            &origin,
            &real_ip,
        ) {
            Ok(text) => text,
            Err(error) => json!({"ok": false, "error": error}).to_string(),
        }
    }));
    let payload = match result {
        Ok(text) => text,
        Err(_) => json!({"ok": false, "error": "HTTP 后端发生内部错误"}).to_string(),
    };
    into_c_string(payload)
}

#[no_mangle]
pub extern "C" fn ksm_http_free(pointer: *mut c_char) {
    if pointer.is_null() {
        return;
    }
    unsafe {
        let _ = CString::from_raw(pointer);
    }
}
