import {
    cookieNamesFromPayload,
    extractMusicUFromPayload,
    isNeteaseLoggedIn,
    saveCookiesFromPayload,
    saveNeteaseLogin,
} from "@/lib/netease/auth-cookie"
import { NETEASE_PATHS, neteaseLoginRequest } from "@/lib/netease/client"
import { qrTextToDataUrl } from "@/lib/qr-data-url"

type QrKeyData = {
    code?: number
    cookie?: string
    data?: { unikey?: string; cookie?: string }
}

type QrCreateData = {
    code?: number
    data?: {
        qrurl?: string
        qrimg?: string
        cookie?: string
    }
    cookie?: string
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

function logLoginResponse(label: string, payload: unknown): void {
    const data =
        payload && typeof payload === "object"
            ? (payload as Record<string, unknown>)
            : {}
    console.log(`[login] ${label}`, {
        code: typeof data.code === "number" ? data.code : undefined,
        cookieNames: cookieNamesFromPayload(payload),
    })
}

let lastLoggedQrCode: number | null = null

async function fetchQrKey(): Promise<string> {
    const data = await neteaseLoginRequest<QrKeyData>({
        path: NETEASE_PATHS.loginQrKey,
        params: { timestamp: Date.now() },
    })
    logLoginResponse("qr/key", data)
    // qr/key 可能下发长期会话/设备 cookie（NMTID 等），全部落库供后续请求透传
    saveCookiesFromPayload(data)
    const key = data.data?.unikey
    if (!key) {
        throw new Error("无法获取登录二维码")
    }
    console.log("[login] qr/key ready", { key: key.slice(0, 8) })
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
    saveCookiesFromPayload(data)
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
    // 每次轮询都可能下发/刷新会话 cookie（NMTID 等）；持久化后由后续
    // qr/check 继续透传，否则 802 确认后下一次轮询会掉到 800 过期
    saveCookiesFromPayload(data)
    // 801 每 2 秒一次，只在状态变化时打，避免刷屏
    if (lastLoggedQrCode !== (data.code ?? 0)) {
        lastLoggedQrCode = data.code ?? 0
        console.log("[login] qr/check", {
            key: key.slice(0, 8),
            code: data.code,
            message: data.message,
            cookieNames: cookieNamesFromPayload(data),
        })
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
                hasMusicU: Boolean(extractMusicUFromPayload(data)),
                cookieNames: cookieNamesFromPayload(data),
                message: data.message,
            }),
            ttlMs: 86_400_000,
        })
    } catch {
        // 宿主不可用时无处落盘
    }
}

function completeQrLogin(data: QrCheckData): void {
    void reportLoginDiag(data)
    // 整串落库（含 __csrf 等）并兜底写入 MUSIC_U；只有真拿到 MUSIC_U 才算成功
    if (!saveNeteaseLogin(data) && !isNeteaseLoggedIn()) {
        const names = cookieNamesFromPayload(data)
        throw new Error(
            names.length > 0
                ? `扫码已确认，但接口只回了 ${names.join("、")}，没有 MUSIC_U。请重试，或改用「Cookie」方式登录`
                : "扫码已确认，但接口没有返回任何 cookie。请重试，或改用「Cookie」方式登录",
        )
    }
}

export { checkQrLogin, completeQrLogin, createQrSession, fetchQrKey }
export type { QrSession }
