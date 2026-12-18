import {
    apiCacheClear,
    apiCacheGet,
    apiCacheSet,
    withInflight,
} from "@/lib/netease/api-cache"
import {
    DEFAULT_BASE_URL,
    getApiSettings,
    getNeteaseBaseUrl,
    getNeteaseExternalBaseUrl,
} from "@/lib/netease/api-settings"
import { getCookie, getNeteaseCookieParam } from "@/lib/netease/auth-cookie"
import { parseJsonBody } from "@/lib/netease/json"
import { getApiCacheTtlMs } from "@/lib/netease/cache-prefs"
import { startNetTrace } from "@/lib/netease/net-trace"
import {
    handleLoginFailure,
    isNeedLoginBody,
} from "@/lib/netease/session-guard"
import { isAndroid } from "@/lib/platform"
import { resolveRealIp } from "@/lib/netease/native/real-ip"
import {
    isTauriRuntime,
    nativeHttpRequest,
    nativeNeteaseRequest,
} from "@/lib/netease/native/request"
import { NETEASE_PATHS } from "@/lib/netease/paths"
import { upgradeNeteaseUrls } from "@/lib/music/upgrade-url"

// 网易云请求入口：integrated = TS 直连 music.163.com，external = 对接第三方 NCM API

// 不走磁盘缓存的路径：登录/写操作/时效 URL
const NO_CACHE_PATHS = new Set<string>([
    NETEASE_PATHS.songUrl,
    NETEASE_PATHS.loginQrKey,
    NETEASE_PATHS.loginQrCreate,
    NETEASE_PATHS.loginQrCheck,
    NETEASE_PATHS.captchaSent,
    NETEASE_PATHS.loginCellphone,
    NETEASE_PATHS.like,
    NETEASE_PATHS.playlistSubscribe,
    NETEASE_PATHS.playlistTracks,
])

// 写操作：成功后失效磁盘缓存，避免 playlistDetail / userPlaylist / sublist 等读接口命中旧数据
const WRITE_PATHS = new Set<string>([
    NETEASE_PATHS.like,
    NETEASE_PATHS.playlistSubscribe,
    NETEASE_PATHS.playlistCreate,
    NETEASE_PATHS.playlistUpdateName,
    NETEASE_PATHS.playlistDescUpdate,
    NETEASE_PATHS.playlistDelete,
    NETEASE_PATHS.playlistTracks,
    NETEASE_PATHS.albumSub,
    NETEASE_PATHS.artistSub,
    NETEASE_PATHS.mvSub,
    NETEASE_PATHS.djSub,
    NETEASE_PATHS.userCloudDel,
    NETEASE_PATHS.fmTrash,
    NETEASE_PATHS.comment,
])

const SESSION_COOKIE_PATHS = new Set<string>([
    NETEASE_PATHS.loginQrKey,
    NETEASE_PATHS.loginQrCreate,
    NETEASE_PATHS.loginQrCheck,
    NETEASE_PATHS.loginCellphone,
    NETEASE_PATHS.loginEmail,
    NETEASE_PATHS.userAccount,
])

type RequestOptions = {
    path: string
    params?: Record<string, string | number | boolean | undefined>
    query?: Record<string, string | number | boolean | undefined>
    method?: "GET" | "POST"
    skipCache?: boolean
    checkCode?: boolean
}

function mergeParams(
    params?: Record<string, string | number | boolean | undefined>,
    query?: Record<string, string | number | boolean | undefined>,
): Record<string, string | number | boolean | undefined> | undefined {
    if (!params && !query) {
        return undefined
    }
    return { ...(query ?? {}), ...(params ?? {}) }
}

function assertNeteasePayload(
    path: string,
    data: unknown,
    musicU: string | null,
): void {
    if (!data || typeof data !== "object") {
        return
    }
    const body = data as {
        code?: number
        msg?: string
        message?: string
    }
    if (body.code == null) {
        return
    }
    if (body.code === 200) {
        return
    }
    if (path === NETEASE_PATHS.loginQrCheck) {
        return
    }
    // 收藏/统计等隐私接口在凭证真失效时回需要登录码，这里识别并触发重新登录，
    // 因为资料接口常仍给 200，单看它会漏判。
    if (musicU && musicU === getCookie("MUSIC_U") && isNeedLoginBody(body)) {
        handleLoginFailure()
    }
    const detail =
        body.msg?.trim() ||
        body.message?.trim() ||
        `接口错误 code=${body.code}`
    throw new Error(detail)
}

