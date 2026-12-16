// 登录成功收尾。
// 行为对齐老版本：收到 803（手机端已确认）或凭证已落库就当作登录成功——
// 先给提示、先关弹窗，资料接口只负责刷新昵称/同步会话，失败不能倒扣成功。

type LoginProfile = { nickname?: string } | null

type CompleteLoginDeps = {
    /** 拉一次账号资料；允许抛错，不能挡住登录成功 */
    refresh: () => Promise<LoginProfile>
    /** 凭证是否已经落到本地（用于兜底诊断与返回） */
    isLoggedIn: () => boolean
    notify: (description?: string) => void
    close: () => void
}

async function completeNeteaseLogin(
    deps: CompleteLoginDeps,
): Promise<{ loggedIn: boolean }> {
    const loggedInBefore = deps.isLoggedIn()

    // 先给反馈、先关窗：凭证已落库后，后续资料接口失败不影响「已登录」
    deps.notify()
    deps.close()

    try {
        await deps.refresh()
    } catch {
        // 资料接口失败不影响已保存的登录态；会话刷新内部会自动重试
    }

    const loggedIn = loggedInBefore || deps.isLoggedIn()
    if (!loggedIn) {
        console.warn("[auth] 登录已确认，但没有拿到 MUSIC_U")
    }
    return { loggedIn }
}

export { completeNeteaseLogin }
export type { CompleteLoginDeps }
