import { invoke } from "@tauri-apps/api/core"
import { memo, useEffect, useMemo, useRef, useState } from "react"

import { LyricsSkeleton } from "@/components/music/loading-skeletons"
import { usePlayer } from "@/hooks/use-player"
import {
    findActiveLyricIndex,
    parseLyricText,
    type LyricLine,
} from "@/lib/lyric/parse"
import {
    getLyricOverride,
    getLyricTranslationOverride,
    LYRIC_OVERRIDE_EVENT,
} from "@/lib/lyric/overrides"
import {
    fetchLyricLines,
    mergeTranslatedLyrics,
} from "@/lib/netease/lyric"
import { usePlaybackTick } from "@/lib/player/playback-tick"
import { fetchQishuiLyric } from "@/lib/qishui/client"
import { parseQishuiKrc } from "@/lib/qishui/lyrics"
import { PLAYER_PREFS_EVENT, getPlayerPreferences } from "@/lib/player/playback-prefs"
import type { Track } from "@/lib/types"
import { cn } from "@/lib/utils"

type LyricsAlign = "left" | "center" | "right"

type LyricsViewProps = {
    variant?: "compact" | "full"
    /** false 时不拉接口，用于面板关闭 */
    active?: boolean
    align?: LyricsAlign
    /** 全屏歌词缩放倍率，1 为原始字号，紧凑变体不受影响 */
    scale?: number
    className?: string
    listClassName?: string
}

// 全屏歌词排版基准值，缩放时按倍率换算，行距与译文间距同步伸缩
const FULL_LINE_FONT_PX = 18
const FULL_TRANSLATION_FONT_PX = 14
const FULL_LINE_PAD_Y_PX = 6
const FULL_TRANSLATION_GAP_PX = 4
const FULL_LINE_GAP_PX = 16

function isTauriRuntime(): boolean {
    return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
}

// 任一步得到非空行即返回；空则继续下一条源
async function loadLocalLyricLines(track: Track): Promise<LyricLine[]> {
    if (track.lyricText?.trim()) {
        const lines = parseLyricText(track.lyricText)
        if (lines.length > 0) {
            return lines
        }
    }
    if (track.lrcPath && isTauriRuntime()) {
        try {
            const text = await invoke<string>("read_text_file", {
                path: track.lrcPath,
            })
            const lines = parseLyricText(text)
            if (lines.length > 0) {
                return lines
            }
        } catch {
        }
    }
    if (track.filePath && isTauriRuntime()) {
        for (const path of sidecarLrcCandidates(track.filePath)) {
            try {
                const text = await invoke<string>("read_text_file", { path })
                const lines = parseLyricText(text)
                if (lines.length > 0) {
                    return lines
                }
            } catch {
            }
        }
    }
    return []
}

function sidecarLrcCandidates(filePath: string): string[] {
    const match = /^(.*[\\/])?([^\\/]+?)(\.[^.\\/]+)?$/.exec(filePath)
    if (!match) {
        return []
    }
    const dir = match[1] ?? ""
    const stem = match[2] ?? ""
    return [
        `${dir}${stem}.lrc`,
        `${dir}${stem}.LRC`,
        `${dir}${stem}.zh.lrc`,
        `${dir}${stem}.lrc.zh`,
        `${dir}${stem}.chs.lrc`,
        `${dir}${stem}.cht.lrc`,
    ]
}

// 单行歌词独立 memo：进度 tick 只重渲激活行，其余行复用 DOM 不重建
type LyricLineButtonProps = {
    line: LyricLine
    index: number
    isActive: boolean
    isFull: boolean
    timedLyrics: boolean
    align: LyricsAlign
    scale: number
    onSeek: (ms: number) => void
}

