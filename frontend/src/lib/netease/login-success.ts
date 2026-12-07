// 登录成功收尾。
// 行为对齐老版本：收到 803（手机端已确认）就当作登录成功——先给提示、先关弹窗，
// 资料接口只负责补昵称，失败不能倒扣成功，更不能抛错让调用方把状态打成 error。
// 之前这里 `await refresh()` 一抛错就整条链路失败，用户看到的是「扫完没反应、又刷一张码」。

import { loginLog } from "./login-log.ts"

type LoginProfile = { nickname?: string } | null

export type CompleteLoginDeps = {
    /** 拉一次账号资料；允许抛错 */
    refresh: () => Promise<LoginProfile>
    /** 凭证是否已经落到本地（只用于诊断日志） */
    isLoggedIn: () => boolean
    notify: (description?: string) => void
    close: () => void
}

async function completeNeteaseLogin(
    deps: CompleteLoginDeps,
): Promise<{ loggedIn: boolean }> {
    const loggedInBefore = deps.isLoggedIn()
    loginLog("收尾开始", { loggedIn: loggedInBefore })

    // 先给反馈、先关窗：803 已经代表授权成功，后面的事都不能挡住这一步
    deps.notify()
    deps.close()
    loginLog("已提示并关闭弹窗")

    try {
        // 只用来补昵称/刷新会话，失败无所谓
        await deps.refresh()
    } catch {
        // 资料接口挂了不影响「已登录」
    }

    const loggedIn = loggedInBefore || deps.isLoggedIn()
    if (!loggedIn) {
        // 只记录，不抛错：老版本也是这样，弹窗必须关掉
        console.warn("[auth] 扫码已确认，但没有拿到 MUSIC_U")
    }
    loginLog("收尾结束", { loggedIn, refreshDone: true })
    return { loggedIn }
}

export { completeNeteaseLogin }