function buildCacheKey(
    base: string,
    path: string,
    params: Record<string, string | number | boolean | undefined> | undefined,
    cookie: string | null,
): string {
    const sorted = Object.entries(params ?? {})
        .filter(([, v]) => v !== undefined)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}=${String(v)}`)
        .join("&")
    const cookieFp = cookie ? String(hashString(cookie)) : "guest"
    return `netease|${base}|${path}|${sorted}|${cookieFp}`
}

function hashString(input: string): number {
    let h = 2166136261
    for (let i = 0; i < input.length; i += 1) {
        h ^= input.charCodeAt(i)
        h = Math.imul(h, 16777619)
    }
    return h >>> 0
}

function shouldCache(path: string, method: string): boolean {
    if (method !== "GET") {
        return false
    }
    if (NO_CACHE_PATHS.has(path)) {
        return false
    }
    return getApiCacheTtlMs() > 0
}

async function fetchExternal<T>(
    base: string,
    path: string,
    method: string,
    params: Record<string, string | number | boolean | undefined> | undefined,
    cookie: string | null,
    options: { realIp?: boolean } = {},
): Promise<T> {
    const baseUrl = base.endsWith("/") ? base : `${base}/`
    // path 以 / 开头会覆盖 base 的路径段（官方源带 /netease/music 子路径），
    // 去掉前导斜杠让 base 路径段生效；对无子路径的第三方源结果不变
    const url = new URL(path.replace(/^\/+/, ""), baseUrl)

    // realIP 和 cookie 走查询参数（PHP 端 $_GET 读取）。
    // 登录类请求必须用真实出口 IP：伪造 X-Real-IP 会被网易云风控判定为异常客户端，
    // 表现为扫码确认后轮询拿不到 803/MUSIC_U。
    const useRealIp = options.realIp !== false
    const realIp = useRealIp ? resolveRealIp() : ""
    if (realIp && !url.searchParams.has("realIP")) {
        url.searchParams.set("realIP", realIp)
    }
    if (cookie && !url.searchParams.has("cookie")) {
        url.searchParams.set("cookie", cookie)
    }

    // POST 请求把业务参数放入请求体（form-urlencoded），
    // 避免超长查询字符串被截断，同时兼容 $_POST 读取的 PHP 端
    const isPost = method.toUpperCase() === "POST"
    const bodyParams = isPost && params
        ? new URLSearchParams(
              Object.entries(params)
                  .filter(([, v]) => v !== undefined)
                  .map(([k, v]) => [k, String(v)]),
          ).toString()
        : undefined

    // GET 请求把业务参数放查询参数
    if (!isPost && params) {
        for (const [key, value] of Object.entries(params)) {
            if (value === undefined) {
                continue
            }
            url.searchParams.set(key, String(value))
        }
    }

    const via = isTauriRuntime() ? "native-http" : "web-fetch"
    const finishTrace = startNetTrace({
        method: isPost ? "POST" : "GET",
        url: url.toString(),
        path,
        via,
        params,
    })

    try {
        // 登录凭证经 URL cookie 参数透传（auth-cookie 体系），不依赖浏览器 cookie；
        // 桌面端走宿主代理：webview 的 fetch 会被 CORS 拦（官方源不回 ACAO），
        // 代理还能顺带拿到 Set-Cookie。浏览器（网页版）继续用 fetch。
        let raw: unknown
        let status = 0
        let cookieNames: string[] = []
        if (isTauriRuntime()) {
            const native = await nativeHttpRequest({
                url: url.toString(),
                method: isPost ? "POST" : "GET",
                body: isPost ? bodyParams : undefined,
                cookie: cookie ?? undefined,
                referer: "https://music.163.com/",
                ...(realIp ? { realIp } : {}),
            })
            status = native.status
            cookieNames = (native.cookies ?? [])
                .map((item) => item.split("=")[0]?.trim() ?? "")
                .filter(Boolean)
            if (native.status >= 400) {
                let detail = `HTTP ${native.status}`
                try {
                    const errBody = parseJsonBody<{
                        msg?: string
                        message?: string
                    }>(native.body, "外部 API")
                    detail = errBody.msg?.trim() || errBody.message?.trim() || detail
                } catch {
                    // 非 JSON 响应，保留 HTTP 状态码信息即可
                }
                throw new Error(`网易云接口失败: ${detail}`)
            }
            raw = parseJsonBody<unknown>(native.body, "外部 API")
            if (
                SESSION_COOKIE_PATHS.has(path) &&
                typeof raw === "object" &&
                raw !== null &&
                !Array.isArray(raw)
            ) {
                const responseCookies = (native.cookies ?? [])
                    .map((item) => item.trim())
                    .filter((item) => /^[^=;\s]+=[^;\s]+/.test(item))
                if (responseCookies.length > 0) {
                    const payload = raw as Record<string, unknown>
                    const bodyCookie =
                        typeof payload.cookie === "string" ? payload.cookie : ""
                    payload.cookie = [bodyCookie, ...responseCookies]
                        .filter(Boolean)
                        .join(";;")
                }
            }
        } else {
            const fetchInit: RequestInit = {
                method,
                credentials: "omit",
            }
            if (isPost && bodyParams) {
                fetchInit.body = bodyParams
                fetchInit.headers = { "Content-Type": "application/x-www-form-urlencoded" }
            }

            const response = await fetch(url.toString(), fetchInit)
            status = response.status

            if (!response.ok) {
                let detail = `HTTP ${response.status}`
                try {
                    const errBody = parseJsonBody<{
                        msg?: string
                        message?: string
                    }>(await response.text(), "外部 API")
                    detail = errBody.msg?.trim() || errBody.message?.trim() || detail
                } catch {
                    // 非 JSON 响应，保留 HTTP 状态码信息即可
                }
                throw new Error(`网易云接口失败: ${detail}`)
            }
            raw = parseJsonBody<unknown>(await response.text(), "外部 API")
        }

        // 网易云封面仍是 http 地址，HTTPS 页面会按混合内容拒绝，这里统一升级后交给后续解包
        const json = upgradeNeteaseUrls(raw) as T & {
            success?: boolean
            code?: number
            message?: string
            data?: unknown
            cookie?: string
        }

        // 官方源（CloudMusicAPI_New）返回统一 envelope { success, code, message, data, cookie? }：
        // - code 已是网易云业务码
        // - data 保留（登录接口 auth 层读 data.unikey / data.cookie 这类包裹形状，去掉会读不到）
        // - data 为对象时字段展平到顶层（lyric 读 lrc、likelist 读 ids 这类网易云原样形状）
        // 第三方源仍透传原始 JSON
        if (
            isOfficialSource(base) &&
            typeof json === "object" &&
            json !== null &&
            "success" in json
        ) {
            if (json.success !== true) {
                finishTrace({
                    status,
                    ok: false,
                    code: json.code,
                    error: String(json.message ?? "请求失败"),
                    cookieNames,
                })
                throw new Error(`网易云接口失败: ${json.message ?? "请求失败"}`)
            }
            const data = json.data
            const flattened: Record<string, unknown> = { code: json.code }
            if (data !== null && typeof data === "object" && !Array.isArray(data)) {
                Object.assign(flattened, data)
                flattened.data = data
            } else {
                flattened.data = data
            }
            if (json.cookie != null) {
                flattened.cookie = json.cookie
            }
            finishTrace({
                status,
                ok: true,
                code: typeof json.code === "number" ? json.code : undefined,
                cookieNames,
            })
            return flattened as T
        }

        const code =
            json && typeof json === "object" && "code" in json
                ? Number((json as { code?: unknown }).code)
                : undefined
        finishTrace({ status, ok: true, code, cookieNames })
        return json as T
    } catch (error) {
        finishTrace({
            status: "error",
            ok: false,
            error: error instanceof Error ? error.message : String(error),
        })
        throw error
    }
}

// 官方源判断：归一化去掉尾斜杠后与 DEFAULT_BASE_URL 比对
function isOfficialSource(base: string): boolean {
    return (
        base.replace(/\/+$/, "") === DEFAULT_BASE_URL.replace(/\/+$/, "")
    )
}

async function neteaseRequest<T>(options: RequestOptions): Promise<T> {
    const settings = getApiSettings()
    const method = options.method ?? "GET"
    const cookieParam =
        getNeteaseCookieParam({
            isLoginPath:
                options.path.includes("login") ||
                options.path === NETEASE_PATHS.captchaSent,
        }) ?? null
    // 本条请求是否携带 MUSIC_U：301/302 只有在带凭证的请求上才算「当前会话失效」
    const musicU = getCookie("MUSIC_U")
    const params = mergeParams(options.params, options.query)
    const checkCode = options.checkCode !== false
    const modeKey =
        settings.mode === "integrated"
            ? "native"
            : getNeteaseBaseUrl()
    const cacheable = !options.skipCache && shouldCache(options.path, method)
    const cacheKey = cacheable
        ? buildCacheKey(modeKey, options.path, params, cookieParam)
        : ""

    const run = async (): Promise<T> => {
        if (cacheable) {
            const hit = await apiCacheGet(cacheKey)
            if (hit) {
                try {
                    // 旧缓存里可能还是 http 封面，命中时同样升级
                    const cached = upgradeNeteaseUrls(JSON.parse(hit)) as T
                    if (checkCode) {
                        assertNeteasePayload(options.path, cached, musicU)
                    }
                    return cached
                } catch {
                    // 缓存损坏时忽略并回源请求
                }
            }
        }

        let data: T
        if (settings.mode === "integrated") {
            const finish = startNetTrace({
                method,
                url: `https://music.163.com${options.path}`,
                path: options.path,
                via: "native-integrated",
                params,
            })
            try {
                data = await nativeNeteaseRequest<T>(options.path, params ?? {})
            } catch (error) {
                finish({
                    status: "error",
                    ok: false,
                    error: error instanceof Error ? error.message : String(error),
                })
                throw error
            }
            try {
                if (checkCode) {
                    assertNeteasePayload(options.path, data, musicU)
                }
            } catch (error) {
                finish({
                    status: "error",
                    ok: false,
                    error: error instanceof Error ? error.message : String(error),
                })
                throw error
            }
            const code =
                data && typeof data === "object" && "code" in data
                    ? Number((data as { code?: unknown }).code)
                    : undefined
            finish({ status: 200, ok: true, code })
        } else {
            data = await fetchExternal<T>(
                getNeteaseBaseUrl(),
                options.path,
                method,
                params,
                cookieParam,
            )
            if (checkCode) {
                assertNeteasePayload(options.path, data, musicU)
            }
        }

        if (cacheable) {
            const ttl = getApiCacheTtlMs()
            void apiCacheSet(cacheKey, JSON.stringify(data), ttl)
        }

        // 写操作成功后失效缓存：这些请求本身不落缓存，但会改变 playlistDetail /
        // userPlaylist / sublist 等读接口的结果，立即清掉避免旧数据一直命中
        if (WRITE_PATHS.has(options.path)) {
            void apiCacheClear()
        }

        return data
    }

    if (cacheable) {
        return withInflight(cacheKey, run)
    }
    return run()
}

