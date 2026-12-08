
import { isNeteaseLoggedIn, setCookiesFromApi } from "@/lib/netease/auth-cookie"
import { NETEASE_PATHS, neteaseLoginRequest } from "@/lib/netease/client"

/** 与 auth.ts 一致：打结构、截断 MUSIC_U */
function logPhoneResponse(label: string, payload: unknown): void {
    let text: string
    try {
        text = JSON.stringify(payload)
    } catch {
        text = String(payload)
        console.log(`[login] ${label} →`, text)
        return
    }
    console.log(
        `[login] ${label} →`,
        text.replace(/MUSIC_U=([^;,"\s]{0,8})[^;,"\s]*/g, (_m, head: string) => `MUSIC_U=${head}…`),
    )
}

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
    logPhoneResponse("captcha/sent", data)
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

    logPhoneResponse("login/cellphone", data)
    const code = data.code ?? 0
    if (code !== 200) {
        throw new Error(data.message ?? data.msg ?? "登录失败")
    }

    if (data.cookie) {
        setCookiesFromApi(data.cookie)
        // 落库后立刻回读，确认 MUSIC_U 真的进了 localStorage
        console.log("[login] cookie 落库结果", {
            names: data.cookie
                .split(/;;|;(?=\s*[\w-]+=)/)
                .map((part) => part.split("=")[0]?.trim())
                .filter(Boolean)
                .join(","),
            loggedIn: isNeteaseLoggedIn(),
            storedMusicULength:
                window.localStorage.getItem("cookie-MUSIC_U")?.length ?? 0,
        })
        if (!isNeteaseLoggedIn()) {
            throw new Error("登录成功但未拿到 MUSIC_U，请重试或改用「Cookie」方式登录")
        }
        return
    }

    // 部分实现把 cookie 放在其它字段；无 cookie 则依赖 credentials
    if (!data.token) {
        // 允许仅靠 set-cookie；前端仍以 MUSIC_U 为准
    }
}

export { loginWithCellphone, sendCaptcha }