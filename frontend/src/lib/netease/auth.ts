import { setCookiesFromApi } from "@/lib/netease/auth-cookie"
import { NETEASE_PATHS, neteaseRequest } from "@/lib/netease/client"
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
    const data = await neteaseRequest<QrKeyData>({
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
    const data = await neteaseRequest<QrCreateData>({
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
    const data = await neteaseRequest<QrCheckData>({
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

async function pollQrLogin(key: string): Promise<number> {
    const data = await checkQrLogin(key)
    const code = data.code ?? 0
    const cookie = data.cookie ?? data.data?.cookie
    if (code === 803) {
        void reportLoginDiag(data)
    }
    if (code === 803 && cookie) {
        setCookiesFromApi(cookie)
    }
    return code
}

export { checkQrLogin, createQrSession, fetchQrKey, pollQrLogin }
export type { QrSession }