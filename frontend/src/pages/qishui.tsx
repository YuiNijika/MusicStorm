import {
    ArrowLeft,
    Headphones,
    Loader2,
    Pause,
    Play,
    RefreshCw,
    Search,
} from "lucide-react"
import { useCallback, useEffect, useState, type FormEvent } from "react"

import { Cover } from "@/components/music/cover"
import { usePlayer } from "@/hooks/use-player"
import { useQishuiSession } from "@/hooks/use-qishui-session"
import {
    fetchQishuiPlaylist,
    fetchQishuiRecommendedPlaylists,
    searchQishui,
} from "@/lib/qishui/client"
import type { Playlist, Track } from "@/lib/types"
import { cn } from "@/lib/utils"

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : "汽水音乐暂时不可用"
}

function QishuiTrackRow({
    track,
    queue,
    active,
    playing,
    index,
    onPlay,
}: {
    track: Track
    queue: Track[]
    active: boolean
    playing: boolean
    index: number
    onPlay: (track: Track, queue: Track[]) => void
}) {
    return (
        <button
            type="button"
            onClick={() => onPlay(track, queue)}
            className={cn(
                "group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors",
                active ? "bg-[var(--surface-fill-hover)]" : "hover:bg-[var(--surface-fill-hover)]",
            )}
        >
            <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                {active && playing ? (
                    <Pause className="mx-auto size-3.5 text-primary" aria-hidden="true" />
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
                <span className={cn("block truncate text-sm font-medium", active && "text-primary")}>
                    {track.title}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                    {track.artist}
                    {track.album ? ` · ${track.album}` : ""}
                </span>
            </span>
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary opacity-0 transition-opacity group-hover:opacity-100">
                <Play className="size-3.5 fill-current" aria-hidden="true" />
            </span>
        </button>
    )
}

function QishuiPage() {
    const { playOrToggle, currentTrack, isPlaying } = usePlayer()
    const { profile, myPlaylists } = useQishuiSession()
    const [playlists, setPlaylists] = useState<Playlist[]>([])
    const [tracks, setTracks] = useState<Track[]>([])
    const [keyword, setKeyword] = useState("")
    const [submittedKeyword, setSubmittedKeyword] = useState("")
    const [detail, setDetail] = useState<{ playlist: Playlist | null; tracks: Track[] } | null>(null)
    const [loading, setLoading] = useState(true)
    const [searching, setSearching] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [revision, setRevision] = useState(0)

    const loadHome = useCallback(() => {
        let active = true
        setLoading(true)
        setError(null)
        void fetchQishuiRecommendedPlaylists(12)
            .then((items) => {
                if (!active) return
                setPlaylists(items)
                setDetail(null)
            })
            .catch((reason: unknown) => {
                if (active) setError(describeError(reason))
            })
            .finally(() => {
                if (active) setLoading(false)
            })
        return () => {
            active = false
        }
    }, [])

    useEffect(() => loadHome(), [loadHome, revision])

    async function handleSearch(event: FormEvent) {
        event.preventDefault()
        const value = keyword.trim()
        if (!value) return
        setSearching(true)
        setError(null)
        setSubmittedKeyword(value)
        setDetail(null)
        try {
            const result = await searchQishui(value)
            setTracks(result.tracks)
            setPlaylists(result.playlists)
        } catch (reason) {
            setTracks([])
            setPlaylists([])
            setError(describeError(reason))
        } finally {
            setSearching(false)
        }
    }

    async function openPlaylist(playlist: Playlist) {
        setLoading(true)
        setError(null)
        try {
            const next = await fetchQishuiPlaylist(playlist.id)
            setDetail(next)
        } catch (reason) {
            setError(describeError(reason))
        } finally {
            setLoading(false)
        }
    }

    function resetHome() {
        setSubmittedKeyword("")
        setTracks([])
        setDetail(null)
        setError(null)
        setRevision((value) => value + 1)
    }

    const showPlaylistGrid = !detail

    return (
        <div className="mx-auto w-full max-w-[1200px] space-y-6 pb-8">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div className="flex items-center gap-3">
                    <span className="flex size-11 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,#14b8a6_16%,transparent)] text-teal-600 dark:text-teal-300">
                        <Headphones className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                            QISHUI MUSIC
                        </p>
                        <h1 className="text-2xl font-semibold tracking-tight">汽水音乐</h1>
                    </div>
                </div>
                <form onSubmit={handleSearch} className="flex w-full max-w-md items-center gap-2">
                    <div className="relative flex-1">
                        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                        <input
                            value={keyword}
                            onChange={(event) => setKeyword(event.target.value)}
                            placeholder="搜索歌曲、歌手或歌单"
                            aria-label="搜索汽水音乐"
                            className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-fill)] pr-3 pl-9 text-sm outline-none transition-colors placeholder:text-muted-foreground focus:border-primary/50"
                        />
                    </div>
                    <button
                        type="submit"
                        disabled={searching || !keyword.trim()}
                        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity disabled:opacity-50"
                    >
                        {searching ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
                        搜索
                    </button>
                </form>
            </header>

            {error ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-fill)] px-6 py-12 text-center">
                    <p className="text-sm font-medium">汽水音乐加载失败</p>
                    <p className="max-w-md text-xs leading-relaxed text-muted-foreground">{error}</p>
                    <button
                        type="button"
                        onClick={() => setRevision((value) => value + 1)}
                        className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-xs hover:bg-[var(--surface-fill-hover)]"
                    >
                        <RefreshCw className="size-3.5" aria-hidden="true" />
                        重试
                    </button>
                </div>
            ) : null}

            {loading ? (
                <div className="space-y-3">
                    <div className="h-5 w-32 animate-pulse rounded bg-[var(--surface-fill)]" />
                    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                        {Array.from({ length: 8 }, (_, index) => (
                            <div key={index} className="space-y-2">
                                <div className="aspect-square animate-pulse rounded-2xl bg-[var(--surface-fill)]" />
                                <div className="h-3 w-4/5 animate-pulse rounded bg-[var(--surface-fill)]" />
                            </div>
                        ))}
                    </div>
                </div>
            ) : null}

            {!loading && detail ? (
                <section className="space-y-4">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setDetail(null)}
                            className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--border)] hover:bg-[var(--surface-fill-hover)]"
                            aria-label="返回汽水音乐"
                        >
                            <ArrowLeft className="size-4" aria-hidden="true" />
                        </button>
                        <Cover
                            src={detail.playlist?.coverUrl ?? ""}
                            alt={detail.playlist?.title ?? "汽水歌单"}
                            size="lg"
                            className="size-20 rounded-2xl"
                        />
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">汽水歌单</p>
                            <h2 className="truncate text-xl font-semibold">{detail.playlist?.title ?? "歌单"}</h2>
                            <p className="mt-1 text-xs text-muted-foreground">{detail.tracks.length} 首歌曲</p>
                        </div>
                    </div>
                    <div className="material-surface divide-y divide-[var(--border)] rounded-2xl p-2">
                        {detail.tracks.length === 0 ? (
                            <p className="py-10 text-center text-sm text-muted-foreground">该歌单暂无可播放歌曲</p>
                        ) : (
                            detail.tracks.map((track, index) => (
                                <QishuiTrackRow
                                    key={track.id}
                                    track={track}
                                    queue={detail.tracks}
                                    index={index}
                                    active={currentTrack?.id === track.id && currentTrack?.source === "qishui"}
                                    playing={isPlaying}
                                    onPlay={playOrToggle}
                                />
                            ))
                        )}
                    </div>
                </section>
            ) : null}

            {!loading && !detail ? (
                <>
                    {tracks.length > 0 ? (
                        <section className="space-y-3">
                            <div className="flex items-center justify-between">
                                <h2 className="text-base font-semibold">
                                    “{submittedKeyword}” 的歌曲
                                </h2>
                                <button
                                    type="button"
                                    onClick={resetHome}
                                    className="text-xs text-muted-foreground hover:text-foreground"
                                >
                                    返回推荐
                                </button>
                            </div>
                            <div className="material-surface divide-y divide-[var(--border)] rounded-2xl p-2">
                                {tracks.map((track, index) => (
                                    <QishuiTrackRow
                                        key={track.id}
                                        track={track}
                                        queue={tracks}
                                        index={index}
                                        active={currentTrack?.id === track.id && currentTrack?.source === "qishui"}
                                        playing={isPlaying}
                                        onPlay={playOrToggle}
                                    />
                                ))}
                            </div>
                        </section>
                    ) : submittedKeyword && !searching ? (
                        <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-muted-foreground">
                            没有找到相关汽水音乐歌曲
                        </p>
                    ) : null}

                    {profile && myPlaylists.length > 0 && !submittedKeyword ? (
                        <section className="space-y-3">
                            <h2 className="text-base font-semibold">我的歌单</h2>
                            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                                {myPlaylists.map((playlist) => (
                                    <button
                                        key={`mine-${playlist.id}`}
                                        type="button"
                                        onClick={() => void openPlaylist(playlist)}
                                        className="group text-left"
                                    >
                                        <Cover
                                            src={playlist.coverUrl}
                                            alt={playlist.title}
                                            size="lg"
                                            className="aspect-square w-full rounded-2xl transition-transform duration-300 group-hover:scale-[1.02]"
                                        />
                                        <p className="mt-2 line-clamp-2 text-sm font-medium">{playlist.title}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            {playlist.trackCount ? `${playlist.trackCount} 首` : "我的歌单"}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        </section>
                    ) : null}

                    {showPlaylistGrid ? (
                        <section className="space-y-3">
                            <h2 className="text-base font-semibold">
                                {submittedKeyword ? "相关歌单" : "汽水推荐歌单"}
                            </h2>
                            {playlists.length === 0 ? (
                                <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-8 text-center text-sm text-muted-foreground">
                                    暂无推荐歌单
                                </p>
                            ) : (
                                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                                    {playlists.map((playlist) => (
                                        <button
                                            key={playlist.id}
                                            type="button"
                                            onClick={() => void openPlaylist(playlist)}
                                            className="group text-left"
                                        >
                                            <Cover
                                                src={playlist.coverUrl}
                                                alt={playlist.title}
                                                size="lg"
                                                className="aspect-square w-full rounded-2xl transition-transform duration-300 group-hover:scale-[1.02]"
                                            />
                                            <p className="mt-2 line-clamp-2 text-sm font-medium">{playlist.title}</p>
                                            <p className="mt-1 text-xs text-muted-foreground">
                                                {playlist.trackCount ? `${playlist.trackCount} 首` : "汽水音乐"}
                                            </p>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </section>
                    ) : null}
                </>
            ) : null}

        </div>
    )
}

export { QishuiPage }
