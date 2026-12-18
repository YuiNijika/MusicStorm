import { useEffect, useState } from "react"
import { Image as ImageIcon, ImagePlus, Trash2 } from "lucide-react"

import { useTheme } from "@/components/app/theme-provider"
import { ContentWidthControl } from "@/components/app/content-width-control"
import type { TitleBarStyle } from "@/components/app/title-bar"
import { useLibraryLayout } from "@/hooks/use-library-layout"
import {
    DESKTOP_WIDGET_EVENT,
    DESKTOP_WIDGET_FONT_SCALES,
    DESKTOP_WIDGET_THEMES,
    readDesktopWidgetPrefs,
    setDesktopWidgetPrefs,
    type DesktopWidgetPrefs,
    type WidgetTheme,
} from "@/lib/app/desktop-widget-prefs"
import {
    SIDEBAR_STYLE_EVENT,
    readSidebarStyle,
    setSidebarStyle,
    type SidebarStyle,
} from "@/lib/app/sidebar-prefs"
import {
    PERFORMANCE_MODE_EVENT,
    getPerformanceMode,
} from "@/lib/app/performance-prefs"
import {
    ACCENT_OPTIONS,
    accentSwatch,
    resolveAccentHue,
} from "@/lib/appearance/appearance-prefs"
import {
    TOAST_PREFS_EVENT,
    TOAST_POSITIONS,
    readToastPrefs,
    writeToastPrefs,
    type ToastPrefs,
} from "@/lib/appearance/toast-prefs"
import {
    setPlaylistTracksView,
    setPlaylistView,
    type ViewMode,
} from "@/lib/library/layout-prefs"
import { coverPathToUrl, pickCoverImage } from "@/lib/local/cover"
import {
    CHROME_EVENT,
    FULL_PLAYER_DEFAULT_LAYOUTS,
    FULL_PLAYER_LAYOUTS,
    LAYOUT_EVENT,
    LYRICS_ALIGNS,
    LYRICS_SCALE_MAX,
    LYRICS_SCALE_MIN,
    LYRICS_SCALE_STEP,
    getFullPlayerChrome,
    getFullPlayerDefaultLayout,
    getFullPlayerLayout,
    setFullPlayerDefaultLayout,
    setFullPlayerChrome,
    setFullPlayerLayout,
    type FullPlayerChrome,
    type FullPlayerDefaultLayout,
    type FullPlayerLayout,
    type LyricsAlign,
} from "@/lib/player/full-player-prefs"
import { notifyFromError, notifySuccess, notifyWarning } from "@/lib/notify"
import { isAndroid, isNativeMacOS } from "@/lib/platform"
import { fetchBingWallpaper } from "@/lib/bing/wallpaper"
import { getNeteaseBaseUrl } from "@/lib/netease/client"
import { THEME_DEFINITIONS, getThemeDefinition } from "@/lib/theme/themes"
import { RECENT_LIMIT, readRecentThemes } from "@/lib/theme/recent"
import { ThemeCard } from "@/components/settings/theme-card"
import { FontSettings } from "@/components/settings/font-settings"
import {
    ActionButton,
    ChoiceChip,
    ChoiceRow,
    ChipRow,
    SettingsGroup,
    SliderField,
    SwitchRow,
    TabHeader,
} from "@/pages/settings/settings-ui"
import { cn } from "@/lib/utils"

const WIDGET_THEME_LABELS: Record<WidgetTheme, string> = {
    glass: "玻璃黑",
    light: "磨砂白",
    ink: "纯黑",
    aurora: "极光",
}

const WIDGET_FONT_LABELS: Record<number, string> = {
    0.85: "小",
    1: "标准",
    1.15: "大",
    1.3: "特大",
}

