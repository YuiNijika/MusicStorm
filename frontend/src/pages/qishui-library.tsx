import { useCallback, useState } from "react"

import { MediaCard } from "@/components/music/media-card"
import { PageTitle } from "@/components/music/page-title"
import { PlaylistDetailPage } from "@/components/music/playlist-detail-page"
import { HeroRetryButton, StateHero } from "@/components/music/state-hero"
import { usePlaylistGrid } from "@/hooks/use-playlist-grid"
import { useQishuiSession } from "@/hooks/use-qishui-session"
import { fetchQishuiPlaylist } from "@/lib/qishui/client"
import type { Playlist, Track } from "@/lib/types"

function QishuiLibraryPage() {
    const { profile, myPlaylists } = useQishuiSession()
    const { gridStyle, gridRef } = usePlaylistGrid({
        minimumColumns: 2,
    })
    const [detail, setDetail] = useState<{
        playlist: Playlist | null
        tracks: Track[]
    } | null>(null)
    const [openingId, setOpeningId] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)

    const open = useCallback(
        async (playlist: Playlist) => {
            setOpeningId(playlist.id)
            setError(null)
            try {
                const next = await fetchQishuiPlaylist(playlist.id)
                setDetail({ playlist: next.playlist ?? playlist, tracks: next.tracks })
            } catch (reason) {
                setError(reason instanceof Error ? reason.message : "歌单加载失败")
            } finally {
                setOpeningId(null)
            }
        },
        [],
    )

    if (detail) {
        return (
            <PlaylistDetailPage
                onBack={() => setDetail(null)}
                coverUrl={detail.playlist?.coverUrl ?? ""}
                coverAlt={detail.playlist?.title ?? "汽水歌单"}
                eyebrow="歌单"
                meta={
                    <span className="text-[12px] text-muted-foreground">
                        {detail.tracks.length} 首歌曲
                    </span>
                }
                title={detail.playlist?.title ?? "歌单"}
                description={detail.playlist?.description}
                sectionTitle="歌曲"
                sectionDescription={`${detail.tracks.length} 首歌曲`}
                tracks={detail.tracks}
                songListProps={{ emptyText: "该歌单暂无可播放歌曲" }}
            />
        )
    }

    return (
        <div ref={gridRef} className="min-w-0 space-y-6 pb-4">
            <PageTitle
                title="资料库"
                subtitle={profile ? "汽水音乐歌单与收藏" : "登录汽水音乐同步歌单"}
            />

            {error ? (
                <StateHero
                    variant="error"
                    title="歌单加载失败"
                    description={error}
                    action={
                        <HeroRetryButton onClick={() => setError(null)} />
                    }
                />
            ) : null}

            {!profile && myPlaylists.length === 0 ? (
                <StateHero
                    variant="empty"
                    title="暂无汽水音乐歌单"
                    description="在侧栏登录汽水音乐账号后，我的歌单会显示在这里"
                />
            ) : myPlaylists.length === 0 ? (
                <StateHero variant="empty" title="当前账号暂无歌单" />
            ) : (
                <div className="grid min-w-0 gap-4" style={gridStyle}>
                    {myPlaylists.map((playlist) => (
                        <MediaCard
                            key={playlist.id}
                            coverUrl={playlist.coverUrl}
                            title={playlist.title}
                            subtitle={
                                playlist.trackCount
                                    ? `${playlist.trackCount} 首`
                                    : "汽水歌单"
                            }
                            active={openingId === playlist.id}
                            onClick={() => void open(playlist)}
                            widthClassName="w-full"
                            className="w-full"
                        />
                    ))}
                </div>
            )}

        </div>
    )
}

export { QishuiLibraryPage }
