import { invoke } from "@tauri-apps/api/core"
import { KSM } from "kasumi-bridge"

import {
    QISHUI_ENDPOINT_DATA,
    QISHUI_ENDPOINT_NAMES,
    type QishuiEndpointDef,
} from "./catalog"

const LUNA_API = "https://beta-luna.douyin.com"
const PC_API = "https://api.qishui.com"
const UA_APP = "Luna/19.1.0 Android"
const UA_WEB =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
const UA_PC = "LunaPC/3.7.0(official)"
const UA_PASSPORT = "LunaPC/3.7.0(official)"
const QISHUI_AID = "386088"
const QISHUI_PC_VERSION = "3.7.0"
const COOKIE_STORAGE = ["musicstorm", "qishui", "cookie"].join("-")
const DEVICE_KEY = ["musicstorm", "qishui", "device-id"].join("-")
const INSTALL_KEY = ["musicstorm", "qishui", "install-id"].join("-")
const CDID_KEY = ["musicstorm", "qishui", "cdid"].join("-")
const COMPUTER_NAME_KEY = ["musicstorm", "qishui", "computer-name"].join("-")

// passport lite jssdk 参数，缺失会被网关判定为版本过低 (error_code 4031)
const PASSPORT_JSSDK = {
    passport_jssdk_version: "4.2.3",
    passport_jssdk_type: "lite",
    is_from_ttaccountsdk: "1",
    account_sdk_source: "web",
} as const

const PASSPORT_FIXED = {
    aid: QISHUI_AID,
    next: PC_API,
    need_logo: "false",
    need_short_url: "false",
    is_frontier: "true",
    is_new_login: "1",
    iid: "27960026095955",
    version_code: "30020100",
} as const

type QueryValue = string | number | boolean | undefined | null
type JsonRecord = Record<string, unknown>

type NativeResponse = {
    status: number
    body: string
    cookies: string[]
}

type RequestOptions = {
    method?: "GET" | "POST" | "DELETE"
    query?: Record<string, QueryValue>
    body?: string
    headers?: Record<string, string>
    userAgent?: string
    referer?: string
    cookie?: string
}

function isTauriRuntime(): boolean {
    return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
}

function randomDigits(length: number): string {
    let out = ""
    while (out.length < length) out += String(Math.floor(Math.random() * 10))
    return out
}

function storedId(key: string, length: number): string {
    if (typeof window === "undefined") return randomDigits(length)
    try {
        const existing = window.localStorage.getItem(key)
        if (existing && /^\d{8,}$/.test(existing)) return existing
        const created = randomDigits(length)
        window.localStorage.setItem(key, created)
        return created
    } catch {
        return randomDigits(length)
    }
}

