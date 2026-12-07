// 二维码登录状态机。
// 只做一件事：把「开始 / 轮询 / 过期重开 / 成功 / 停止」收敛成一个显式状态，
// 并且保证任何时刻只有一条轮询链存在。React 只负责把状态渲染出来，
// 不允许由 UI 的渲染时机反过来触发新的会话（那正是二维码被反复刷新的根源）。

export type QrUiState =
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "waiting"; qrimg: string; hint: string; code?: number }
    | { kind: "error"; message: string }

export type QrLoginSession = {
    key: string
    qrimg: string
}

export type QrLoginControllerOptions = {
    createSession: () => Promise<QrLoginSession>
    poll: (key: string) => Promise<number>
    onSuccess: () => void | Promise<void>
    onState: (state: QrUiState) => void
    /** 凭证是否已落库；800（二维码过期）时用来兜底丢失的 803 */
    isLoggedIn?: () => boolean
    /** 链路日志；由调用方注入，状态机本身不依赖任何模块 */
    onTrace?: (step: string, detail?: unknown) => void
    /** 时间源，测试可注入 */
    now?: () => number
    /** 轮询间隔，默认 2s */
    intervalMs?: number
    setTimeoutFn?: (handler: () => void, ms: number) => number
    clearTimeoutFn?: (id: number) => void
}

export type QrLoginController = {
    /** 打开扫码面板时调用；运行中或已完成时是空操作 */
    start: () => void
    /** 用户点「刷新二维码」；已完成（已登录）时不做事 */
    refresh: () => void
    /** 关掉面板/卸载：让所有在途请求作废 */
    stop: () => void
    /** 重置为初始状态，允许下一次 start 重新开始 */
    reset: () => void
    getState: () => QrUiState
}

type Phase = "idle" | "running" | "done" | "error"

const DEFAULT_INTERVAL_MS = 2_000
// 自动重开二维码的最小间隔与次数上限：
// 无节制地建码会让网易云风控把账号判成异常客户端（实测会被封）
const MIN_REGEN_INTERVAL_MS = 15_000
const MAX_AUTO_REGEN = 3

