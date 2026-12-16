import {
    CloudDownload,
    Download,
    Eraser,
    FilePlus2,
    FolderOpen,
    Heart,
    ImageOff,
 ImagePlus,
 ExternalLink,
    Library,
    ListMinus,
    ListPlus,
    ListStart,
    ListX,
    MessageCircle,
    MoreHorizontal,
    Pause,
    Pencil,
    Play,
    Trash2,
} from "lucide-react"
import {
    memo,
    useEffect,
    useState,
    type KeyboardEvent,
    type MouseEvent,
    type ReactNode,
} from "react"

import { Cover } from "@/components/music/cover"
import { AddToPlaylistDialog } from "@/components/music/add-to-playlist-dialog"
import { LyricEditDialog } from "@/components/music/lyric-edit-dialog"
import { SourceBadge } from "@/components/music/source-badge"
import {
    ContextMenu,
    ContextMenuContent,
    ContextMenuItem,
    ContextMenuSeparator,
    ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from "@/components/ui/tooltip"
import { useLiked } from "@/hooks/use-liked"
import { useMusicNavigation } from "@/hooks/use-music-navigation"
import { useNeteaseSession } from "@/hooks/use-netease-session"
import { usePlayer } from "@/hooks/use-player"
import { formatDuration } from "@/lib/format"
import { pickCoverImage } from "@/lib/local/cover"
import { NeteaseLyricMatchDialog } from "@/components/music/netease-lyric-match-dialog"
import { applyNeteaseMetadata } from "@/lib/local/netease-metadata"
import {
    LYRIC_OVERRIDE_EVENT,
    clearLyricOverride,
    getLyricOverride,
} from "@/lib/lyric/overrides"
import {
    COVER_OVERRIDE_EVENT,
    clearCoverOverride,
    getCoverOverride,
    resolveTrackCoverUrl,
    setCoverOverride,
} from "@/lib/music/cover-overrides"
import {
    downloadTrack,
    overrideTrackLyric,
    removeTracksFromPlaylist,
} from "@/lib/netease/track-actions"
import { notifyError, notifyInfo, notifySuccess } from "@/lib/notify"
import type { Track } from "@/lib/types"
import { cn } from "@/lib/utils"
import { openExternalUrl } from "@/lib/open-external"
import { isWebMode } from "@/lib/web-mode"

type TrackRowProps = {
    track: Track
    index?: number
    leading?: ReactNode
    isActive?: boolean
    isPlaying?: boolean
    showSource?: boolean
    showAlbumColumn?: boolean
    // 首页三栏等窄布局关闭专辑信息，保证行密度
    showAlbumMeta?: boolean
    showActions?: boolean
    /** 更紧凑的 padding 与字号，首页三栏 */
    dense?: boolean
    /** 传入时可从歌单移除 */
    playlistId?: string
    onRemoved?: (trackId: string) => void
    /** 传入时在更多菜单显示「从云盘删除」 */
    onCloudDelete?: () => void
    /** 传入时在更多菜单显示「从本地移除」（仅索引，文件保留） */
    onLocalRemove?: () => void
    /** showActions=false 的精简列表独立开启「添加到歌单」入口（时长列内按钮） */
    showAddToPlaylist?: boolean
    trailing?: ReactNode
    onPlay: (track: Track) => void
}

// memo：虚拟列表滚动时仅行级 props 变化才重渲，窗口内重叠行直接跳过，
// 避免快速滚动时每帧重建整窗 TrackRow 导致的卡顿
const TrackRow = memo(function TrackRow({
    track,
    index,
    leading,
    isActive = false,
    isPlaying = false,
    showSource = true,
    showAlbumColumn,
    showAlbumMeta = true,
    showActions,
    dense = false,
    playlistId,
    onRemoved,
    onCloudDelete,
    showAddToPlaylist = false,
    onLocalRemove,
    onPlay,
    trailing,
}: TrackRowProps) {
    const { openArtist, openAlbum, openComments } = useMusicNavigation()
    const { loggedIn } = useNeteaseSession()
    const { isTrackLiked, toggleTrackLiked } = useLiked()
    const { playNext, addToQueue } = usePlayer()
    const [, setOverrideTick] = useState(0)
    const [lyricEditOpen, setLyricEditOpen] = useState(false)
    const [lyricMatchOpen, setLyricMatchOpen] = useState(false)
    const [addToPlaylistOpen, setAddToPlaylistOpen] = useState(false)

    const isNetease = track.source === "netease"
    const isLocal = track.source === "local"
    const isBilibili = track.source === "bilibili"
    const isQishui = track.source === "qishui"
    const albumLabel = isBilibili ? track.tname?.trim() : track.album
    const albumCol = showAlbumMeta && (showAlbumColumn ?? isNetease)
    const inlineAlbum = showAlbumMeta && !albumCol
    const actions = showActions ?? (isNetease || isLocal || isBilibili || isQishui)
    const hasTrailing = Boolean(trailing)
    const liked = isNetease && isTrackLiked(track.id)
    const coverUrl = resolveTrackCoverUrl(track.id, track.coverUrl, "thumbnail")
    const hasLyricOverride = Boolean(getLyricOverride(track.id))
    const hasCoverOverride = Boolean(getCoverOverride(track.id))

    useEffect(() => {
        function bump() {
            setOverrideTick((n) => n + 1)
        }
        window.addEventListener(COVER_OVERRIDE_EVENT, bump)
        window.addEventListener(LYRIC_OVERRIDE_EVENT, bump)
        return () => {
            window.removeEventListener(COVER_OVERRIDE_EVENT, bump)
            window.removeEventListener(LYRIC_OVERRIDE_EVENT, bump)
        }
    }, [])

    const artists =
        isBilibili
            ? [
                  {
                      id: "",
                      name:
                          track.artist?.trim() ||
                          track.artists
                              ?.map((artist) => artist.name.trim())
                              .filter(Boolean)
                              .join(" / ") ||
                          "未知作者",
                  },
              ]
            : track.artists && track.artists.length > 0
              ? track.artists
              : [{ id: "", name: track.artist || "未知艺人" }]

    function handleRowKey(event: KeyboardEvent<HTMLDivElement>) {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            onPlay(track)
        }
    }

    function handleMetaClick(event: MouseEvent, action: () => void) {
        event.preventDefault()
        event.stopPropagation()
        action()
    }

    function handleOpenComments() {
        if (!isNetease) {
            return
        }
        openComments({
            id: track.id,
            title: track.title,
            subtitle: track.artist,
        })
    }

    async function handleLike(event: MouseEvent) {
        event.preventDefault()
        event.stopPropagation()
        if (!loggedIn) {
            notifyInfo("请先登录网易云", { description: "侧栏或设置中登录后可红心" })
            return
        }
        try {
            await toggleTrackLiked(track.id)
        } catch {
            // store 已 toast
        }
    }

    async function handleRemove() {
        if (!playlistId) {
            return
        }
        try {
            await removeTracksFromPlaylist(playlistId, [track.id])
            onRemoved?.(track.id)
            notifySuccess("已从歌单移除", { description: track.title })
        } catch (error) {
            notifyError("移除失败", {
                description: error instanceof Error ? error.message : "请重试",
            })
        }
    }

    async function handleDownload() {
        try {
            await downloadTrack(track)
        } catch (error) {
            notifyError("下载失败", {
                description: error instanceof Error ? error.message : "请重试",
            })
        }
    }

    async function handleOverrideLyric() {
        try {
            await overrideTrackLyric(track)
        } catch (error) {
            notifyError("覆盖歌词失败", {
                description: error instanceof Error ? error.message : "请重试",
            })
        }
    }

    function handleClearLyric() {
        clearLyricOverride(track.id)
        notifySuccess("已清除自定义歌词", { description: track.title })
    }

    async function handleOverrideCover() {
        try {
            const cover = await pickCoverImage()
            if (!cover) {
                notifyInfo("已取消")
                return
            }
            await setCoverOverride(track.id, cover)
            notifySuccess("已更换封面", { description: track.title })
        } catch (error) {
            notifyError("更换封面失败", {
                description: error instanceof Error ? error.message : "请重试",
            })
        }
    }

    async function handleNeteaseMetadata() {
        try {
            notifyInfo("正在匹配网易云", {
                description: `${track.title} · ${track.artist}`,
            })
            const result = await applyNeteaseMetadata(track)
            if (!result.matched) {
                notifyInfo("没有找到可靠匹配", {
                    description: "请检查歌名和歌手信息",
                })
                return
            }
            const applied = [
                result.coverApplied ? "封面" : "",
                result.lyricApplied ? "歌词" : "",
            ].filter(Boolean)
            notifySuccess("网易云信息已获取", {
                description: applied.length > 0
                    ? `${result.matched.title} · ${applied.join("、")}`
                    : `${result.matched.title} · 没有可用封面或歌词`,
            })
        } catch (error) {
            notifyError("网易云信息获取失败", {
                description: error instanceof Error ? error.message : "请稍后重试",
            })
        }
    }

    function handleClearCover() {
        clearCoverOverride(track.id)
        notifySuccess("已清除自定义封面", { description: track.title })
    }

    async function handleRevealInFolder() {
        if (!isLocal || !track.filePath) {
            return
        }
        try {
            const { revealItemInDir } = await import("@tauri-apps/plugin-opener")
            await revealItemInDir(track.filePath)
        } catch {
            notifyError("打开文件夹失败", {
                description: "系统未提供文件管理器",
            })
 }
 }

 function handleOpenBilibili() {
 if (!isBilibili || !track.webUrl) {
 return
 }
 void openExternalUrl(track.webUrl)
 }

 return (
 <>
        <ContextMenu>
            <ContextMenuTrigger
                render={(props) => (
        <div
            {...props}
            role="button"
            tabIndex={0}
            onClick={() => onPlay(track)}
            onKeyDown={handleRowKey}
            className={cn(
                props.className,
                "group grid w-full min-w-0 cursor-pointer items-center text-left transition-colors",
                dense
                    ? "gap-1.5 rounded-xl px-1.5 py-1.5 sm:gap-2"
                    : "gap-2 rounded-2xl px-2.5 py-2 sm:gap-3 sm:px-3",
                leading
                    ? albumCol && actions
                        ? hasTrailing
                            ? "grid-cols-[auto_auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto_auto_auto]"
                            : "grid-cols-[auto_auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto_auto]"
                        : albumCol
                          ? hasTrailing
                            ? "grid-cols-[auto_auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto]"
                            : "grid-cols-[auto_auto_minmax(0,1.4fr)_minmax(0,1fr)_auto]"
                          : actions
                            ? hasTrailing
                                ? "grid-cols-[auto_auto_minmax(0,1fr)_auto_auto_auto_auto]"
                                : "grid-cols-[auto_auto_minmax(0,1fr)_auto_auto_auto]"
                            : hasTrailing
                              ? "grid-cols-[auto_auto_minmax(0,1fr)_auto_auto]"
                              : "grid-cols-[auto_auto_minmax(0,1fr)_auto]"
                    : albumCol && actions
                      ? hasTrailing
                        ? "grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto_auto_auto]"
                        : "grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto_auto]"
                      : albumCol
                        ? hasTrailing
                          ? "grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto_auto]"
                          : "grid-cols-[auto_minmax(0,1.4fr)_minmax(0,1fr)_auto]"
                        : actions
                          ? hasTrailing
                            ? "grid-cols-[auto_minmax(0,1fr)_auto_auto_auto_auto]"
                            : "grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]"
                          : hasTrailing
                            ? "grid-cols-[auto_minmax(0,1fr)_auto_auto]"
                            : "grid-cols-[auto_minmax(0,1fr)_auto]",
                // 键盘聚焦环由全局样式统一提供，行内叠加描边会产生双环
                // 当前播放交给封面徽标与主色标题表达，整行高亮会抢走列表层级
                "active:scale-[0.995]",
                "hover:bg-[var(--surface-fill)]",
            )}
        >
            {leading ? (
                <div
                    className="shrink-0"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                >
                    {leading}
                </div>
            ) : null}

            <div className={cn("relative shrink-0", dense && "scale-90 origin-left")}>
                <Cover src={coverUrl} alt={track.title} size="sm" />
                {/* 当前播放徽标放在封面右下角，悬停预览浮层出现时同步隐去避免遮挡 */}
                {isActive ? (
                    <span
                        aria-hidden
                        className={cn(
                            "pointer-events-none absolute bottom-1 right-1 z-[1] flex items-center justify-center rounded-full",
                            "bg-background/85 text-primary shadow-sm ring-1 ring-foreground/10 backdrop-blur-sm",
                            "transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0",
                            dense ? "size-4" : "size-[18px]",
                        )}
                    >
                        <span className={cn("track-eq", !isPlaying && "is-paused")}>
                            <i />
                            <i />
                            <i />
                        </span>
                    </span>
                ) : null}
                <span
                    className={cn(
                        "pointer-events-none absolute inset-0 z-[1] flex items-center justify-center rounded-lg bg-black/35 text-white opacity-0 transition-opacity",
                        "group-hover:opacity-100 group-focus-visible:opacity-100",
                    )}
                >
                    {isPlaying ? (
                        <Pause className="size-3.5 fill-current" />
                    ) : (
                        <Play className="size-3.5 fill-current" />
                    )}
                </span>
            </div>

            <div className="flex min-w-0 items-center gap-2 overflow-hidden">
                <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                        {typeof index === "number" ? (
                            <span className="w-5 shrink-0 text-[12px] tabular-nums text-muted-foreground">
                                {index + 1}
                            </span>
                        ) : null}
                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <p
                                        className={cn(
                                            "min-w-0 flex-1 truncate tracking-[-0.01em]",
                                            dense
                                                ? "text-[14px] md:text-[12px]"
                                                : "text-[15px] md:text-[13px]",
                                            isActive
                                                ? "font-semibold text-primary"
                                                : "font-medium text-foreground",
                                        )}
                                    >
                                        {track.title}
                                    </p>
                                }
                            />
                            <TooltipContent
                                side="top"
                                align="start"
                                className="max-w-[320px]"
                            >
                                <span className="line-clamp-3">{track.title}</span>
                            </TooltipContent>
                        </Tooltip>
                    </div>
                    <p
                        className={cn(
                            "mt-0.5 truncate text-muted-foreground",
                            dense ? "text-[12px] md:text-[11px]" : "text-[13px] md:text-[12px]",
                        )}
                    >
                        <Tooltip>
                            <TooltipTrigger
                                render={
                                    <span>
                                        {artists.map((artist, i) => (
                                            <span key={`${artist.id || artist.name}-${i}`}>
                                                {i > 0 ? (
                                                    <span className="text-muted-foreground/50">
                                                        {" "}
                                                        /{" "}
                                                    </span>
                                                ) : null}
                                                {artist.id && isNetease ? (
                                                    <button
                                                        type="button"
                                                        onClick={(event) =>
                                                            handleMetaClick(event, () =>
                                                                openArtist(artist.id),
                                                            )
                                                        }
                                                        className="cursor-pointer underline-offset-2 hover:text-foreground hover:underline"
                                                    >
                                                        {artist.name}
                                                    </button>
                                                ) : (
                                                    <span>{artist.name}</span>
                                                )}
                                            </span>
                                        ))}
                                    </span>
                                }
                            />
                            <TooltipContent
                                side="top"
                                align="start"
                                className="max-w-[320px]"
                            >
                                {artists.map((artist) => artist.name).join(" / ")}
                            </TooltipContent>
                        </Tooltip>
                        {inlineAlbum && albumLabel ? (
                            <>
                                <span className="mx-1.5 text-muted-foreground/50">
                                    ·
                                </span>
                                <Tooltip>
                                    <TooltipTrigger
                                        render={
                                            track.albumId && isNetease ? (
                                                <button
                                                    type="button"
                                                    onClick={(event) =>
                                                        handleMetaClick(
                                                            event,
                                                            () =>
                                                                openAlbum(
                                                                    track.albumId!,
                                                                ),
                                                        )
                                                    }
                                                    className="cursor-pointer underline-offset-2 hover:text-foreground hover:underline"
                                                >
                                                    {albumLabel}
                                                </button>
                                            ) : (
                                                <span>{albumLabel}</span>
                                            )
                                        }
                                    />
                                    <TooltipContent
                                        side="top"
                                        align="start"
                                        className="max-w-[260px]"
                                    >
                                        <span className="line-clamp-3">
                                            {albumLabel}
                                        </span>
                                    </TooltipContent>
                                </Tooltip>
                            </>
                        ) : null}
                    </p>
                </div>
 {showSource && !(actions && isLocal) ? (
                    <span className="flex shrink-0 items-center">
                        <SourceBadge source={track.source} />
                    </span>
                ) : null}
            </div>

            {albumCol ? (
                <div className="inline-block max-w-full truncate py-1 text-[12px] text-muted-foreground">
                    <Tooltip>
                        <TooltipTrigger
                            render={
                                track.albumId && isNetease ? (
                                    <button
                                        type="button"
                                        onClick={(event) =>
                                            handleMetaClick(event, () =>
                                                openAlbum(track.albumId!),
                                            )
                                        }
                                        className="inline-block max-w-full truncate py-1 text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                                    >
                                        {albumLabel || "未知专辑"}
                                    </button>
                                ) : (
                                    <span>
                                        {albumLabel || "未知专辑"}
                                    </span>
                                )
                            }
                        />
                        <TooltipContent
                            side="top"
                            align="start"
                            className="max-w-[260px]"
                        >
                            <span className="line-clamp-3">
                                {albumLabel || "未知专辑"}
                            </span>
                        </TooltipContent>
                    </Tooltip>
                </div>
            ) : null}

            {actions && isNetease ? (
                <button
                    type="button"
                    title={liked ? "取消喜欢" : "喜欢"}
                    onClick={(event) => void handleLike(event)}
                    className={cn(
                        "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full",
                        "text-muted-foreground opacity-70 transition-opacity hover:opacity-100",
                        "group-hover:opacity-100",
                        liked && "text-destructive opacity-100",
                    )}
                >
                    <Heart
                        className={cn("size-3.5", liked && "fill-current")}
                    />
                </button>
 ) : actions && isBilibili ? (
 showSource ? (
 <span className="flex size-8 shrink-0 items-center justify-center">
 <SourceBadge source="bilibili" />
 </span>
 ) : (
 <span className="size-8 shrink-0" aria-hidden />
 )
 ) : actions && isLocal ? (
 showSource ? (
                    // 本地曲目无云端爱心，用「本地」标识填充该列，与云端爱心位对齐
                    <span className="flex size-8 shrink-0 items-center justify-center">
                        <SourceBadge source="local" />
                    </span>
                ) : (
                    <span className="size-8 shrink-0" aria-hidden />
                )
            ) : actions && isQishui ? (
                showSource ? (
                    <span className="flex size-8 shrink-0 items-center justify-center">
                        <SourceBadge source="qishui" />
                    </span>
                ) : (
                    <span className="size-8 shrink-0" aria-hidden />
                )
            ) : null}

            {hasTrailing ? (
                <div
                    className="shrink-0 text-[13px] font-medium tabular-nums text-muted-foreground"
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                >
                    {trailing}
                </div>
            ) : null}

            <div className="flex shrink-0 items-center gap-1.5">
                <span className="text-[12px] tabular-nums text-muted-foreground">
                    {formatDuration(track.durationMs)}
                </span>
                {showAddToPlaylist && (isNetease || isLocal) ? (
                    <button
                        type="button"
                        title="添加到歌单"
                        aria-label="添加到歌单"
                        onClick={(event) => {
                            event.stopPropagation()
                            setAddToPlaylistOpen(true)
                        }}
                        className="flex size-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground opacity-0 transition-opacity hover:bg-[var(--surface-fill)] hover:text-foreground group-hover:opacity-100"
                    >
                        <Library className="size-3.5" />
                    </button>
                ) : null}
            </div>

            {actions ? (
                <DropdownMenu>
                    <DropdownMenuTrigger
                        onClick={(event) => event.stopPropagation()}
                        className={cn(
                            "flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full",
                            "text-muted-foreground opacity-60 transition-colors hover:bg-[var(--surface-fill)] hover:opacity-100",
                            "group-hover:opacity-100",
                        )}
                        aria-label="更多操作"
                    >
                        <MoreHorizontal className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        sideOffset={6}
                        className="min-w-[10.5rem]"
                        onClick={(event) => event.stopPropagation()}
                    >
                        {playlistId ? (
                            <>
                                <DropdownMenuItem
                                    onClick={() => void handleRemove()}
                                >
                                    <ListMinus />
                                    从歌单移除
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                            </>
                        ) : null}
                        <DropdownMenuItem onClick={() => playNext(track)}>
                            <ListStart />
                            下一首播放
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => addToQueue(track)}>
                            <ListPlus />
                            加入队列
                        </DropdownMenuItem>
                        {isNetease || isLocal ? (
                            <DropdownMenuItem
                                onClick={() => setAddToPlaylistOpen(true)}
                            >
                                <Library />
                                添加到歌单
                            </DropdownMenuItem>
                        ) : null}
                        {isNetease ? (
                            <DropdownMenuItem
                                onClick={() => handleOpenComments()}
                            >
                                <MessageCircle />
                                查看评论
                            </DropdownMenuItem>
                        ) : null}
                        {onCloudDelete ? (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    variant="destructive"
                                    onClick={() => onCloudDelete()}
                                >
                                    <Trash2 />
                                    从云盘删除
                                </DropdownMenuItem>
                            </>
                        ) : null}
                        {/* 网页版 filePath 是 blob URL，无文件管理器可打开 */}
                        {isLocal && track.filePath && !isWebMode() ? (
                            <DropdownMenuItem
                                onClick={() => void handleRevealInFolder()}
                            >
                                <FolderOpen />
                                打开所在文件夹
                            </DropdownMenuItem>
                        ) : null}
                        {isNetease || isBilibili ? (
                            <DropdownMenuItem onClick={() => void handleDownload()}>
                                <Download />
                                下载歌曲
                            </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem onClick={() => setLyricEditOpen(true)}>
                            <Pencil />
                            编辑歌词
                        </DropdownMenuItem>
                        <DropdownMenuItem
                            onClick={() => setLyricMatchOpen(true)}
                        >
                            <CloudDownload />
                            从网易云匹配歌词
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => void handleOverrideLyric()}>
                            <FilePlus2 />
                            {isLocal ? "更换歌词" : "覆盖歌词"}
                        </DropdownMenuItem>
                        {hasLyricOverride ? (
                            <DropdownMenuItem onClick={handleClearLyric}>
                                <Eraser />
                                清除自定义歌词
                            </DropdownMenuItem>
                        ) : null}
                        {isLocal ? (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    onClick={() => void handleNeteaseMetadata()}
                                >
                                    <CloudDownload />
                                    获取封面和歌词
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                    onClick={() => void handleOverrideCover()}
                                >
                                    <ImagePlus />
                                    更换封面
                                </DropdownMenuItem>
                                {hasCoverOverride ? (
                                    <DropdownMenuItem onClick={handleClearCover}>
                                        <ImageOff />
                                        清除自定义封面
                                    </DropdownMenuItem>
                                ) : null}
                            </>
                        ) : null}
                        {isLocal && onLocalRemove ? (
                            <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                    variant="destructive"
                                    onClick={() => onLocalRemove?.()}
                                >
                                    <ListX />
                                    从本地移除
                                </DropdownMenuItem>
                            </>
 ) : null}
 {isBilibili ? (
 <>
 <DropdownMenuSeparator />
 <DropdownMenuItem
 onClick={handleOpenBilibili}
 >
 <ExternalLink />
在哔哩哔哩打开
 </DropdownMenuItem>
 </>
 ) : null}
 </DropdownMenuContent>
                </DropdownMenu>
            ) : null}
        </div>
                )}
            />
            <ContextMenuContent side="right" sideOffset={4} className="min-w-48">
                <ContextMenuItem onClick={() => onPlay(track)}>
                    <Play />
                    播放
                </ContextMenuItem>
                <ContextMenuItem onClick={() => playNext(track)}>
                    <ListStart />
                    下一首播放
                </ContextMenuItem>
                <ContextMenuItem onClick={() => addToQueue(track)}>
                    <ListPlus />
                    加入队列
                </ContextMenuItem>
                {isNetease ? (
                    <ContextMenuItem onClick={(event) => void handleLike(event)}>
                        <Heart
                            className={cn(
                                liked && "fill-current text-destructive",
                            )}
                        />
                        {liked ? "取消喜欢" : "喜欢"}
                    </ContextMenuItem>
                ) : null}
                {isNetease || isLocal ? (
                    <ContextMenuItem onClick={() => setAddToPlaylistOpen(true)}>
                        <Library />
                        添加到歌单
                    </ContextMenuItem>
                ) : null}
                {isNetease ? (
                    <ContextMenuItem onClick={handleOpenComments}>
                        <MessageCircle />
                        查看评论
                    </ContextMenuItem>
                ) : null}
                {playlistId ? (
                    <>
                        <ContextMenuSeparator />
                        <ContextMenuItem onClick={() => void handleRemove()}>
                            <ListMinus />
                            从歌单移除
                        </ContextMenuItem>
                    </>
                ) : null}
                {isNetease || isBilibili ? (
                    <ContextMenuItem onClick={() => void handleDownload()}>
                        <Download />
                        下载歌曲
                    </ContextMenuItem>
                ) : null}
                {isLocal && track.filePath && !isWebMode() ? (
                    <ContextMenuItem onClick={() => void handleRevealInFolder()}>
                        <FolderOpen />
                        打开所在文件夹
                    </ContextMenuItem>
                ) : null}
                <ContextMenuSeparator />
                <ContextMenuItem onClick={() => setLyricEditOpen(true)}>
                    <Pencil />
                    编辑歌词
                </ContextMenuItem>
                <ContextMenuItem onClick={() => setLyricMatchOpen(true)}>
                    <CloudDownload />
                    从网易云匹配歌词
                </ContextMenuItem>
                <ContextMenuItem onClick={() => void handleOverrideLyric()}>
                    <FilePlus2 />
                    {isLocal ? "更换歌词" : "覆盖歌词"}
                </ContextMenuItem>
                {hasLyricOverride ? (
                    <ContextMenuItem onClick={handleClearLyric}>
                        <Eraser />
                        清除自定义歌词
                    </ContextMenuItem>
                ) : null}
                {isLocal ? (
                    <>
                        <ContextMenuSeparator />
                        <ContextMenuItem
                            onClick={() => void handleNeteaseMetadata()}
                        >
                            <CloudDownload />
                            获取封面和歌词
                        </ContextMenuItem>
                        <ContextMenuItem
                            onClick={() => void handleOverrideCover()}
                        >
                            <ImagePlus />
                            更换封面
                        </ContextMenuItem>
                        {hasCoverOverride ? (
                            <ContextMenuItem onClick={handleClearCover}>
                                <ImageOff />
                                清除自定义封面
                            </ContextMenuItem>
                        ) : null}
                    </>
                ) : null}
                {isLocal && onLocalRemove ? (
                    <>
                        <ContextMenuSeparator />
                        <ContextMenuItem
                            variant="destructive"
                            onClick={() => onLocalRemove?.()}
                        >
                            <ListX />
                            从本地移除
                        </ContextMenuItem>
                    </>
 ) : null}
 {isBilibili ? (
 <>
 <ContextMenuSeparator />
 <ContextMenuItem onClick={handleOpenBilibili}>
 <ExternalLink />
在哔哩哔哩打开
 </ContextMenuItem>
 </>
 ) : null}
 </ContextMenuContent>
        </ContextMenu>

        <LyricEditDialog
            track={track}
            open={lyricEditOpen}
            onOpenChange={setLyricEditOpen}
        />

        <NeteaseLyricMatchDialog
            track={track}
            open={lyricMatchOpen}
            onOpenChange={setLyricMatchOpen}
        />

        <AddToPlaylistDialog
            track={track}
            open={addToPlaylistOpen}
            onOpenChange={setAddToPlaylistOpen}
        />
        </>
    )
})

export { TrackRow }