function storedUuid(key: string): string {
    if (typeof window === "undefined") return "00000000-0000-4000-8000-000000000000"
    try {
        const existing = window.localStorage.getItem(key)
        if (existing) return existing
        const created =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}`
        window.localStorage.setItem(key, created)
        return created
    } catch {
        return "00000000-0000-4000-8000-000000000000"
    }
}

let cachedComputerName = ""

async function getComputerName(): Promise<string> {
    if (cachedComputerName) return cachedComputerName
    if (typeof window !== "undefined") {
        try {
            const stored = window.localStorage.getItem(COMPUTER_NAME_KEY)
            if (stored && stored.trim()) {
                cachedComputerName = stored.trim()
                return cachedComputerName
            }
        } catch {
            // ignore storage error
        }
    }
    try {
        const info = await KSM.os.getInfo()
        const host = typeof info.hostname === "string" ? info.hostname.trim() : ""
        if (host) cachedComputerName = host
    } catch {
        // fallback below
    }
    if (!cachedComputerName) cachedComputerName = "Windows-PC"
    if (typeof window !== "undefined") {
        try {
            window.localStorage.setItem(COMPUTER_NAME_KEY, cachedComputerName)
        } catch {
            // ignore
        }
    }
    return cachedComputerName
}

function passportCommonParams(): Record<string, QueryValue> {
    return {
        aid: QISHUI_AID,
        device_id: storedId(DEVICE_KEY, 16),
        iid: storedId(INSTALL_KEY, 16),
        cdid: storedUuid(CDID_KEY),
        device_platform: "PC",
        version_code: QISHUI_PC_VERSION,
        version_name: QISHUI_PC_VERSION,
        channel: "official",
        os: "Windows",
        language: "zh",
        ...PASSPORT_JSSDK,
    }
}

function apiCommonParams(): Record<string, QueryValue> {
    const deviceId = storedId(DEVICE_KEY, 16)
    return {
        aid: QISHUI_AID,
        app_name: "luna_pc",
        region: "cn",
        geo_region: "cn",
        os_region: "cn",
        sim_region: "",
        device_id: deviceId,
        cdid: storedUuid(CDID_KEY),
        iid: storedId(INSTALL_KEY, 16),
        version_name: QISHUI_PC_VERSION,
        version_code: QISHUI_PC_VERSION,
        channel: "official",
        build_mode: "master",
        network_carrier: "",
        ac: "wifi",
        tz_name: "Asia/Shanghai",
        resolution: "",
        device_platform: "windows",
        device_type: "Windows",
        os_version: "Windows 10 Pro",
        fp: deviceId,
    }
}

async function apiGet(
    path: string,
    query: Record<string, QueryValue>,
    cookie: string,
): Promise<{ data: JsonRecord; statusCode: number }> {
    const response = await nativeRequest(`${PC_API}${path}`, {
        method: "GET",
        query,
        headers: {
            Accept: "application/json",
            "x-luna-is-local-user": cookie ? "1" : "0",
        },
        userAgent: UA_PC,
        cookie,
    })
    const statusCode = Number(response.data.status_code ?? 0) || 0
    return { data: response.data, statusCode }
}

function apiErrorMessage(data: JsonRecord): string {
    const info = asRecord(data.status_info)
    return String(
        data.status_msg ??
            data.message ??
            info.message ??
            (data.status_code !== undefined ? `status_code=${String(data.status_code)}` : ""),
    )
}

class QishuiEndpointError extends Error {
    statusCode: number
    endpoint: string
    data: JsonRecord

    constructor(endpoint: string, statusCode: number, message: string, data: JsonRecord) {
        super(message)
        this.name = "QishuiEndpointError"
        this.endpoint = endpoint
        this.statusCode = statusCode
        this.data = data
    }
}

function qishuiImageUrl(value: unknown, size = 400): string {
    if (!value) return ""
    if (typeof value === "string") return value
    const record = asRecord(value)
    const uri = typeof record.uri === "string" ? record.uri : ""
    const urls = asArray(record.urls)
    if (uri && urls.length > 0) {
        const base = `${String(urls[0] ?? "")}${uri}`
        const prefix = typeof record.template_prefix === "string" ? record.template_prefix.trim() : ""
        if (base.includes("~tplv-")) return base
        return `${base}~${prefix ? `${prefix}-crop-center:${size}:${size}.jpg` : `c5_${size}x${size}.jpg`}`
    }
    return String(record.url ?? urls[0] ?? record.cover_url ?? "")
}

function interpolateEndpointPath(template: string, params: JsonRecord): string | null {
    let unresolved = false
    const path = template.replace(/\$\{requestData\.params\.([^}]+)\}/g, (_, key: string) => {
        const value = params[key]
        if (value === undefined || value === null || value === "") {
            unresolved = true
            return ""
        }
        return encodeURIComponent(String(value))
    })
    return unresolved ? null : path
}

function endpointCandidates(
    def: QishuiEndpointDef,
    methodOverride?: string,
    pathOverride?: string,
): Array<{ method: string; path: string }> {
    if (pathOverride) {
        return [{ method: (methodOverride || def.m).toUpperCase(), path: pathOverride }]
    }
    const filtered = methodOverride
        ? def.paths.filter(([method]) => method.toUpperCase() === methodOverride.toUpperCase())
        : def.paths
    const list = filtered.length > 0 ? filtered : def.paths
    const preferred = list.filter(
        ([method, path]) => method.toUpperCase() === def.m.toUpperCase() && path.startsWith("/luna/pc/"),
    )
    const sameMethod = list.filter(
        ([method, path]) => method.toUpperCase() === def.m.toUpperCase() && !path.startsWith("/luna/pc/"),
    )
    const rest = list.filter(([method]) => method.toUpperCase() !== def.m.toUpperCase())
    const seen = new Set<string>()
    const result: Array<{ method: string; path: string }> = []
    for (const [method, path] of [...preferred, ...sameMethod, ...rest]) {
        const key = `${method} ${path}`
        if (seen.has(key)) continue
        seen.add(key)
        result.push({ method: method.toUpperCase(), path })
    }
    return result
}

function endpointErrorFromData(key: string, data: JsonRecord): QishuiEndpointError {
    const statusCode = Number(data.status_code ?? 0) || 0
    const info = asRecord(data.status_info)
    const message = String(
        data.status_msg ??
            data.message ??
            info.message ??
            (statusCode ? `status_code=${statusCode}` : "接口返回空响应"),
    )
    return new QishuiEndpointError(key, statusCode, message, data)
}

/**
 * 通用接口调用：覆盖 qishui-api-app endpoint 目录中的全部 320 个接口。
 * 平铺字段会按 loc（params/query/body）自动归类；也可显式传 { query, body, params, path, method }。
 */
async function callQishuiEndpoint(
    key: string,
    input: JsonRecord = {},
): Promise<JsonRecord> {
    const def = QISHUI_ENDPOINT_DATA[key]
    if (!def) throw new Error(`未知汽水音乐接口: ${key}`)
    const explicitQuery = asRecord(input.query)
    const explicitBody = asRecord(input.body)
    const explicitParams = asRecord(input.params)
    const pathOverride = typeof input.path === "string" ? input.path : undefined
    const methodOverride = typeof input.method === "string" ? input.method : undefined
    const flatInput: JsonRecord = { ...input }
    for (const reserved of ["query", "body", "params", "path", "method", "withCookie"]) {
        delete flatInput[reserved]
    }
    const fieldQuery: JsonRecord = {}
    const fieldBody: JsonRecord = {}
    const fieldParams: JsonRecord = {}
    for (const [name, loc] of def.f) {
        if (!(name in flatInput)) continue
        const value = flatInput[name]
        if (value === undefined) continue
        if (loc === "p") fieldParams[name] = value
        else if (loc === "b") fieldBody[name] = value
        else fieldQuery[name] = value
    }
    const params = { ...explicitParams, ...fieldParams }
    const body = { ...explicitBody, ...fieldBody }
    const cookie = input.withCookie === false ? "" : getStoredQishuiCookie()
    const candidates = endpointCandidates(def, methodOverride, pathOverride)
    let lastError: unknown = null
    for (let index = 0; index < candidates.length; index++) {
        const candidate = candidates[index]!
        const path = interpolateEndpointPath(candidate.path, params)
        if (!path) {
            lastError = new Error(`${key} 缺少路径参数`)
            continue
        }
        const method = candidate.method
        const query: Record<string, QueryValue> = {
            ...apiCommonParams(),
            ...(fieldQuery as Record<string, QueryValue>),
            ...(explicitQuery as Record<string, QueryValue>),
        }
        let payloadBody: JsonRecord | undefined
        if (method !== "GET") {
            payloadBody = { ...body }
            for (const bodyKey of Object.keys(payloadBody)) {
                delete query[bodyKey]
            }
        }
        const headers: Record<string, string> = {
            Accept: "application/json",
            "x-luna-is-local-user": cookie ? "1" : "0",
        }
        const sendJsonBody =
            method === "POST" ||
            (payloadBody !== undefined && Object.keys(payloadBody).length > 0)
        if (sendJsonBody) {
            headers["Content-Type"] = "application/json; charset=utf-8"
        }
        try {
            const response = await nativeRequest(`${PC_API}${path}`, {
                method: method as "GET" | "POST" | "DELETE",
                query,
                body: sendJsonBody ? JSON.stringify(payloadBody ?? {}) : undefined,
                headers,
                userAgent: UA_PC,
                cookie,
            })
            const data = response.data
            const statusCode = Number(data.status_code ?? 0) || 0
            const empty = Object.keys(data).length === 0
            if (statusCode === 0 && (method !== "GET" || !empty)) return data
            if (method === "GET" && empty && index < candidates.length - 1) {
                continue
            }
            throw endpointErrorFromData(key, data)
        } catch (error) {
            lastError = error
            const message = error instanceof Error ? error.message : String(error)
            const retryable =
                method === "GET" &&
                index < candidates.length - 1 &&
                (/HTTP 40[45]|空响应|Empty|empty/i.test(message) ||
                    (error instanceof QishuiEndpointError && error.statusCode === 0))
            if (retryable) continue
            throw error
        }
    }
    if (lastError instanceof Error) throw lastError
    throw new Error(`${key} 调用失败`)
}

function canonicalQrStatus(raw: unknown): string {
    const value = String(raw ?? "").trim().toLowerCase()
    if (value === "1" || value === "new" || value === "waiting") return "waiting"
    if (value === "2" || value === "scanned" || value === "scan") return "scanned"
    if (value === "3" || value === "confirmed" || value === "confirm") return "confirmed"
    if (value === "4" || value === "expired") return "expired"
    return "unknown"
}

function sanitizeStoredQishuiCookie(cookie: string): string {
    if (!cookie || !cookie.includes("sessionid=")) return cookie
    const pairs = cookie.split(";").map((part) => part.trim()).filter(Boolean)
    const values = new Map<string, string>()
    const order: string[] = []
    for (const pair of pairs) {
        const eq = pair.indexOf("=")
        if (eq <= 0) continue
        const name = pair.slice(0, eq).trim()
        const value = pair.slice(eq + 1).trim()
        if (!name) continue
        if (!values.has(name)) order.push(name)
        values.set(name, value)
    }
    const sid = values.get("sessionid")
    if (sid) {
        // 兼容修复前版本：曾把 sid_tt / uid_tt 等字段值伪造成 sessionid，需剔除假 Cookie 保留原始项
        for (const alias of ["sid_tt", "sid_guard", "uid_tt", "uid_tt_ss", "passport_assist_user"]) {
            const other = values.get(alias)
            if (other && other === sid) {
                values.delete("sessionid")
                break
            }
        }
    }
    return order
        .filter((name) => values.has(name))
        .map((name) => `${name}=${values.get(name)}`)
        .join("; ")
}

function getStoredQishuiCookie(): string {
    if (typeof window === "undefined") return ""
    try {
        return sanitizeStoredQishuiCookie(window.localStorage.getItem(COOKIE_STORAGE) ?? "")
    } catch {
        return ""
    }
}

function setStoredQishuiCookie(cookie: string): void {
    if (typeof window === "undefined") return
    try {
        if (cookie.trim()) window.localStorage.setItem(COOKIE_STORAGE, cookie.trim())
        else window.localStorage.removeItem(COOKIE_STORAGE)
    } catch {
        // ignore storage errors
    }
}

function appendQuery(url: URL, query?: Record<string, QueryValue>): URL {
    if (!query) return url
    for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === "") continue
        url.searchParams.set(key, String(value))
    }
    return url
}

function asRecord(value: unknown): JsonRecord {
    return value && typeof value === "object" && !Array.isArray(value)
        ? (value as JsonRecord)
        : {}
}

function asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : []
}

function parseBody(text: string): JsonRecord {
    if (!text.trim()) return {}
    try {
        const parsed = JSON.parse(text) as unknown
        return asRecord(parsed)
    } catch {
        return {}
    }
}

function cookieDebugNames(values: string[] | string): string[] {
    const list = Array.isArray(values) ? values : [values]
    const names: string[] = []
    for (const raw of list) {
        for (const part of String(raw || "").split(";")) {
            const trimmed = part.trim()
            const eq = trimmed.indexOf("=")
            if (eq > 0) names.push(trimmed.slice(0, eq).trim())
        }
    }
    return [...new Set(names)]
}

function logQishuiAuth(step: string, payload: Record<string, unknown>): void {
    console.info(`[汽水登录] ${step}`, payload)
}

async function nativeRequest(url: string, options: RequestOptions = {}): Promise<{
    status: number
    data: JsonRecord
    cookies: string[]
}> {
    if (!isTauriRuntime()) {
        throw new Error("汽水音乐内置接口仅在桌面/移动应用中可用")
    }
    const target = appendQuery(new URL(url), options.query)
    const method = options.method ?? "GET"
    const payload: Record<string, unknown> = {
        url: target.toString(),
        method,
        headers: options.headers ?? {},
        body: method === "POST" ? (options.body ?? "") : "",
    }
    if (options.userAgent) payload.userAgent = options.userAgent
    if (options.referer) payload.referer = options.referer
    if (options.cookie) payload.cookie = options.cookie
    const response = await invoke<NativeResponse>("qishui_http_request", payload)
    const data = parseBody(response?.body ?? "")
    if (target.pathname.includes("/passport/")) {
        logQishuiAuth(`${method} ${target.pathname}`, {
            httpStatus: response?.status,
            responseCookies: Array.isArray(response?.cookies) ? response.cookies : [],
            responseCookieNames: cookieDebugNames(response?.cookies ?? []).join(", ") || "(none)",
            bodyKeys: Object.keys(data),
            errorCode: data.error_code ?? (asRecord(data.data).error_code ?? undefined),
            description: data.description ?? asRecord(data.data).description,
        })
    }
    if (!response || response.status < 200 || response.status >= 300) {
        const message =
            typeof data.message === "string"
                ? data.message
                : typeof data.msg === "string"
                  ? data.msg
                  : `汽水音乐请求失败 HTTP ${response?.status ?? 0}`
        throw new Error(message)
    }
    return {
        status: response.status,
        data,
        cookies: Array.isArray(response.cookies) ? response.cookies : [],
    }
}

function lunaPost(path: string, payload: JsonRecord, cookie = ""): Promise<{ status: number; data: JsonRecord; cookies: string[] }> {
    return nativeRequest(`${LUNA_API}${path}`, {
        method: "POST",
        body: JSON.stringify(payload),
        headers: { Accept: "application/json, text/plain, */*", "Content-Type": "application/json; charset=utf-8" },
        userAgent: UA_APP,
        cookie,
    })
}

function lunaGet(path: string, query: Record<string, QueryValue>, cookie = ""): Promise<{ status: number; data: JsonRecord; cookies: string[] }> {
    return nativeRequest(`${LUNA_API}${path}`, {
        method: "GET",
        query,
        headers: { Accept: "application/json, text/plain, */*" },
        userAgent: UA_WEB,
        cookie,
    })
}

function pcGet(path: string, query: Record<string, QueryValue>, cookie = ""): Promise<{ status: number; data: JsonRecord; cookies: string[] }> {
    return nativeRequest(`${PC_API}${path}`, {
        method: "GET",
        query,
        headers: { Accept: "application/json, text/plain, */*" },
        userAgent: UA_PC,
        cookie,
    })
}

function pcPost(path: string, query: Record<string, QueryValue>, payload: JsonRecord, cookie = ""): Promise<{ status: number; data: JsonRecord; cookies: string[] }> {
    return nativeRequest(`${PC_API}${path}`, {
        method: "POST",
        query,
        body: JSON.stringify(payload),
        headers: { Accept: "application/json, text/plain, */*", "Content-Type": "application/json; charset=utf-8" },
        userAgent: UA_PC,
        cookie,
    })
}

type RawPlaylist = JsonRecord
type RawTrack = JsonRecord
type RawResource = JsonRecord

function unwrapTrack(item: RawResource): RawTrack | null {
    const entity = asRecord(item.entity)
    const wrapper = asRecord(entity.track_wrapper)
    const nested = wrapper.track ?? entity.track ?? item.track
    if (nested && typeof nested === "object") return nested as RawTrack
    return item.id ? item : null
}

function resourcesToTracks(items: unknown[]): RawTrack[] {
    return items
        .map((item) => unwrapTrack(asRecord(item)))
        .filter((track): track is RawTrack => track !== null)
}

function unwrapPlaylist(item: unknown): RawPlaylist | null {
    const record = asRecord(item)
    const entity = asRecord(record.entity)
    const playlist = entity.playlist ?? record.playlist ?? (record.id ? record : null)
    return playlist && typeof playlist === "object" ? (playlist as RawPlaylist) : null
}

function normalizeDiscoverMix(params: JsonRecord = {}): JsonRecord {
    const payload: JsonRecord = {}
    if (params.block_type) payload.block_type = String(params.block_type)
    if (params.sub_channel_id !== undefined) payload.sub_channel_id = Number(params.sub_channel_id) || 0
    if (params.cursor) payload.cursor = String(params.cursor)
    if (params.count !== undefined) payload.count = Math.min(Math.max(Number(params.count) || 10, 1), 50)
    if (params.session_id) payload.session_id = String(params.session_id)
    if (params.ab_param) payload.ab_param = String(params.ab_param)
    return payload
}

function extractPlaylistsFromData(data: JsonRecord): RawPlaylist[] {
    const playlists: RawPlaylist[] = []
    for (const block of asArray(data.inner_block)) {
        for (const resource of asArray(asRecord(block).resources)) {
            const playlist = unwrapPlaylist(resource)
            if (playlist && playlist.id) playlists.push(playlist)
        }
    }
    return playlists
}

async function discover(params: JsonRecord = {}): Promise<JsonRecord> {
    const payload: JsonRecord = {}
    if (params.first_request !== undefined) payload.first_request = Boolean(params.first_request)
    if (params.ab_param) payload.ab_param = params.ab_param
    return (await lunaPost("/luna/discover", payload)).data
}

async function discoverMix(params: JsonRecord = {}): Promise<JsonRecord> {
    return (await lunaPost("/luna/discover/mix", normalizeDiscoverMix(params))).data
}

async function recommendPlaylists(params: JsonRecord = {}): Promise<JsonRecord> {
    const data = await discoverMix({ ...params, count: params.count ?? 12 })
    return {
        playlists: extractPlaylistsFromData(data),
        has_more: Boolean(data.has_more),
        next_cursor: data.next_cursor ?? "",
        session_id: data.session_id ?? "",
        upstream: data,
    }
}

async function playlistDetail(
    id: string,
    count = 50,
    params: JsonRecord = {},
): Promise<{ playlist: RawPlaylist | null; tracks: RawTrack[] }> {
    let cursor = String(params.cursor ?? "0")
    const limit = Math.max(1, Math.min(Number(params.count ?? count) || 50, 100))
    let playlist: RawPlaylist | null = null
    const tracks: RawTrack[] = []
    const seen = new Set<string>()
    for (let page = 0; page < 20; page++) {
        // GetPlaylistDetail 必填 query：playlist_id / cursor / count / session_id / reverse / ab_param
        const body = await callQishuiEndpoint("GetPlaylistDetail", {
            playlist_id: id,
            cursor,
            count: limit,
            session_id: "",
            reverse: false,
            ab_param: "",
            ...(params.user_id ? { user_id: paramUser(params) } : {}),
        })
        if (!playlist && body.playlist && typeof body.playlist === "object") {
            playlist = body.playlist as RawPlaylist
        }
        let pageTracks = resourcesToTracks(asArray(body.media_resources))
        if (pageTracks.length === 0) {
            for (const key of ["tracks", "media_list", "items", "list"]) {
                pageTracks = resourcesToTracks(asArray(body[key]))
                if (pageTracks.length > 0) break
            }
        }
        for (const track of pageTracks) {
            const trackId = String(track.id ?? "")
            if (trackId && seen.has(trackId)) continue
            if (trackId) seen.add(trackId)
            tracks.push(track)
        }
        const nextCursor = body.next_cursor ?? body.cursor
        if (
            !body.has_more ||
            nextCursor === undefined ||
            nextCursor === null ||
            String(nextCursor) === "" ||
            String(nextCursor) === cursor ||
            pageTracks.length === 0
        ) {
            break
        }
        cursor = String(nextCursor)
    }
    return { playlist, tracks }
}

function paramUser(params: JsonRecord): string {
    return String(params.user_id ?? "")
}

async function playlistFeedMedia(params: JsonRecord = {}): Promise<JsonRecord> {
    const data = (await lunaPost("/luna/feed/playlist-media", {
        playlist_id: String(params.playlist_id ?? params.id ?? ""),
        playlist_type: Number(params.playlist_type ?? 0) || 0,
        count: Math.min(Math.max(Number(params.count) || 10, 1), 50),
        cursor: params.cursor ? String(params.cursor) : "",
        feed_session_id: params.feed_session_id ?? "",
        server_session_id: params.server_session_id ?? "",
        played_media: Array.isArray(params.played_media) ? params.played_media : [],
        feed_extra: asRecord(params.feed_extra),
    }, getStoredQishuiCookie())).data
    return {
        items: asArray(data.items).map((item) => {
            const record = asRecord(item)
            return { ...record, track: unwrapTrack(record) }
        }).filter((item) => item.track),
        has_more: Boolean(data.has_more),
        feed_session_id: data.feed_session_id ?? "",
        server_session_id: data.server_session_id ?? "",
        upstream: data,
    }
}

async function playlistRelatedMedia(params: JsonRecord = {}): Promise<JsonRecord> {
    return (await lunaPost("/luna/playlist/related_media", {
        playlist_id: String(params.playlist_id ?? params.id ?? ""),
        playlist_type: Number(params.playlist_type ?? 0) || 0,
        req_count: Math.min(Math.max(Number(params.req_count ?? params.count) || 10, 1), 50),
        first_req_time: Number(params.first_req_time) || Math.floor(Date.now() / 1000),
        played_media: Array.isArray(params.played_media) ? params.played_media : [],
        feed_extra: asRecord(params.feed_extra),
        limited_free_scene: params.limited_free_scene ?? "",
        selected_boost: params.selected_boost ?? "",
    }, getStoredQishuiCookie())).data
}

async function radioList(): Promise<JsonRecord> {
    const data = await discover()
    const radios: JsonRecord[] = []
    for (const block of asArray(data.blocks)) {
        if (asRecord(block).type !== "discover_feed_radio") continue
        for (const inner of asArray(asRecord(block).inner_block)) {
            for (const resource of asArray(asRecord(inner).resources)) {
                const radio = asRecord(asRecord(resource).entity).radio
                if (radio && typeof radio === "object") radios.push(radio as JsonRecord)
            }
        }
    }
    return { radios, upstream: data }
}

async function radioTracks(params: JsonRecord = {}): Promise<JsonRecord> {
    const data = (await lunaPost("/luna/feed/radio/tracks", {
        radio_id: String(params.radio_id ?? params.id ?? ""),
        count: Math.min(Math.max(Number(params.count) || 10, 1), 50),
        cursor: params.cursor ? String(params.cursor) : "",
    })).data
    return {
        items: asArray(data.items).map((item) => {
            const record = asRecord(item)
            return { ...record, track: unwrapTrack(record) }
        }).filter((item) => item.track),
        has_more: Boolean(data.has_more),
        upstream: data,
    }
}

async function feedMode(): Promise<JsonRecord> {
    return (await lunaPost("/luna/feed/mode", {})).data
}

async function feedModeGuidance(): Promise<JsonRecord> {
    return (await lunaPost("/luna/feed/mode/guidance", {})).data
}

async function dailyMix(params: JsonRecord = {}): Promise<JsonRecord> {
    const body = asRecord(params.body)
    const data = (await lunaPost("/luna/feed/song-tab", body)).data
    return { supported_without_app_context: data.status_code !== 1000006, upstream: data }
}

async function feedListenVideo(params: JsonRecord = {}): Promise<JsonRecord> {
    const data = (await lunaPost("/luna/feed/listen-video", {
        count: Math.min(Math.max(Number(params.count) || 10, 1), 50),
        cursor: params.cursor ? String(params.cursor) : "",
        played_media: Array.isArray(params.played_media) ? params.played_media : [],
        feed_extra: asRecord(params.feed_extra),
    }, getStoredQishuiCookie())).data
    return {
        items: asArray(data.items).map((item) => {
            const record = asRecord(item)
            return { ...record, track: unwrapTrack(record) }
        }).filter((item) => item.track),
        has_more: Boolean(data.has_more),
        upstream: data,
    }
}

function structuredSearchParams(keyword: string, searchType: string, params: JsonRecord = {}): JsonRecord {
    return {
        search_type: searchType,
        q: keyword,
        cursor: String(params.cursor ?? params.offset ?? "0"),
        search_id: String(params.search_id ?? `qs-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`),
        search_method: String(params.search_method ?? "input"),
        from_search_id: String(params.from_search_id ?? ""),
        search_scene: String(params.search_scene ?? ""),
        ...(params.scene_name ? { scene_name: params.scene_name } : {}),
        ...(params.ab_param ? { ab_param: params.ab_param } : {}),
    }
}

function extractSearch(body: JsonRecord): { tracks: RawTrack[]; playlists: RawPlaylist[]; videos: JsonRecord[] } {
    const tracks: RawTrack[] = []
    const playlists: RawPlaylist[] = []
    const videos: JsonRecord[] = []
    for (const group of asArray(body.result_groups)) {
        const groupRecord = asRecord(group)
        const items = asArray(groupRecord.items ?? groupRecord.data ?? groupRecord.results)
        for (const item of items) {
            const record = asRecord(item)
            const entity = asRecord(record.entity)
            const trackEntity = entity.track ?? asRecord(entity.track_wrapper).track ?? record.track
            if (trackEntity && typeof trackEntity === "object") {
                tracks.push(trackEntity as RawTrack)
                continue
            }
            const playlistEntity = entity.playlist ?? record.playlist
            if (playlistEntity && typeof playlistEntity === "object") {
                playlists.push(playlistEntity as RawPlaylist)
                continue
            }
            const video = entity.video ?? entity.ugc_video ?? record.video ?? record.ugc_video
            if (video && typeof video === "object") videos.push(video as JsonRecord)
        }
    }
    return { tracks, playlists, videos }
}

async function searchLegacy(path: string, keyword: string, params: JsonRecord = {}): Promise<JsonRecord> {
    const common = apiCommonParams()
    const query: Record<string, QueryValue> = {
        ...common,
        q: keyword,
        cursor: Number(params.cursor ?? params.offset ?? 0) || 0,
        search_id: String(params.search_id ?? `qs-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`),
        search_method: String(params.search_method ?? "input"),
        from_search_id: String(params.from_search_id ?? ""),
        search_scene: String(params.search_scene ?? ""),
    }
    const response = await nativeRequest(`${PC_API}${path}`, {
        method: "GET",
        query,
        headers: { Accept: "application/json" },
        userAgent: UA_PC,
        cookie: getStoredQishuiCookie(),
    })
    return response.data
}

async function searchByType(keyword: string, type: "all" | "track" | "playlist", params: JsonRecord = {}): Promise<JsonRecord> {
    try {
        const data = await callQishuiEndpoint("Search", structuredSearchParams(keyword, type, params))
        if (Object.keys(data).length > 0) return data
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        if (!/空响应|未知|不支持|INVALID/i.test(message)) {
            // 结构接口失败时仍尝试旧路径，兼容不同灰度环境
        }
    }
    const legacyPath =
        type === "track" ? "/luna/pc/search/track" : type === "playlist" ? "/luna/pc/search/playlist" : "/luna/pc/search/mixed"
    return searchLegacy(legacyPath, keyword, params)
}

async function searchTrack(keyword: string, params: JsonRecord = {}): Promise<JsonRecord> {
    const body = await searchByType(keyword, "track", params)
    return { ...extractSearch(body), source_strategy: "search_track", upstream: body }
}

async function searchMixed(keyword: string, params: JsonRecord = {}): Promise<JsonRecord> {
    const body = await searchByType(keyword, "all", params)
    return { ...extractSearch(body), source_strategy: "search_all", upstream: body }
}

async function searchPlaylists(keyword: string, params: JsonRecord = {}): Promise<JsonRecord> {
    const body = await searchByType(keyword, "playlist", params)
    return { playlists: extractSearch(body).playlists, source_strategy: "search_playlist", upstream: body }
}

async function sug(keyword: string, params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("Sug", {
        q: keyword,
        sug_scene: String(params.sug_scene ?? ""),
        sug_search_id: String(params.sug_search_id ?? ""),
        ...params,
    })
}

async function trackDetail(trackId: string, params: JsonRecord = {}): Promise<JsonRecord> {
    return (await pcGet("/luna/pc/track_v2", {
        track_id: trackId,
        media_type: String(params.media_type ?? "track"),
        queue_type: String(params.queue_type ?? ""),
    }, getStoredQishuiCookie())).data
}

async function videoDetail(videoId: string, params: JsonRecord = {}): Promise<JsonRecord> {
    const cookie = getStoredQishuiCookie()
    if (!cookie) throw new Error("Cookie 或 sessionid 不能为空")
    const body = (await pcPost("/luna/pc/video_v2", { aid: String(params.aid ?? PASSPORT_FIXED.aid) }, {
        video_id: videoId,
        type: String(params.type ?? "ugc_video"),
        scene_name: String(params.scene_name ?? "library"),
        queue_type: String(params.queue_type ?? "favorite_track_playlist"),
    }, cookie)).data
    const video = body.video ?? body.ugc_video ?? body
    return { video: video && typeof video === "object" ? video : null, upstream: body }
}

async function mediaPlayer(params: JsonRecord = {}): Promise<JsonRecord> {
    const payload: JsonRecord = {
        media_id: String(params.media_id ?? params.track_id ?? params.id ?? ""),
        media_type: String(params.media_type ?? "track"),
        queue_type: String(params.queue_type ?? ""),
        enable_refresh_api: Boolean(params.enable_refresh_api),
        enable_dash: params.enable_dash !== false,
    }
    if (!payload.media_id) throw new Error("media_id 或 track_id 不能为空")
    const body = (await lunaPost("/luna/media-player", payload)).data
    return { request: { media_id: payload.media_id, media_type: payload.media_type }, upstream: body }
}

async function comment(params: JsonRecord = {}): Promise<JsonRecord> {
    const groupId = String(params.group_id ?? params.track_id ?? params.id ?? "")
    if (!groupId) throw new Error("group_id、track_id 或 id 不能为空")
    const body = (await lunaGet("/luna/comments", {
        group_id: groupId,
        cursor: params.cursor ? String(params.cursor) : "",
        count: Math.min(Math.max(Number(params.count ?? params.page_size) || 20, 1), 50),
        group_type: String(params.group_type ?? "track"),
        image_strategy: String(params.image_strategy ?? "tplv-luna-shrink:200:200"),
        sort_type: String(params.sort_type ?? "hot"),
    })).data
    const rawComments = asArray(body.comments ?? body.data ?? body.comment_list).map((item) => {
        const record = asRecord(item)
        const user = asRecord(record.user ?? record.user_info ?? record.author)
        return {
            id: String(record.comment_id ?? record.id ?? ""),
            group_id: groupId,
            user_name: String(user.nickname ?? record.user_name ?? ""),
            content: String(record.content ?? record.text ?? ""),
            like_count: Number(record.like_count ?? record.digg_count ?? 0) || 0,
            reply_count: Number(record.reply_count ?? 0) || 0,
            raw: record,
        }
    })
    return {
        comments: rawComments,
        total: Number(body.total ?? body.total_count ?? rawComments.length) || rawComments.length,
        cursor: body.cursor ?? body.next_cursor ?? "",
        has_more: Boolean(body.has_more),
        upstream: body,
    }
}

async function h5SeoTrack(trackId: string): Promise<JsonRecord> {
    return (await lunaGet("/luna/h5/seo_track", {
        track_id: trackId,
        device_platform: "web",
    })).data
}

async function h5TrackV2(trackId: string, params: JsonRecord = {}): Promise<JsonRecord> {
    const cookie = getStoredQishuiCookie()
    const query: Record<string, QueryValue> = {
        track_id: trackId,
        device_platform: "web",
        aid: QISHUI_AID,
        media_type: String(params.media_type ?? "track"),
        ...(params.queue_type ? { queue_type: String(params.queue_type) } : {}),
        ...(params.scene ? { scene: String(params.scene) } : {}),
        ...(params.enable_refresh_api !== undefined
            ? { enable_refresh_api: Boolean(params.enable_refresh_api) }
            : {}),
    }
    const response = await nativeRequest(`${PC_API}/luna/h5/track_v2`, {
        method: "GET",
        query,
        headers: {
            Accept: "application/json",
            "x-luna-is-local-user": cookie ? "1" : "0",
        },
        userAgent: UA_WEB,
        cookie,
    })
    const code = Number(response.data.status_code ?? 0) || 0
    if (code !== 0) throw endpointErrorFromData("GetH5TrackV2", response.data)
    return response.data
}

function videoModelOf(player: JsonRecord): JsonRecord {
    let videoModel = asRecord(player.video_model)
    if (typeof player.video_model === "string") {
        try {
            videoModel = asRecord(JSON.parse(player.video_model))
        } catch {
            videoModel = {}
        }
    }
    return videoModel
}

function selectAudioVariant(videoModel: JsonRecord): {
    audio_url: string
    qualities: Array<Record<string, unknown>>
    duration_ms: number
} {
    const variants = asArray(videoModel.video_list)
        .map((item) => asRecord(item))
        .map((variant) => {
            const url =
                (typeof variant.main_url === "string" && variant.main_url) ||
                (typeof variant.backup_url === "string" && variant.backup_url) ||
                ""
            const bitrate =
                Number(variant.bit_rate ?? variant.bitrate ?? variant.bitRate ?? 0) || 0
            const quality = String(
                variant.quality ?? variant.gear_name ?? variant.quality_type ?? "",
            )
            const score =
                bitrate ||
                (/(hi_?res|highest|lossless)/i.test(quality)
                    ? 1000
                    : /high/i.test(quality)
                      ? 500
                      : /medium/i.test(quality)
                        ? 300
                        : 100)
            return {
                url: url.startsWith("http://") ? "https://" + url.slice(7) : url,
                bitrate,
                quality,
                score,
                codec: String(variant.codec_type ?? variant.codec ?? ""),
                container: String(variant.container ?? ""),
                size: Number(variant.size ?? variant.bytes ?? 0) || 0,
                duration_ms: Number(variant.duration ?? variant.video_duration ?? 0) || 0,
            }
        })
        .filter((item) => item.url)
        .sort((a, b) => b.score - a.score)
    const best = variants[0]
    return {
        audio_url: best?.url ?? "",
        qualities: variants.map((item) => ({ ...item })),
        duration_ms: Number(videoModel.video_duration ?? best?.duration_ms ?? 0) || 0,
    }
}

function formatTrackDetail(data: JsonRecord, trackId: string): JsonRecord {
    const track = asRecord(data.track)
    const lyricRecord = asRecord(data.lyric)
    const lyricContent =
        typeof lyricRecord.content === "string"
            ? lyricRecord.content
            : typeof lyricRecord.lrc === "string"
              ? lyricRecord.lrc
              : ""
    const variantInfo = selectAudioVariant(videoModelOf(asRecord(data.track_player)))
    const artists = asArray(track.artists).map((artist) => {
        const record = asRecord(artist)
        return { id: String(record.id ?? ""), name: String(record.name ?? "") }
    })
    const album = asRecord(track.album)
    return {
        track_id: String(trackId || track.id || ""),
        name: String(track.name ?? ""),
        artists,
        album: track.album ? { id: String(album.id ?? ""), name: String(album.name ?? "") } : null,
        cover_url: qishuiImageUrl(album.url_cover) || String(track.cover_url ?? ""),
        audio_url: variantInfo.audio_url,
        qualities: variantInfo.qualities,
        duration: Number(track.duration ?? 0) || variantInfo.duration_ms || 0,
        vid: String(track.vid ?? ""),
        lyric: lyricContent,
        raw: data,
    }
}

function formatLegacySongDetail(data: JsonRecord, trackId: string): JsonRecord {
    const track = asRecord(asRecord(data.seo_track).track)
    const lyricRecord = asRecord(data.lyric)
    const lyricContent = typeof lyricRecord.content === "string" ? lyricRecord.content : ""
    const variantInfo = selectAudioVariant(videoModelOf(asRecord(data.track_player) ?? data))
    const artists = asArray(track.artists).map((artist) => {
        const record = asRecord(artist)
        return { id: String(record.id ?? ""), name: String(record.name ?? "") }
    })
    const album = asRecord(track.album)
    return {
        track_id: String(trackId || track.id || ""),
        name: String(track.name ?? ""),
        artists,
        album: track.album ? { id: String(album.id ?? ""), name: String(album.name ?? "") } : null,
        cover_url: qishuiImageUrl(album.url_cover) || String(track.cover_url ?? ""),
        audio_url: variantInfo.audio_url,
        qualities: variantInfo.qualities,
        duration: Number(track.duration ?? 0) || 0,
        vid: String(track.vid ?? ""),
        lyric: lyricContent,
        raw: data,
    }
}

async function songDetail(trackId: string): Promise<JsonRecord> {
    try {
        const data = await h5TrackV2(trackId)
        if (Object.keys(asRecord(data.track)).length > 0) {
            return formatTrackDetail(data, trackId)
        }
    } catch (error) {
        console.warn("[汽水音乐] h5/track_v2 失败，回退 seo_track", error)
    }
    const data = await h5SeoTrack(trackId)
    return formatLegacySongDetail(data, trackId)
}

async function lyric(trackId: string): Promise<JsonRecord> {
    const song = await songDetail(trackId)
    return { lrc: song.lyric ?? "", lines: [], raw: song.raw ?? {} }
}

async function audioInfo(trackId: string): Promise<JsonRecord> {
    const song = await songDetail(trackId)
    const audioUrl = typeof song.audio_url === "string" ? song.audio_url : ""
    return {
        track_id: song.track_id,
        name: song.name,
        artists: song.artists,
        album: song.album,
        cover_url: song.cover_url,
        audio_url: audioUrl,
        audio_urls: asArray(song.qualities),
        qualities: asArray(song.qualities),
        has_audio_url: Boolean(audioUrl),
        duration: song.duration ?? 0,
        spade_a: "",
        has_spade_a: false,
        play_auth: null,
    }
}

async function downloadUrl(trackId: string): Promise<JsonRecord> {
    const info = await audioInfo(trackId)
    if (!info.audio_url) throw new Error("未解析到音频下载地址")
    return info
}

const authQrcodeCookies = new Map<string, string>()

function mergeCookieStrings(...values: string[]): string {
    const map = new Map<string, string>()
    for (const raw of values) {
        for (const part of String(raw || "").split(";")) {
            const trimmed = part.trim()
            if (!trimmed) continue
            const eq = trimmed.indexOf("=")
            if (eq <= 0) continue
            const value = trimmed.slice(eq + 1).trim()
            const name = trimmed.slice(0, eq).trim()
            if (!value) map.delete(name)
            else map.set(name, value)
        }
    }
    return [...map.entries()].map(([key, value]) => `${key}=${value}`).join("; ")
}

function sessionIdFromCookieString(cookie: string): string {
    const pairs = cookie.split(";").map((part) => part.trim()).filter(Boolean)
    for (const key of ["sessionid", "sessionid_ss", "sid_tt", "sid_guard", "passport_assist_user"]) {
        for (const pair of pairs) {
            const eq = pair.indexOf("=")
            if (eq <= 0) continue
            if (pair.slice(0, eq).trim().toLowerCase() === key) {
                const value = pair.slice(eq + 1).trim()
                if (value) return value
            }
        }
    }
    return ""
}

function extractSessionId(cookies: string[], data: JsonRecord, body: JsonRecord): string {
    const cookieString = mergeCookieStrings(...cookies)
    const fromCookie = sessionIdFromCookieString(cookieString)
    if (fromCookie) return fromCookie
    for (const key of ["sessionid", "sessionid_ss", "sid_tt", "sid_guard", "passport_assist_user"]) {
        const value = data[key] ?? body[key]
        if (typeof value === "string" && value) return value
    }
    const auth = asRecord(data.auth ?? body.auth)
    if (typeof auth.sessionid === "string" && auth.sessionid) return auth.sessionid
    return ""
}

async function authQrcode(): Promise<JsonRecord> {
    const response = await nativeRequest(`${PC_API}/passport/web/get_qrcode/`, {
        method: "GET",
        query: {
            ...passportCommonParams(),
            next: PC_API,
            need_logo: "false",
            need_short_url: "false",
            is_new_login: "1",
        },
        headers: { Accept: "application/json" },
        userAgent: UA_PASSPORT,
    })
    const data = asRecord(response.data.data ?? response.data)
    const token = String(data.token ?? "")
    if (!token) {
        const message = String(
            data.description ?? data.desc ?? response.data.message ?? "汽水音乐二维码获取失败",
        )
        throw new Error(message)
    }
    if (response.cookies.length) {
        authQrcodeCookies.set(token, response.cookies.join("; "))
    }
    logQishuiAuth("get_qrcode 解析", {
        token: token ? `ok(${token.length})` : "missing",
        cookieNames: cookieDebugNames(response.cookies),
        cookieCount: response.cookies.length,
        indexToken: typeof data.qrcode_index_url === "string" ? "from_url" : "from_data",
        copywriting: String(data.copywriting ?? "").slice(0, 120),
    })
    let indexToken = token
    if (typeof data.qrcode_index_url === "string" && data.qrcode_index_url) {
        try {
            const parsed = new URL(data.qrcode_index_url)
            indexToken = parsed.searchParams.get("token") || token
        } catch {
            indexToken = token
        }
    }
    const scanUrl = new URL("https://bff-pc.qishui.com/light/invoke/scan_login")
    scanUrl.searchParams.set("token", indexToken)
    scanUrl.searchParams.set("os", "Windows")
    scanUrl.searchParams.set("computer_name", await getComputerName())
    const rawCopywriting = data.copywriting ?? ""
    let copywriting = typeof rawCopywriting === "string" ? rawCopywriting : ""
    let pageTitle = ""
    let copywritingTitle = ""
    if (typeof rawCopywriting === "string" && rawCopywriting.trim().startsWith("{")) {
        try {
            const parsed = JSON.parse(rawCopywriting) as Record<string, unknown>
            pageTitle = String(parsed.page_title ?? "")
            copywritingTitle = String(parsed.title ?? "")
            const desc = String(parsed.desc ?? "")
            copywriting = desc
                .replace(/\[color=[^\]]*\]/gi, "")
                .replace(/\[\/color\]/gi, "")
                .replace(/\[\/\]/g, "")
                .replace(/\[[^\]]+\]/g, "")
                .trim()
        } catch {
            // keep raw string when upstream is already plain text
        }
    }
    return {
        ...response.data,
        token,
        qrcode: String(data.qrcode ?? ""),
        qrcode_index_url: scanUrl.toString().replaceAll("+", "%20"),
        expire_time: Number(data.expire_time ?? 0) || 0,
        web_name: String(data.web_name ?? ""),
        copywriting,
        copywriting_title: copywritingTitle,
        copywriting_page_title: pageTitle,
        scan_app: "qishui",
    }
}

async function authQrcodeStatus(token: string): Promise<JsonRecord> {
    const response = await nativeRequest(`${PC_API}/passport/web/check_qrconnect/`, {
        method: "POST",
        query: passportCommonParams(),
        body: new URLSearchParams({
            need_logo: "false",
            need_short_url: "false",
            is_frontier: "true",
            token,
            is_new_login: "1",
            next: PC_API,
        }).toString(),
        headers: {
            Accept: "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
        },
        userAgent: UA_PASSPORT,
        cookie: authQrcodeCookies.get(token) ?? "",
    })
    const data = asRecord(response.data.data ?? response.data)
    const mergedCookie = mergeCookieStrings(
        authQrcodeCookies.get(token) ?? "",
        ...response.cookies,
    )
    if (mergedCookie) authQrcodeCookies.set(token, mergedCookie)
    const sessionid = extractSessionId([mergedCookie], data, response.data)
    const rawStatus = data.status ?? response.data.status ?? ""
    const canonicalStatus = canonicalQrStatus(rawStatus)
    // 原样保存上游下发的 Cookie，绝不根据 sid_tt/uid_tt 等字段伪造 sessionid，
    // 否则 Cookie 头中出现假的 sessionid 会让账号接口返回 1000016。
    if ((sessionid || canonicalStatus === "confirmed") && mergedCookie) {
        setStoredQishuiCookie(mergedCookie)
    }
    const authSessionId =
        sessionid || (canonicalStatus === "confirmed" && mergedCookie ? "__confirmed__" : "")
    logQishuiAuth("check_qrconnect 解析", {
        rawStatus: String(rawStatus ?? ""),
        canonicalStatus,
        errorCode: Number(data.error_code ?? response.data.error_code ?? 0) || 0,
        responseCookieNames: cookieDebugNames(response.cookies).join(", ") || "(none)",
        mergedCookieNames: cookieDebugNames(mergedCookie).join(", ") || "(none)",
        mergedCookie: mergedCookie || "(empty)",
        sessionCookie: sessionid
            ? "found"
            : canonicalStatus === "confirmed" && mergedCookie
              ? "saved-full-cookie"
              : "missing",
        bodyCookieKeys:
            Object.keys(data)
                .filter((key) => /session|sid|uid|passport|ticket/i.test(key))
                .join(", ") || "(none)",
    })
    return {
        ...response.data,
        status: canonicalStatus,
        raw_status: String(rawStatus ?? ""),
        error_code: Number(data.error_code ?? response.data.error_code ?? 0) || 0,
        scan_app_id: Number(data.scan_app_id ?? 0) || 0,
        auth: { aid: QISHUI_AID, sessionid: authSessionId },
    }
}

function pickAvatarUrl(value: unknown, size = 400): string {
    if (!value) return ""
    if (typeof value === "string") return value
    const record = asRecord(value)
    const uri = typeof record.uri === "string" ? record.uri : ""
    const urls = asArray(record.urls)
    if (uri && urls.length > 0) {
        const base = `${String(urls[0] ?? "")}${uri}`
        const prefix = typeof record.template_prefix === "string" ? record.template_prefix.trim() : ""
        return `${base}~${prefix ? `${prefix}-crop-center:${size}:${size}.jpg` : `c5_${size}x${size}.jpg`}`
    }
    return String(record.url ?? urls[0] ?? record.cover_url ?? "")
}

function normalizeProfile(data: JsonRecord): JsonRecord {
    const info = asRecord(data.my_info ?? data.user ?? data)
    const avatar = pickAvatarUrl(
        info.larger_avatar_url ??
            info.medium_avatar_url ??
            info.thumb_avatar_url ??
            info.avatar_url ??
            info.avatar,
    )
    return {
        id: String(info.id ?? info.uid ?? ""),
        nickname: String(info.nickname ?? info.name ?? info.public_name ?? ""),
        douyin_id: String(info.douyin_id ?? info.unique_id ?? info.short_id ?? ""),
        is_vip: Boolean(info.is_vip),
        vip_stage: String(info.vip_stage ?? ""),
        avatar_url: avatar,
    }
}

async function accountGetWithFallback(
    paths: string[],
    query: Record<string, QueryValue>,
    cookie: string,
): Promise<JsonRecord> {
    let lastData: JsonRecord = {}
    for (const path of paths) {
        const result = await apiGet(path, query, cookie)
        lastData = result.data
        const failed =
            result.statusCode !== 0 ||
            (Object.keys(result.data).length === 0)
        logQishuiAuth(`账号接口 ${path}`, {
            statusCode: result.statusCode,
            bodyKeys: Object.keys(result.data),
            message: apiErrorMessage(result.data),
            sentCookieNames: cookieDebugNames(cookie).join(", ") || "(none)",
            sentCookieLength: cookie.length,
        })
        if (!failed) return result.data
    }
    return lastData
}

async function authMe(): Promise<JsonRecord> {
    const cookie = getStoredQishuiCookie()
    if (!cookie) throw new Error("Cookie 或 sessionid 不能为空")
    const body = await accountGetWithFallback(["/luna/pc/me", "/luna/me"], apiCommonParams(), cookie)
    const profile = normalizeProfile(body)
    logQishuiAuth("authMe 资料解析", {
        hasMyInfo: Boolean(body.my_info),
        profile: {
            id: profile.id,
            nickname: profile.nickname,
            douyin_id: profile.douyin_id,
            is_vip: profile.is_vip,
            vip_stage: profile.vip_stage,
            avatar_url: profile.avatar_url,
        },
    })
    if (!profile.id && !profile.nickname) {
        throw new Error(apiErrorMessage(body) || "汽水音乐账号资料为空")
    }
    return { profile, upstream: body }
}

async function mePlaylists(): Promise<JsonRecord> {
    const cookie = getStoredQishuiCookie()
    if (!cookie) throw new Error("Cookie 或 sessionid 不能为空")
    const body = await accountGetWithFallback(
        ["/luna/pc/me/playlist", "/luna/me/playlist"],
        { ...apiCommonParams(), cursor: "0", count: 50 },
        cookie,
    )
    return {
        playlists: asArray(body.playlists).map((item) => unwrapPlaylist(item)).filter((item): item is RawPlaylist => item !== null),
        total_num: Number(body.total_num ?? 0) || 0,
        upstream: body,
    }
}

async function meCollectionMixed(): Promise<JsonRecord> {
    const cookie = getStoredQishuiCookie()
    if (!cookie) throw new Error("Cookie 或 sessionid 不能为空")
    const body = await accountGetWithFallback(
        ["/luna/pc/me/collection/mixed", "/luna/me/collection/mixed"],
        apiCommonParams(),
        cookie,
    )
    return {
        mixed_collections: asArray(body.mixed_collections).map((item) => {
            const record = asRecord(item)
            return {
                item_type: String(record.item_type ?? ""),
                playlist: unwrapPlaylist(record.playlist),
                track: unwrapTrack(record),
                raw: record,
            }
        }),
        total_num: Number(body.total_num ?? 0) || 0,
        upstream: body,
    }
}

async function albumDetail(albumId: string, params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("GetAlbumDetail", { album_id: albumId, ...params })
}

async function artistDetail(artistId: string, params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("GetArtistDetail", { artist_id: artistId, ...params })
}

async function artistAlbums(artistId: string, params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("ListArtistAlbums", {
        artist_id: artistId,
        cursor: String(params.cursor ?? "0"),
        count: Number(params.count ?? 50) || 50,
        ...params,
    })
}

async function artistTracks(artistId: string, params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("ListArtistTracks", {
        artist_id: artistId,
        cursor: String(params.cursor ?? "0"),
        count: Number(params.count ?? 50) || 50,
        ...params,
    })
}

async function createPlaylist(params: JsonRecord): Promise<JsonRecord> {
    return callQishuiEndpoint("CreatePlaylist", params)
}

async function updatePlaylistInfo(params: JsonRecord): Promise<JsonRecord> {
    return callQishuiEndpoint("UpdatePlaylistInfo", params)
}

async function deletePlaylists(playlistIds: Array<string | number>): Promise<JsonRecord> {
    return callQishuiEndpoint("MDeletePlaylists", { playlist_ids: playlistIds })
}

async function appendPlaylistMedia(playlistId: string, media: unknown[]): Promise<JsonRecord> {
    return callQishuiEndpoint("MAppendPlaylistMedia", {
        playlist_id: playlistId,
        media,
    })
}

async function deletePlaylistMedia(playlistId: string, media: unknown[]): Promise<JsonRecord> {
    return callQishuiEndpoint("DeletePlaylistMedia", {
        playlist_id: playlistId,
        media,
    })
}

async function deletePlaylistTracks(playlistId: string, trackIds: Array<string>): Promise<JsonRecord> {
    return callQishuiEndpoint("DeletePlaylistTracks", {
        playlist_id: playlistId,
        delete_track_ids: trackIds,
    })
}

async function collectTracks(trackIds: Array<string>): Promise<JsonRecord> {
    return callQishuiEndpoint("CollectTracks", { track_ids: trackIds })
}

async function collectAlbums(albumIds: Array<string>): Promise<JsonRecord> {
    return callQishuiEndpoint("CollectAlbums", { album_ids: albumIds })
}

async function collectArtists(artistIds: Array<string>): Promise<JsonRecord> {
    return callQishuiEndpoint("CollectArtists", { artist_ids: artistIds })
}

async function collectPlaylists(playlistIds: Array<string>): Promise<JsonRecord> {
    return callQishuiEndpoint("CollectPlaylists", { playlist_ids: playlistIds })
}

async function collectMedia(endpointKey: string, ids: Array<string>): Promise<JsonRecord> {
    return callQishuiEndpoint(endpointKey, { media: ids.map((id) => ({ id, type: "track" })) })
}

async function myListenStats(params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("GetMyListenStats", {
        ab_param: String(params.ab_param ?? ""),
        recent_friend_rankings_version: String(params.recent_friend_rankings_version ?? ""),
        ...params,
    })
}

async function updateMyInfo(params: JsonRecord): Promise<JsonRecord> {
    return callQishuiEndpoint("UpdateMyInfo", params)
}

async function myPrivacySetting(): Promise<JsonRecord> {
    return callQishuiEndpoint("GetMyPrivacySetting", {})
}

async function recentPlayedTracks(params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("GetRecentPlayedTracks", {
        cursor: String(params.cursor ?? "0"),
        count: Number(params.count ?? 30) || 30,
        ...params,
    })
}

async function discoverView(params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("DiscoverView", params)
}

async function feedPlaylistSquare(params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("FeedPlaylistSquare", params)
}

async function createComment(params: JsonRecord): Promise<JsonRecord> {
    return callQishuiEndpoint("CreateComment", params)
}

async function deleteComment(params: JsonRecord): Promise<JsonRecord> {
    return callQishuiEndpoint("DeleteComment", params)
}

async function commentAction(params: JsonRecord): Promise<JsonRecord> {
    return callQishuiEndpoint("CommentAction", params)
}

async function listReplies(commentId: string, params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("ListReplies", {
        comment_id: commentId,
        cursor: String(params.cursor ?? "0"),
        count: Number(params.count ?? 20) || 20,
        group_id: String(params.group_id ?? ""),
        group_type: String(params.group_type ?? "track"),
        ...params,
    })
}

async function getComment(params: JsonRecord = {}): Promise<JsonRecord> {
    return callQishuiEndpoint("GetComment", params)
}

async function dailyCheckin(): Promise<JsonRecord> {
    if (!getStoredQishuiCookie()) throw new Error("请先登录汽水音乐")
    // VIP 天天送每日签到/领取（幂等：重复调用由上游返回已领取提示）
    const data = await callQishuiEndpoint("ApplyFreeVip", {})
    const statusInfo = asRecord(data.status_info)
    const toast = String(
        data.toast ?? statusInfo.status_msg ?? data.message ?? "",
    ).trim()
    const apply = asRecord(data.apply_status)
    const already =
        /已领|已签|重复|明天|已参与|已获得|already/i.test(toast) ||
        (typeof apply.status === "number" && apply.status > 0 && /已/.test(toast))
    return {
        ok: true,
        state: already ? "already" : "success",
        message: toast || (already ? "今日已签到" : "签到成功"),
        raw: data,
    }
}

async function checkinStatus(): Promise<JsonRecord> {
    const cookie = getStoredQishuiCookie()
    if (!cookie) throw new Error("请先登录汽水音乐")
    const data = await callQishuiEndpoint("GetMySubscription", {
        redeem_token: "",
        first_req: false,
    })
    const detail = asRecord(data.free_vip_activity_detail)
    const dates = asArray(detail.redeem_calendar_dates).map((item) => {
        const record = asRecord(item)
        return { date: String(record.date ?? ""), status: Number(record.status ?? 0) || 0 }
    })
    const today = String(new Date().getDate())
    return {
        today_status: dates.find((item) => item.date === today)?.status ?? 0,
        activity_stage: detail.activity_stage ?? 0,
        redeem_calendar_dates: dates,
        upstream: data,
    }
}

function shareResolve(input: string): JsonRecord {
    const trackId = /[?&]track_id=(\d+)/.exec(input)?.[1] ?? /(?:track|song)\/(\d+)/.exec(input)?.[1] ?? (/^\d{6,}$/.test(input.trim()) ? input.trim() : "")
    const playlistId = /[?&]playlist_id=(\d+)/.exec(input)?.[1] ?? /(?:playlist|list)\/(\d+)/.exec(input)?.[1] ?? ""
    const videoId = /[?&](?:ugc_video_id|video_id)=(\d+)/.exec(input)?.[1] ?? /(?:video|ugc_video)\/(\d+)/.exec(input)?.[1] ?? ""
    const resourceTypes: string[] = []
    if (trackId) resourceTypes.push("track")
    if (playlistId) resourceTypes.push("playlist")
    if (videoId) resourceTypes.push("video")
    return {
        input,
        ids: { track_id: trackId, video_id: videoId, playlist_id: playlistId },
        resource_types: resourceTypes,
        primary_type: resourceTypes.length > 1 ? "ambiguous" : resourceTypes[0] ?? "",
    }
}

// 兼容 client.ts 现有入口
async function builtinRecommendPlaylists(count = 12): Promise<{ playlists: RawPlaylist[] }> {
    return { playlists: extractPlaylistsFromData(await discoverMix({ count })) }
}

async function builtinPlaylistDetail(id: string): Promise<{ playlist: RawPlaylist | null; tracks: RawTrack[] }> {
    return playlistDetail(id, 50)
}

async function builtinSearch(keyword: string): Promise<{ tracks: RawTrack[]; playlists: RawPlaylist[] }> {
    const result = await searchMixed(keyword)
    return {
        tracks: asArray(result.tracks) as RawTrack[],
        playlists: asArray(result.playlists) as RawPlaylist[],
    }
}

async function builtinAudioUrl(trackId: string): Promise<string> {
    const info = await audioInfo(trackId)
    const url = typeof info.audio_url === "string" ? info.audio_url : ""
    if (!url) throw new Error("汽水音乐暂未返回可用播放地址")
    return url
}

async function builtinLyric(trackId: string): Promise<string> {
    try {
        const data = await lyric(trackId)
        return typeof data.lrc === "string" ? data.lrc : ""
    } catch {
        return ""
    }
}

export {
    authMe,
    authQrcode,
    authQrcodeStatus,
    checkinStatus,
    dailyCheckin,
    QISHUI_ENDPOINT_DATA,
    QISHUI_ENDPOINT_NAMES,
    QishuiEndpointError,
    albumDetail,
    appendPlaylistMedia,
    artistAlbums,
    artistDetail,
    artistTracks,
    audioInfo,
    builtinAudioUrl,
    builtinLyric,
    callQishuiEndpoint,
    collectAlbums,
    collectArtists,
    collectMedia,
    collectPlaylists,
    collectTracks,
    commentAction,
    createComment,
    createPlaylist,
    deleteComment,
    deletePlaylistMedia,
    deletePlaylistTracks,
    deletePlaylists,
    discoverView,
    feedPlaylistSquare,
    getComment,
    h5TrackV2,
    listReplies,
    myListenStats,
    myPrivacySetting,
    recentPlayedTracks,
    sug,
    updateMyInfo,
    updatePlaylistInfo,
    builtinPlaylistDetail,
    builtinRecommendPlaylists,
    builtinSearch,
    comment,
    dailyMix,
    discover,
    discoverMix,
    downloadUrl,
    feedListenVideo,
    feedMode,
    feedModeGuidance,
    getStoredQishuiCookie,
    h5SeoTrack,
    isTauriRuntime as isBuiltinQishuiRuntime,
    lyric,
    mediaPlayer,
    meCollectionMixed,
    mePlaylists,
    playlistDetail,
    playlistFeedMedia,
    playlistRelatedMedia,
    radioList,
    radioTracks,
    recommendPlaylists,
    searchMixed,
    searchPlaylists,
    searchTrack,
    setStoredQishuiCookie,
    shareResolve,
    songDetail,
    trackDetail,
    videoDetail,
}
