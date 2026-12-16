import {
    checkQrLogin,
    completeQrLogin,
    createQrSession,
} from "@/lib/netease/auth"
import {
    isNeteaseLoggedIn,
    migrateNeteaseIdentityForQr,
    pickLoginCookie,
    rotateNeteaseDeviceIdentity,
} from "@/lib/netease/auth-cookie"

const QR_POLL_MS = 2_000
// 登录成功后短时间内不自动开新码：覆盖弹窗重挂载、失效事件重开等自动触发
const SUCCESS_COOLDOWN_MS = 10_000

type QrPhase = "idle" | "loading" | "waiting" | "finishing" | "success" | "error"

type QrSnapshot = {
    kind: QrPhase
    qrimg: string
    hint: string
    message: string
}

let snapshot: QrSnapshot = { kind: "idle", qrimg: "", hint: "", message: "" }
const listeners = new Set<() => void>()
const activeDialogs = new Set<() => void | Promise<void>>()

let attempt = 0
let timer: number | null = null
let succeeded = false
let lastSuccessAt = 0
// 每次打开弹窗最多自动轮换一次设备指纹，避免上游持续异常时无限刷新
let identityRotated = false

function emit(): void {
    for (const listener of listeners) {
        listener()
    }
}

function commit(next: Partial<QrSnapshot>): void {
    snapshot = { ...snapshot, ...next }
    emit()
}

function clearTimer(): void {
    if (timer !== null) {
        window.clearTimeout(timer)
        timer = null
    }
}

