import { useCallback, useEffect, useRef, useState } from "react"

import { createQrSession, pollQrLogin } from "@/lib/netease/auth"

const QR_POLL_MS = 2_000

type QrUiState =
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "waiting"; qrimg: string; hint: string }
    | { kind: "error"; message: string }

function useQrLogin(onSuccess: () => void | Promise<void>) {
    const [qrState, setQrState] = useState<QrUiState>({ kind: "idle" })
    // 会话代号：每次开始/停止都自增，在途的请求与定时器凭代号作废。
    // 只靠清 timer 不够——已经在 await 里的 tick 回来后仍会再排一个定时器，
    // 出现两条轮询链并行；登录成功后另一条链拿到 800 就会重新生成二维码。
    const sessionRef = useRef(0)
    const timerRef = useRef<number | null>(null)
    const startRef = useRef<() => Promise<void>>(async () => {})
    const onSuccessRef = useRef(onSuccess)
    // 登录成功（803）到弹窗关闭之间 kind 被重置为 idle，会再次触发 startQrLogin
    // 重新轮询；用标志阻断，否则弹窗关闭后后台仍在请求 login/qr/check
    const succeededRef = useRef(false)
    onSuccessRef.current = onSuccess

    const stopPolling = useCallback(() => {
        sessionRef.current += 1
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current)
            timerRef.current = null
        }
    }, [])

    const startQrLogin = useCallback(async () => {
        if (succeededRef.current) {
            return
        }
        stopPolling()
        const session = sessionRef.current
        setQrState({ kind: "loading" })
        try {
            const created = await createQrSession()
            // 生成期间被重置或重新开始：这次结果直接丢弃
            if (session !== sessionRef.current) {
                return
            }
            setQrState({
                kind: "waiting",
                qrimg: created.qrimg,
                hint: "请使用网易云 App 扫码",
            })

            const tick = async () => {
                if (session !== sessionRef.current) {
                    return
                }
                try {
                    const code = await pollQrLogin(created.key)
                    if (session !== sessionRef.current) {
                        return
                    }
                    if (code === 803) {
                        succeededRef.current = true
                        stopPolling()
                        setQrState({ kind: "idle" })
                        try {
                            await onSuccessRef.current()
                        } catch (error) {
                            // 已确认但落库失败（没拿到 MUSIC_U）：放开守卫，
                            // 让「刷新二维码」还能用，否则按钮彻底点不动
                            succeededRef.current = false
                            setQrState({
                                kind: "error",
                                message:
                                    error instanceof Error &&
                                    error.message.trim()
                                        ? error.message
                                        : "登录已确认，但没有拿到登录凭证",
                            })
                        }
                        return
                    }
                    if (code === 800) {
                        void startRef.current()
                        return
                    }
                    if (code === 802) {
                        setQrState((prev) =>
                            prev.kind === "waiting"
                                ? { ...prev, hint: "已扫码，请在手机上确认" }
                                : prev,
                        )
                    }
                    if (session !== sessionRef.current) {
                        return
                    }
                    timerRef.current = window.setTimeout(() => {
                        void tick()
                    }, QR_POLL_MS)
                } catch (error) {
                    if (session !== sessionRef.current) {
                        return
                    }
                    stopPolling()
                    // 803 但没拿到凭证时 pollQrLogin 会抛明确原因，原样展示
                    setQrState({
                        kind: "error",
                        message:
                            error instanceof Error && error.message.trim()
                                ? error.message
                                : "登录检查失败，请重试",
                    })
                }
            }

            timerRef.current = window.setTimeout(() => {
                void tick()
            }, QR_POLL_MS)
        } catch {
            if (session === sessionRef.current) {
                setQrState({
                    kind: "error",
                    message: "无法生成二维码，请确认 API 可用",
                })
            }
        }
    }, [stopPolling])

    startRef.current = startQrLogin

    useEffect(() => () => stopPolling(), [stopPolling])

    const reset = useCallback(() => {
        succeededRef.current = false
        stopPolling()
        setQrState({ kind: "idle" })
    }, [stopPolling])

    return { qrState, startQrLogin, stopPolling, reset }
}

export { useQrLogin }
export type { QrUiState }
