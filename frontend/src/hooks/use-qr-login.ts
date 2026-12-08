import { useEffect, useSyncExternalStore } from "react"

import {
    getQrSnapshot,
    resetQrLogin,
    setQrOnSuccess,
    startQrLogin,
    subscribeQrLogin,
} from "@/lib/netease/qr-login"

/**
 * 二维码登录状态的 React 绑定层。
 * 真正的状态机在 `qr-login` 模块单例里，组件卸载/重挂载不会重置二维码，
 * 也就不会在登录成功后再生成一张新码。
 */
function useQrLogin(onSuccess: () => void | Promise<void>) {
    const qrState = useSyncExternalStore(
        subscribeQrLogin,
        getQrSnapshot,
        getQrSnapshot,
    )

    useEffect(() => {
        setQrOnSuccess(onSuccess)
    }, [onSuccess])

    return {
        qrState,
        startQrLogin,
        reset: resetQrLogin,
        stopPolling: resetQrLogin,
    }
}

export { useQrLogin }
export type { QrSnapshot as QrUiState } from "@/lib/netease/qr-login"