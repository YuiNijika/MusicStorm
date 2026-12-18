import {
    BarChart3,
    AudioLines,
    Compass,
    FolderOpen,
    Headphones,
    Home,
    Library,
    LogIn,
    LogOut,
    Menu,
    Monitor,
    MoonStar,
    Podcast,
    Search,
    Settings2,
    SunMedium,
    User,
    X,
    type LucideIcon,
} from "lucide-react"
import {
    lazy,
    Suspense,
    useCallback,
    useEffect,
    useState,
    type CSSProperties,
} from "react"

import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetDescription,
    SheetTitle,
} from "@/components/ui/sheet"
import { ModeIcon } from "@/components/mode-icon"
import { useNeteaseSessionSafe } from "@/hooks/use-netease-session"
import { useQishuiSession } from "@/hooks/use-qishui-session"
import { useOpenAuthOnExpiry } from "@/hooks/use-open-auth-on-expiry"
import { useTheme } from "@/components/app/theme-provider"
import { useFrontendMode } from "@/components/app/frontend-mode-provider"
import {
    ACCENT_OPTIONS,
    accentSwatch,
    resolveAccentHue,
} from "@/lib/appearance/appearance-prefs"
import {
    AUTH_EVENT as BILIBILI_AUTH_EVENT,
    fetchBilibiliAuthStatus,
    logoutBilibili,
    type BilibiliAccount,
} from "@/lib/bilibili/auth"
import { bilibiliImageReferrerPolicy } from "@/lib/bilibili/image"
import {
    FRONTEND_MODE_OPTIONS,
    type FrontendMode,
    type WorkspaceLayoutItem,
    type WorkspaceModule,
} from "@/lib/frontend-mode"
import { notifyInfo } from "@/lib/notify"
import { openNeteaseRegister } from "@/lib/netease/open-register"
import { suppressNextRouteTransition } from "@/lib/app/route-transition"
import type { AppRoute } from "@/lib/routes"
import { isAndroid } from "@/lib/platform"
import { isWebMode } from "@/lib/web-mode"
import { cn } from "@/lib/utils"

const ICONS: Record<AppRoute, LucideIcon> = {
    feedback: Settings2,
    home: Home,
    bilibili: AudioLines,
    qishui: Headphones,
    discover: Compass,
    library: Library,
    radios: Podcast,
    search: Search,
    local: FolderOpen,
    stats: BarChart3,
    settings: Settings2,
}

const MODE_TITLES: Record<FrontendMode, string> = {
    netease: "网易云音乐",
    qishui: "汽水音乐",
    bilibili: "哔哩哔哩",
}

const MODE_LABELS: Record<FrontendMode, string> = {
    netease: "网易云",
    qishui: "汽水音乐",
    bilibili: "哔哩哔哩",
}

const MODE_HINTS: Record<FrontendMode, string> = {
    netease: "侧栏模块、首页推荐与搜索已切换为网易云",
    qishui: "侧栏模块、首页推荐与搜索已切换为汽水音乐",
    bilibili: "侧栏模块、首页推荐与搜索已切换为哔哩哔哩",
}

type NavItem = {
    id: AppRoute
    label: string
}

const SETTINGS_ITEM: NavItem = {
    id: "settings",
    label: "设置",
}

const THEME_OPTIONS = [
    { id: "system", label: "跟随系统", Icon: Monitor },
    { id: "light", label: "浅色", Icon: SunMedium },
    { id: "dark", label: "深色", Icon: MoonStar },
] as const

const NeteaseAuthDialog = lazy(() =>
    import("@/components/auth/netease-auth-dialog").then((m) => ({
        default: m.NeteaseAuthDialog,
    })),
)

const BilibiliAuthDialog = lazy(() =>
    import("@/components/bilibili/auth-dialog").then((m) => ({
        default: m.AuthDialog,
    })),
)

type MobileNavBarProps = {
    activeRoute: AppRoute
    onNavigate: (route: AppRoute) => void
    showActive?: boolean
}

type DrawerAccount = {
    ready: boolean
    loggedIn: boolean
    name: string
    subtitle: string
    avatarUrl?: string | null
    onLogin?: () => void
    onRegister?: () => void
    onLogout?: () => void
}

function fallbackRoute(mode: FrontendMode): AppRoute {
    return mode === "bilibili"
        ? "bilibili"
        : mode === "qishui"
          ? "qishui"
          : "home"
}