function AppearanceTab({
    titleBarStyle,
    onTitleBarStyleChange,
}: {
    titleBarStyle: TitleBarStyle
    onTitleBarStyleChange: (style: TitleBarStyle) => void
}) {
    const {
        theme,
        themeStyle,
        resolvedTheme,
        setTheme,
        setThemeStyle,
        appearance,
        setAccent,
        setTintScope,
        setCustomHue,
        setGlassOpacity,
        setGlassBlur,
        setMaterialGlass,
        setBackgroundUrl,
        setBackgroundOpacity,
        setBackgroundBlur,
        setBingWallpaper,
    } = useTheme()
    const [widgetPrefs, setWidgetPrefs] = useState<DesktopWidgetPrefs>(() =>
        readDesktopWidgetPrefs(),
    )
    const [layout, setLayout] = useState<FullPlayerLayout>(() =>
        getFullPlayerLayout(),
    )
    const [defaultLayout, setDefaultLayout] =
        useState<FullPlayerDefaultLayout>(() =>
            getFullPlayerDefaultLayout(),
        )
    const [chrome, setChrome] = useState<FullPlayerChrome>(() =>
        getFullPlayerChrome(),
    )
    const [performanceMode, setPerformanceModeState] = useState(() =>
        getPerformanceMode(),
    )
    const [sidebarStyle, setSidebarStyleState] = useState<SidebarStyle>(() =>
        readSidebarStyle(),
    )
    const [toastPrefs, setToastPrefsState] = useState<ToastPrefs>(() =>
        readToastPrefs(),
    )
    const activeHue = resolveAccentHue(appearance)
    const customActive = appearance.accent === "custom"
    const nativeMacOS = isNativeMacOS()
    const { playlistView, playlistTracksView } = useLibraryLayout()
    const activeTheme = getThemeDefinition(themeStyle)
    const supportsGlass = activeTheme.capabilities.includes("glass")
    const supportsBackground =
        activeTheme.capabilities.includes("backgroundImage")
    const supportsBing = activeTheme.capabilities.includes("bingWallpaper")
    const recentThemes = readRecentThemes()
        .map((id) => THEME_DEFINITIONS.find((item) => item.id === id))
        .filter(
            (item): item is (typeof THEME_DEFINITIONS)[number] =>
                Boolean(item),
        )
    const visibleThemes = [
        activeTheme,
        ...recentThemes.filter((item) => item.id !== activeTheme.id),
    ].slice(0, RECENT_LIMIT)

    // 毛玻璃由性能模式联动控制：开启时强制关闭、关闭时恢复记忆状态
    useEffect(() => {
        const sync = () => setWidgetPrefs(readDesktopWidgetPrefs())
        window.addEventListener(DESKTOP_WIDGET_EVENT, sync)
        window.addEventListener("storage", sync)
        return () => {
            window.removeEventListener(DESKTOP_WIDGET_EVENT, sync)
            window.removeEventListener("storage", sync)
        }
    }, [])

    useEffect(() => {
        function onPerformance() {
            setPerformanceModeState(getPerformanceMode())
        }
        window.addEventListener(PERFORMANCE_MODE_EVENT, onPerformance)
        return () =>
            window.removeEventListener(PERFORMANCE_MODE_EVENT, onPerformance)
    }, [])

    // 侧栏风格可能被其他入口修改，监听事件保持选中态同步
    useEffect(() => {
        function onSidebarStyle() {
            setSidebarStyleState(readSidebarStyle())
        }
        window.addEventListener(SIDEBAR_STYLE_EVENT, onSidebarStyle)
        return () =>
            window.removeEventListener(SIDEBAR_STYLE_EVENT, onSidebarStyle)
    }, [])

    // Toast 位置/边距跨组件即时同步
    useEffect(() => {
        function onToastPrefs() {
            setToastPrefsState(readToastPrefs())
        }
        window.addEventListener(TOAST_PREFS_EVENT, onToastPrefs)
        return () =>
            window.removeEventListener(TOAST_PREFS_EVENT, onToastPrefs)
    }, [])

    useEffect(() => {
        function onLayout() {
            setLayout(getFullPlayerLayout())
            setDefaultLayout(getFullPlayerDefaultLayout())
        }
        function onChrome() {
            setChrome(getFullPlayerChrome())
        }
        window.addEventListener(LAYOUT_EVENT, onLayout)
        window.addEventListener(CHROME_EVENT, onChrome)
        return () => {
            window.removeEventListener(LAYOUT_EVENT, onLayout)
            window.removeEventListener(CHROME_EVENT, onChrome)
        }
    }, [])

    function handleLayoutPick(next: FullPlayerLayout) {
        setFullPlayerLayout(next)
        setLayout(next)
    }

    function handleDefaultLayoutPick(next: FullPlayerDefaultLayout) {
        setFullPlayerDefaultLayout(next)
        setDefaultLayout(next)
    }

    function handleLyricsAlign(next: LyricsAlign) {
        setFullPlayerChrome({ lyricsAlign: next })
        setChrome(getFullPlayerChrome())
    }

    // 滑杆用百分比整数，存储层统一按倍率收敛到步进
    function handleLyricsScalePercent(percent: number) {
        setFullPlayerChrome({ lyricsScale: percent / 100 })
        setChrome(getFullPlayerChrome())
    }

    function handleToastPrefs(patch: Partial<ToastPrefs>) {
        const next = { ...readToastPrefs(), ...patch }
        writeToastPrefs(next)
        setToastPrefsState(next)
    }

    async function handlePickBackground() {
        try {
            const cover = await pickCoverImage()
            if (!cover) {
                return
            }
            const url =
                coverPathToUrl(cover.originalPath) || cover.originalPath
            setBingWallpaper(false)
            setBackgroundUrl(url)
            notifySuccess("已设置背景")
        } catch (error) {
            notifyFromError("设置背景失败", error)
        }
    }

    function handleClearBackground() {
        setBingWallpaper(false)
        setBackgroundUrl("")
        notifySuccess("已清除背景")
    }

    // 必应每日壁纸：已有自定义背景图时不触发请求；否则拉取并应用（缓存一天）
    async function handleToggleBing(enabled: boolean) {
        if (enabled) {
            if (appearance.backgroundUrl) {
                setBingWallpaper(false)
                notifyWarning("已使用自定义背景图", {
                    description: "如需每日壁纸，请先清除背景",
                })
                return
            }
            setBingWallpaper(true)
            try {
                const hit = await fetchBingWallpaper(getNeteaseBaseUrl())
                if (hit) {
                    setBackgroundUrl(hit.url)
                    notifySuccess("已应用必应每日壁纸")
                } else {
                    setBingWallpaper(false)
                    notifyFromError("获取必应壁纸失败", new Error("无可用壁纸"))
                }
            } catch (error) {
                setBingWallpaper(false)
                notifyFromError("获取必应壁纸失败", error)
            }
            return
        }
        setBingWallpaper(false)
    }

    function pickView(
        current: ViewMode,
        next: ViewMode,
        apply: (mode: ViewMode) => void,
    ) {
        if (current !== next) {
            apply(next)
        }
    }

    return (
        <div className="space-y-3">
            <TabHeader
                title="外观"
                description="最近主题、字体、色调、材质与全屏播放模板"
            />
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <SettingsGroup
                    className="lg:col-span-2"
                    title="最近主题"
                    description={activeTheme.description}
                >
                    <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
                        {visibleThemes.map((item) => (
                            <ThemeCard
                                key={item.id}
                                theme={item}
                                mode={resolvedTheme}
                                active={themeStyle === item.id}
                                compact
                                onSelect={() => setThemeStyle(item.id)}
                            />
                        ))}
                    </div>
                    <p className="text-[13px] text-muted-foreground">
                        这里保留最近使用的四个主题，更多风格请前往设置中的主题
                    </p>
                </SettingsGroup>

                <SettingsGroup
                    className="lg:col-span-2"
                    title="全屏播放模板"
                    description={
                        FULL_PLAYER_LAYOUTS.find(
                            (item) => item.id === layout,
                        )?.description ?? "播放样式"
                    }
                >
                    <ChipRow>
                        {FULL_PLAYER_LAYOUTS.map((item) => (
                            <ChoiceChip
                                key={item.id}
                                active={layout === item.id}
                                onClick={() => handleLayoutPick(item.id)}
                                label={item.label}
                            />
                        ))}
                    </ChipRow>
                    <ChoiceRow label="默认模式">
                        {FULL_PLAYER_DEFAULT_LAYOUTS.map((item) => (
                            <ChoiceChip
                                key={item.id}
                                active={defaultLayout === item.id}
                                onClick={() =>
                                    handleDefaultLayoutPick(item.id)
                                }
                                label={item.label}
                            />
                        ))}
                    </ChoiceRow>
                    {layout === "lyrics" ? (
                        <ChoiceRow label="歌词对齐">
                            {LYRICS_ALIGNS.map((item) => (
                                <ChoiceChip
                                    key={item.id}
                                    active={chrome.lyricsAlign === item.id}
                                    onClick={() => handleLyricsAlign(item.id)}
                                    label={item.label}
                                />
                            ))}
                        </ChoiceRow>
                    ) : null}
                    <SliderField
                        label="歌词缩放"
                        display={`${Math.round(chrome.lyricsScale * 100)}%`}
                        min={Math.round(LYRICS_SCALE_MIN * 100)}
                        max={Math.round(LYRICS_SCALE_MAX * 100)}
                        step={Math.round(LYRICS_SCALE_STEP * 100)}
                        value={Math.round(chrome.lyricsScale * 100)}
                        onChange={handleLyricsScalePercent}
                    />
                </SettingsGroup>

                {!isAndroid() ? (
                <SettingsGroup
                    className="lg:col-span-2"
                    title="桌面歌词与迷你播放器"
                    description="独立小窗的配色、字号与对齐，改完立即生效"
                >
                    <ChoiceRow label="样式预设">
                        {DESKTOP_WIDGET_THEMES.map((item) => (
                            <ChoiceChip
                                key={item}
                                active={widgetPrefs.theme === item}
                                onClick={() =>
                                    setWidgetPrefs(
                                        setDesktopWidgetPrefs({ theme: item }),
                                    )
                                }
                                label={WIDGET_THEME_LABELS[item]}
                            />
                        ))}
                    </ChoiceRow>
                    <ChoiceRow label="歌词对齐">
                        <ChoiceChip
                            active={widgetPrefs.align === "center"}
                            onClick={() =>
                                setWidgetPrefs(
                                    setDesktopWidgetPrefs({ align: "center" }),
                                )
                            }
                            label="居中"
                        />
                        <ChoiceChip
                            active={widgetPrefs.align === "left"}
                            onClick={() =>
                                setWidgetPrefs(
                                    setDesktopWidgetPrefs({ align: "left" }),
                                )
                            }
                            label="左对齐"
                        />
                    </ChoiceRow>
                    <ChoiceRow label="歌词字号">
                        {DESKTOP_WIDGET_FONT_SCALES.map((scale) => (
                            <ChoiceChip
                                key={scale}
                                active={widgetPrefs.fontScale === scale}
                                onClick={() =>
                                    setWidgetPrefs(
                                        setDesktopWidgetPrefs({
                                            fontScale: scale,
                                        }),
                                    )
                                }
                                label={WIDGET_FONT_LABELS[scale] ?? String(scale)}
                            />
                        ))}
                    </ChoiceRow>
                    <SwitchRow
                        title="显示译文"
                        description="关闭后只显示原文歌词"
                        checked={widgetPrefs.showTranslation}
                        onCheckedChange={(checked: boolean) =>
                            setWidgetPrefs(
                                setDesktopWidgetPrefs({
                                    showTranslation: checked,
                                }),
                            )
                        }
                    />
                </SettingsGroup>
                ) : null}

                <SettingsGroup
                    title="明暗与色调"
                    description="明暗模式与强调色"
                >
                    <ChipRow>
                        <ChoiceChip
                            active={theme === "system"}
                            onClick={() => setTheme("system")}
                            label="系统"
                        />
                        <ChoiceChip
                            active={theme === "light"}
                            onClick={() => setTheme("light")}
                            label="浅色"
                        />
                        <ChoiceChip
                            active={theme === "dark"}
                            onClick={() => setTheme("dark")}
                            label="深色"
                        />
                    </ChipRow>
                    <ChoiceRow label="调色范围">
                        <ChoiceChip
                            active={appearance.tintScope === "accent"}
                            onClick={() => setTintScope("accent")}
                            label="强调色"
                        />
                        <ChoiceChip
                            active={appearance.tintScope === "global"}
                            onClick={() => setTintScope("global")}
                            label="全局色调"
                        />
                    </ChoiceRow>
                    <p className="text-[13px] text-muted-foreground">
                        {appearance.tintScope === "global"
                            ? "背景、卡片、侧栏与玻璃材质使用低彩度染色"
                            : "仅影响按钮、选中态、焦点与图表等强调元素"}
                    </p>
                    {/* 色板自带颜色，不套分段控件的底色；数量多时必须换行，否则小屏横向溢出 */}
                    <div className="flex flex-wrap items-center gap-2.5">
                        {ACCENT_OPTIONS.map((option) => {
                            const active = appearance.accent === option.id
                            return (
                                <button
                                    key={option.id}
                                    type="button"
                                    title={option.label}
                                    aria-label={option.label}
                                    aria-pressed={active}
                                    onClick={() => setAccent(option.id)}
                                    className={cn(
                                        "size-8 cursor-pointer rounded-full transition-transform",
                                        "ring-offset-2 ring-offset-background active:scale-95",
                                        active
                                            ? "ring-2 ring-foreground/80"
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
                            title="自定义"
                            aria-label="自定义"
                            aria-pressed={customActive}
                            onClick={() => setCustomHue(appearance.customHue)}
                            className={cn(
                                "relative size-8 cursor-pointer overflow-hidden rounded-full transition-transform",
                                "ring-offset-2 ring-offset-background active:scale-95",
                                customActive
                                    ? "ring-2 ring-foreground/80"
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
                    <label className="block space-y-2">
                        <div className="flex items-center justify-between text-[13px] text-muted-foreground">
                            <span>自定义色相</span>
                            <span className="tabular-nums flex items-center gap-2">
                                <span
                                    className="inline-block size-3 rounded-full ring-1 ring-foreground/10"
                                    style={{
                                        background: accentSwatch(activeHue),
                                    }}
                                />
                                {activeHue}°
                            </span>
                        </div>
                        <input
                            type="range"
                            min={0}
                            max={359}
                            step={1}
                            value={activeHue}
                            onChange={(event) =>
                                setCustomHue(Number(event.currentTarget.value))
                            }
                            className="progress-range w-full"
                            aria-label="自定义色相"
                        />
                        <div
                            className="h-2 w-full rounded-full"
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
                    </label>
                </SettingsGroup>

                <SettingsGroup
                    className="lg:col-span-2"
                    title="内容宽度"
                    description="主内容区域宽度：全宽占满主内容并保留四边 20px 边距"
                >
                    <ContentWidthControl />
                </SettingsGroup>

                <SettingsGroup title="界面布局" description="标题栏、侧栏、资料库与通知">
                    {!nativeMacOS ? (
                        <ChoiceRow label="标题栏样式">
                            <ChoiceChip
                                active={titleBarStyle === "mac"}
                                onClick={() => onTitleBarStyleChange("mac")}
                                label="MAC"
                            />
                            <ChoiceChip
                                active={titleBarStyle === "windows"}
                                onClick={() => onTitleBarStyleChange("windows")}
                                label="Windows"
                            />
                        </ChoiceRow>
                    ) : null}
                    <ChoiceRow label="侧栏样式">
                        <ChoiceChip
                            active={sidebarStyle === "compact"}
                            onClick={() => {
                                setSidebarStyle("compact")
                                setSidebarStyleState("compact")
                            }}
                            label="紧凑"
                        />
                        <ChoiceChip
                            active={sidebarStyle === "classic"}
                            onClick={() => {
                                setSidebarStyle("classic")
                                setSidebarStyleState("classic")
                            }}
                            label="经典"
                        />
                    </ChoiceRow>
                    <ChoiceRow label="歌单展示">
                        <ChoiceChip
                            active={playlistView === "card"}
                            onClick={() =>
                                pickView(playlistView, "card", setPlaylistView)
                            }
                            label="卡片"
                        />
                        <ChoiceChip
                            active={playlistView === "list"}
                            onClick={() =>
                                pickView(playlistView, "list", setPlaylistView)
                            }
                            label="列表"
                        />
                    </ChoiceRow>
                    <ChoiceRow label="歌单歌曲">
                        <ChoiceChip
                            active={playlistTracksView === "card"}
                            onClick={() =>
                                pickView(
                                    playlistTracksView,
                                    "card",
                                    setPlaylistTracksView,
                                )
                            }
                            label="卡片"
                        />
                        <ChoiceChip
                            active={playlistTracksView === "list"}
                            onClick={() =>
                                pickView(
                                    playlistTracksView,
                                    "list",
                                    setPlaylistTracksView,
                                )
                            }
                            label="列表"
                        />
                    </ChoiceRow>
                    <ChoiceRow label="通知位置">
                        {TOAST_POSITIONS.map((item) => (
                            <ChoiceChip
                                key={item.id}
                                label={item.label}
                                active={toastPrefs.position === item.id}
                                onClick={() =>
                                    handleToastPrefs({ position: item.id })
                                }
                            />
                        ))}
                    </ChoiceRow>
                    <SliderField
                        label="通知边距"
                        display={`${toastPrefs.margin}px`}
                        min={0}
                        max={48}
                        step={2}
                        value={toastPrefs.margin}
                        onChange={(margin) => handleToastPrefs({ margin })}
                    />
                </SettingsGroup>

                <SettingsGroup
                    className="lg:col-span-2"
                    title="字体"
                    description="主题字体跟随外观，也可以使用本机字体文件"
                >
                    <FontSettings />
                </SettingsGroup>

                <SettingsGroup
                    className="lg:col-span-2"
                    title="材质与背景"
                    description={
                        supportsGlass
                            ? "性能模式下毛玻璃强制关闭"
                            : "当前主题使用实体表面，不启用毛玻璃"
                    }
                >
                    <SwitchRow
                        title="常驻毛玻璃"
                        checked={appearance.materialGlass}
                        disabled={performanceMode || !supportsGlass}
                        onCheckedChange={setMaterialGlass}
                    />
                    <SliderField
                        label="玻璃透明度"
                        display={`${Math.round(
                            appearance.glassOpacity * 100,
                        )}%`}
                        min={0.35}
                        max={0.9}
                        step={0.01}
                        value={appearance.glassOpacity}
                        disabled={performanceMode || !supportsGlass}
                        onChange={setGlassOpacity}
                    />
                    <SliderField
                        label="玻璃模糊"
                        display={`${Math.round(appearance.glassBlur)}px`}
                        min={8}
                        max={48}
                        step={1}
                        value={appearance.glassBlur}
                        disabled={performanceMode || !supportsGlass}
                        onChange={setGlassBlur}
                    />
                    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
                        <div className="flex min-w-0 items-center gap-3">
                            <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-[14px] bg-[var(--surface-fill)] ring-1 ring-foreground/10">
                                {appearance.backgroundUrl ? (
                                    <img
                                        src={appearance.backgroundUrl}
                                        alt=""
                                        width={48}
                                        height={48}
                                        loading="lazy"
                                        decoding="async"
                                        draggable={false}
                                        className="size-full object-cover"
                                    />
                                ) : (
                                    <ImageIcon
                                        aria-hidden
                                        className="size-4 text-muted-foreground"
                                    />
                                )}
                            </span>
                            <div className="min-w-0">
                                <p className="text-sm font-medium">背景图</p>
                                <p className="mt-0.5 text-sm text-muted-foreground">
                                    {appearance.bingWallpaper
                                        ? "必应每日壁纸"
                                        : appearance.backgroundUrl
                                            ? "自定义图片"
                                            : "未设置，使用默认背景"}
                                </p>
                            </div>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <ActionButton
                                variant="primary"
                                icon={<ImagePlus className="size-3.5" />}
                                disabled={!supportsBackground}
                                onClick={() => void handlePickBackground()}
                            >
                                {appearance.backgroundUrl ? "更换图片" : "选择图片"}
                            </ActionButton>
                            {appearance.backgroundUrl ? (
                                <ActionButton
                                    variant="danger"
                                    icon={<Trash2 className="size-3.5" />}
                                    disabled={!supportsBackground}
                                    onClick={handleClearBackground}
                                >
                                    清除
                                </ActionButton>
                            ) : null}
                        </div>
                    </div>
                    <SwitchRow
                        title="必应每日壁纸"
                        description={
                            appearance.backgroundUrl
                                ? "已使用自定义背景图，不会请求必应"
                                : "每日自动更新必应官方壁纸（本地缓存一天）"
                        }
                        checked={appearance.bingWallpaper}
                        disabled={
                            !supportsBing ||
                            !appearance.bingWallpaper &&
                            Boolean(appearance.backgroundUrl)
                        }
                        onCheckedChange={(value) => void handleToggleBing(value)}
                    />
                    <SliderField
                        label="不透明度"
                        display={`${Math.round(
                            appearance.backgroundOpacity * 100,
                        )}%`}
                        min={0}
                        max={1}
                        step={0.05}
                        value={appearance.backgroundOpacity}
                        disabled={!supportsBackground}
                        onChange={setBackgroundOpacity}
                    />
                    <SliderField
                        label="模糊"
                        display={`${Math.round(appearance.backgroundBlur)}px`}
                        min={0}
                        max={40}
                        step={1}
                        value={appearance.backgroundBlur}
                        disabled={!supportsBackground}
                        onChange={setBackgroundBlur}
                    />
                    {!supportsBackground ? (
                        <p className="text-[13px] text-muted-foreground">
                            当前主题保持原生桌面表面，背景图与必应壁纸暂时停用
                        </p>
                    ) : null}
                </SettingsGroup>
            </div>
        </div>
    )
}

export { AppearanceTab }
