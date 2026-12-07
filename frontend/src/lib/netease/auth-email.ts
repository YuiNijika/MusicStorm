import {
    cookieNamesFromPayload,
    extractMusicUFromPayload,
    isNeteaseLoggedIn,
    setCookiesFromApi,
} from "@/lib/netease/auth-cookie"
import { NETEASE_PATHS, neteaseLoginRequest } from "@/lib/netease/client"
import { md5Hex } from "@/lib/netease/native/md5"

type EmailLoginData = {
    code?: number
    message?: string
    msg?: string
    cookie?: string
    data?: { cookie?: string }
}

// 邮箱登录：密码本地 md5 后再传，避免明文进 URL query
async function loginWithEmail(input: {
    email: string
    password: string
}): Promise<void> {
    const data = await neteaseLoginRequest<EmailLoginData>({
        path: NETEASE_PATHS.loginEmail,
        params: {
            email: input.email.trim(),
            md5_password: md5Hex(input.password),
            timestamp: Date.now(),
        },
    })

    const code = data.code ?? 0
    if (code !== 200) {
        throw new Error(data.message ?? data.msg ?? "登录失败")
    }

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

export { loginWithEmail }