function pageTitle(
    route: AppRoute,
    mode: FrontendMode,
    visibleModules: WorkspaceModule[],
): string {
    if (route === "settings" || route === "feedback") {
        return "设置"
    }
    if (route === "home" || route === "qishui" || route === "bilibili") {
        return MODE_TITLES[mode]
    }
    if (route === "discover") {
        return "发现"
    }
    if (route === "radios") {
        return "播客"
    }
    return (
        visibleModules.find((module) => module.id === route)?.label ??
        MODE_TITLES[mode]
    )
}

function AccountAvatar({
    ready,
    src,
    name,
}: {
    ready: boolean
    src?: string | null
    name: string
}) {
    if (!ready) {
        return (
            <span className="size-11 shrink-0 animate-pulse rounded-full bg-[var(--surface-fill)]" />
        )
    }
    if (src) {
        return (
            <img
                src={src}
                alt=""
                referrerPolicy={bilibiliImageReferrerPolicy(src)}
                loading="lazy"
                decoding="async"
                className="size-11 shrink-0 rounded-full object-cover ring-1 ring-foreground/10"
            />
        )
    }
    return (
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/12 text-[15px] font-semibold text-primary ring-1 ring-primary/15">
            {name ? name.slice(0, 1) : <User className="size-5" />}
        </span>
    )
}

function DrawerAccountCard({ account }: { account: DrawerAccount }) {
    return (
        <div className="rounded-[18px] border border-[var(--border)] bg-[var(--surface-fill)] p-3">
            <div className="flex min-w-0 items-center gap-3">
                <AccountAvatar
                    ready={account.ready}
                    src={account.avatarUrl}
                    name={account.name}
                />
                <div className="min-w-0 flex-1">
                    {account.ready ? (
                        <>
                            <p className="truncate text-[14px] font-semibold tracking-[-0.01em]">
                                {account.name}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                {account.subtitle}
                            </p>
                        </>
                    ) : (
                        <>
                            <span className="block h-3.5 w-24 animate-pulse rounded-full bg-[var(--surface-fill-hover)]" />
                            <span className="mt-2 block h-2.5 w-32 animate-pulse rounded-full bg-[var(--surface-fill-hover)]" />
                        </>
                    )}
                </div>
                {account.ready ? (
                    account.loggedIn ? (
                        <button
                            type="button"
                            onClick={account.onLogout}
                            aria-label="退出登录"
                            title="退出登录"
                            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--surface-fill-hover)] hover:text-destructive active:scale-[0.95] focus-visible:outline-2 focus-visible:outline-ring"
                        >
                            <LogOut className="size-4" />
                        </button>
                    ) : (
                        <button
                            type="button"
                            onClick={account.onLogin}
                            className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-foreground px-3.5 text-[12px] font-medium text-background transition-transform active:scale-[0.96] focus-visible:outline-2 focus-visible:outline-ring"
                        >
                            <LogIn className="size-3.5" />
                            登录
                        </button>
                    )
                ) : null}
            </div>
            {account.ready && !account.loggedIn && account.onRegister ? (
                <button
                    type="button"
                    onClick={account.onRegister}
                    className="mt-2.5 w-full cursor-pointer text-left text-[11px] text-muted-foreground underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                >
                    还没有账号？立即注册
                </button>
            ) : null}
        </div>
    )
}

