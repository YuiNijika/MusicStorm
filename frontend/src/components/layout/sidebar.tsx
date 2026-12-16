import {
    BarChart3,
    AudioLines,
    Compass,
    FolderOpen,
    Home,
    Headphones,
    Library,
    LogIn,
    LogOut,
    Monitor,
    MoonStar,
    PanelLeftClose,
    PanelLeftOpen,
    Podcast,
    Search,
    Settings2,
    SunMedium,
    User,
    UserPlus,
    type LucideIcon,
} from "lucide-react"
import { lazy, Suspense, useEffect, useState, type ReactNode } from "react"

import { AccountMenu as BilibiliAccountMenu } from "@/components/bilibili/account-menu"
import { QishuiAccountMenu } from "@/components/qishui/account-menu"
import { useTheme } from "@/components/app/theme-provider"
import { useFrontendMode } from "@/components/app/frontend-mode-provider"
import { bilibiliImageReferrerPolicy } from "@/lib/bilibili/image"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useNeteaseSession } from "@/hooks/use-netease-session"
import { useOpenAuthOnExpiry } from "@/hooks/use-open-auth-on-expiry"
import { ModeSwitch } from "@/components/layout/mode-switch"
import {
    SIDEBAR_STYLE_EVENT,
    readSidebarStyle,
    setSidebarStyle,
    type SidebarStyle,
} from "@/lib/app/sidebar-prefs"
import { openNeteaseRegister } from "@/lib/netease/open-register"
import { resolveVipTier } from "@/lib/netease/user"
import type { AppRoute } from "@/lib/routes"

// 登录弹窗按需加载，避免登录表单进启动包
const NeteaseAuthDialog = lazy(() =>
    import("@/components/auth/netease-auth-dialog").then(m => ({
        default: m.NeteaseAuthDialog,
    })),
)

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

type SidebarProps = {
    activeRoute: AppRoute
    onNavigate: (route: AppRoute) => void
    /** 详情页覆盖侧栏时隐藏选中态（如评论页） */
    showActive?: boolean
}

type RailProps = SidebarProps & {
    onToggleStyle: () => void
}

function Sidebar({ activeRoute, onNavigate, showActive = true }: SidebarProps) {
    const [style, setStyle] = useState<SidebarStyle>(() => readSidebarStyle())

    // 设置页切换风格即时生效，无需重开应用
    useEffect(() => {
        function onStyleChange() {
            setStyle(readSidebarStyle())
        }
        window.addEventListener(SIDEBAR_STYLE_EVENT, onStyleChange)
        return () =>
            window.removeEventListener(SIDEBAR_STYLE_EVENT, onStyleChange)
    }, [])

    // 侧栏内直接收起/展开：写偏好后由事件回灌，和设置页走同一条路径
    const onToggleStyle = () => {
        setSidebarStyle(style === "classic" ? "compact" : "classic")
    }

    if (style === "classic") {
        return (
            <ClassicSidebar
                activeRoute={activeRoute}
                onNavigate={onNavigate}
                showActive={showActive}
                onToggleStyle={onToggleStyle}
            />
        )
    }
    return (
        <CompactSidebar
            activeRoute={activeRoute}
            onNavigate={onNavigate}
            showActive={showActive}
            onToggleStyle={onToggleStyle}
        />
    )
}

/** 主题三态循环：跟随系统 → 浅色 → 深色 → 跟随系统 */
function useThemeCycle() {
    const { theme, setTheme } = useTheme()
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches
    const resolved = theme === "system" ? (systemDark ? "dark" : "light") : theme
    const next =
        theme === "system" ? "light" : theme === "light" ? "dark" : "system"
    const Icon =
        theme === "system" ? Monitor : resolved === "dark" ? MoonStar : SunMedium
    const currentLabel =
        theme === "system" ? "跟随系统" : resolved === "dark" ? "深色" : "浅色"
    const nextLabel =
        next === "system" ? "跟随系统" : next === "light" ? "浅色" : "深色"
    return {
        Icon,
        label: currentLabel,
        title: `主题：${currentLabel} · 点击切换到${nextLabel}`,
        cycle: () => setTheme(next),
    }
}

