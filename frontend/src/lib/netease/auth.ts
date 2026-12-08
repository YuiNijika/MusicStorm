import {
    cookieNamesFromPayload,
    extractMusicUFromPayload,
    isNeteaseLoggedIn,
    markLoginSuccess,
    setCookiesFromApi,
} from "@/lib/netease/auth-cookie"
import { NETEASE_PATHS, neteaseLoginRequest } from "@/lib/netease/client"
import { qrTextToDataUrl } from "@/lib/qr-data-url"

type QrKeyData = {
    code?: number
    data?: { unikey?: string }
}

type QrCreateData = {
    code?: number
    data?: {
        qrurl?: string
        qrimg?: string
    }
}

/** 800 过期 · 801 待扫 · 802 已扫待确认 · 803 成功 */
type QrCheckData = {
    code?: number
    message?: string
    cookie?: string
    data?: { cookie?: string }
}

type QrSession = {
    key: string
    qrimg: string
    qrurl: string
}

/**
 * 登录接口响应日志。
 * 完整结构打出来方便排查，但把 MUSIC_U 值截断——够判断「有没有」，
 * 又不会把可用凭证整串写进日志。
 */
function maskLoginSecrets(payload: unknown): string {
    let text: string
    try {
        text = JSON.stringify(payload)
    } catch {
        return String(payload)
    }
    return text.replace(
        /MUSIC_U=([^;,"\\s]{0,8})[^;,"\\s]*/g,
        (_match, head: string) => `MUSIC_U=${head}…`,
    )
}

function logLoginResponse(label: string, payload: unknown): void {
    console.log(`[login] ${label} →`, maskLoginSecrets(payload))
}

let lastLoggedQrCode: number | null = null

async function fetchQrKey(): Promise<string> {
    const data = await neteaseLoginRequest<QrKeyData>({
        path: NETEASE_PATHS.loginQrKey,
        params: { timestamp: Date.now() },
    })
    logLoginResponse("qr/key", data)
    const key = data.data?.unikey
    if (!key) {
        throw new Error("无法获取登录二维码")
    }
    return key
}

// 内置 create 只给 qrurl；对接源可能直接给 qrimg base64
function resolveQrImage(qrimg: string, qrurl: string): string {
    const img = qrimg.trim()
    if (img) {
        return img
    }
    const url = qrurl.trim()
    if (!url) {
        return ""
    }
    return qrTextToDataUrl(url)
}

async function createQrSession(): Promise<QrSession> {
    const key = await fetchQrKey()
    const data = await neteaseLoginRequest<QrCreateData>({
        path: NETEASE_PATHS.loginQrCreate,
        params: {
            key,
            qrimg: true,
            timestamp: Date.now(),
        },
    })
    logLoginResponse("qr/create", data)
    const qrurl = data.data?.qrurl ?? ""
    const qrimg = resolveQrImage(data.data?.qrimg ?? "", qrurl)
    if (!qrimg) {
        throw new Error("无法生成登录二维码")
    }
    return { key, qrimg, qrurl }
}

async function checkQrLogin(key: string): Promise<QrCheckData> {
    const data = await neteaseLoginRequest<QrCheckData>({
        path: NETEASE_PATHS.loginQrCheck,
        params: {
            key,
            timestamp: Date.now(),
        },
    })
    // 801 每 2 秒一次，只在状态变化时打，避免刷屏
    if (lastLoggedQrCode !== (data.code ?? 0)) {
        lastLoggedQrCode = data.code ?? 0
        logLoginResponse("qr/check", data)
    }
    return data
}

// 803 时写入 cookie；第三方源 cookie 可能包在 data 里，两层都取
/**
 * 803 取证：把响应结构写进 api_cache，打包版没有控制台时可以直接从
 * musicstorm.db 读出来，判断到底是「没回 cookie」还是「cookie 里没有 MUSIC_U」。
 * 只记录字段名与长度，不落凭证值。
 */
async function reportLoginDiag(data: QrCheckData): Promise<void> {
    try {
        const { invoke } = await import("@tauri-apps/api/core")
        const cookie = data.cookie ?? data.data?.cookie ?? ""
        await invoke("api_cache_set", {
            key: "__login_diag__",
            body: JSON.stringify({
                at: new Date().toISOString(),
                keys: Object.keys(data as Record<string, unknown>),
                dataKeys: data.data ? Object.keys(data.data) : [],
                hasCookieField: Boolean(data.cookie ?? data.data?.cookie),
                cookieLength: cookie.length,
                hasMusicU: /MUSIC_U=/.test(cookie),
                cookieNames: cookie
                    .split(/;;|;/)
                    .map((part) => part.split("=")[0]?.trim())
                    .filter(Boolean),
                message: data.message,
            }),
            ttlMs: 86_400_000,
        })
    } catch {
        // 宿主不可用时无处落盘
    }
}

/** 轮询扫码状态并在 803 时落凭证；返回 800/801/802/803，803 必然已写入 MUSIC_U。 */
async function pollQrLogin(key: string): Promise<number> {
    const data = await checkQrLogin(key)
    const code = data.code ?? 0
    if (code !== 803) {
        return code
    }

    void reportLoginDiag(data)
    const cookie = data.cookie ?? data.data?.cookie
    if (cookie) {
        setCookiesFromApi(cookie)
    }
    // 上游把 MUSIC_U 放在哪一层不统一：常见字段没命中时再全量扫一遍
    if (!isNeteaseLoggedIn()) {
        const fallback = extractMusicUFromPayload(data)
        if (fallback) {
            setCookiesFromApi(fallback)
        }
    }
    // 803 只代表手机端确认授权。没拿到 MUSIC_U 就不能当成功，否则会
    // 「弹了登录成功、实际仍未登录」
    if (!isNeteaseLoggedIn()) {
        const names = cookieNamesFromPayload(data)
        throw new Error(
            names.length > 0
                ? `扫码已确认，但接口只回了 ${names.join("、")}，没有 MUSIC_U。请重试，或改用「Cookie」方式登录`
                : "扫码已确认，但接口没有返回任何 cookie。请重试，或改用「Cookie」方式登录",
        )
    }
    // 登录成功后进入静默期：即便 MUSIC_U 与旧值相同也要打点，
    // 否则登录前发出的游客请求晚到 301 会把新会话判失效并重开登录弹窗
    markLoginSuccess()
    return code
}

export { pollQrLogin, checkQrLogin, createQrSession, fetchQrKey }
export type { QrSession }