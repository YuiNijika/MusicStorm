import { useEffect, useEffectEvent, useSyncExternalStore } from "react"

import {
    activateQrLogin,
    getQrSnapshot,
    startQrLogin,
    subscribeQrLogin,
} from "@/lib/netease/qr-login"

function useQrLogin(active: boolean, onSuccess: () => void | Promise<void>) {
    const finishLogin = useEffectEvent(onSuccess)
    const qrState = useSyncExternalStore(
        subscribeQrLogin,
        getQrSnapshot,
        getQrSnapshot,
    )

    useEffect(() => {
        if (active) {
            return activateQrLogin(() => finishLogin())
        }
    }, [active])

    return { qrState, startQrLogin }
}

export { useQrLogin }
export type { QrSnapshot as QrUiState } from "@/lib/netease/qr-login"
