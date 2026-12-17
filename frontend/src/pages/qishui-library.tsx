import { Library, Play } from "lucide-react"
import { useState } from "react"

import { Cover } from "@/components/music/cover"
import { PlaylistDetailPage } from "@/components/music/playlist-detail-page"
import { useQishuiSession } from "@/hooks/use-qishui-session"
import { fetchQishuiPlaylist } from "@/lib/qishui/client"
import type { Playlist, Track } from "@/lib/types"

function QishuiLibraryPage() {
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
            const next = await fetchQishuiPlaylist(playlist.id)
            setDetail({ playlist: next.playlist ?? playlist, tracks: next.tracks })
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : "歌单加载失败")
        } finally {
            setLoading(false)
        }
    }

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
        <div className="space-y-8 pb-4">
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
                                size="xl"
                                className="rounded-2xl transition-transform duration-300 group-hover:scale-[1.02]"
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
