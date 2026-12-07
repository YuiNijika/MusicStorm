// 登录成功收尾。抽成纯函数是为了能被自动化测试覆盖：
// 之前这里直接 `await refresh()`，资料接口一抛错就整条成功链路失败——
// 明明凭证已经写进 localStorage，却既不弹成功提示、也不关弹窗，
// 用户看到的就是「扫完没反应，二维码又刷了一张」。

type LoginProfile = { nickname?: string } | null

export type CompleteLoginDeps = {
    /** 拉一次账号资料；失败允许抛错 */
    refresh: () => Promise<LoginProfile>
    /** 凭证是否已经落到本地 */
    isLoggedIn: () => boolean
    notify: (description?: string) => void
    close: () => void
}

const MISSING_COOKIE_MESSAGE =
    "登录已确认，但没有拿到 MUSIC_U 登录凭证。请重试，或改用「Cookie」方式粘贴登录"

async function completeNeteaseLogin(deps: CompleteLoginDeps): Promise<void> {
    // 凭证已落库：立刻给反馈并关窗，资料接口只是锦上添花，失败不能倒扣成功
    if (deps.isLoggedIn()) {
        deps.notify()
        deps.close()
        try {
            await deps.refresh()
        } catch {
            // 昵称拿不到就算了
        }
        return
    }

    // 凭证还没落库：靠资料接口兜底（部分源要在 profile 之后才下发 cookie）
    let profile: LoginProfile = null
    try {
        profile = await deps.refresh()
    } catch {
        profile = null
    }
    if (!profile && !deps.isLoggedIn()) {
        throw new Error(MISSING_COOKIE_MESSAGE)
    }
    deps.notify(profile?.nickname)
    deps.close()
}

export { completeNeteaseLogin, MISSING_COOKIE_MESSAGE }