function MobileNavBar({
    activeRoute,
    onNavigate,
    showActive = true,
}: MobileNavBarProps) {
    const { ready, loggedIn, profile, logout } = useNeteaseSessionSafe()
    const { mode, layouts, visibleModules, setMode } = useFrontendMode()
    const qishui = useQishuiSession()
    const { theme, setTheme, appearance, setAccent, setCustomHue } = useTheme()

    const [drawerOpen, setDrawerOpen] = useState(false)
    const [authOpen, setAuthOpen] = useState(false)
    const [bilibiliAuthOpen, setBilibiliAuthOpen] = useState(false)
    const [bilibiliReady, setBilibiliReady] = useState(false)
    const [bilibiliAccount, setBilibiliAccount] =
        useState<BilibiliAccount | null>(null)

    useOpenAuthOnExpiry(() => {
        if (mode === "netease") {
            setDrawerOpen(false)
            setAuthOpen(true)
        }
    })

    useEffect(() => {
        if (mode !== "bilibili") {
            return
        }
        let active = true
        function sync() {
            void fetchBilibiliAuthStatus()
                .then((status) => {
                    if (active) {
                        setBilibiliAccount(status.account)
                    }
                })
                .catch(() => {
                    if (active) {
                        setBilibiliAccount(null)
                    }
                })
                .finally(() => {
                    if (active) {
                        setBilibiliReady(true)
                    }
                })
        }
        sync()
        window.addEventListener(BILIBILI_AUTH_EVENT, sync)
        return () => {
            active = false
            window.removeEventListener(BILIBILI_AUTH_EVENT, sync)
        }
    }, [mode])

    const closeDrawer = useCallback(() => setDrawerOpen(false), [])

    const go = useCallback(
        (route: AppRoute) => {
            closeDrawer()
            onNavigate(route)
        },
        [closeDrawer, onNavigate],
    )

    function switchMode(next: FrontendMode) {
        if (next === mode) {
            return
        }
        const firstVisible: WorkspaceLayoutItem | undefined = layouts[next].find(
            (item) => item.visible,
        )
        const nextLabel = MODE_LABELS[next]
        setMode(next)
        suppressNextRouteTransition()
        closeDrawer()
        onNavigate(firstVisible?.id ?? fallbackRoute(next))
        notifyInfo(`已切换到${nextLabel}`, { description: MODE_HINTS[next] })
    }

    function accountForMode(): DrawerAccount {
        if (mode === "qishui") {
            const name = qishui.profile?.nickname || "汽水音乐"
            const subtitle = qishui.loggedIn
                ? qishui.profile?.is_vip
                    ? `汽水音乐 VIP${qishui.profile.vip_stage ? ` · ${qishui.profile.vip_stage}` : ""}`
                    : "汽水音乐账号"
                : "扫码登录，同步歌单与每日推荐"
            return {
                ready: true,
                loggedIn: qishui.loggedIn,
                name,
                subtitle,
                avatarUrl: qishui.profile?.avatar_url,
                onLogin: () => {
                    closeDrawer()
                    qishui.openLogin()
                },
                onLogout: () => qishui.logout(),
            }
        }
        if (mode === "bilibili") {
            return {
                ready: bilibiliReady,
                loggedIn: Boolean(bilibiliAccount),
                name: bilibiliAccount?.name || "哔哩哔哩",
                subtitle: bilibiliAccount
                    ? `UID ${bilibiliAccount.mid}`
                    : "登录后同步收藏夹与播放记录",
                avatarUrl: bilibiliAccount?.avatarUrl,
                onLogin: () => {
                    closeDrawer()
                    setBilibiliAuthOpen(true)
                },
                onLogout: () => {
                    void logoutBilibili().then(() => setBilibiliAccount(null))
                },
            }
        }
        return {
            ready,
            loggedIn,
            name: loggedIn ? profile?.nickname ?? "网易云音乐用户" : "网易云音乐",
            subtitle: loggedIn
                ? "已登录网易云音乐"
                : "登录后同步歌单、每日推荐与听歌统计",
            avatarUrl: profile?.avatarUrl,
            onLogin: () => {
                closeDrawer()
                setAuthOpen(true)
            },
            onRegister: () => {
                closeDrawer()
                void openNeteaseRegister()
            },
            onLogout: () => logout(),
        }
    }

    const customActive = appearance.accent === "custom"
    const customHue = resolveAccentHue(appearance)
    const account = accountForMode()
    const title = pageTitle(activeRoute, mode, visibleModules)
    const modeOptions = FRONTEND_MODE_OPTIONS

    const navItem = (module: NavItem, icon: LucideIcon) => {
        const Icon = icon
        const active = showActive && activeRoute === module.id
        return (
            <button
                key={module.id}
                type="button"
                onClick={() => go(module.id)}
                aria-current={active ? "page" : undefined}
                className={cn(
                    "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left text-[14px] font-medium transition-[background-color,color,transform] active:scale-[0.99] active:duration-[var(--duration-press)] focus-visible:outline-2 focus-visible:outline-ring",
                    active
                        ? "bg-[var(--surface-fill-hover)] text-foreground"
                        : "text-foreground/72 hover:bg-[var(--surface-fill)] hover:text-foreground",
                )}
            >
                <Icon
                    aria-hidden="true"
                    className={cn(
                        "size-[18px] shrink-0",
                        active ? "text-primary" : "text-muted-foreground",
                    )}
                    strokeWidth={active ? 2.1 : 1.8}
                />
                <span className="min-w-0 flex-1 truncate">{module.label}</span>
                {active ? (
                    <span
                        aria-hidden="true"
                        className="size-1.5 shrink-0 rounded-full bg-primary"
                    />
                ) : null}
            </button>
        )
    }

    return (
        <>
            <nav
                aria-label="主导航"
                className="mobile-nav-bar md:hidden"
                style={
                    isAndroid() && !isWebMode()
                        ? { paddingTop: "env(safe-area-inset-top)" }
                        : undefined
                }
            >
                <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-1 px-4 py-2">
                    <button
                        type="button"
                        aria-label="打开导航菜单"
                        aria-haspopup="dialog"
                        aria-expanded={drawerOpen}
                        onClick={() => setDrawerOpen(true)}
                        className="flex size-11 cursor-pointer items-center justify-center rounded-full text-foreground/85 transition-[background-color,transform] hover:bg-[var(--surface-fill)] active:scale-[0.94] active:duration-[var(--duration-press)] focus-visible:outline-2 focus-visible:outline-ring"
                    >
                        <Menu className="size-5" strokeWidth={2.1} />
                    </button>
                    <h1 className="min-w-0 truncate text-center text-[16px] font-semibold tracking-[-0.02em] text-foreground">
                        {title}
                    </h1>
                    <button
                        type="button"
                        aria-label="全局搜索"
                        aria-current={activeRoute === "search" ? "page" : undefined}
                        onClick={() => go("search")}
                        className={cn(
                            "flex size-11 cursor-pointer items-center justify-center rounded-full text-foreground/85 transition-[background-color,transform] hover:bg-[var(--surface-fill)] active:scale-[0.94] active:duration-[var(--duration-press)] focus-visible:outline-2 focus-visible:outline-ring",
                            activeRoute === "search" &&
                                "bg-[var(--surface-fill)] text-foreground",
                        )}
                    >
                        <Search className="size-5" strokeWidth={2.1} />
                    </button>
                </div>

                <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                    <SheetContent
                        side="left"
                        showCloseButton={false}
                        className="sheet-mobile-nav border-r border-[var(--border)] bg-[var(--popover)]"
                    >
                        <SheetTitle className="sr-only">主导航</SheetTitle>
                        <SheetDescription className="sr-only">
                            页面导航、账号、模式与外观快捷设置
                        </SheetDescription>
                        <div className="flex h-full min-h-0 flex-col">
                            <div
                                className="flex shrink-0 items-center justify-between gap-2 px-4 pt-4 pb-3"
                                style={{
                                    paddingTop:
                                        "max(16px, env(safe-area-inset-top))",
                                }}
                            >
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <ModeIcon
                                        mode={mode}
                                        className="size-9 rounded-[11px] shadow-sm"
                                    />
                                    <div className="min-w-0">
                                        <p className="truncate text-[15px] font-semibold tracking-[-0.02em]">
                                            MusicStorm
                                        </p>
                                        <p className="truncate text-[11px] text-muted-foreground">
                                            {MODE_TITLES[mode]}模式
                                        </p>
                                    </div>
                                </div>
                                <SheetClose
                                    aria-label="关闭导航菜单"
                                    title="关闭"
                                    className="flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,transform] hover:bg-[var(--surface-fill)] hover:text-foreground active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-ring"
                                >
                                    <X className="size-5" />
                                </SheetClose>
                            </div>

                            <div
                                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5"
                                style={{
                                    paddingBottom:
                                        "max(20px, env(safe-area-inset-bottom))",
                                }}
                            >
                                <DrawerAccountCard account={account} />

                                <div className="mt-4">
                                    <p className="px-3 pb-1.5 text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                                        导航
                                    </p>
                                    <div className="space-y-0.5">
                                        {visibleModules.map((module) =>
                                            navItem(module, ICONS[module.id]),
                                        )}
                                    </div>
                                    <div className="my-2 h-px bg-[var(--border)]" />
                                    {navItem(SETTINGS_ITEM, Settings2)}
                                </div>

                                <div className="mt-4 rounded-[18px] border border-[var(--border)] p-3">
                                    <p className="mb-2 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                        切换模式
                                    </p>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        {modeOptions.map((option) => {
                                            const active = option.id === mode
                                            return (
                                                <button
                                                    key={option.id}
                                                    type="button"
                                                    aria-pressed={active}
                                                    onClick={() => switchMode(option.id)}
                                                    className={cn(
                                                        "flex min-h-12 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[11px] font-medium transition-[background-color,color,transform] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-ring",
                                                        active
                                                            ? "bg-foreground text-background shadow-sm"
                                                            : "bg-[var(--surface-fill)] text-muted-foreground hover:bg-[var(--surface-fill-hover)] hover:text-foreground",
                                                    )}
                                                >
                                                    <ModeIcon
                                                        mode={option.id}
                                                        className="size-4"
                                                    />
                                                    <span className="max-w-full truncate">
                                                        {MODE_LABELS[option.id]}
                                                    </span>
                                                </button>
                                            )
                                        })}
                                    </div>
                                </div>

                                <div className="mt-3 rounded-[18px] border border-[var(--border)] p-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                            外观
                                        </p>
                                        <div
                                            role="group"
                                            aria-label="明暗模式"
                                            className="apple-segmented flex"
                                        >
                                            {THEME_OPTIONS.map(({ id, label, Icon }) => {
                                                const active = theme === id
                                                return (
                                                    <button
                                                        key={id}
                                                        type="button"
                                                        aria-label={label}
                                                        title={label}
                                                        aria-pressed={active}
                                                        onClick={() => setTheme(id)}
                                                        className="apple-segmented-item flex size-8 cursor-pointer items-center justify-center text-muted-foreground aria-pressed:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                                                    >
                                                        <Icon className="size-4" />
                                                    </button>
                                                )
                                            })}
                                        </div>
                                    </div>
                                    <div className="mt-3 flex items-center gap-2.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                                        {ACCENT_OPTIONS.map((option) => {
                                            const active = appearance.accent === option.id
                                            return (
                                                <button
                                                    key={option.id}
                                                    type="button"
                                                    aria-label={option.label}
                                                    title={option.label}
                                                    aria-pressed={active}
                                                    onClick={() => setAccent(option.id)}
                                                    className={cn(
                                                        "size-7 shrink-0 cursor-pointer rounded-full transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                                        active
                                                            ? "ring-2 ring-foreground/80 ring-offset-2 ring-offset-[var(--popover)]"
                                                            : "ring-1 ring-foreground/10",
                                                    )}
                                                    style={{
                                                        background: accentSwatch(
                                                            option.hue,
                                                            option.id === "neutral",
                                                        ),
                                                    }}
                                                />
                                            )
                                        })}
                                        <button
                                            type="button"
                                            aria-label="自定义色相"
                                            title="自定义色相"
                                            aria-pressed={customActive}
                                            onClick={() => setCustomHue(customHue)}
                                            className={cn(
                                                "size-7 shrink-0 cursor-pointer overflow-hidden rounded-full transition-transform active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                                customActive
                                                    ? "ring-2 ring-foreground/80 ring-offset-2 ring-offset-[var(--popover)]"
                                                    : "ring-1 ring-foreground/10",
                                            )}
                                            style={{
                                                background: `conic-gradient(
                                                    oklch(0.7 0.16 0),
                                                    oklch(0.7 0.16 60),
                                                    oklch(0.7 0.16 120),
                                                    oklch(0.7 0.16 180),
                                                    oklch(0.7 0.16 240),
                                                    oklch(0.7 0.16 300),
                                                    oklch(0.7 0.16 360)
                                                )`,
                                            }}
                                        />
                                    </div>
                                    {customActive ? (
                                        <div className="mt-2.5 space-y-1.5">
                                            <span className="flex items-center justify-between text-[11px] text-muted-foreground">
                                                自定义色相
                                                <span className="tabular-nums">
                                                    {customHue}°
                                                </span>
                                            </span>
                                            <input
                                                type="range"
                                                min={0}
                                                max={359}
                                                step={1}
                                                value={customHue}
                                                onChange={(event) =>
                                                    setCustomHue(
                                                        Number(
                                                            event.currentTarget
                                                                .value,
                                                        ),
                                                    )
                                                }
                                                className="progress-range w-full"
                                                aria-label="自定义色相"
                                                style={
                                                    {
                                                        "--progress": `${(customHue / 359) * 100}%`,
                                                    } as CSSProperties
                                                }
                                            />
                                        </div>
                                    ) : null}
                                    <p className="mt-2.5 text-[11px] text-muted-foreground">
                                        更多外观与内容宽度可在设置中调整
                                    </p>
                                </div>
                            </div>
                        </div>
                    </SheetContent>
                </Sheet>
            </nav>

            {authOpen ? (
                <Suspense fallback={null}>
                    <NeteaseAuthDialog
                        open={authOpen}
                        onOpenChange={setAuthOpen}
                    />
                </Suspense>
            ) : null}

            {bilibiliAuthOpen ? (
                <Suspense fallback={null}>
                    <BilibiliAuthDialog
                        open={bilibiliAuthOpen}
                        onOpenChange={setBilibiliAuthOpen}
                    />
                </Suspense>
            ) : null}
        </>
    )
}

export { MobileNavBar }