const LyricLineButton = memo(function LyricLineButton({
    line,
    index,
    isActive,
    isFull,
    timedLyrics,
    align,
    scale,
    onSeek,
}: LyricLineButtonProps) {
    const textAlignClass =
        align === "center"
            ? "text-center"
            : align === "right"
              ? "text-right"
              : "text-left"
    return (
        <button
            type="button"
            data-lyric-index={index}
            onClick={() => {
                if (timedLyrics && line.timeMs > 0) {
                    onSeek(line.timeMs)
                }
            }}
            className={cn(
                "block w-full transition-colors",
                textAlignClass,
                timedLyrics ? "cursor-pointer" : "cursor-default",
                isFull
                    ? "rounded-xl px-3 leading-snug tracking-[-0.01em]"
                    : "rounded-lg px-2 py-1 text-[13px] leading-snug",
                isActive
                    ? "font-semibold text-foreground"
                    : "font-normal text-muted-foreground hover:text-foreground/80",
            )}
            style={
                isFull
                    ? {
                          fontSize: `${FULL_LINE_FONT_PX * scale}px`,
                          paddingTop: `${FULL_LINE_PAD_Y_PX * scale}px`,
                          paddingBottom: `${FULL_LINE_PAD_Y_PX * scale}px`,
                      }
                    : undefined
            }
        >
            <span className="block w-full">{line.text}</span>
            {line.translation ? (
                <span
                    className={cn(
                        "block w-full font-normal",
                        isFull ? "leading-snug" : "mt-0.5 text-[11px] leading-snug",
                        isActive
                            ? "text-muted-foreground"
                            : "text-muted-foreground/60",
                    )}
                    style={
                        isFull
                            ? {
                                  fontSize: `${FULL_TRANSLATION_FONT_PX * scale}px`,
                                  marginTop: `${FULL_TRANSLATION_GAP_PX * scale}px`,
                              }
                            : undefined
                    }
                >
                    {line.translation}
                </span>
            ) : null}
        </button>
    )
})