function CompactSidebar({
    activeRoute,
    onNavigate,
    showActive,
    onToggleStyle,
}: RailProps) {
    const { ready, loggedIn, profile, logout } = useNeteaseSession()
    const { mode, visibleModules } = useFrontendMode()
    const { Icon: ThemeIcon, cycle, title: themeTitle } = useThemeCycle()
    const [authOpen, setAuthOpen] = useState(false)
    // 登录失效时自动弹出网易云登录对话框
    useOpenAuthOnExpiry(() => {
        if (mode === "netease") {
            setAuthOpen(true)
        }
    })

    return (
        <aside className="app-rail app-rail--compact hidden md:flex">
            <div className="app-rail-head">
                <button
                    type="button"
                    className="app-rail-mini"
                    title="展开侧栏"
                    aria-label="展开侧栏"
                    onClick={onToggleStyle}
                >
                    <PanelLeftOpen className="size-[15px]" strokeWidth={1.9} />
                </button>
            </div>
            <nav aria-label="主导航" className="app-rail-nav">
                {visibleModules.map(item => {
                    const Icon = ICONS[item.id]
                    const isActive = showActive && activeRoute === item.id
                    return (
                        <button
                            key={item.id}
                            type="button"
                            aria-current={isActive ? "page" : undefined}
                            data-active={isActive ? "true" : "false"}
                            onClick={() => onNavigate(item.id)}
                            className="app-rail-item"
                        >
                            <Icon strokeWidth={isActive ? 2 : 1.8} />
                            <span className="app-rail-label">{item.label}</span>
                        </button>
                    )
                })}
            </nav>

            <div className="app-rail-foot">
                <ToolButton title={themeTitle} onClick={cycle}>
                    <ThemeIcon className="size-[18px]" strokeWidth={1.8} />
                </ToolButton>
                <ModeSwitch
                    variant="icon"
                    onNavigate={onNavigate}
                    className="app-rail-tool"
                />
                <ToolButton
                    title="设置"
                    active={showActive && activeRoute === "settings"}
                    onClick={() => onNavigate("settings")}
                >
                    <Settings2 className="size-[18px]" strokeWidth={1.8} />
                </ToolButton>

                {mode === "netease" ? (
                    <DropdownMenu>
                        <DropdownMenuTrigger
                            aria-label={loggedIn ? "账号" : "登录"}
                            className="app-rail-account"
                        >
                            {!ready ? (
                                <div className="app-rail-avatar-fallback animate-pulse" />
                            ) : loggedIn && profile?.avatarUrl ? (
                                <img
                                    src={profile.avatarUrl}
                                    alt=""
                                    referrerPolicy={bilibiliImageReferrerPolicy(profile.avatarUrl)}
                                    loading="lazy"
                                    decoding="async"
                                    className="app-rail-avatar"
                                />
                            ) : (
                                <div className="app-rail-avatar-fallback">
                                    {loggedIn && profile ? (
                                        <span className="text-[11px] font-medium">
                                            {profile.nickname.slice(0, 1)}
                                        </span>
                                    ) : (
                                        <User className="size-3.5 opacity-70" />
                                    )}
                                </div>
                            )}
                        </DropdownMenuTrigger>
                        <AccountMenuContent
                            loggedIn={loggedIn}
                            nickname={profile?.nickname}
                            vipTier={profile ? resolveVipTier(profile) : undefined}
                            onLogin={() => setAuthOpen(true)}
                            onLogout={logout}
                        />
                    </DropdownMenu>
                ) : mode === "bilibili" ? (
                    <BilibiliAccountMenu
                        variant="compact"
                        avatarPixels={28}
                        className="mt-1.5 size-8"
                    />
                ) : mode === "qishui" ? (
                    <QishuiAccountMenu
                        variant="compact"
                        className="mt-1.5 size-8"
                    />
                ) : null}
            </div>

            {authOpen ? (
                <Suspense fallback={null}>
                    <NeteaseAuthDialog open={authOpen} onOpenChange={setAuthOpen} />
                </Suspense>
            ) : null}
        </aside>
    )
}

