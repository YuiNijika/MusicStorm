// 二维码登录：模块级单例状态机。
// 组件卸载/重挂载不重置状态；803 成功后进入 success 终态，任何在途建码/轮询
// 结果都作废，不会再拉一张新码。

import { createQrSession, pollQrLogin } from "@/lib/netease/auth"

const QR_POLL_MS = 2_000
// 登录成功后短时间内不自动开新码：覆盖弹窗被失效事件重新拉起、组件重挂载
const SUCCESS_COOLDOWN_MS = 10_000

type QrPhase = "idle" | "loading" | "waiting" | "success" | "error"

type QrSnapshot = {
    kind: QrPhase
    qrimg: string
    hint: string
    message: string
}

let snapshot: QrSnapshot = { kind: "idle", qrimg: "", hint: "", message: "" }
const listeners = new Set<() => void>()

let attempt = 0
let timer: number | null = null
let currentKey: string | null = null
let onSuccess: (() => void | Promise<void>) | null = null
let succeeded = false
let lastSuccessAt = 0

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

function setQrOnSuccess(callback: () => void | Promise<void>): void {
    onSuccess = callback
}

function resetQrLogin(): void {
    attempt += 1
    clearTimer()
    currentKey = null
    succeeded = false
    commit({ kind: "idle", qrimg: "", hint: "", message: "" })
}

async function startQrLogin(force = false): Promise<void> {
    if (succeeded) {
        return
    }
    // 已有一张在用的码（生成中/等待中）时，非强制启动一律忽略：
    // 这是「扫码中途又冒出一张新码」的结构性防线
    if (!force && (snapshot.kind === "loading" || snapshot.kind === "waiting")) {
        return
    }
    // 刚登录成功后的自动重开一律忽略；手动「刷新二维码」传 force
    if (!force && Date.now() - lastSuccessAt < SUCCESS_COOLDOWN_MS) {
        return
    }

    const token = ++attempt
    clearTimer()
    currentKey = null
    commit({ kind: "loading", qrimg: "", hint: "", message: "" })

    try {
        const session = await createQrSession()
        // 建码期间可能已成功或已重开：丢弃过期结果
        if (token !== attempt || succeeded) {
            return
        }
        currentKey = session.key
        commit({
            kind: "waiting",
            qrimg: session.qrimg,
            hint: "请使用网易云 App 扫码",
            message: "",
        })

        const tick = async () => {
            if (token !== attempt || succeeded) {
                return
            }
            const key = currentKey
            if (!key) {
                return
            }
            try {
                const code = await pollQrLogin(key)
                // 轮询回来时这次会话可能已作废
                if (token !== attempt || succeeded) {
                    return
                }
                if (code === 803) {
                    succeeded = true
                    lastSuccessAt = Date.now()
                    // 作废所有在途请求与定时器
                    attempt += 1
                    clearTimer()
                    currentKey = null
                    commit({ kind: "success", qrimg: "", hint: "登录成功", message: "" })
                    try {
                        await onSuccess?.()
                    } catch (error) {
                        succeeded = false
                        commit({
                            kind: "error",
                            message:
                                error instanceof Error && error.message
                                    ? error.message
                                    : "登录后处理失败",
                        })
                    }
                    return
                }
                if (code === 800) {
                    void startQrLogin(true)
                    return
                }
                if (code === 802) {
                    commit({ hint: "已扫码，请在手机上确认" })
                }
                if (token === attempt) {
                    timer = window.setTimeout(() => {
                        void tick()
                    }, QR_POLL_MS)
                }
            } catch (error) {
                if (token !== attempt || succeeded) {
                    return
                }
                clearTimer()
                commit({
                    kind: "error",
                    message:
                        error instanceof Error && error.message
                            ? error.message
                            : "登录检查失败，请重试",
                })
            }
        }

        if (token === attempt) {
            timer = window.setTimeout(() => {
                void tick()
            }, QR_POLL_MS)
        }
    } catch {
        if (token === attempt && !succeeded) {
            commit({
                kind: "error",
                message: "无法生成二维码，请确认 API 可用",
            })
        }
    }
}

export {
    getQrSnapshot,
    resetQrLogin,
    setQrOnSuccess,
    startQrLogin,
    subscribeQrLogin,
}
export type { QrPhase, QrSnapshot }