function createQrLoginController(
    options: QrLoginControllerOptions,
): QrLoginController {
    const intervalMs = options.intervalMs ?? DEFAULT_INTERVAL_MS
    const trace = options.onTrace ?? (() => {})
    const now = options.now ?? (() => Date.now())
    let lastCreateAt = 0
    let autoRegenCount = 0
    const scheduleTimer =
        options.setTimeoutFn ??
        ((handler: () => void, ms: number) =>
            globalThis.setTimeout(handler, ms) as unknown as number)
    const cancelTimer =
        options.clearTimeoutFn ??
        ((id: number) => globalThis.clearTimeout(id))

    let phase: Phase = "idle"
    let generation = 0
    let timer: number | null = null
    let state: QrUiState = { kind: "idle" }

    function emit(next: QrUiState): void {
        state = next
        trace("state", {
            kind: next.kind,
            ...(next.kind === "waiting" ? { code: next.code } : {}),
            ...(next.kind === "error" ? { message: next.message } : {}),
        })
        options.onState(next)
    }

    function clearPendingTimer(): void {
        if (timer !== null) {
            cancelTimer(timer)
            timer = null
        }
    }

    /** 作废所有在途请求与定时器 */
    function invalidate(): void {
        generation += 1
        clearPendingTimer()
    }

    function schedule(gen: number, key: string): void {
        if (gen !== generation) {
            return
        }
        clearPendingTimer()
        timer = scheduleTimer(() => {
            void tick(gen, key)
        }, intervalMs)
    }

    async function tick(gen: number, key: string): Promise<void> {
        if (gen !== generation) {
            trace("tick 丢弃", { reason: "会话已作废", gen, current: generation })
            return
        }
        let code: number
        try {
            code = await options.poll(key)
            trace("poll 返回", { code, gen })
        } catch (error) {
            if (gen !== generation) {
                return
            }
            invalidate()
            phase = "error"
            trace("poll 抛错", {
                message: error instanceof Error ? error.message : String(error),
            })
            emit({
                kind: "error",
                message:
                    error instanceof Error && error.message.trim()
                        ? error.message
                        : "登录检查失败，请重试",
            })
            return
        }
        // 请求回来时若会话已作废，结果直接丢弃：
        // 这是「登录成功后二维码还在刷新」的根因——旧链拿着过期 key 拿到 800 又开一张新码
        if (gen !== generation) {
            return
        }

        if (code === 803) {
            trace("收到 803", { action: "按成功收尾" })
            await finishSuccess()
            return
        }

        if (code === 800) {
            // 手机端确认后 803 有可能被丢掉（请求超时/重试），下一次检查就是 800。
            // 只要凭证已经落库，就按成功处理，绝不能再开一张码。
            const loggedIn = Boolean(options.isLoggedIn?.())
            trace("收到 800", { loggedIn, action: loggedIn ? "凭证已落库，按成功收尾" : "重开二维码" })
            if (loggedIn) {
                await finishSuccess()
                return
            }
            // 真过期：节流后才开新的。短时间内反复建码会被风控盯上
            const sinceCreate = now() - lastCreateAt
            if (autoRegenCount >= MAX_AUTO_REGEN) {
                invalidate()
                phase = "error"
                emit({
                    kind: "error",
                    message: "二维码多次过期，请手动点击刷新",
                })
                return
            }
            if (sinceCreate < MIN_REGEN_INTERVAL_MS) {
                invalidate()
                phase = "error"
                emit({
                    kind: "error",
                    message: "二维码已过期，请稍候手动刷新",
                })
                return
            }
            autoRegenCount += 1
            trace("自动重开", { count: autoRegenCount, sinceCreate })
            void begin()
            return
        }

        if (state.kind === "waiting") {
            // 把最近一次检查码留在状态里，界面能显示到底卡在哪一步
            emit({
                ...state,
                hint:
                    code === 802
                        ? "已扫码，请在手机上确认"
                        : state.hint,
                code,
            })
        }

        schedule(gen, key)
    }

    async function finishSuccess(): Promise<void> {
        trace("finishSuccess 开始")
        phase = "done"
        invalidate()
        emit({ kind: "idle" })
        try {
            await options.onSuccess()
            trace("finishSuccess 完成")
        } catch (error) {
            trace("onSuccess 抛错", {
                message: error instanceof Error ? error.message : String(error),
            })
            // 收尾出错也要放开状态，让用户还能点刷新
            phase = "idle"
            emit({
                kind: "error",
                message:
                    error instanceof Error && error.message.trim()
                        ? error.message
                        : "登录已确认，但没有拿到登录凭证",
            })
        }
    }

    async function begin(): Promise<void> {
        trace("begin 创建会话")
        lastCreateAt = now()
        invalidate()
        const gen = generation
        phase = "running"
        emit({ kind: "loading" })

        let session: QrLoginSession
        try {
            session = await options.createSession()
        } catch {
            if (gen !== generation) {
                return
            }
            invalidate()
            phase = "error"
            emit({
                kind: "error",
                message: "无法生成二维码，请确认 API 可用",
            })
            return
        }
        if (gen !== generation) {
            trace("会话创建结果被丢弃", { gen, current: generation })
            return
        }
        trace("会话就绪", { key: session.key.slice(0, 8) + "…" })

        emit({
            kind: "waiting",
            qrimg: session.qrimg,
            hint: "请使用网易云 App 扫码",
        })
        schedule(gen, session.key)
    }

    function start(): void {
        trace("start 调用", { phase })
        if (phase === "running" || phase === "done") {
            trace("start 被忽略", { phase })
            return
        }
        void begin()
    }

    function refresh(): void {
        if (phase === "done") {
            return
        }
        // 用户手动刷新视为新的开始，重置自动重开计数
        autoRegenCount = 0
        void begin()
    }

    function stop(): void {
        trace("stop 调用", { phase })
        invalidate()
        if (phase === "running") {
            phase = "idle"
        }
    }

    function reset(): void {
        trace("reset 调用", { phase })
        autoRegenCount = 0
        invalidate()
        phase = "idle"
        emit({ kind: "idle" })
    }

    return {
        start,
        refresh,
        stop,
        reset,
        getState: () => state,
    }
}

export { createQrLoginController }
