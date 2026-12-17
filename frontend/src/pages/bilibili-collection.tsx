import { ExternalLink, Play, RefreshCw } from "lucide-react"
import { useCallback, useEffect, useState } from "react"

import { BackButton } from "@/components/music/back-button"
import { PlaylistDetailSkeleton } from "@/components/music/loading-skeletons"
import { PlaylistDetailPage } from "@/components/music/playlist-detail-page"
import { HeroRetryButton, StateHero } from "@/components/music/state-hero"
import { Section } from "@/components/music/section"
import { SongList } from "@/components/music/song-list"
import { usePlayer } from "@/hooks/use-player"
import {
    fetchBilibiliCollectionDetail,
    fetchBilibiliCollectionTracksPage,
    type BilibiliCollectionDetail,
} from "@/lib/bilibili/search"
import { openExternalUrl } from "@/lib/open-external"
import { formatError } from "@/lib/notify"
import type { Track } from "@/lib/types"
import { cn } from "@/lib/utils"

type BilibiliCollectionPageProps = {
    mid: string
    collectionId: string
    kind: "season" | "series"
    onBack: () => void
}

const PAGE_SIZE = 20

function BilibiliCollectionPage({
    mid,
    collectionId,
    kind,
    onBack,
}: BilibiliCollectionPageProps) {
    const { playTrack, playOrToggle, currentTrack, isPlaying } = usePlayer()
    const numericMid = Number(mid)
    const numericCollectionId = Number(collectionId)
    const [detail, setDetail] = useState<BilibiliCollectionDetail | null>(null)
    const [tracks, setTracks] = useState<Track[]>([])
    const [loading, setLoading] = useState(true)
    const [loadingMore, setLoadingMore] = useState(false)
    const [hasMore, setHasMore] = useState(false)
    const [page, setPage] = useState(1)
    const [pageError, setPageError] = useState("")
    const [loadMoreError, setLoadMoreError] = useState("")
    const [revision, setRevision] = useState(0)

    useEffect(() => {
        if (
            !Number.isSafeInteger(numericMid) ||
            numericMid <= 0 ||
            !Number.isSafeInteger(numericCollectionId) ||
            numericCollectionId <= 0
        ) {
            setLoading(false)
            setPageError("合集地址无效")
            return
        }
        let active = true
        setLoading(true)
        setPageError("")
        setLoadMoreError("")
        setTracks([])
        setHasMore(false)
        setPage(1)
        void Promise.all([
            fetchBilibiliCollectionDetail({
                mid: numericMid,
                collectionId: numericCollectionId,
                kind,
            }),
            fetchBilibiliCollectionTracksPage({
                mid: numericMid,
                collectionId: numericCollectionId,
                kind,
                page: 1,
                pageSize: PAGE_SIZE,
            }),
        ])
            .then(([nextDetail, result]) => {
                if (!active) {
                    return
                }
                setDetail(nextDetail)
                setTracks(result.tracks)
                setHasMore(result.hasMore)
                setPage(1)
            })
            .catch((reason: unknown) => {
                if (active) {
                    setDetail(null)
                    setTracks([])
                    setPageError(formatError(reason))
                }
            })
            .finally(() => {
                if (active) {
                    setLoading(false)
                }
            })
        return () => {
            active = false
        }
    }, [kind, numericCollectionId, numericMid, revision])

    const loadMore = useCallback(async () => {
        if (!hasMore || loadingMore) {
            return
        }
        setLoadingMore(true)
        setLoadMoreError("")
        try {
            const nextPage = page + 1
            const result = await fetchBilibiliCollectionTracksPage({
                mid: numericMid,
                collectionId: numericCollectionId,
                kind,
                page: nextPage,
                pageSize: PAGE_SIZE,
            })
            setTracks((current) => {
                const seen = new Set(current.map((track) => track.id))
                return [
                    ...current,
                    ...result.tracks.filter((track) => !seen.has(track.id)),
                ]
            })
            setHasMore(result.hasMore)
            setPage(nextPage)
        } catch (reason) {
            setLoadMoreError(formatError(reason))
        } finally {
            setLoadingMore(false)
        }
    }, [
        hasMore,
        kind,
        loadingMore,
        numericCollectionId,
        numericMid,
        page,
    ])

    const displayTracks = tracks

    return (
        <div className="space-y-5 pb-4">
            <BackButton onClick={onBack} />
            {loading ? (
                <PlaylistDetailSkeleton />
            ) : pageError ? (
                <StateHero
                    variant="error"
                    title="合集加载失败"
                    description={pageError}
                    action={
                        <HeroRetryButton
                            onClick={() => setRevision((value) => value + 1)}
                        />
                    }
                />
            ) : detail ? (
                <PlaylistDetailPage
                    coverUrl={detail.coverUrl}
                    coverAlt={detail.title}
                    eyebrow={detail.kind === "season" ? "合集" : "系列"}
                    meta={
                        <span className="text-[12px] text-muted-foreground">
                            {detail.count != null
                                ? `${detail.count}个视频`
                                : `${displayTracks.length}个视频`}
                        </span>
                    }
                    title={detail.title}
                    description={detail.description}
                    actions={
                        <>
                            {displayTracks[0] ? (
                                <button
                                    type="button"
                                    onClick={() =>
                                        playTrack(displayTracks[0]!, displayTracks)
                                    }
                                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] apple-primary-action px-5 text-[13px] font-medium transition-transform duration-[var(--duration-press)] active:scale-[0.98]"
                                >
                                    <Play className="size-3.5 fill-current" aria-hidden="true" />
                                    播放全部
                                </button>
                            ) : null}
                            <button
                                type="button"
                                onClick={() => void openExternalUrl(detail.webUrl)}
                                className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--surface-fill)] px-4 text-[13px] font-medium text-muted-foreground transition-[color,background-color,transform] hover:bg-[var(--surface-fill-hover)] hover:text-foreground active:scale-[0.97] active:duration-[var(--duration-press)]"
                            >
                                <ExternalLink className="size-3.5" aria-hidden="true" />
                                在B站打开
                            </button>
                        </>
                    }
                    sectionTitle="视频"
                    sectionDescription={`${displayTracks.length}个视频`}
                    sectionAction={
                        detail.count != null ? (
                            <p className="text-[12px] text-muted-foreground">
                                共 {detail.count}个
                            </p>
                        ) : null
                    }
                    tracks={displayTracks}
                    songListProps={{
                        currentTrackId: currentTrack?.id,
                        isPlaying,
                        onPlay: (track, queue) => playOrToggle(track, queue),
                        showSource: false,
                        showAlbumColumn: false,
                        emptyText: <StateHero variant="empty" title="暂无视频" />,
                    }}
                >
                    <div className="space-y-3">
                        <Section
                            title="视频"
                            description={`${displayTracks.length}个视频`}
                            variant="listen"
                        >
                            {displayTracks.length === 0 ? (
                                <StateHero variant="empty" title="暂无视频" />
                            ) : (
                                <SongList
                                    tracks={displayTracks}
                                    currentTrackId={currentTrack?.id}
                                    isPlaying={isPlaying}
                                    showSource={false}
                                    showAlbumColumn={false}
                                    onPlay={(track, queue) => playOrToggle(track, queue)}
                                />
                            )}
                        </Section>
                        {hasMore ? (
                            <div className="flex justify-center pt-1">
                                <button
                                    type="button"
                                    disabled={loadingMore}
                                    aria-busy={loadingMore}
                                    onClick={() => void loadMore()}
                                    className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--surface-fill)] px-4 text-[13px] font-medium text-muted-foreground transition-[color,background-color,transform] hover:bg-[var(--surface-fill-hover)] hover:text-foreground active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                    <RefreshCw
                                        className={cn("size-3.5", loadingMore && "animate-spin")}
                                        aria-hidden="true"
                                    />
                                    {loadingMore ? "加载中…" : "加载更多"}
                                </button>
                            </div>
                        ) : null}
                        {loadMoreError ? (
                            <p className="text-center text-[12px] text-destructive">{loadMoreError}</p>
                        ) : null}
                    </div>
                </PlaylistDetailPage>
            ) : null}
        </div>
    )
}

export { BilibiliCollectionPage }
