import { useEffect, useMemo, useRef, useState } from "react"

import { createQrSession, pollQrLogin } from "@/lib/netease/auth"
import { isNeteaseLoggedIn } from "@/lib/netease/auth-cookie"
import { loginLog } from "@/lib/netease/login-log"
import { markLoginSucceeded } from "@/lib/netease/session-guard"
import {
    createQrLoginController,
    type QrUiState,
} from "@/lib/netease/qr-login-machine"

/**
 * 二维码登录的 React 外壳。
 * 所有状态迁移都在 qr-login-machine 里完成，这里只做两件事：
 * 把控制器状态映射成 React state、在卸载时停掉轮询。
 * 渲染次数、effect 次数都不再影响会话数量。
 */
function useQrLogin(onSuccess: () => void | Promise<void>) {
    const [qrState, setQrState] = useState<QrUiState>({ kind: "idle" })
    const onSuccessRef = useRef(onSuccess)
    onSuccessRef.current = onSuccess

    const controller = useMemo(
        () =>
            createQrLoginController({
                createSession: createQrSession,
                poll: pollQrLogin,
                onSuccess: () => {
                    // 成功后的静默期：挡住晚到的「未登录」信号自动弹窗重扫码
                    markLoginSucceeded()
                    return onSuccessRef.current()
                },
                onState: setQrState,
                isLoggedIn: isNeteaseLoggedIn,
                onTrace: loginLog,
            }),
        [],
    )

    useEffect(() => () => controller.stop(), [controller])

    return {
        qrState,
        startQrLogin: controller.start,
        refreshQrLogin: controller.refresh,
        stopPolling: controller.stop,
        reset: controller.reset,
    }
}

export { useQrLogin }
export type { QrUiState }