function ClassicSidebar({
    activeRoute,
    onNavigate,
    showActive,
    onToggleStyle,
}: RailProps) {
    const { ready, loggedIn, profile, logout } = useNeteaseSession()
    const { mode, visibleModules } = useFrontendMode()
    const { Icon: ThemeIcon, cycle, title: themeTitle, label: themeLabel } =
        useThemeCycle()
    const [authOpen, setAuthOpen] = useState(false)
    // 登录失效时自动弹出网易云登录对话框（两种侧栏风格行为保持一致）
    useOpenAuthOnExpiry(() => {
        if (mode === "netease") {
            setAuthOpen(true)
        }
    })

    return (
        <aside className="app-rail app-rail--classic hidden md:flex">
            <div className="app-rail-section">
                <span>
                    {mode === "bilibili"
                        ? "B站工作区"
                        : mode === "qishui"
                          ? "汽水音乐工作区"
                          : "网易云工作区"}
                </span>
                <button
                    type="button"
                    className="app-rail-mini"
                    title="收起侧栏"
                    aria-label="收起侧栏"
                    onClick={onToggleStyle}
                >
                    <PanelLeftClose className="size-[13px]" strokeWidth={1.9} />
                </button>
            </div>
            <nav aria-label="主导航" className="app-rail-nav">
                {visibleModules.map(item => {
                    const Icon = ICONS[item.id]
                    const isActive = showActive && activeRoute === item.id
                    return (
                        <button
                            key={item.id}
                            type="button"
                            aria-current={isActive ? "page" : undefined}
                            data-active={isActive ? "true" : "false"}
                            onClick={() => onNavigate(item.id)}
                            className="app-rail-item"
                        >
                            <Icon
                                className="size-[15px]"
                                strokeWidth={isActive ? 2 : 1.8}
                            />
                            <span className="app-rail-copy-title">
                                {item.label}
                            </span>
                        </button>
                    )
                })}
            </nav>

            <div className="app-rail-foot">
                {/* 工作区切换单独成组：它换的是整条侧栏与首页内容，和明暗这种纯外观操作不是一类 */}
                <div className="app-rail-hint">
                    <span>工作区</span>
                    <em>切换侧栏与首页</em>
                </div>
                <ModeSwitch onNavigate={onNavigate} />

                <button
                    type="button"
                    title={themeTitle}
                    onClick={cycle}
                    className="app-rail-item"
                >
                    <ThemeIcon className="size-[15px]" strokeWidth={1.8} />
                    <span className="app-rail-copy-title">外观</span>
                    <span className="app-rail-item-state">{themeLabel}</span>
                </button>

                {/* 设置入口：模块列表不含 settings，宽栏必须显式给一个，否则设置页不可达 */}
                <button
                    type="button"
                    aria-current={
                        showActive && activeRoute === "settings" ? "page" : undefined
                    }
                    data-active={
                        showActive && activeRoute === "settings" ? "true" : "false"
                    }
                    onClick={() => onNavigate("settings")}
                    className="app-rail-item"
                >
                    <Settings2 className="size-[15px]" strokeWidth={1.8} />
                    <span className="app-rail-copy-title">设置</span>
                </button>
                {mode === "netease" ? (
                    <DropdownMenu>
                        <DropdownMenuTrigger className="app-rail-account">
                            {!ready ? (
                                <div className="app-rail-avatar-fallback animate-pulse" />
                            ) : loggedIn && profile?.avatarUrl ? (
                                <img
                                    src={profile.avatarUrl}
                                    alt=""
                                    referrerPolicy={bilibiliImageReferrerPolicy(profile.avatarUrl)}
                                    loading="lazy"
                                    decoding="async"
                                    className="app-rail-avatar"
                                />
                            ) : (
                                <div className="app-rail-avatar-fallback">
                                    {loggedIn && profile ? (
                                        <span className="text-[11px] font-medium">
                                            {profile.nickname.slice(0, 1)}
                                        </span>
                                    ) : (
                                        <User className="size-3.5 opacity-70" />
                                    )}
                                </div>
                            )}
                            <span className="app-rail-copy">
                                <span className="app-rail-copy-title">
                                    {loggedIn
                                        ? profile?.nickname ?? "已登录"
                                        : "未登录"}
                                </span>
                                <span className="app-rail-copy-desc">
                                    {loggedIn
                                        ? profile
                                            ? `账号 · ${resolveVipTier(profile)}`
                                            : "资料同步中…"
                                        : "登录 / 注册"}
                                </span>
                            </span>
                        </DropdownMenuTrigger>
                        <AccountMenuContent
                            loggedIn={loggedIn}
                            nickname={profile?.nickname}
                            onLogin={() => setAuthOpen(true)}
                            onLogout={logout}
                        />
                    </DropdownMenu>
                ) : mode === "bilibili" ? (
                    <BilibiliAccountMenu variant="profile" />
                ) : mode === "qishui" ? (
                    <QishuiAccountMenu variant="profile" />
                ) : null}
            </div>

            {authOpen ? (
                <Suspense fallback={null}>
                    <NeteaseAuthDialog open={authOpen} onOpenChange={setAuthOpen} />
                </Suspense>
            ) : null}
        </aside>
    )
}

function AccountMenuContent({
    loggedIn,
    nickname,
    vipTier,
    onLogin,
    onLogout,
}: {
    loggedIn: boolean
    nickname?: string
    vipTier?: string
    onLogin: () => void
    onLogout: () => void
}) {
    return (
        <DropdownMenuContent side="top" align="start" className="min-w-[180px]">
            {loggedIn ? (
                <>
                    <div className="px-2 py-1.5">
                        <p className="truncate text-[13px] font-medium">
                            {nickname ?? "已登录"}
                        </p>
                        {vipTier ? (
                            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                账号 · {vipTier}
                            </p>
                        ) : null}
                    </div>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        onClick={onLogout}
                        className="cursor-pointer gap-2"
                    >
                        <LogOut className="size-3.5" />
                        退出
                    </DropdownMenuItem>
                </>
            ) : (
                <>
                    <DropdownMenuItem
                        onClick={onLogin}
                        className="cursor-pointer gap-2"
                    >
                        <LogIn className="size-3.5" />
                        登录
                    </DropdownMenuItem>
                    <DropdownMenuItem
                        onClick={() => void openNeteaseRegister()}
                        className="cursor-pointer gap-2"
                    >
                        <UserPlus className="size-3.5" />
                        注册
                    </DropdownMenuItem>
                </>
            )}
        </DropdownMenuContent>
    )
}

function ToolButton({
    title,
    active = false,
    onClick,
    children,
}: {
    title: string
    active?: boolean
    onClick: () => void
    children: ReactNode
}) {
    return (
        <button
            type="button"
            title={title}
            aria-label={title}
            onClick={onClick}
            data-active={active ? "true" : "false"}
            className="app-rail-tool"
        >
            {children}
        </button>
    )
}

export { Sidebar }