function subscribeQrLogin(listener: () => void): () => void {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

function getQrSnapshot(): QrSnapshot {
    return snapshot
}

function resetQrLogin(): void {
    attempt += 1
    clearTimer()
    succeeded = false
    lastSuccessAt = 0
    identityRotated = false
    commit({ kind: "idle", qrimg: "", hint: "", message: "" })
}

function activateQrLogin(onSuccess: () => void | Promise<void>): () => void {
    const firstDialog = activeDialogs.size === 0
    activeDialogs.add(onSuccess)
    if (firstDialog) {
        identityRotated = false
        // 老版本遗留的失效设备指纹会导致扫码确认后返回 800，升级后首次扫码前清理一次
        if (migrateNeteaseIdentityForQr()) {
            console.warn("[login] 检测到旧设备指纹，已轮换 deviceId 并清理残留 cookie")
        }
        // 用户主动打开登录弹窗（包括已登录时点“添加账号”）必须重新建码，
        // 不能被上一次的 success 快照或已登录状态拦住；仅沿用 StrictMode
        // 双挂载时已经在途的 loading/waiting 会话，避免重复建码。
        if (
            snapshot.kind !== "loading" &&
            snapshot.kind !== "waiting" &&
            snapshot.kind !== "finishing"
        ) {
            succeeded = false
            commit({ kind: "idle", qrimg: "", hint: "", message: "" })
            void startQrLogin(false, "", true)
            return () => {
                activeDialogs.delete(onSuccess)
                queueMicrotask(() => {
                    if (activeDialogs.size === 0) {
                        attempt += 1
                        clearTimer()
                        if (snapshot.kind !== "success") {
                            commit({ kind: "idle", qrimg: "", hint: "", message: "" })
                        }
                    }
                })
            }
        }
    }
    void startQrLogin()
    return () => {
        activeDialogs.delete(onSuccess)
        // 同一次渲染中替换弹窗时，新的扫码页可以继续使用当前二维码。
        queueMicrotask(() => {
            if (activeDialogs.size === 0) {
                attempt += 1
                clearTimer()
                // 成功后保留 success 终态，避免弹窗关闭瞬间闪回 idle 并触发新码；
                // 其他状态在弹窗关闭后复位，下次打开可重新建码
                if (snapshot.kind !== "success") {
                    commit({ kind: "idle", qrimg: "", hint: "", message: "" })
                }
            }
        })
    }
}

async function startQrLogin(
    force = false,
    notice = "",
    allowLoggedIn = false,
): Promise<void> {
    if (!force) {
        if (succeeded) {
            // 已登录或被成功静默期保护时，任何自动启动一律忽略；
            // 用户主动打开添加账号弹窗时（allowLoggedIn）不受此限制
            if (isNeteaseLoggedIn() && !allowLoggedIn) {
                return
            }
            if (!allowLoggedIn && Date.now() - lastSuccessAt < SUCCESS_COOLDOWN_MS) {
                return
            }
            succeeded = false
        }
        if (isNeteaseLoggedIn() && !allowLoggedIn) {
            // 自动触发时本地已有登录凭证，不要再生成二维码
            return
        }
        // 已有在途/等待/成功态时，非强制启动一律忽略：
        // 结构性禁止在途会话被新码覆盖
        if (
            snapshot.kind === "loading" ||
            snapshot.kind === "waiting" ||
            snapshot.kind === "finishing" ||
            snapshot.kind === "success"
        ) {
            return
        }
    } else {
        succeeded = false
    }

    const token = ++attempt
    const isCurrent = () => token === attempt
    clearTimer()
    commit({ kind: "loading", qrimg: "", hint: "", message: notice })

    try {
        const session = await createQrSession()
        if (!isCurrent()) {
            return
        }
        commit({
            kind: "waiting",
            qrimg: session.qrimg,
            hint: "请使用网易云 App 扫码",
            message: "",
        })

        const tick = async () => {
            timer = null
            if (!isCurrent()) {
                return
            }
            try {
                const result = await checkQrLogin(session.key)
                if (!isCurrent()) {
                    return
                }
                const code = result.code ?? 0
                const loginCookie = pickLoginCookie(result)
                // 只要响应里已经带回 MUSIC_U 就按成功处理：
                // 手机端确认后网关重试可能把 803 吞成 800，但会话 cookie 已下发
                const loginSucceeded = code === 803 || Boolean(loginCookie)
                if (loginSucceeded) {
                    commit({
                        kind: "finishing",
                        qrimg: "",
                        hint: "正在确认登录…",
                        message: "",
                    })
                    try {
                        completeQrLogin(result)
                    } catch (error) {
                        if (!isCurrent()) {
                            return
                        }
                        succeeded = false
                        clearTimer()
                        commit({
                            kind: "error",
                            qrimg: "",
                            hint: "",
                            message:
                                error instanceof Error && error.message
                                    ? error.message
                                    : "登录确认失败，请重试",
                        })
                        return
                    }
                    // 先进入终态并作废所有在途流程，再触发成功回调
                    succeeded = true
                    lastSuccessAt = Date.now()
                    attempt += 1
                    clearTimer()
                    commit({
                        kind: "success",
                        qrimg: "",
                        hint: "登录成功",
                        message: "",
                    })
                    try {
                        for (const callback of [...activeDialogs]) {
                            await callback()
                        }
                    } catch {
                        // 凭证已落库时资料接口异常不影响登录成功，不把成功态打回错误
                        if (!isNeteaseLoggedIn()) {
                            succeeded = false
                            commit({
                                kind: "error",
                                qrimg: "",
                                hint: "",
                                message: "登录状态保存失败，请重试",
                            })
                        }
                    }
                    return
                }
                if (code === 800) {
                    succeeded = false
                    clearTimer()
                    if (!identityRotated) {
                        identityRotated = true
                        const nextDevice = rotateNeteaseDeviceIdentity()
                        console.warn(
                            "[login] 轮询返回 800，疑似本地设备指纹被风控标记，已自动轮换并刷新二维码",
                            { deviceId: nextDevice.slice(0, 8) },
                        )
                        void startQrLogin(
                            true,
                            "旧设备会话已失效，已自动刷新二维码，请重新扫码",
                        )
                        return
                    }
                    commit({
                        kind: "error",
                        qrimg: "",
                        hint: "",
                        message: "二维码已过期，请点击刷新二维码",
                    })
                    return
                }
                if (code === 802) {
                    commit({ hint: "已扫码，请在手机上确认" })
                }
                if (isCurrent()) {
                    timer = window.setTimeout(() => void tick(), QR_POLL_MS)
                }
            } catch (error) {
                if (!isCurrent()) {
                    return
                }
                clearTimer()
                commit({
                    kind: "error",
                    qrimg: "",
                    hint: "",
                    message:
                        error instanceof Error && error.message
                            ? error.message
                            : "登录检查失败，请重试",
                })
            }
        }

        if (isCurrent()) {
            timer = window.setTimeout(() => void tick(), QR_POLL_MS)
        }
    } catch {
        if (isCurrent()) {
            commit({
                kind: "error",
                message: "无法生成二维码，请确认 API 可用",
            })
        }
    }
}

export {
    activateQrLogin,
    getQrSnapshot,
    resetQrLogin,
    startQrLogin,
    subscribeQrLogin,
}
export type { QrPhase, QrSnapshot }
