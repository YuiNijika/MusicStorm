
import {
    cookieNamesFromPayload,
    extractMusicUFromPayload,
    isNeteaseLoggedIn,
    setCookiesFromApi,
} from "@/lib/netease/auth-cookie"
import { NETEASE_PATHS, neteaseLoginRequest } from "@/lib/netease/client"

type CaptchaSentData = {
    code?: number
    message?: string
}

type CellphoneLoginData = {
    code?: number
    message?: string
    msg?: string
    cookie?: string
    token?: string
    data?: { cookie?: string }
}

async function sendCaptcha(phone: string, ctcode = "86"): Promise<void> {
    const data = await neteaseLoginRequest<CaptchaSentData>({
        path: NETEASE_PATHS.captchaSent,
        params: {
            phone: phone.trim(),
            ctcode,
            timestamp: Date.now(),
        },
    })
    if (data.code !== undefined && data.code !== 200) {
        throw new Error(data.message ?? "验证码发送失败")
    }
}

async function loginWithCellphone(input: {
    phone: string
    captcha: string
    ctcode?: string
}): Promise<void> {
    const data = await neteaseLoginRequest<CellphoneLoginData>({
        path: NETEASE_PATHS.loginCellphone,
        params: {
            phone: input.phone.trim(),
            captcha: input.captcha.trim(),
            ctcode: input.ctcode ?? "86",
            timestamp: Date.now(),
        },
    })

    const code = data.code ?? 0
    if (code !== 200) {
        throw new Error(data.message ?? data.msg ?? "登录失败")
    }

    // 手机号登录同样只认 MUSIC_U：上游不回 cookie 时若继续返回，
    // 上层会提示「登录成功」但会话仍是游客
    const cookie = data.cookie ?? data.data?.cookie
    if (cookie) {
        setCookiesFromApi(cookie)
    }
    if (!isNeteaseLoggedIn()) {
        const fallback = extractMusicUFromPayload(data)
        if (fallback) {
            setCookiesFromApi(fallback)
        }
    }
    if (!isNeteaseLoggedIn()) {
        const names = cookieNamesFromPayload(data)
        throw new Error(
            names.length > 0
                ? `登录接口只回了 ${names.join("、")}，没有 MUSIC_U，请改用「Cookie」方式粘贴登录`
                : "登录接口没有返回 cookie，请检查当前 API 源或改用「Cookie」方式登录",
        )
    }
}

export { loginWithCellphone, sendCaptcha }