function LyricsView({
    variant = "compact",
    active = true,
    align = "left",
    scale = 1,
    className,
    listClassName,
}: LyricsViewProps) {
    const { currentTrack, seek } = usePlayer()
    // inactive（面板未开/封面页）时冻结 tick，避免每 200ms 白渲
    const { positionMs } = usePlaybackTick(active)
    const [lines, setLines] = useState<LyricLine[]>([])
    const [status, setStatus] = useState<"idle" | "loading" | "empty" | "error" | "ready">(
        "idle",
    )
    const [overrideTick, setOverrideTick] = useState(0)
    const [prefsTick, setPrefsTick] = useState(0)
    const listRef = useRef<HTMLDivElement>(null)
    const isFull = variant === "full"
    const timedLyrics = useMemo(
        () => lines.some((line) => line.timeMs > 0),
        [lines],
    )
    const activeIndex = useMemo(
        // 未计时歌词直接免算；timed 判定只在 lines 变化时重算，避免每 tick 全量遍历
        () => (timedLyrics ? findActiveLyricIndex(lines, positionMs) : -1),
        [lines, positionMs, timedLyrics],
    )
    const textAlignClass =
        align === "center" ? "text-center" : align === "right" ? "text-right" : "text-left"

    useEffect(() => {
        function onOverride() {
            setOverrideTick((n) => n + 1)
        }
        window.addEventListener(LYRIC_OVERRIDE_EVENT, onOverride)
        return () => window.removeEventListener(LYRIC_OVERRIDE_EVENT, onOverride)
    }, [])

    // 翻译歌词开关变化时重新加载
    useEffect(() => {
        function onPrefs() {
            setPrefsTick((n) => n + 1)
        }
        window.addEventListener(PLAYER_PREFS_EVENT, onPrefs)
        return () => window.removeEventListener(PLAYER_PREFS_EVENT, onPrefs)
    }, [])

    useEffect(() => {
        if (!active || !currentTrack) {
            return
        }

        let cancelled = false
        setStatus("loading")
        setLines([])

        const load = async () => {
            try {
                const override = getLyricOverride(currentTrack.id)
                if (override) {
                    const translation = getLyricTranslationOverride(
                        currentTrack.id,
                    )
                    const result = mergeTranslatedLyrics(
                        parseLyricText(override),
                        translation ? parseLyricText(translation) : [],
                    )
                    if (cancelled) {
                        return
                    }
                    setLines(result)
                    setStatus(result.length > 0 ? "ready" : "empty")
                    return
                }

 if (currentTrack.source === "qishui" && /^\d+$/.test(currentTrack.id)) {
                    const raw = await fetchQishuiLyric(currentTrack.id)
                    const krc = parseQishuiKrc(raw)
                    const result = krc.length > 0 ? krc : parseLyricText(raw)
                    if (cancelled) {
                        return
                    }
                    setLines(result)
                    setStatus(result.length > 0 ? "ready" : "empty")
                    return
                }

 if (currentTrack.source === "bilibili") {
 setLines([])
 setStatus("empty")
 return
 }

 if (currentTrack.source === "local") {
                    const result = await loadLocalLyricLines(currentTrack)
                    if (cancelled) {
                        return
                    }
                    setLines(result)
                    setStatus(result.length > 0 ? "ready" : "empty")
                    return
                }

                if (currentTrack.source === "netease" && /^\d+$/.test(currentTrack.id)) {
                    const remote = await fetchLyricLines(
                        currentTrack.id,
                        getPlayerPreferences().showLyricTranslation,
                    )
                    const result =
                        remote.length > 0
                            ? remote
                            : parseLyricText(currentTrack.lyricText ?? "")
                    if (cancelled) {
                        return
                    }
                    setLines(result)
                    setStatus(result.length > 0 ? "ready" : "empty")
                    return
                }

                if (!cancelled) {
                    setLines([])
                    setStatus("empty")
                }
            } catch {
                if (!cancelled) {
                    setLines([])
                    setStatus("error")
                }
            }
        }

        void load()

        return () => {
            cancelled = true
        }
    }, [
        active,
        currentTrack?.id,
        currentTrack?.source,
        currentTrack?.lyricText,
        currentTrack?.lrcPath,
        currentTrack?.filePath,
        overrideTick,
        prefsTick,
    ])

    useEffect(() => {
        if (!active || activeIndex < 0 || !listRef.current || !timedLyrics) {
            return
        }
        const node = listRef.current.querySelector<HTMLElement>(
            `[data-lyric-index="${activeIndex}"]`,
        )
        node?.scrollIntoView({ block: "center", behavior: "auto" })
    }, [activeIndex, active, timedLyrics])

    const showSkeleton = Boolean(currentTrack) && status === "loading"
    const message = !currentTrack
        ? "播放歌曲后显示歌词"
        : status === "error"
          ? "歌词获取失败"
          : status === "empty" || (status === "ready" && lines.length === 0)
            ? "暂无歌词"
            : null

    return (
        <div className={cn("flex min-h-0 min-w-0 flex-col", className)}>
            <div
                ref={listRef}
                data-sheet-scroll
                className={cn(
                    "apple-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain",
                    isFull ? "px-4 py-6 sm:px-8" : "px-6 py-4",
                    (message || showSkeleton) && "flex items-center justify-center",
                    listClassName,
                )}
            >
                {showSkeleton ? (
                    <LyricsSkeleton />
                ) : message ? (
                    <p className="text-center text-[13px] text-muted-foreground">{message}</p>
                ) : (
                    <div
                        className={cn(
                            "mx-auto w-full",
                            isFull ? "flex max-w-2xl flex-col" : "space-y-2",
                            textAlignClass,
                        )}
                        style={
                            isFull
                                ? { gap: `${FULL_LINE_GAP_PX * scale}px` }
                                : undefined
                        }
                    >
                        {lines.map((line, index) => (
                            <LyricLineButton
                                key={`${line.timeMs}-${index}`}
                                line={line}
                                index={index}
                                isActive={timedLyrics && index === activeIndex}
                                isFull={isFull}
                                timedLyrics={timedLyrics}
                                align={align}
                                scale={scale}
                                onSeek={seek}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    )
}

export { LyricsView }
