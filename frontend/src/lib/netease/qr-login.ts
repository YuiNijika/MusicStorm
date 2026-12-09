import { checkQrLogin, completeQrLogin, createQrSession } from "@/lib/netease/auth"

const QR_POLL_MS = 2_000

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

function activateQrLogin(onSuccess: () => void | Promise<void>): () => void {
    activeDialogs.add(onSuccess)
    void startQrLogin()
    return () => {
        activeDialogs.delete(onSuccess)
        // 同一次渲染中替换弹窗时，新的扫码页可以继续使用当前二维码。
        queueMicrotask(() => {
            if (activeDialogs.size === 0) {
                attempt += 1
                clearTimer()
                commit({ kind: "idle", qrimg: "", hint: "", message: "" })
            }
        })
    }
}

async function startQrLogin(force = false): Promise<void> {
    if (
        activeDialogs.size === 0 ||
        snapshot.kind === "loading" ||
        snapshot.kind === "finishing" ||
        snapshot.kind === "success" ||
        (!force && snapshot.kind !== "idle")
    ) {
        return
    }

    const token = ++attempt
    const isCurrent = () => token === attempt && activeDialogs.size > 0
    clearTimer()
    commit({ kind: "loading", qrimg: "", hint: "", message: "" })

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
                const { code } = result
                if (code === 803) {
                    commit({
                        kind: "finishing",
                        qrimg: "",
                        hint: "正在确认登录…",
                    })
                    completeQrLogin(result)
                    await [...activeDialogs].at(-1)?.()
                    if (isCurrent()) {
                        commit({ kind: "success", hint: "登录成功" })
                    }
                    return
                }
                if (code === 800) {
                    throw new Error("二维码已过期，请刷新后重试")
                }
                if (code === 802) {
                    commit({ hint: "已扫码，请在手机上确认" })
                }
                timer = window.setTimeout(() => void tick(), QR_POLL_MS)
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

        timer = window.setTimeout(() => void tick(), QR_POLL_MS)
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
    startQrLogin,
    subscribeQrLogin,
}
export type { QrPhase, QrSnapshot }
