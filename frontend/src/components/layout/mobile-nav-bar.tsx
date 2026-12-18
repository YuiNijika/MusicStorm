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
    Palette,
    Podcast,
    Search,
    Settings2,
    SunMedium,
    User,
    UserPlus,
    X,
    type LucideIcon,
} from "lucide-react"
import {
    lazy,
    Suspense,
    useState,
    type CSSProperties,
} from "react"

import { ContentWidthControl } from "@/components/app/content-width-control"
import { useFrontendMode } from "@/components/app/frontend-mode-provider"
import { useTheme } from "@/components/app/theme-provider"
import { AccountMenu as BilibiliAccountMenu } from "@/components/bilibili/account-menu"
import { ModeSwitch } from "@/components/layout/mode-switch"
import { QishuiAccountMenu } from "@/components/qishui/account-menu"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    Sheet,
    SheetClose,
    SheetContent,
    SheetDescription,
    SheetTitle,
} from "@/components/ui/sheet"
import { useNeteaseSessionSafe } from "@/hooks/use-netease-session"
import { useOpenAuthOnExpiry } from "@/hooks/use-open-auth-on-expiry"
import {
    ACCENT_OPTIONS,
    accentSwatch,
    resolveAccentHue,
} from "@/lib/appearance/appearance-prefs"
import { bilibiliImageReferrerPolicy } from "@/lib/bilibili/image"
import { openNeteaseRegister } from "@/lib/netease/open-register"
import { isAndroid } from "@/lib/platform"
import type { AppRoute } from "@/lib/routes"
import { cn } from "@/lib/utils"
import { isWebMode } from "@/lib/web-mode"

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

const THEME_OPTIONS = [
    { id: "system", label: "系统", Icon: Monitor },
    { id: "light", label: "浅色", Icon: SunMedium },
    { id: "dark", label: "深色", Icon: MoonStar },
] as const

type NavItem = {
    id: AppRoute
    label: string
}

const SETTINGS_ITEM: NavItem = {
    id: "settings",
    label: "设置",
}

const NeteaseAuthDialog = lazy(() =>
    import("@/components/auth/netease-auth-dialog").then((m) => ({
        default: m.NeteaseAuthDialog,
    })),
)

type MobileNavBarProps = {
    activeRoute: AppRoute
    onNavigate: (route: AppRoute) => void
    showActive?: boolean
}

function pageTitle(
    route: AppRoute,
    visibleModules: NavItem[],
): string {
    // 首页/模式根页统一展示全局品牌，不再暴露当前音乐来源模式
    if (route === "home" || route === "qishui" || route === "bilibili") {
        return "MusicStorm"
    }
    if (route === "settings" || route === "feedback") {
        return "设置"
    }
    if (route === "discover") {
        return "发现"
    }
    if (route === "radios") {
        return "播客"
    }
    return (
        visibleModules.find((module) => module.id === route)?.label ??
        "MusicStorm"
    )
}

