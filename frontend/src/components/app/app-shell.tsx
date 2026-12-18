import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    type ReactNode,
} from "react"

import { DownloadBanner } from "@/components/app/download-banner"
import { CloseConfirmDialog } from "@/components/app/close-confirm-dialog"
import { FirstModeDialog } from "@/components/app/first-mode-dialog"
import { useFrontendMode } from "@/components/app/frontend-mode-provider"
import { TitleBar, type TitleBarStyle } from "@/components/app/title-bar"
import { FullPlayer } from "@/components/layout/full-player"
import { MobileNavBar } from "@/components/layout/mobile-nav-bar"
import { PlayerBar } from "@/components/layout/player-bar"
import { Sidebar } from "@/components/layout/sidebar"
import { useAndroidBack } from "@/hooks/use-android-back"
import { useAndroidNowPlaying } from "@/hooks/use-android-now-playing"
import { useCloseToTray } from "@/hooks/use-close-to-tray"
import { useAutoSignin } from "@/hooks/use-auto-signin"
import { useMacOSNowPlaying } from "@/hooks/use-macos-now-playing"
import { useMusicNavigation } from "@/hooks/use-music-navigation"
import { useNowPlayingTitle } from "@/hooks/use-now-playing-title"
import { usePlayer } from "@/hooks/use-player"
import { usePlayerHotkeys } from "@/hooks/use-player-hotkeys"
import { useDeepLinkPlayback } from "@/hooks/use-deep-link-playback"
import { useGlobalShortcuts } from "@/hooks/use-global-shortcuts"
import { useTrayCommands } from "@/hooks/use-tray-commands"
import { isAndroid, isNativeMacOS } from "@/lib/platform"
import { isWebMode } from "@/lib/web-mode"
import { buildAppLink } from "@/lib/share/share"
import { probeMusicStormApp } from "@/lib/app/protocol-detect"
import { hasSelectedFrontendMode } from "@/lib/frontend-mode"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import type { Track } from "@/lib/types"
import type { AppRoute } from "@/lib/routes"

type AppShellProps = {
    activeRoute: AppRoute
    onNavigate: (route: AppRoute) => void
    children: ReactNode
    titleBarStyle?: TitleBarStyle
    /** 标题栏 NEW → 设置·更新 */
    onOpenUpdate?: () => void
}

