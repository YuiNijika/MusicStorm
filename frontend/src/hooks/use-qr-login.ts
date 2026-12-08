import { useCallback, useEffect, useRef, useState } from "react"

import { createQrSession, pollQrLogin } from "@/lib/netease/auth"

const QR_POLL_MS = 2_000

type QrUiState =
    | { kind: "idle" }
    | { kind: "loading" }
    | { kind: "waiting"; qrimg: string; hint: string }
    | { kind: "error"; message: string }
    | { kind: "done" }

function useQrLogin(onSuccess: () => void | Promise<void>) {
    const [qrState, setQrState] = useState<QrUiState>({ kind: "idle" })
    const pollKeyRef = useRef<string | null>(null)
    const timerRef = useRef<number | null>(null)
    const startRef = useRef<() => Promise<void>>(async () => {})
    const onSuccessRef = useRef(onSuccess)
    // 登录成功后进入终态，禁止再开新码
    const succeededRef = useRef(false)
    // 每次启动/重置递增；在途的建码与轮询结果只有在代数匹配时才允许落地，
    // 否则会出现「803 成功后，之前那次慢请求回来又把二维码刷成新的」
    const epochRef = useRef(0)
    onSuccessRef.current = onSuccess

    const stopPolling = useCallback(() => {
        if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current)
            timerRef.current = null
        }
        pollKeyRef.current = null
    }, [])

    const startQrLogin = useCallback(async () => {
        if (succeededRef.current) {
            return
        }
        const epoch = ++epochRef.current
        stopPolling()
        setQrState({ kind: "loading" })
        try {
            const session = await createQrSession()
            // 建码期间可能已经登录成功或用户又点了刷新：丢弃这次结果
            if (epoch !== epochRef.current || succeededRef.current) {
                return
            }
            pollKeyRef.current = session.key
            setQrState({
                kind: "waiting",
                qrimg: session.qrimg,
                hint: "请使用网易云 App 扫码",
            })

            const tick = async () => {
                if (epoch !== epochRef.current || succeededRef.current) {
                    return
                }
                const key = pollKeyRef.current
                if (!key) {
                    return
                }
                try {
                    const code = await pollQrLogin(key)
                    // 请求回来时这次轮询可能已作废
                    if (epoch !== epochRef.current || succeededRef.current) {
                        return
                    }
                    if (code === 803) {
                        succeededRef.current = true
                        // 作废所有在途请求与定时器，之后任何结果都不再落地
                        epochRef.current += 1
                        stopPolling()
                        setQrState({ kind: "done" })
                        await onSuccessRef.current()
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
                    timerRef.current = window.setTimeout(() => {
                        void tick()
                    }, QR_POLL_MS)
                } catch (error) {
                    if (epoch !== epochRef.current || succeededRef.current) {
                        return
                    }
                    stopPolling()
                    setQrState({
                        kind: "error",
                        message:
                            error instanceof Error && error.message
                                ? error.message
                                : "登录检查失败，请重试",
                    })
                }
            }

            timerRef.current = window.setTimeout(() => {
                void tick()
            }, QR_POLL_MS)
        } catch {
            if (epoch === epochRef.current && !succeededRef.current) {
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
        epochRef.current += 1
        succeededRef.current = false
        stopPolling()
        setQrState({ kind: "idle" })
    }, [stopPolling])

    return { qrState, startQrLogin, stopPolling, reset }
}

export { useQrLogin }
export type { QrUiState }