import { isNeteaseLoggedIn, setCookiesFromApi } from "@/lib/netease/auth-cookie"
import { NETEASE_PATHS, neteaseLoginRequest } from "@/lib/netease/client"
import { md5Hex } from "@/lib/netease/native/md5"

type EmailLoginData = {
    code?: number
    message?: string
    msg?: string
    cookie?: string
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

    if (data.cookie) {
        setCookiesFromApi(data.cookie)
    }
    // 200 只代表账号密码通过；没拿到 MUSIC_U 不能当成功
    if (!isNeteaseLoggedIn()) {
        throw new Error("登录成功但未拿到 MUSIC_U，请重试或改用「Cookie」方式登录")
    }
}

export { loginWithEmail }