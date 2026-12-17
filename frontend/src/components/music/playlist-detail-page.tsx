import type { ReactNode } from "react"

import { BackButton } from "@/components/music/back-button"
import { Cover } from "@/components/music/cover"
import { Section } from "@/components/music/section"
import { SongList, type SongListProps } from "@/components/music/song-list"
import type { Track } from "@/lib/types"
import { cn } from "@/lib/utils"

type PlaylistDetailPageProps = {
    /** 网易云资料库歌单内页统一布局，B站收藏夹与汽水歌单共用 */
    coverUrl: string
    coverAlt: string
    eyebrow?: ReactNode
    meta?: ReactNode
    title: string
    description?: string
    actions?: ReactNode
    onBack?: () => void
    sectionTitle?: string
    sectionDescription?: string
    sectionAction?: ReactNode
    tracks?: Track[]
    songListProps?: Omit<SongListProps, "tracks">
    /** 自定义列表或附加区块；传入时优先于 tracks 渲染 */
    children?: ReactNode
    className?: string
}

function PlaylistDetailPage({
    coverUrl,
    coverAlt,
    eyebrow,
    meta,
    title,
    description,
    actions,
    onBack,
    sectionTitle = "歌曲",
    sectionDescription,
    sectionAction,
    tracks,
    songListProps,
    children,
    className,
}: PlaylistDetailPageProps) {
    return (
        <div className={cn("min-w-0 space-y-6", className)}>
            {onBack ? <BackButton onClick={onBack} /> : null}
            <header className="flex items-start gap-4 sm:flex-row sm:items-end sm:gap-5">
                <Cover
                    src={coverUrl}
                    alt={coverAlt}
                    size="lg"
                    eager
                    className="size-28 shrink-0 rounded-[20px] shadow-[var(--shadow-card)] ring-1 ring-foreground/10 sm:size-36 sm:rounded-[24px]"
                />
                <div className="min-w-0 flex-1 space-y-1.5 pb-1 sm:space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        {eyebrow ? (
                            typeof eyebrow === "string" ? (
                                <span className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase sm:text-[12px]">
                                    {eyebrow}
                                </span>
                            ) : (
                                eyebrow
                            )
                        ) : null}
                        {meta}
                    </div>
                    <h1 className="line-clamp-2 break-words text-[20px] leading-tight font-bold tracking-[-0.03em] sm:text-[28px] sm:leading-[1.15] sm:tracking-[-0.04em] md:font-semibold">
                        {title}
                    </h1>
                    {description ? (
                        <p className="line-clamp-2 max-w-2xl text-[12px] leading-relaxed text-muted-foreground sm:line-clamp-3 sm:text-[13px]">
                            {description}
                        </p>
                    ) : null}
                    {actions ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            {actions}
                        </div>
                    ) : null}
                </div>
            </header>

            {children ?? (
                <Section
                    title={sectionTitle}
                    description={sectionDescription}
                    variant="listen"
                    action={sectionAction}
                >
                    <SongList tracks={tracks ?? []} {...songListProps} />
                </Section>
            )}
        </div>
    )
}

export { PlaylistDetailPage }
export type { PlaylistDetailPageProps }
