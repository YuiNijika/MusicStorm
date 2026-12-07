import { useCallback, useEffect, useState } from "react"
import { Loader2, Music2, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { formatDuration } from "@/lib/format"
import {
    setLyricOverride,
    setLyricTranslationOverride,
} from "@/lib/lyric/overrides"
import { fetchLyricBundle } from "@/lib/netease/lyric"
import { searchNeteaseTracks } from "@/lib/netease/search"
import { notifyError, notifyInfo, notifySuccess } from "@/lib/notify"
import type { Track } from "@/lib/types"

type NeteaseLyricMatchDialogProps = {
    track: Track | null
    open: boolean
    onOpenChange: (open: boolean) => void
}

function defaultQuery(track: Track): string {
    return [track.title, track.artist]
        .filter((value) => value && value !== "未知艺人")
        .join(" ")
}

// 从网易云挑一首歌的歌词，写到本地覆盖里：B 站 / 本地曲目本身没有歌词来源
function NeteaseLyricMatchDialog({
    track,
    open,
    onOpenChange,
}: NeteaseLyricMatchDialogProps) {
    const [keyword, setKeyword] = useState("")
    const [results, setResults] = useState<Track[]>([])
    const [loading, setLoading] = useState(false)
    const [applyingId, setApplyingId] = useState<string | null>(null)
    const [error, setError] = useState("")

    const search = useCallback(async (query: string) => {
        const trimmed = query.trim()
        if (!trimmed) {
            setResults([])
            return
        }
        setLoading(true)
        setError("")
        try {
            setResults(await searchNeteaseTracks(trimmed, 12))
        } catch (reason) {
            setError(
                reason instanceof Error
                    ? reason.message
                    : "搜索失败，请稍后重试",
            )
            setResults([])
        } finally {
            setLoading(false)
        }
    }, [])

    useEffect(() => {
        if (!open || !track) {
            return
        }
        const initial = defaultQuery(track)
        setKeyword(initial)
        setResults([])
        setError("")
        void search(initial)
    }, [open, track, search])

    async function handlePick(candidate: Track) {
        if (!track) {
            return
        }
        setApplyingId(candidate.id)
        try {
            const bundle = await fetchLyricBundle(candidate.id)
            if (!bundle.lyricText) {
                notifyInfo("这首歌没有可用歌词", {
                    description: `${candidate.title} · ${candidate.artist}`,
                })
                return
            }
            setLyricOverride(track.id, bundle.lyricText)
            setLyricTranslationOverride(track.id, bundle.translationText)
            notifySuccess("已匹配歌词", {
                description: `${candidate.title} · ${candidate.artist}`,
            })
            onOpenChange(false)
        } catch (reason) {
            notifyError("歌词匹配失败", {
                description:
                    reason instanceof Error ? reason.message : "请稍后重试",
            })
        } finally {
            setApplyingId(null)
        }
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-xl">
                <DialogHeader>
                    <DialogTitle>从网易云匹配歌词</DialogTitle>
                    <DialogDescription>
                        {track
                            ? `${track.title} · ${track.artist || "未知艺人"}`
                            : ""}
                    </DialogDescription>
                </DialogHeader>

                <form
                    className="flex items-center gap-2"
                    onSubmit={(event) => {
                        event.preventDefault()
                        void search(keyword)
                    }}
                >
                    <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full bg-[var(--surface-fill)] px-3">
                        <Search
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                        />
                        <input
                            value={keyword}
                            onChange={(event) =>
                                setKeyword(event.currentTarget.value)
                            }
                            placeholder="歌名 歌手"
                            aria-label="搜索网易云歌曲"
                            spellCheck={false}
                            className="h-9 min-w-0 flex-1 bg-transparent text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
                        />
                    </div>
                    <Button type="submit" variant="secondary" disabled={loading}>
                        {loading ? (
                            <Loader2 className="size-4 animate-spin" />
                        ) : (
                            "搜索"
                        )}
                    </Button>
                </form>

                <div className="max-h-72 min-h-24 overflow-y-auto rounded-2xl bg-[var(--surface-fill)] p-1">
                    {loading ? (
                        <div className="flex h-24 items-center justify-center text-[13px] text-muted-foreground">
                            <Loader2 className="mr-2 size-4 animate-spin" />
                            正在搜索…
                        </div>
                    ) : error ? (
                        <div className="flex h-24 items-center justify-center px-4 text-center text-[13px] text-muted-foreground">
                            {error}
                        </div>
                    ) : results.length === 0 ? (
                        <div className="flex h-24 items-center justify-center text-[13px] text-muted-foreground">
                            没有搜到匹配的歌曲，换个关键词试试
                        </div>
                    ) : (
                        <ul className="space-y-0.5">
                            {results.map((candidate) => {
                                const applying = applyingId === candidate.id
                                return (
                                    <li key={candidate.id}>
                                        <button
                                            type="button"
                                            onClick={() => void handlePick(candidate)}
                                            disabled={applyingId !== null}
                                            className="flex w-full cursor-pointer items-center gap-3 rounded-xl px-2 py-2 text-left transition-[background-color] hover:bg-[var(--surface-fill-hover)] disabled:cursor-not-allowed disabled:opacity-60"
                                        >
                                            <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--surface-fill-hover)]">
                                                {candidate.coverUrl ? (
                                                    <img
                                                        src={candidate.coverUrl}
                                                        alt=""
                                                        loading="lazy"
                                                        referrerPolicy="no-referrer"
                                                        className="size-full object-cover"
                                                    />
                                                ) : (
                                                    <Music2
                                                        className="size-4 text-muted-foreground"
                                                        aria-hidden="true"
                                                    />
                                                )}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-[13px] font-medium text-foreground">
                                                    {candidate.title}
                                                </span>
                                                <span className="block truncate text-[12px] text-muted-foreground">
                                                    {candidate.artist}
                                                    {candidate.album
                                                        ? ` · ${candidate.album}`
                                                        : ""}
                                                </span>
                                            </span>
                                            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
                                                {candidate.durationMs > 0
                                                    ? formatDuration(
                                                          candidate.durationMs,
                                                      )
                                                    : ""}
                                            </span>
                                            {applying ? (
                                                <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />
                                            ) : null}
                                        </button>
                                    </li>
                                )
                            })}
                        </ul>
                    )}
                </div>

                <p className="-mt-1 text-[11px] text-muted-foreground">
                    选中后歌词（含译文）写入本地覆盖，优先于原歌词显示
                </p>
            </DialogContent>
        </Dialog>
    )
}

export { NeteaseLyricMatchDialog }
