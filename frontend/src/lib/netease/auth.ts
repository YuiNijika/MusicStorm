import {
    cookieNamesFromPayload,
    isNeteaseLoggedIn,
    pickLoginCookie,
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

// 单飞：同一次打开里可能连触发两次 begin（effect 重跑 / 组件重挂），
// 两次都发 qr/key + qr/create 会在同一 cookie 下注册两枚 key，
// 登录端确认其中一枚后另一枚立刻失效，表现为「刚扫完就说二维码过期」。
let qrCreateInFlight: Promise<QrSession> | null = null

function createQrSession(): Promise<QrSession> {
    if (qrCreateInFlight) {
        loginLog("qr/create 复用进行中的请求")
        return qrCreateInFlight
    }
    qrCreateInFlight = createQrSessionOnce().finally(() => {
        qrCreateInFlight = null
    })
    return qrCreateInFlight
}

async function createQrSessionOnce(): Promise<QrSession> {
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
    loginLog("qr/check 发出", { key: key.slice(0, 8) + "…" })
    return neteaseLoginRequest<QrCheckData>({
        path: NETEASE_PATHS.loginQrCheck,
        params: {
            key,
            timestamp: Date.now(),
        },
    })
}

// 803 时写入 cookie；第三方源 cookie 可能包在 data 里，两层都取
let lastNmtid: string | null = null

/** 提取 NMTID 指纹，用来判断 check 是否还在同一个 163 会话上 */
function nmtidOf(cookie: string | null | undefined): string | null {
    const matched = /NMTID=([^;]+)/.exec(cookie ?? "")
    return matched?.[1] ?? null
}

async function pollQrLogin(key: string): Promise<number> {
    const data = await checkQrLogin(key)
    const code = data.code ?? 0
    const nmtid = nmtidOf(data.cookie ?? data.data?.cookie)
    loginLog("qr/check 返回", {
        key: key.slice(0, 8) + "…",
        code,
        message: data.message,
        nmtid: nmtid ? nmtid.slice(0, 10) : "none",
        // true 说明后端换了会话，二维码确认不可能落到我们这条链上
        会话漂移: lastNmtid != null && nmtid != null && nmtid !== lastNmtid,
    })
    lastNmtid = nmtid ?? lastNmtid
    // 任何 code 都可能把会话 cookie 带回来，先看有没有 MUSIC_U
    const loginCookie = pickLoginCookie(data)
    if (loginCookie) {
        setCookiesFromApi(loginCookie)
        if (isNeteaseLoggedIn()) {
            loginLog("check 带回 MUSIC_U，按登录成功处理", { code })
            return 803
        }
    }
    if (code !== 803) {
        return code
    }

    loginLog("qr/check 803", {
        names: cookieNamesFromPayload(data),
    })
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