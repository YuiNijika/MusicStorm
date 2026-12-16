import { ArrowLeft, Library, Play } from "lucide-react"
import { useState } from "react"

import { Cover } from "@/components/music/cover"
import { SimpleTrackRow } from "@/components/music/simple-track-row"
import { usePlayer } from "@/hooks/use-player"
import { useQishuiSession } from "@/hooks/use-qishui-session"
import { fetchQishuiPlaylist } from "@/lib/qishui/client"
import type { Playlist, Track } from "@/lib/types"

function QishuiLibraryPage() {
    const { playOrToggle, currentTrack, isPlaying } = usePlayer()
    const { profile, myPlaylists } = useQishuiSession()
    const [detail, setDetail] = useState<{
        playlist: Playlist | null
        tracks: Track[]
    } | null>(null)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)

    async function open(playlist: Playlist) {
        setLoading(true)
        setError(null)
        try {
            setDetail(await fetchQishuiPlaylist(playlist.id))
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : "歌单加载失败")
        } finally {
            setLoading(false)
        }
    }

    if (detail) {
        return (
            <div className="mx-auto w-full max-w-[1200px] space-y-4 pb-8">
                <div className="flex items-center gap-3">
                    <button
                        type="button"
                        onClick={() => setDetail(null)}
                        aria-label="返回资料库"
                        className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--border)] hover:bg-[var(--surface-fill-hover)]"
                    >
                        <ArrowLeft className="size-4" aria-hidden="true" />
                    </button>
                    <Cover
                        src={detail.playlist?.coverUrl ?? ""}
                        alt={detail.playlist?.title ?? "汽水歌单"}
                        size="lg"
                        className="size-16 rounded-2xl"
                    />
                    <div className="min-w-0">
                        <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                            汽水资料库
                        </p>
                        <h1 className="truncate text-xl font-semibold">
                            {detail.playlist?.title ?? "歌单"}
                        </h1>
                        <p className="mt-1 text-xs text-muted-foreground">
                            {detail.tracks.length} 首歌曲
                        </p>
                    </div>
                </div>
                <div className="material-surface divide-y divide-[var(--border)] rounded-2xl p-2">
                    {detail.tracks.length === 0 ? (
                        <p className="py-10 text-center text-sm text-muted-foreground">
                            该歌单暂无可播放歌曲
                        </p>
                    ) : (
                        detail.tracks.map((track, index) => (
                            <SimpleTrackRow
                                key={track.id}
                                track={track}
                                queue={detail.tracks}
                                index={index}
                                active={
                                    currentTrack?.id === track.id &&
                                    currentTrack?.source === "qishui"
                                }
                                playing={isPlaying}
                                onPlay={playOrToggle}
                            />
                        ))
                    )}
                </div>
            </div>
        )
    }

    return (
        <div className="mx-auto w-full max-w-[1200px] space-y-6 pb-8">
            <header className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,#14b8a6_16%,transparent)] text-teal-600 dark:text-teal-300">
                    <Library className="size-5" aria-hidden="true" />
                </span>
                <div>
                    <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                        QISHUI LIBRARY
                    </p>
                    <h1 className="text-2xl font-semibold tracking-tight">资料库</h1>
                </div>
            </header>

            {error ? (
                <p className="rounded-2xl border border-[var(--border)] px-4 py-8 text-center text-sm text-muted-foreground">
                    {error}
                </p>
            ) : null}

            {!profile && myPlaylists.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-[var(--border)] px-6 py-14 text-center">
                    <span className="flex size-12 items-center justify-center rounded-2xl bg-[var(--surface-fill)] text-muted-foreground">
                        <Play className="size-5" aria-hidden="true" />
                    </span>
                    <p className="text-sm font-medium">暂无汽水音乐歌单</p>
                    <p className="text-xs text-muted-foreground">
                        在侧栏登录汽水音乐账号后，我的歌单会显示在这里
                    </p>
                </div>
            ) : myPlaylists.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-muted-foreground">
                    当前账号暂无歌单
                </p>
            ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                    {myPlaylists.map((playlist) => (
                        <button
                            key={playlist.id}
                            type="button"
                            onClick={() => void open(playlist)}
                            className="group text-left"
                        >
                            <Cover
                                src={playlist.coverUrl}
                                alt={playlist.title}
                                size="lg"
                                className="aspect-square w-full rounded-2xl transition-transform duration-300 group-hover:scale-[1.02]"
                            />
                            <p className="mt-2 line-clamp-2 text-sm font-medium">
                                {playlist.title}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                                {playlist.trackCount ? `${playlist.trackCount} 首` : "汽水歌单"}
                            </p>
                        </button>
                    ))}
                </div>
            )}
            {loading ? <p className="text-center text-xs text-muted-foreground">歌单加载中…</p> : null}
        </div>
    )
}

export { QishuiLibraryPage }
