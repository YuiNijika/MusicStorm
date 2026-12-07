import {
    cookieNamesFromPayload,
    extractMusicUFromPayload,
    isNeteaseLoggedIn,
    setCookiesFromApi,
} from "@/lib/netease/auth-cookie"
import { NETEASE_PATHS, neteaseLoginRequest } from "@/lib/netease/client"
import { loginLog } from "@/lib/netease/login-log"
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

async function fetchQrKey(): Promise<string> {
    const data = await neteaseLoginRequest<QrKeyData>({
        path: NETEASE_PATHS.loginQrKey,
        params: { timestamp: Date.now() },
    })
    const key = data.data?.unikey
    loginLog("qr/key", { code: data.code, hasKey: Boolean(key) })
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
    const qrurl = data.data?.qrurl ?? ""
    const qrimg = resolveQrImage(data.data?.qrimg ?? "", qrurl)
    loginLog("qr/create", {
        code: data.code,
        key: key.slice(0, 8) + "…",
        hasQrurl: Boolean(qrurl),
        hasQrimg: Boolean(qrimg),
    })
    if (!qrimg) {
        throw new Error("无法生成登录二维码")
    }
    return { key, qrimg, qrurl }
}

async function checkQrLogin(key: string): Promise<QrCheckData> {
    return neteaseLoginRequest<QrCheckData>({
        path: NETEASE_PATHS.loginQrCheck,
        params: {
            key,
            timestamp: Date.now(),
        },
    })
}

// 803 时写入 cookie；第三方源 cookie 可能包在 data 里，两层都取
async function pollQrLogin(key: string): Promise<number> {
    const data = await checkQrLogin(key)
    const code = data.code ?? 0
    if (code !== 803) {
        return code
    }

    const cookie = data.cookie ?? data.data?.cookie
    loginLog("qr/check 803", {
        hasCookie: Boolean(cookie),
        cookieLength: cookie?.length ?? 0,
        names: cookieNamesFromPayload(data),
    })
    if (cookie) {
        setCookiesFromApi(cookie)
    }
    // 803 只代表手机端确认了授权。上游把 cookie 放在哪一层完全不统一，
    // 常见字段没命中时再全量扫一遍
    if (!isNeteaseLoggedIn()) {
        const fallback = extractMusicUFromPayload(data)
        if (fallback) {
            setCookiesFromApi(fallback)
        }
    }
    loginLog("qr/check 803 落库后", { loggedIn: isNeteaseLoggedIn() })
    // 803 就是「手机端已确认」：即使没解析到 MUSIC_U 也不能抛错。
    // 抛错会让状态机把成功当失败——弹窗既不提示成功也不关闭，
    // 用户看到的就是「扫完又刷了一张码」。老版本这里就是直接返回 code。
    if (!isNeteaseLoggedIn()) {
        console.warn(
            "[auth] 扫码已确认，但没有解析到 MUSIC_U",
            cookieNamesFromPayload(data),
        )
    }
    return code
}

export { checkQrLogin, createQrSession, fetchQrKey, pollQrLogin }
export type { QrSession }