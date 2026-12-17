import { useCallback, useEffect, useState } from "react"

import { MediaCard } from "@/components/music/media-card"
import { PlaylistGridSkeleton } from "@/components/music/loading-skeletons"
import { PlaylistDetailPage } from "@/components/music/playlist-detail-page"
import { Section } from "@/components/music/section"
import { HeroRetryButton, StateHero } from "@/components/music/state-hero"
import { BrandSearchHeader } from "@/components/search/brand-search-header"
import { usePlaylistGrid } from "@/hooks/use-playlist-grid"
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
    const { count: skeletonCount, gridStyle, gridRef } = usePlaylistGrid({
        minimumColumns: 2,
    })
    const [playlists, setPlaylists] = useState<Playlist[]>([])
    const [detail, setDetail] = useState<{
        playlist: Playlist | null
        tracks: Track[]
    } | null>(null)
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
        <div ref={gridRef} className="min-w-0 space-y-8 pb-4">
            <BrandSearchHeader
                mode="qishui"
                title="汽水音乐"
                onNavigate={onNavigate}
                placeholder="搜索汽水音乐歌曲、歌单…"
            />

            {error ? (
                <StateHero
                    variant="error"
                    title="汽水音乐加载失败"
                    description={error}
                    action={
                        <HeroRetryButton
                            onClick={() => setRevision((value) => value + 1)}
                        />
                    }
                />
            ) : null}

            {loading && !detail ? (
                <Section title="汽水推荐歌单" variant="listen">
                    <PlaylistGridSkeleton
                        count={Math.min(skeletonCount, 8)}
                        style={gridStyle}
                    />
                </Section>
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
                        <Section
                            title="我的歌单"
                            description={`${myPlaylists.length} 个歌单`}
                            variant="listen"
                        >
                            <div className="grid min-w-0 gap-4" style={gridStyle}>
                                {myPlaylists.map((playlist) => (
                                    <MediaCard
                                        key={`mine-${playlist.id}`}
                                        coverUrl={playlist.coverUrl}
                                        title={playlist.title}
                                        subtitle={
                                            playlist.trackCount
                                                ? `${playlist.trackCount} 首`
                                                : "我的歌单"
                                        }
                                        onClick={() => void openPlaylist(playlist)}
                                        widthClassName="w-full"
                                        className="w-full"
                                    />
                                ))}
                            </div>
                        </Section>
                    ) : null}

                    <Section
                        title="汽水推荐歌单"
                        description="根据你的口味推荐"
                        variant="listen"
                    >
                        {playlists.length === 0 ? (
                            <StateHero variant="empty" title="暂无推荐歌单" />
                        ) : (
                            <div className="grid min-w-0 gap-4" style={gridStyle}>
                                {playlists.map((playlist) => (
                                    <MediaCard
                                        key={playlist.id}
                                        coverUrl={playlist.coverUrl}
                                        title={playlist.title}
                                        subtitle={
                                            playlist.trackCount
                                                ? `${playlist.trackCount} 首`
                                                : "汽水音乐"
                                        }
                                        onClick={() => void openPlaylist(playlist)}
                                        widthClassName="w-full"
                                        className="w-full"
                                    />
                                ))}
                            </div>
                        )}
                    </Section>
                </>
            ) : null}
        </div>
    )
}

export { QishuiPage }
