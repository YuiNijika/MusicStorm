import type { ReactNode } from "react"

import { TrackRow } from "@/components/music/track-row"
import { usePlayer } from "@/hooks/use-player"
import type { Track } from "@/lib/types"
import { cn } from "@/lib/utils"

type SongListProps = {
    tracks: Track[]
    /** 播放队列，默认与 tracks 相同 */
    queue?: Track[]
    currentTrackId?: string
    isPlaying?: boolean
    /** 点击播放；默认直接使用全局播放器 playOrToggle(track, queue) */
    onPlay?: (track: Track, queue: Track[]) => void
    showSource?: boolean
    showActions?: boolean
    showAlbumColumn?: boolean
    emptyText?: ReactNode
    className?: string
    emptyClassName?: string
}

/**
 * 全局统一的歌曲列表：网易云与汽水音乐等平台共用 TrackRow 样式与操作按钮。
 */
function SongList({
    tracks,
    queue,
    currentTrackId,
    isPlaying,
    onPlay,
    // 对齐网易云资料库歌单：列表内默认不显示来源标签与逐行分割线
    showSource = false,
    showActions = true,
    showAlbumColumn = true,
    emptyText = "暂无可播放歌曲",
    className,
    emptyClassName,
}: SongListProps) {
    const player = usePlayer()
    const activeId = currentTrackId ?? player.currentTrack?.id
    const playing = isPlaying ?? player.isPlaying
    const playQueue = queue ?? tracks
    const handlePlay = onPlay ?? player.playOrToggle

    return (
        <div
            className={cn(
                "apple-list-surface min-w-0 rounded-2xl p-1.5",
                className,
            )}
        >
            {tracks.length === 0 ? (
                <p
                    className={cn(
                        "py-10 text-center text-sm text-muted-foreground",
                        emptyClassName,
                    )}
                >
                    {emptyText}
                </p>
            ) : (
                tracks.map((track, index) => (
                    <TrackRow
                        key={track.id}
                        track={track}
                        index={index}
                        isActive={activeId === track.id}
                        isPlaying={activeId === track.id && playing}
                        showSource={showSource}
                        showActions={showActions}
                        showAlbumColumn={showAlbumColumn}
                        onPlay={(item) => handlePlay(item, playQueue)}
                    />
                ))
            )}
        </div>
    )
}

export { SongList }
export type { SongListProps }
