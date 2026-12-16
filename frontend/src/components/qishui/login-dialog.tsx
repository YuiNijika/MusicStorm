import { Loader2, RefreshCw } from "lucide-react"
import QRCode from "qrcode"
import { useEffect, useState } from "react"

import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { notifySuccess } from "@/lib/notify"
import {
    qishuiAuthQrcode,
    qishuiAuthQrcodeStatus,
} from "@/lib/qishui/client"

type QishuiLoginDialogProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    onLoggedIn?: () => void | Promise<void>
}

function QishuiLoginDialog({
    open,
    onOpenChange,
    onLoggedIn,
}: QishuiLoginDialogProps) {
    const [loading, setLoading] = useState(false)
    const [message, setMessage] = useState("")
    const [qrImage, setQrImage] = useState("")
    const [revision, setRevision] = useState(0)

    useEffect(() => {
        if (!open) {
            setMessage("")
            setQrImage("")
            setLoading(false)
            return
        }
        let active = true
        let token = ""
        let stop = false
        let confirmed = false
        let confirmedTicks = 0
        let scanMessage = "请使用汽水音乐 App 扫码登录"
        let timer: number | undefined
        setLoading(true)
        setMessage("正在获取登录二维码…")
        setQrImage("")
        void qishuiAuthQrcode()
            .then(async (qr) => {
                if (!active) return
                token = qr.token
                const imageSource = qr.qrcode_index_url
                    ? await QRCode.toDataURL(qr.qrcode_index_url, {
                          width: 220,
                          margin: 1,
                      })
                    : qr.qrcode && (qr.qrcode.startsWith("data:") || qr.qrcode.startsWith("http"))
                      ? qr.qrcode
                      : await QRCode.toDataURL(qr.qrcode || qr.token, { width: 220, margin: 1 })
                if (!active) return
                setQrImage(imageSource)
                scanMessage = [qr.copywritingTitle, qr.copywriting]
                    .filter(Boolean)
                    .join("\n") || "请使用汽水音乐 App 扫码登录"
                setMessage(scanMessage)
                setLoading(false)
                const poll = async () => {
                    if (!active || stop || !token) return
                    try {
                        const result = await qishuiAuthQrcodeStatus(token)
                        if (!active) return
                        if (result.sessionid) {
                            stop = true
                            setMessage("登录成功")
                            notifySuccess("汽水音乐登录成功", {
                                description: "已同步账号歌单",
                            })
                            await onLoggedIn?.()
                            if (!active) return
                            onOpenChange(false)
                            return
                        }
                        const status = result.status.toLowerCase()
                        let nextDelay = 3000
                        // confirmed 为单向门：一旦手机确认，后续上游改口 expired/error 都不回退
                        if (status === "confirmed") {
                            confirmed = true
                        }
                        if (result.error_code) {
                            if (result.error_code === 7) {
                                nextDelay = 15000
                                if (confirmed) {
                                    confirmedTicks += 1
                                    setMessage("手机已确认，正在等待登录结果…")
                                } else {
                                    setMessage(scanMessage)
                                }
                            } else if (confirmed) {
                                confirmedTicks += 1
                                if (confirmedTicks >= 20) {
                                    stop = true
                                    setMessage("已确认登录，但登录态获取超时，请刷新二维码重试")
                                    return
                                }
                                setMessage("手机已确认，正在获取登录态…")
                            } else if (result.error_code === 2046) {
                                confirmed = true
                                setMessage("已确认登录，需要进行安全验证…")
                            } else {
                                setMessage("二维码已失效，请刷新重试")
                                stop = true
                                return
                            }
                        } else if (confirmed) {
                            setMessage("手机已确认，正在完成登录…")
                        } else if (status === "scanned") {
                            setMessage("已扫码，请在汽水音乐 App 中确认登录")
                        } else if (status === "expired") {
                            setMessage("二维码已失效，请刷新重试")
                            stop = true
                            return
                        } else if (status === "waiting" || status === "unknown") {
                            setMessage(scanMessage)
                        }
                        if (active && !stop) {
                            timer = window.setTimeout(poll, nextDelay)
                        }
                    } catch {
                        // 网络抖动继续轮询，避免停在初始状态
                        if (confirmed) {
                            setMessage("手机已确认，正在等待登录结果…")
                        }
                        if (active && !stop) {
                            timer = window.setTimeout(poll, 5000)
                        }
                    }
                }
                timer = window.setTimeout(poll, 4000)
            })
            .catch((reason: unknown) => {
                if (!active) return
                setLoading(false)
                setMessage(
                    reason instanceof Error ? reason.message : "汽水音乐登录二维码加载失败",
                )
            })
        return () => {
            active = false
            stop = true
            if (timer) window.clearTimeout(timer)
        }
    }, [open, revision, onLoggedIn, onOpenChange])

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-sm">
                <DialogHeader>
                    <DialogTitle>登录汽水音乐</DialogTitle>
                    <DialogDescription>
                        使用汽水音乐 App 扫码登录，按提示确认后即可同步歌单。
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col items-center gap-3">
                    <div className="flex size-56 items-center justify-center overflow-hidden rounded-2xl border border-[var(--border)] bg-white p-3">
                        {loading ? (
                            <Loader2
                                className="size-7 animate-spin text-muted-foreground"
                                aria-hidden="true"
                            />
                        ) : qrImage ? (
                            <img
                                src={qrImage}
                                alt="汽水音乐登录二维码"
                                className="size-full object-contain"
                            />
                        ) : (
                            <span className="text-center text-xs text-muted-foreground">
                                {message || "二维码暂不可用"}
                            </span>
                        )}
                    </div>
                    <p className="min-h-10 whitespace-pre-line text-center text-xs leading-relaxed text-muted-foreground">
                        {message}
                    </p>
                    <button
                        type="button"
                        onClick={() => setRevision((value) => value + 1)}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-2 text-xs hover:bg-[var(--surface-fill-hover)] disabled:opacity-50"
                    >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                        刷新二维码
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    )
}

export { QishuiLoginDialog }
export type { QishuiLoginDialogProps }
