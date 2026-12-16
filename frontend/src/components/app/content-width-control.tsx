import { useEffect, useState, type CSSProperties } from "react"

import {
    CONTENT_WIDTH_EVENT,
    CONTENT_WIDTH_MAX,
    CONTENT_WIDTH_MIN,
    CONTENT_WIDTH_OPTIONS,
    CONTENT_WIDTH_STEP,
    readContentWidthPrefs,
    writeContentWidthPrefs,
    type ContentWidthPrefs,
} from "@/lib/appearance/content-width"
import { cn } from "@/lib/utils"

function ContentWidthControl({ compact = false }: { compact?: boolean }) {
    const [prefs, setPrefs] = useState<ContentWidthPrefs>(() => readContentWidthPrefs())

    useEffect(() => {
        const sync = () => setPrefs(readContentWidthPrefs())
        window.addEventListener(CONTENT_WIDTH_EVENT, sync)
        return () => window.removeEventListener(CONTENT_WIDTH_EVENT, sync)
    }, [])

    function update(patch: Partial<ContentWidthPrefs>) {
        setPrefs(writeContentWidthPrefs(patch))
    }

    return (
        <div className="space-y-2" onClick={(event) => event.stopPropagation()}>
            <div
                role="group"
                aria-label="内容宽度"
                className={cn(
                    "grid gap-1 rounded-xl bg-[var(--surface-fill)] p-1",
                    compact ? "grid-cols-4" : "w-full max-w-md grid-cols-4",
                )}
            >
                {CONTENT_WIDTH_OPTIONS.map((option) => {
                    const active = prefs.mode === option.id
                    return (
                        <button
                            key={option.id}
                            type="button"
                            title={option.hint}
                            aria-pressed={active}
                            onClick={() => update({ mode: option.id })}
                            className={cn(
                                "h-7 cursor-pointer rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-colors",
                                active
                                    ? "bg-foreground text-background shadow-sm"
                                    : "text-muted-foreground hover:text-foreground",
                            )}
                        >
                            {option.label}
                        </button>
                    )
                })}
            </div>
            {prefs.mode === "custom" ? (
                <div className={cn("space-y-1.5", compact ? "px-1" : "max-w-md")}>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>自定义宽度</span>
                        <span className="tabular-nums">{prefs.customWidth}px</span>
                    </div>
                    <input
                        type="range"
                        min={CONTENT_WIDTH_MIN}
                        max={CONTENT_WIDTH_MAX}
                        step={CONTENT_WIDTH_STEP}
                        value={prefs.customWidth}
                        onChange={(event) =>
                            update({
                                mode: "custom",
                                customWidth: Number(event.currentTarget.value),
                            })
                        }
                        aria-label="自定义内容宽度"
                        className="progress-range w-full"
                        style={
                            {
                                "--progress": `${
                                    ((prefs.customWidth - CONTENT_WIDTH_MIN) /
                                        (CONTENT_WIDTH_MAX - CONTENT_WIDTH_MIN)) *
                                    100
                                }%`,
                            } as CSSProperties
                        }
                    />
                </div>
            ) : (
                <p className={cn("text-[11px] text-muted-foreground", compact ? "px-1" : "")}>
                    {CONTENT_WIDTH_OPTIONS.find((item) => item.id === prefs.mode)?.hint}
                </p>
            )}
        </div>
    )
}

export { ContentWidthControl }