export { DEFAULT_BASE_URL, getNeteaseBaseUrl, neteaseRequest, NETEASE_PATHS }

/**
 * 强制走外部 API 源的请求（忽略当前「内置 API」设置）。
 * 内置模式经宿主代理转发，宿主把 Set-Cookie 收进内部 jar、不保证回传，
 * 且 eapi 登录链路在宿主指纹下不签发 MUSIC_U；需要真凭证时绕开内置模式。
 */
async function neteaseExternalRequest<T>(options: {
    path: string
    params?: Record<string, string | number | boolean | undefined>
    method?: "GET" | "POST"
    realIp?: boolean
}): Promise<T> {
    const cookieParam = getNeteaseCookieParam({
        isLoginPath:
            options.path.includes("login") ||
            options.path === NETEASE_PATHS.captchaSent,
    }) ?? null
    return fetchExternal<T>(
        getNeteaseExternalBaseUrl(),
        options.path,
        options.method ?? "GET",
        options.params,
        cookieParam,
        { realIp: options.realIp },
    )
}

/**
 * 登录握手专用通道：一律走外部 API 源。
 * 内置宿主（Windows WinHTTP/schannel、Android）发出的同一个 eapi 请求，163 在
 * 803 只回 MUSIC_R_T / __csrf，不签发 MUSIC_U；换成外部源的 undici/OpenSSL
 * 通道，同样的设备与载荷能拿到完整 MUSIC_U。这里只把「换凭证」这一步绕开，
 * 其余接口仍走当前模式，用同一枚 deviceId 携带 MUSIC_U 照样有效。
 */
async function neteaseLoginRequest<T>(options: {
    path: string
    params?: Record<string, string | number | boolean | undefined>
    method?: "GET" | "POST"
}): Promise<T> {
    // 对齐 Tauri2：桌面内置模式登录直接走同一套 reqwest(rustls) 后端请求
    // 163 eapi（宿主插件的网易云 HTTP 通道已切换为 Tauri2 同款 reqwest），
    // 扫码 key/create/check 与后续接口共享同一设备指纹与 TLS 指纹。
    // Android 宿主是 Java HttpsURLConnection（Conscrypt），163 会把登录握手判为
    // 10004「当前登录存在安全风险，请稍后再试」且不签发 MUSIC_U；Android 登录握手
    // 统一改走外部 API 源（服务端 undici/OpenSSL 通道），其余接口仍走内置模式。
    if (
        getApiSettings().mode === "integrated" &&
        isTauriRuntime() &&
        !isAndroid()
    ) {
        return neteaseRequest<T>({
            path: options.path,
            params: options.params,
            method: options.method,
            checkCode: false,
            skipCache: true,
        })
    }
    return neteaseExternalRequest<T>({ ...options, realIp: false })
}

export { neteaseExternalRequest, neteaseLoginRequest }
