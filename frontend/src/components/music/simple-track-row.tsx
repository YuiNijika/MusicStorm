import { Pause, Play } from "lucide-react"

import { Cover } from "@/components/music/cover"
import type { Track } from "@/lib/types"
import { cn } from "@/lib/utils"

type SimpleTrackRowProps = {
    track: Track
    queue: Track[]
    index: number
    active: boolean
    playing: boolean
    onPlay: (track: Track, queue: Track[]) => void
    subtitle?: string
}

function SimpleTrackRow({
    track,
    queue,
    index,
    active,
    playing,
    onPlay,
    subtitle,
}: SimpleTrackRowProps) {
    return (
        <button
            type="button"
            onClick={() => onPlay(track, queue)}
            className={cn(
                "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                active
                    ? "bg-[var(--surface-fill-hover)]"
                    : "hover:bg-[var(--surface-fill-hover)]",
            )}
        >
            <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                {active && playing ? (
                    <Pause
                        className="mx-auto size-3.5 text-primary"
                        aria-hidden="true"
                    />
                ) : (
                    index + 1
                )}
            </span>
            <Cover
                src={track.coverUrl}
                alt={track.title}
                size="sm"
                className="size-10 shrink-0 rounded-lg"
            />
            <span className="min-w-0 flex-1">
                <span
                    className={cn(
                        "block truncate text-sm font-medium",
                        active && "text-primary",
                    )}
                >
                    {track.title}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                    {subtitle ??
                        `${track.artist}${track.album ? ` · ${track.album}` : ""}`}
                </span>
            </span>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary opacity-0 transition-opacity group-hover:opacity-100">
                <Play className="size-3.5 fill-current" aria-hidden="true" />
            </span>
        </button>
    )
}

export { SimpleTrackRow }