function MobileNavBar({
    activeRoute,
    onNavigate,
    showActive = true,
}: MobileNavBarProps) {
    const { ready, loggedIn, profile, logout } = useNeteaseSessionSafe()
    const { mode, visibleModules } = useFrontendMode()
    const {
        theme,
        setTheme,
        appearance,
        setAccent,
        setTintScope,
        setCustomHue,
        setGlassOpacity,
        setGlassBlur,
    } = useTheme()

    const [drawerOpen, setDrawerOpen] = useState(false)
    const [authOpen, setAuthOpen] = useState(false)

    // 登录失效时自动弹出网易云登录对话框
    useOpenAuthOnExpiry(() => {
        if (mode === "netease") {
            setDrawerOpen(false)
            setAuthOpen(true)
        }
    })

    const customActive = appearance.accent === "custom"
    const customHue = resolveAccentHue(appearance)
    const title = pageTitle(activeRoute, visibleModules)

    const navItem = (module: NavItem, icon: LucideIcon) => {
        const Icon = icon
        const active = showActive && activeRoute === module.id
        return (
            <button
                key={module.id}
                type="button"
                onClick={() => {
                    setDrawerOpen(false)
                    onNavigate(module.id)
                }}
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
                className="mobile-nav-bar"
                style={
                    isAndroid() && !isWebMode()
                        ? { paddingTop: "env(safe-area-inset-top)" }
                        : undefined
                }
            >
                <div className="flex items-center gap-1 px-4 py-2">
                    <button
                        type="button"
                        aria-label="打开导航菜单"
                        aria-haspopup="dialog"
                        aria-expanded={drawerOpen}
                        onClick={() => setDrawerOpen(true)}
                        className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-foreground/85 transition-[background-color,transform] hover:bg-[var(--surface-fill)] active:scale-[0.94] active:duration-[var(--duration-press)] focus-visible:outline-2 focus-visible:outline-ring"
                    >
                        <Menu className="size-5" strokeWidth={2.1} />
                    </button>
                    <h1 className="min-w-0 flex-1 truncate px-1 text-center text-[16px] font-semibold tracking-[-0.02em] text-foreground">
                        {title}
                    </h1>
                    <div className="flex shrink-0 items-center">
                        <button
                            type="button"
                            aria-label="全局搜索"
                            aria-current={
                                activeRoute === "search" ? "page" : undefined
                            }
                            onClick={() => onNavigate("search")}
                            className={cn(
                                "flex size-10 cursor-pointer items-center justify-center rounded-full transition-[background-color,transform] hover:bg-[var(--surface-fill)] active:scale-[0.94] active:duration-[var(--duration-press)] focus-visible:outline-2 focus-visible:outline-ring",
                                activeRoute === "search"
                                    ? "bg-[var(--surface-fill)] text-foreground"
                                    : "text-foreground/80",
                            )}
                        >
                            <Search className="size-5" strokeWidth={2} />
                        </button>

                        {/* 调色板：移动端紧凑重排，小屏隐藏内容宽度 */}
                        <DropdownMenu>
                            <DropdownMenuTrigger
                                aria-label="调色板"
                                title="调色板"
                                className="flex size-10 cursor-pointer items-center justify-center rounded-full text-foreground/80 transition-[color,background-color,transform] hover:bg-[var(--surface-fill)] hover:text-foreground active:scale-[0.94] active:duration-[var(--duration-press)] focus-visible:outline-2 focus-visible:outline-ring"
                            >
                                <Palette className="size-[19px]" strokeWidth={1.9} />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                                side="bottom"
                                align="end"
                                sideOffset={8}
                                className="w-[min(21rem,calc(100vw-2rem))] max-h-[min(78dvh,640px)] overflow-y-auto rounded-[20px] p-3"
                            >
                                <div className="space-y-3.5">
                                    <div className="flex items-center justify-between px-0.5">
                                        <p className="text-[13px] font-semibold tracking-[-0.01em]">
                                            调色板
                                        </p>
                                        <span className="text-[10px] text-muted-foreground">
                                            即时生效
                                        </span>
                                    </div>

                                    <section className="space-y-2">
                                        <p className="px-0.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                            明暗
                                        </p>
                                        <div
                                            role="group"
                                            aria-label="明暗模式"
                                            className="grid grid-cols-3 gap-1.5"
                                        >
                                            {THEME_OPTIONS.map(
                                                ({ id, label, Icon }) => {
                                                    const active = theme === id
                                                    return (
                                                        <button
                                                            key={id}
                                                            type="button"
                                                            aria-pressed={active}
                                                            onClick={() =>
                                                                setTheme(id)
                                                            }
                                                            className={cn(
                                                                "flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-[12px] font-medium transition-[background-color,color,transform] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-ring",
                                                                active
                                                                    ? "bg-foreground text-background shadow-sm"
                                                                    : "bg-[var(--surface-fill)] text-muted-foreground hover:bg-[var(--surface-fill-hover)] hover:text-foreground",
                                                            )}
                                                        >
                                                            <Icon className="size-3.5 shrink-0" />
                                                            <span className="truncate">
                                                                {label}
                                                            </span>
                                                        </button>
                                                    )
                                                },
                                            )}
                                        </div>
                                    </section>

                                    <div className="h-px bg-[var(--border)]" />

                                    <section className="space-y-2.5">
                                        <div className="flex items-center justify-between gap-2 px-0.5">
                                            <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                                色调
                                            </p>
                                            <div
                                                role="group"
                                                aria-label="调色范围"
                                                className="apple-segmented flex"
                                            >
                                                <button
                                                    type="button"
                                                    aria-pressed={
                                                        appearance.tintScope ===
                                                        "accent"
                                                    }
                                                    onClick={() =>
                                                        setTintScope("accent")
                                                    }
                                                    className="apple-segmented-item min-w-0 cursor-pointer px-2.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground aria-pressed:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                                                >
                                                    强调色
                                                </button>
                                                <button
                                                    type="button"
                                                    aria-pressed={
                                                        appearance.tintScope ===
                                                        "global"
                                                    }
                                                    onClick={() =>
                                                        setTintScope("global")
                                                    }
                                                    className="apple-segmented-item min-w-0 cursor-pointer px-2.5 text-[11px] font-medium whitespace-nowrap text-muted-foreground aria-pressed:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
                                                >
                                                    全局色调
                                                </button>
                                            </div>
                                        </div>

                                        <div
                                            role="group"
                                            aria-label="强调色"
                                            className="grid grid-cols-6 gap-1.5"
                                        >
                                            {ACCENT_OPTIONS.map((option) => {
                                                const active =
                                                    appearance.accent ===
                                                    option.id
                                                return (
                                                    <button
                                                        key={option.id}
                                                        type="button"
                                                        aria-label={
                                                            option.label
                                                        }
                                                        title={option.label}
                                                        aria-pressed={active}
                                                        onClick={() =>
                                                            setAccent(option.id)
                                                        }
                                                        className={cn(
                                                            "flex h-9 cursor-pointer items-center justify-center rounded-xl transition-[background-color,transform] active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-ring",
                                                            active
                                                                ? "bg-[var(--surface-fill-hover)]"
                                                                : "hover:bg-[var(--surface-fill)]",
                                                        )}
                                                    >
                                                        <span
                                                            aria-hidden="true"
                                                            className={cn(
                                                                "size-7 rounded-full transition-[box-shadow]",
                                                                active
                                                                    ? "ring-2 ring-foreground/80 ring-offset-2 ring-offset-[var(--popover)]"
                                                                    : "ring-1 ring-foreground/10",
                                                            )}
                                                            style={{
                                                                background:
                                                                    accentSwatch(
                                                                        option.hue,
                                                                        option.id ===
                                                                            "neutral",
                                                                    ),
                                                            }}
                                                        />
                                                    </button>
                                                )
                                            })}
                                            <button
                                                type="button"
                                                aria-label="自定义色相"
                                                title="自定义色相"
                                                aria-pressed={customActive}
                                                onClick={() =>
                                                    setCustomHue(customHue)
                                                }
                                                className={cn(
                                                    "flex h-9 cursor-pointer items-center justify-center rounded-xl transition-[background-color,transform] active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-ring",
                                                    customActive
                                                        ? "bg-[var(--surface-fill-hover)]"
                                                        : "hover:bg-[var(--surface-fill)]",
                                                )}
                                            >
                                                <span
                                                    aria-hidden="true"
                                                    className={cn(
                                                        "size-7 overflow-hidden rounded-full",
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
                                            </button>
                                        </div>

                                        {customActive ? (
                                            <div className="space-y-2 rounded-xl bg-[var(--surface-fill)] px-2.5 py-2">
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
                                                                event
                                                                    .currentTarget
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
                                                <div
                                                    className="h-1.5 w-full rounded-full"
                                                    style={{
                                                        background: `linear-gradient(
                                                            to right,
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
                                        ) : null}
                                    </section>

                                    <div className="h-px bg-[var(--border)]" />

                                    <section className="space-y-3 rounded-xl bg-[var(--surface-fill)] px-2.5 py-2.5">
                                        <p className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                            毛玻璃
                                        </p>
                                        <label className="block space-y-1.5">
                                            <span className="flex items-center justify-between text-[11px] text-muted-foreground">
                                                透明度
                                                <span className="tabular-nums">
                                                    {Math.round(
                                                        appearance.glassOpacity *
                                                            100,
                                                    )}
                                                    %
                                                </span>
                                            </span>
                                            <input
                                                type="range"
                                                min={0.35}
                                                max={0.9}
                                                step={0.01}
                                                value={
                                                    appearance.glassOpacity
                                                }
                                                onChange={(event) =>
                                                    setGlassOpacity(
                                                        Number(
                                                            event.currentTarget
                                                                .value,
                                                        ),
                                                    )
                                                }
                                                className="progress-range w-full"
                                                aria-label="毛玻璃透明度"
                                                style={
                                                    {
                                                        "--progress": `${((appearance.glassOpacity - 0.35) / 0.55) * 100}%`,
                                                    } as CSSProperties
                                                }
                                            />
                                        </label>
                                        <label className="block space-y-1.5">
                                            <span className="flex items-center justify-between text-[11px] text-muted-foreground">
                                                模糊
                                                <span className="tabular-nums">
                                                    {Math.round(
                                                        appearance.glassBlur,
                                                    )}
                                                    px
                                                </span>
                                            </span>
                                            <input
                                                type="range"
                                                min={8}
                                                max={48}
                                                step={1}
                                                value={appearance.glassBlur}
                                                onChange={(event) =>
                                                    setGlassBlur(
                                                        Number(
                                                            event.currentTarget
                                                                .value,
                                                        ),
                                                    )
                                                }
                                                className="progress-range w-full"
                                                aria-label="模糊强度"
                                                style={
                                                    {
                                                        "--progress": `${((appearance.glassBlur - 8) / 40) * 100}%`,
                                                    } as CSSProperties
                                                }
                                            />
                                        </label>
                                    </section>

                                    {/* 小分辨率下不展示内容宽度，避免移动端调色板过长 */}
                                    <div className="hidden border-t border-[var(--border)] pt-3 md:block">
                                        <p className="mb-2 px-0.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                                            内容宽度
                                        </p>
                                        <ContentWidthControl compact />
                                    </div>
                                </div>
                            </DropdownMenuContent>
                        </DropdownMenu>

                        <ModeSwitch variant="icon" onNavigate={onNavigate} />

                        {/* 账号入口 */}
                        {mode === "netease" ? (
                            <DropdownMenu>
                                <DropdownMenuTrigger
                                    aria-label="账号菜单"
                                    title="账号"
                                    className={cn(
                                        "ml-0.5 flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full",
                                        "transition-[color,background-color,transform] active:scale-[0.95] active:duration-[var(--duration-press)]",
                                        "hover:bg-[var(--surface-fill)] focus-visible:outline-2 focus-visible:outline-ring",
                                    )}
                                >
                                    {!ready ? (
                                        <div className="size-6 animate-pulse rounded-full bg-[var(--surface-fill)]" />
                                    ) : loggedIn && profile?.avatarUrl ? (
                                        <img
                                            src={profile.avatarUrl}
                                            alt=""
                                            referrerPolicy={bilibiliImageReferrerPolicy(
                                                profile.avatarUrl,
                                            )}
                                            loading="lazy"
                                            decoding="async"
                                            className="size-6 rounded-full object-cover"
                                        />
                                    ) : (
                                        <User className="size-5 opacity-60" />
                                    )}
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                    side="bottom"
                                    align="end"
                                    className="min-w-[160px]"
                                >
                                    {loggedIn ? (
                                        <>
                                            <div className="px-2 py-1.5">
                                                <p className="truncate text-[13px] font-medium">
                                                    {profile?.nickname ??
                                                        "已登录"}
                                                </p>
                                            </div>
                                            <DropdownMenuSeparator />
                                            <DropdownMenuItem
                                                onClick={() => logout()}
                                                className="cursor-pointer gap-2"
                                            >
                                                <LogOut className="size-3.5" />
                                                退出
                                            </DropdownMenuItem>
                                        </>
                                    ) : (
                                        <>
                                            <DropdownMenuItem
                                                onClick={() =>
                                                    setAuthOpen(true)
                                                }
                                                className="cursor-pointer gap-2"
                                            >
                                                <LogIn className="size-3.5" />
                                                登录
                                            </DropdownMenuItem>
                                            <DropdownMenuItem
                                                onClick={() =>
                                                    void openNeteaseRegister()
                                                }
                                                className="cursor-pointer gap-2"
                                            >
                                                <UserPlus className="size-3.5" />
                                                注册
                                            </DropdownMenuItem>
                                        </>
                                    )}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        ) : mode === "bilibili" ? (
                            <BilibiliAccountMenu
                                variant="compact"
                                side="bottom"
                                align="end"
                                avatarPixels={24}
                                className="ml-0.5 size-10"
                            />
                        ) : mode === "qishui" ? (
                            <QishuiAccountMenu
                                variant="compact"
                                className="ml-0.5 size-10"
                            />
                        ) : null}
                    </div>
                </div>

                <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                    <SheetContent
                        side="left"
                        showCloseButton={false}
                        className="sheet-mobile-nav border-r border-[var(--border)] bg-[var(--popover)]"
                    >
                        <SheetTitle className="sr-only">主导航</SheetTitle>
                        <SheetDescription className="sr-only">
                            页面导航菜单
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
                                    <img
                                        src="/icon.svg"
                                        alt=""
                                        aria-hidden="true"
                                        draggable={false}
                                        className="size-9 shrink-0 rounded-[10px] shadow-sm"
                                    />
                                    <div className="min-w-0">
                                        <p className="truncate text-[15px] font-semibold tracking-[-0.02em]">
                                            MusicStorm
                                        </p>
                                        <p className="truncate text-[10px] tracking-[0.01em] text-muted-foreground">
                                            Powered by YuiNijika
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

                            <nav
                                aria-label="页面导航"
                                className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5"
                                style={{
                                    paddingBottom:
                                        "max(20px, env(safe-area-inset-bottom))",
                                }}
                            >
                                <p className="px-3 pt-1 pb-1.5 text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                                    导航
                                </p>
                                <div className="space-y-0.5">
                                    {visibleModules.map((module) =>
                                        navItem(module, ICONS[module.id]),
                                    )}
                                </div>
                                <div className="my-2 h-px bg-[var(--border)]" />
                                {navItem(SETTINGS_ITEM, Settings2)}
                            </nav>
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
        </>
    )
}

export { MobileNavBar }
