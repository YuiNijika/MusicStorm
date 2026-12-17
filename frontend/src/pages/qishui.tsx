import { RefreshCw } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { Cover } from "@/components/music/cover"
import { PlaylistDetailPage } from "@/components/music/playlist-detail-page"
import { BrandSearchHeader } from "@/components/search/brand-search-header"
import { useQishuiSession } from "@/hooks/use-qishui-session"
import {
    fetchQishuiPlaylist,
    fetchQishuiRecommendedPlaylists,
} from "@/lib/qishui/client"
import type { AppRoute } from "@/lib/routes"
import type { Playlist, Track } from "@/lib/types"

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : "汽水音乐暂时不可用"
}

type QishuiPageProps = {
    onNavigate?: (route: AppRoute) => void
}

function QishuiPage({ onNavigate }: QishuiPageProps) {
    const { profile, myPlaylists } = useQishuiSession()
    const [playlists, setPlaylists] = useState<Playlist[]>([])
    const [detail, setDetail] = useState<{ playlist: Playlist | null; tracks: Track[] } | null>(null)
    const [loading, setLoading] = useState(true)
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

    async function openPlaylist(playlist: Playlist) {
        setLoading(true)
        setError(null)
        try {
            const next = await fetchQishuiPlaylist(playlist.id)
            setDetail({ playlist: next.playlist ?? playlist, tracks: next.tracks })
        } catch (reason) {
            setError(describeError(reason))
        } finally {
            setLoading(false)
        }
    }

    const trackList = detail?.tracks ?? []

    return (
        <div className="space-y-8 pb-4">
            <BrandSearchHeader
                mode="qishui"
                title="汽水音乐"
                onNavigate={onNavigate}
                placeholder="搜索汽水音乐歌曲、歌单…"
            />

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
                <PlaylistDetailPage
                    onBack={() => setDetail(null)}
                    coverUrl={detail.playlist?.coverUrl ?? ""}
                    coverAlt={detail.playlist?.title ?? "汽水歌单"}
                    eyebrow="歌单"
                    meta={
                        <span className="text-[12px] text-muted-foreground">
                            {trackList.length} 首歌曲
                        </span>
                    }
                    title={detail.playlist?.title ?? "歌单"}
                    description={detail.playlist?.description}
                    sectionTitle="歌曲"
                    sectionDescription={`${trackList.length} 首歌曲`}
                    tracks={trackList}
                    songListProps={{ emptyText: "该歌单暂无可播放歌曲" }}
                />
            ) : null}

            {!loading && !detail && !error ? (
                <>
                    {profile && myPlaylists.length > 0 ? (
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
                                            size="xl"
                                            className="rounded-2xl transition-transform duration-300 group-hover:scale-[1.02]"
                                        />
                                        <p className="mt-2 line-clamp-2 text-sm font-medium">
                                            {playlist.title}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            {playlist.trackCount
                                                ? `${playlist.trackCount} 首`
                                                : "我的歌单"}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        </section>
                    ) : null}

                    <section className="space-y-3">
                        <h2 className="text-base font-semibold">汽水推荐歌单</h2>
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
                                            size="xl"
                                            className="rounded-2xl transition-transform duration-300 group-hover:scale-[1.02]"
                                        />
                                        <p className="mt-2 line-clamp-2 text-sm font-medium">
                                            {playlist.title}
                                        </p>
                                        <p className="mt-1 text-xs text-muted-foreground">
                                            {playlist.trackCount
                                                ? `${playlist.trackCount} 首`
                                                : "汽水音乐"}
                                        </p>
                                    </button>
                                ))}
                            </div>
                        )}
                    </section>
                </>
            ) : null}
        </div>
    )
}

export { QishuiPage }
