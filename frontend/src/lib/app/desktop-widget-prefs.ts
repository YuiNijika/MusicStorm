// 桌面歌词 / 迷你播放器的外观偏好：单一 localStorage 真相源，两个小窗与设置页共用。
// 小窗是独立 webview，同源不同窗口，靠 storage 事件跨窗口同步。

const STORAGE_KEY = "musicstorm-desktop-widget-prefs"
const DESKTOP_WIDGET_EVENT = "musicstorm-desktop-widget-prefs-change"

/** 面板配色预设，两个小窗共用同一套语义变量 */
type WidgetTheme = "glass" | "light" | "ink" | "aurora"
type WidgetAlign = "center" | "left"

type DesktopWidgetPrefs = {
    theme: WidgetTheme
    /** 歌词字号倍率，1 为基准（18px） */
    fontScale: number
    align: WidgetAlign
    /** 是否显示译文行 */
    showTranslation: boolean
}

const DEFAULT_PREFS: DesktopWidgetPrefs = {
    theme: "glass",
    fontScale: 1,
    align: "center",
    showTranslation: true,
}

const WIDGET_THEMES: WidgetTheme[] = ["glass", "light", "ink", "aurora"]
const FONT_SCALES = [0.85, 1, 1.15, 1.3]

function isTheme(value: unknown): value is WidgetTheme {
    return typeof value === "string" && (WIDGET_THEMES as string[]).includes(value)
}

function normalize(raw: unknown): DesktopWidgetPrefs {
    if (!raw || typeof raw !== "object") {
        return { ...DEFAULT_PREFS }
    }
    const value = raw as Record<string, unknown>
    const fontScale = Number(value.fontScale)
    return {
        theme: isTheme(value.theme) ? value.theme : DEFAULT_PREFS.theme,
        fontScale: FONT_SCALES.includes(fontScale)
            ? fontScale
            : DEFAULT_PREFS.fontScale,
        align: value.align === "left" ? "left" : "center",
        showTranslation:
            typeof value.showTranslation === "boolean"
                ? value.showTranslation
                : DEFAULT_PREFS.showTranslation,
    }
}

function readDesktopWidgetPrefs(): DesktopWidgetPrefs {
    if (typeof window === "undefined") {
        return { ...DEFAULT_PREFS }
    }
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        return raw ? normalize(JSON.parse(raw)) : { ...DEFAULT_PREFS }
    } catch {
        return { ...DEFAULT_PREFS }
    }
}

function writeDesktopWidgetPrefs(
    next: DesktopWidgetPrefs,
): DesktopWidgetPrefs {
    const normalized = normalize(next)
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized))
    } catch {
        // 存储不可用时至少让当前窗口按新值渲染
    }
    window.dispatchEvent(new Event(DESKTOP_WIDGET_EVENT))
    return normalized
}

function setDesktopWidgetPrefs(
    patch: Partial<DesktopWidgetPrefs>,
): DesktopWidgetPrefs {
    return writeDesktopWidgetPrefs({ ...readDesktopWidgetPrefs(), ...patch })
}

/** 把偏好写成 CSS 变量，页面只认变量，不再关心具体预设 */
function applyDesktopWidgetPrefs(
    prefs: DesktopWidgetPrefs,
    root: HTMLElement = document.documentElement,
): void {
    root.dataset.widgetTheme = prefs.theme
    root.dataset.widgetAlign = prefs.align
    root.style.setProperty("--widget-scale", String(prefs.fontScale))
    root.style.setProperty(
        "--widget-translation",
        prefs.showTranslation ? "block" : "none",
    )
}

/** 订阅偏好变化：本窗口事件 + 跨窗口 storage 事件都收敛到一次回调 */
function subscribeDesktopWidgetPrefs(
    listener: (prefs: DesktopWidgetPrefs) => void,
): () => void {
    const notify = () => listener(readDesktopWidgetPrefs())
    const onStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === STORAGE_KEY) {
            notify()
        }
    }
    window.addEventListener(DESKTOP_WIDGET_EVENT, notify)
    window.addEventListener("storage", onStorage)
    return () => {
        window.removeEventListener(DESKTOP_WIDGET_EVENT, notify)
        window.removeEventListener("storage", onStorage)
    }
}

export {
    DEFAULT_PREFS as DEFAULT_DESKTOP_WIDGET_PREFS,
    DESKTOP_WIDGET_EVENT,
    FONT_SCALES as DESKTOP_WIDGET_FONT_SCALES,
    WIDGET_THEMES as DESKTOP_WIDGET_THEMES,
    applyDesktopWidgetPrefs,
    readDesktopWidgetPrefs,
    setDesktopWidgetPrefs,
    subscribeDesktopWidgetPrefs,
}
export type { DesktopWidgetPrefs, WidgetAlign, WidgetTheme }