function AppShell({
    activeRoute,
    onNavigate,
    children,
    titleBarStyle = "mac",
    onOpenUpdate,
}: AppShellProps) {
    const [fullPlayerOpen, setFullPlayerOpen] = useState(false)
    const [modeSetupOpen, setModeSetupOpen] = useState(
        () => !hasSelectedFrontendMode(),
    )
    const { mode, setMode } = useFrontendMode()
    const { detail, back } = useMusicNavigation()
    const mainRef = useRef<HTMLElement>(null)
    const contentRef = useRef<HTMLDivElement>(null)
    // 滚动位置按「路由 + 详情」分别记忆：离开时保存，返回时恢复，
    // 否则从歌单详情返回资料库时列表会跳回顶部
    const scrollMemoryRef = useRef<Map<string, number>>(new Map())
    const lastScrollKeyRef = useRef<string>("")
    // 懒加载/异步数据会让页面高度逐步撑开，恢复可能被骨架屏高度钳制，
    // 等容器长高到能容纳目标位置后再补一次恢复
    const pendingRestoreRef = useRef<{ top: number } | null>(null)

    useEffect(() => {
        const main = mainRef.current
        if (!main) {
            return
        }
        const rememberScroll = () => {
            const key = lastScrollKeyRef.current
            if (key) {
                scrollMemoryRef.current.set(key, main.scrollTop)
            }
            const pending = pendingRestoreRef.current
            if (pending && Math.abs(main.scrollTop - pending.top) > 2) {
                pendingRestoreRef.current = null
            }
        }
        main.addEventListener("scroll", rememberScroll, { passive: true })
        return () => main.removeEventListener("scroll", rememberScroll)
    }, [])

    useLayoutEffect(() => {
        const main = mainRef.current
        if (!main) {
            return
        }
        const key = detail
            ? `detail:${detail.type}:${detail.id}`
            : `route:${activeRoute}`
        const saved = scrollMemoryRef.current.get(key) ?? 0
        lastScrollKeyRef.current = key
        pendingRestoreRef.current = { top: saved }
        main.scrollTop = saved
        // 目标位置当前就能容纳说明恢复已生效，无需补恢复
        if (main.scrollTop === saved) {
            pendingRestoreRef.current = null
        }
    }, [activeRoute, detail])

    useEffect(() => {
        const main = mainRef.current
        if (!main) {
            return
        }
        const observer = new ResizeObserver(() => {
            const pending = pendingRestoreRef.current
            if (!pending) {
                return
            }
            if (main.scrollHeight - main.clientHeight < pending.top) {
                return
            }
            main.scrollTo({ top: pending.top, left: 0 })
            pendingRestoreRef.current = null
        })
        observer.observe(contentRef.current ?? main)
        return () => observer.disconnect()
    }, [])
    // 网页版无窗口/托盘/系统媒体集成；桌面 hooks 内部自带 web 守卫
    usePlayerHotkeys()
    const { askOpen, cancelClose, confirmClose } = useCloseToTray()
    useTrayCommands()
    useGlobalShortcuts()
    useAutoSignin()
    useMacOSNowPlaying()
    useAndroidNowPlaying()
    useNowPlayingTitle()
    const nativeMacOS = isNativeMacOS()
    // 分享深链：`#play?id=<id>` 打开即直达播放并呼出全屏播放器
    const { playTrack } = usePlayer()
    // 若本机已装 MusicStorm 应用，提示用应用打开（自定义协议 musicstorm://）
    const [appOpenTrack, setAppOpenTrack] = useState<Track | null>(null)
    useDeepLinkPlayback((track) => {
        playTrack(track)
        setFullPlayerOpen(true)
        // 网页浏览器里才需要探测本地应用；桌面/移动客户端本身就是应用
        if (isWebMode()) {
            void probeMusicStormApp().then((installed) => {
                if (installed) {
                    setAppOpenTrack(track)
                }
            })
        }
    })

    // Android 返回手势：全屏播放器 → 详情页 → 顶层退出
    useAndroidBack({
        onBack: useCallback(() => {
            if (fullPlayerOpen) {
                setFullPlayerOpen(false)
                return true
            }
            if (detail) {
                back()
                return true
            }
            if (activeRoute === "feedback") {
                onNavigate("settings")
                return true
            }
            return false
        }, [fullPlayerOpen, detail, back, activeRoute, onNavigate]),
    })

    return (
        <div className="app-root flex h-screen flex-col overflow-hidden text-foreground">
            <a
                href="#main-content"
                onClick={(event) => {
                    event.preventDefault()
                    document.getElementById("main-content")?.focus()
                }}
                className="sr-only fixed left-4 top-4 z-[300] rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus-visible:outline-2 focus-visible:outline-ring"
            >
                跳到主要内容
            </a>
            {!nativeMacOS && !isAndroid() ? (
                <div className="app-titlebar-slot">
                    <TitleBar
                        style={titleBarStyle}
                        onOpenUpdate={onOpenUpdate}
                    />
                </div>
            ) : null}

            {/* 浮动侧栏 + 独立主面板：分割方式对齐 launcher（窗口底 / 侧栏底 / 面板底三层） */}
            <div className="app-body">
                <Sidebar activeRoute={activeRoute === "feedback" ? "settings" : activeRoute} onNavigate={onNavigate} showActive={detail?.type !== "comments"} />

                <div className="app-stage">
                    {/* 网页版下载提示条：主面板顶部；桌面版不渲染 */}
                    <DownloadBanner />

                    {isAndroid() ? (
                        <MobileNavBar activeRoute={activeRoute === "feedback" ? "settings" : activeRoute} onNavigate={onNavigate} showActive={detail?.type !== "comments"} />
                    ) : null}

                    <main
                        id="main-content"
                        ref={mainRef}
                        tabIndex={-1}
                        className="page-content-host apple-scroll"
                    >
                        <div ref={contentRef} className="app-stage-inner">
                            {children}
                        </div>
                    </main>

                    {/* 底部播放条（桌面 + 移动端共用；移动端已内置 safe-area-bottom 适配） */}
                    <PlayerBar onOpenFullPlayer={() => setFullPlayerOpen(true)} />
                </div>
            </div>

            <FullPlayer open={fullPlayerOpen} titleBarStyle={titleBarStyle} onClose={() => setFullPlayerOpen(false)} />
            <CloseConfirmDialog
                open={askOpen}
                onConfirm={(action, noAsk) => void confirmClose(action, noAsk)}
                onCancel={cancelClose}
            />

            {modeSetupOpen ? (
                <FirstModeDialog
                    mode={mode}
                    onSelect={(nextMode) => {
                        setMode(nextMode)
                        setModeSetupOpen(false)
                    }}
                />
            ) : null}

            {/* 网页深层检测到已装 MusicStorm 应用：提示用应用直接打开 */}
            {appOpenTrack ? (
                <Dialog open onOpenChange={() => setAppOpenTrack(null)}>
                    <DialogContent className="gap-4">
                        <DialogHeader>
                            <DialogTitle>用 MusicStorm 应用打开？</DialogTitle>
                            <DialogDescription>
                                检测到本机已安装 MusicStorm，可切换应用直接播放「
                                {appOpenTrack.title}」
                            </DialogDescription>
                        </DialogHeader>
                        <DialogFooter className="flex-row justify-end gap-2 sm:justify-end">
                            <Button
                                variant="ghost"
                                onClick={() => setAppOpenTrack(null)}
                            >
                                继续网页播放
                            </Button>
                            <Button
                                onClick={() => {
                                    const link = buildAppLink(appOpenTrack)
                                    if (link) {
                                        window.location.href = link
                                    }
                                    setAppOpenTrack(null)
                                }}
                            >
                                打开应用
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            ) : null}
        </div>
    )
}

export { AppShell }
