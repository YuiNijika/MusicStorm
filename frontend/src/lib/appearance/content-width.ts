const STORAGE_KEY = ["musicstorm", "content-width"].join("-")
const EVENT = "musicstorm:content-width-change"

type ContentWidthMode = "full" | "half" | "narrow" | "custom"

type ContentWidthPrefs = {
    mode: ContentWidthMode
    customWidth: number
}

const CONTENT_WIDTH_MIN = 480
const CONTENT_WIDTH_MAX = 2400
const CONTENT_WIDTH_STEP = 20
const DEFAULT_PREFS: ContentWidthPrefs = {
    mode: "custom",
    customWidth: 1200,
}

const CONTENT_WIDTH_OPTIONS: Array<{ id: ContentWidthMode; label: string; hint: string }> = [
    { id: "full", label: "全宽", hint: "占满主内容，四边各留 20px" },
    { id: "half", label: "半宽", hint: "主内容一半宽度" },
    { id: "narrow", label: "窄", hint: "760px 聚焦阅读宽度" },
    { id: "custom", label: "自定义", hint: "自定义像素宽度" },
]

function clampWidth(value: number): number {
    if (!Number.isFinite(value)) return DEFAULT_PREFS.customWidth
    const rounded = Math.round(value / CONTENT_WIDTH_STEP) * CONTENT_WIDTH_STEP
    return Math.min(CONTENT_WIDTH_MAX, Math.max(CONTENT_WIDTH_MIN, rounded))
}

function isContentWidthMode(value: unknown): value is ContentWidthMode {
    return value === "full" || value === "half" || value === "narrow" || value === "custom"
}

function readContentWidthPrefs(): ContentWidthPrefs {
    if (typeof window === "undefined") return { ...DEFAULT_PREFS }
    try {
        const raw = window.localStorage.getItem(STORAGE_KEY)
        if (!raw) return { ...DEFAULT_PREFS }
        const parsed = JSON.parse(raw) as Partial<ContentWidthPrefs>
        return {
            mode: isContentWidthMode(parsed.mode) ? parsed.mode : DEFAULT_PREFS.mode,
            customWidth:
                typeof parsed.customWidth === "number"
                    ? clampWidth(parsed.customWidth)
                    : DEFAULT_PREFS.customWidth,
        }
    } catch {
        return { ...DEFAULT_PREFS }
    }
}

function applyContentWidthToDom(prefs: ContentWidthPrefs): void {
    if (typeof document === "undefined") return
    const root = document.documentElement
    root.dataset.contentWidth = prefs.mode
    root.style.setProperty("--content-custom-width", `${clampWidth(prefs.customWidth)}px`)
}

function writeContentWidthPrefs(patch: Partial<ContentWidthPrefs>): ContentWidthPrefs {
    const prev = readContentWidthPrefs()
    const next: ContentWidthPrefs = {
        mode: patch.mode && isContentWidthMode(patch.mode) ? patch.mode : prev.mode,
        customWidth:
            patch.customWidth !== undefined
                ? clampWidth(patch.customWidth)
                : prev.customWidth,
    }
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
        // 存储不可用时本次会话仍然生效
    }
    applyContentWidthToDom(next)
    window.dispatchEvent(new CustomEvent<ContentWidthPrefs>(EVENT, { detail: next }))
    return next
}

export {
    CONTENT_WIDTH_MAX,
    CONTENT_WIDTH_MIN,
    CONTENT_WIDTH_OPTIONS,
    CONTENT_WIDTH_STEP,
    EVENT as CONTENT_WIDTH_EVENT,
    applyContentWidthToDom,
    clampWidth,
    readContentWidthPrefs,
    writeContentWidthPrefs,
}
export type { ContentWidthMode, ContentWidthPrefs }
