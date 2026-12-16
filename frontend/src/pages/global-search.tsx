import {
    ArrowLeft,
    FolderOpen,
    History as HistoryIcon,
    Loader2,
    RefreshCw,
    Search as SearchIcon,
    X,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react"

import { useFrontendMode } from "@/components/app/frontend-mode-provider"
import { ModeIcon } from "@/components/mode-icon"
import { Cover } from "@/components/music/cover"
import { TrackRow } from "@/components/music/track-row"
import { useMusicNavigation } from "@/hooks/use-music-navigation"
import { usePlayer } from "@/hooks/use-player"
import { searchBilibiliMusic } from "@/lib/bilibili/search"
import type { FrontendMode } from "@/lib/frontend-mode"
import { consumeGlobalSearchRequest } from "@/lib/global-search"
import {
    LOCAL_LIBRARY_EVENT,
    listLocalPlayableTracks,
} from "@/lib/local/library-store"
import { searchOnline } from "@/lib/music/online-search"
import { fetchQishuiPlaylist, searchQishui } from "@/lib/qishui/client"
import {
    addSearchHistory,
    clearSearchHistory,
    getSearchHistory,
    removeSearchHistory,
} from "@/lib/search-history"
import type { Playlist, Track } from "@/lib/types"
import { cn } from "@/lib/utils"

type SearchPlatform = FrontendMode | "local"
type SearchTab = "tracks" | "artists" | "albums" | "playlists" | "radios"

type SearchCard = {
    id: string
    title: string
    coverUrl: string
    subtitle: string
}

type SearchResults = {
    tracks: Track[]
    artists: SearchCard[]
    albums: SearchCard[]
    playlists: SearchCard[]
    radios: SearchCard[]
}

const EMPTY_RESULTS: SearchResults = {
    tracks: [],
    artists: [],
    albums: [],
    playlists: [],
    radios: [],
}

const PLATFORM_ORDER: SearchPlatform[] = ["netease", "qishui", "bilibili", "local"]

const MODE_LABEL: Record<SearchPlatform, string> = {
    netease: "网易云",
    qishui: "汽水音乐",
    bilibili: "哔哩哔哩",
    local: "本地",
}

const MODE_PLACEHOLDER: Record<SearchPlatform, string> = {
    netease: "搜索网易云歌曲、歌手、专辑或歌单…",
    qishui: "搜索汽水音乐歌曲、歌单…",
    bilibili: "搜索 B 站音乐、翻唱或现场…",
    local: "搜索本地歌曲、歌手或专辑…",
}

const MODE_TABS: Record<SearchPlatform, Array<{ id: SearchTab; label: string }>> = {
    netease: [
        { id: "tracks", label: "单曲" },
        { id: "artists", label: "歌手" },
        { id: "albums", label: "专辑" },
        { id: "playlists", label: "歌单" },
        { id: "radios", label: "播客" },
    ],
    qishui: [
        { id: "tracks", label: "单曲" },
        { id: "playlists", label: "歌单" },
    ],
    bilibili: [{ id: "tracks", label: "音乐" }],
    local: [{ id: "tracks", label: "单曲" }],
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : "搜索暂时不可用"
}

function PlatformIcon({ platform, className }: { platform: SearchPlatform; className?: string }) {
    if (platform === "local") {
        return <FolderOpen className={className} strokeWidth={1.8} aria-hidden="true" />
    }
    return <ModeIcon mode={platform} className={className} />
}

function GlobalSearchPage() {
    const { mode } = useFrontendMode()
    const { playOrToggle, currentTrack, isPlaying } = usePlayer()
    const { openArtist, openAlbum, openPlaylist, openRadio } =
        useMusicNavigation()

    const [initialQuery] = useState(() => consumeGlobalSearchRequest())
    const [platform, setPlatform] = useState<SearchPlatform>(mode)
    const [query, setQuery] = useState(initialQuery)
    const [submitted, setSubmitted] = useState(initialQuery)
    const [tab, setTab] = useState<SearchTab>("tracks")
    const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [revision, setRevision] = useState(0)
    const [history, setHistory] = useState<string[]>(() => getSearchHistory())
    const [historyOpen, setHistoryOpen] = useState(false)
    const [localRevision, setLocalRevision] = useState(0)
    const [detail, setDetail] = useState<{
        playlist: Playlist | null
        tracks: Track[]
    } | null>(null)

    useEffect(() => {
        setPlatform(mode)
    }, [mode])

    useEffect(() => {
        setTab("tracks")
        setDetail(null)
    }, [platform])

    useEffect(() => {
        const bump = () => setLocalRevision((value) => value + 1)
        window.addEventListener(LOCAL_LIBRARY_EVENT, bump)
        return () => window.removeEventListener(LOCAL_LIBRARY_EVENT, bump)
    }, [])

    useEffect(() => {
        let active = true
        const keyword = submitted.trim()
        if (!keyword) {
            setResults(EMPTY_RESULTS)
            setError(null)
            setLoading(false)
            return
        }
        if (platform === "local") {
            const lower = keyword.toLowerCase()
            const tracks = listLocalPlayableTracks().filter((track) =>
                `${track.title} ${track.artist} ${track.album}`.toLowerCase().includes(lower),
            )
            setResults({ ...EMPTY_RESULTS, tracks })
            setError(null)
            setLoading(false)
            setDetail(null)
            return
        }
        setLoading(true)
        setError(null)
        setDetail(null)

        const load = async () => {
            if (platform === "netease") {
                const bundle = await searchOnline(keyword)
                if (!active) return
                setResults({
                    tracks: bundle.tracks,
                    artists: bundle.artists.map((item) => ({
                        id: item.id,
                        title: item.name,
                        coverUrl: item.coverUrl,
                        subtitle: item.musicSize ? `${item.musicSize} 首单曲` : "歌手",
                    })),
                    albums: bundle.albums.map((item) => ({
                        id: item.id,
                        title: item.title,
                        coverUrl: item.coverUrl,
                        subtitle: [item.artistName, item.trackCount ? `${item.trackCount} 首` : ""]
                            .filter(Boolean)
                            .join(" · "),
                    })),
                    playlists: bundle.playlists.map((item) => ({
                        id: item.id,
                        title: item.title,
                        coverUrl: item.coverUrl,
                        subtitle:
                            item.creatorName ||
                            (item.trackCount ? `${item.trackCount} 首` : "歌单"),
                    })),
                    radios: bundle.radios.map((item) => ({
                        id: item.id,
                        title: item.title,
                        coverUrl: item.coverUrl,
                        subtitle: item.djName || "播客电台",
                    })),
                })
                return
            }
            if (platform === "qishui") {
                const data = await searchQishui(keyword)
                if (!active) return
                setResults({
                    tracks: data.tracks,
                    artists: [],
                    albums: [],
                    playlists: data.playlists.map((item) => ({
                        id: item.id,
                        title: item.title,
                        coverUrl: item.coverUrl,
                        subtitle: item.trackCount ? `${item.trackCount} 首` : "汽水歌单",
                    })),
                    radios: [],
                })
                return
            }
            const tracks = await searchBilibiliMusic(keyword, 30)
            if (!active) return
            setResults({ ...EMPTY_RESULTS, tracks })
        }

        void load()
            .catch((reason: unknown) => {
                if (!active) return
                setResults(EMPTY_RESULTS)
                setError(describeError(reason))
            })
            .finally(() => {
                if (active) setLoading(false)
            })
        return () => {
            active = false
        }
    }, [submitted, platform, revision, localRevision])

    const runSearch = useCallback((keyword: string) => {
        const next = keyword.trim()
        if (!next) return
        addSearchHistory(next)
        setHistory(getSearchHistory())
        setHistoryOpen(false)
        setQuery(next)
        setSubmitted(next)
        setDetail(null)
        setTab("tracks")
    }, [])

    function handleSubmit(event: FormEvent) {
        event.preventDefault()
        const next = query.trim()
        if (!next || loading) return
        runSearch(next)
    }

    async function openQishuiPlaylist(id: string) {
        try {
            setDetail(await fetchQishuiPlaylist(id))
        } catch (reason) {
            setError(describeError(reason))
        }
    }

    const filteredHistory = useMemo(() => {
        const keyword = query.trim().toLowerCase()
        if (!keyword) return history
        return history.filter((item) => item.toLowerCase().includes(keyword))
    }, [history, query])

    const tabs = MODE_TABS[platform]
    const activeTab = tabs.some((item) => item.id === tab) ? tab : tabs[0]!.id
    const cards = useMemo<SearchCard[]>(() => {
        if (activeTab === "artists") return results.artists
        if (activeTab === "albums") return results.albums
        if (activeTab === "playlists") return results.playlists
        if (activeTab === "radios") return results.radios
        return []
    }, [activeTab, results])

    function handleCardClick(card: SearchCard) {
        if (activeTab === "artists") openArtist(card.id)
        else if (activeTab === "albums") openAlbum(card.id)
        else if (activeTab === "radios") openRadio(card.id)
        else if (activeTab === "playlists") {
            if (platform === "qishui") void openQishuiPlaylist(card.id)
            else openPlaylist(card.id)
        }
    }

    const hasTabContent =
        activeTab === "tracks" ? results.tracks.length > 0 : cards.length > 0

    return (
        <div className="space-y-6 pb-4">
            <section className="mx-auto flex w-full max-w-2xl flex-col items-center gap-5 px-2 pt-1 sm:pt-5">
                <div className="flex flex-col items-center gap-2 text-center">
                    <span className="flex size-12 items-center justify-center rounded-2xl bg-[var(--surface-fill)]">
                        <PlatformIcon platform={platform} className="size-7 rounded-xl" />
                    </span>
                    <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">
                        搜索
                    </h1>
                    <p className="text-xs text-muted-foreground sm:text-sm">
                        选择搜索平台，搜索歌曲、歌单与本地音乐
                    </p>
                </div>

                <div className="relative w-full">
                    <form
                        onSubmit={handleSubmit}
                        role="search"
                        className="material-field flex h-12 w-full items-center gap-2 rounded-2xl px-3.5"
                    >
                        <SearchIcon
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={query}
                            autoFocus={!submitted}
                            onFocus={() => setHistoryOpen(true)}
                            onBlur={() => {
                                window.setTimeout(() => setHistoryOpen(false), 140)
                            }}
                            onChange={(event) => setQuery(event.target.value)}
                            placeholder={MODE_PLACEHOLDER[platform]}
                            aria-label={MODE_PLACEHOLDER[platform]}
                            autoComplete="off"
                            spellCheck={false}
                            enterKeyHint="search"
                            className="h-full min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-muted-foreground"
                        />
                        {query ? (
                            <button
                                type="button"
                                aria-label="清空搜索内容"
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={() => setQuery("")}
                                className="flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--surface-fill)] hover:text-foreground"
                            >
                                <X className="size-4" aria-hidden="true" />
                            </button>
                        ) : null}
                        <button
                            type="submit"
                            disabled={loading || !query.trim()}
                            className="apple-primary-action inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-4 text-[13px] font-medium transition-[transform,opacity] active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                            {loading ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                            ) : null}
                            搜索
                        </button>
                    </form>

                    {historyOpen && filteredHistory.length > 0 ? (
                        <div className="absolute inset-x-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-[var(--border)] bg-popover p-1.5 text-left shadow-lg">
                            <div className="flex items-center justify-between px-2.5 pt-1 pb-1.5">
                                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                                    <HistoryIcon className="size-3.5" aria-hidden="true" />
                                    最近搜索
                                </p>
                                <button
                                    type="button"
                                    onMouseDown={(event) => event.preventDefault()}
                                    onClick={() => {
                                        clearSearchHistory()
                                        setHistory([])
                                        setHistoryOpen(false)
                                    }}
                                    className="text-[11px] text-muted-foreground transition-colors hover:text-foreground"
                                >
                                    清空
                                </button>
                            </div>
                            {filteredHistory.map((item) => (
                                <div
                                    key={item}
                                    className="flex items-center rounded-xl transition-colors hover:bg-[var(--surface-fill)]"
                                >
                                    <button
                                        type="button"
                                        onMouseDown={(event) => event.preventDefault()}
                                        onClick={() => runSearch(item)}
                                        className="flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-2 text-left text-[13px]"
                                    >
                                        <HistoryIcon
                                            className="size-3.5 shrink-0 text-muted-foreground/60"
                                            aria-hidden="true"
                                        />
                                        <span className="min-w-0 flex-1 truncate">{item}</span>
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={`删除搜索记录 ${item}`}
                                        onMouseDown={(event) => event.preventDefault()}
                                        onClick={() => {
                                            removeSearchHistory(item)
                                            setHistory(getSearchHistory())
                                        }}
                                        className="mr-1.5 flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground/60 transition-colors hover:bg-[var(--surface-fill-hover)] hover:text-foreground"
                                    >
                                        <X className="size-3.5" aria-hidden="true" />
                                    </button>
                                </div>
                            ))}
                        </div>
                    ) : null}
                </div>

                <div
                    role="group"
                    aria-label="选择搜索平台"
                    className="flex flex-wrap items-center justify-center gap-1.5"
                >
                    {PLATFORM_ORDER.map((item) => {
                        const active = platform === item
                        return (
                            <button
                                key={item}
                                type="button"
                                aria-pressed={active}
                                onClick={() => setPlatform(item)}
                                className={cn(
                                    "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium transition-colors",
                                    active
                                        ? "bg-foreground text-background"
                                        : "bg-[var(--surface-fill)] text-muted-foreground hover:bg-[var(--surface-fill-hover)] hover:text-foreground",
                                )}
                            >
                                <PlatformIcon platform={item} className="size-3.5 rounded-[4px]" />
                                {MODE_LABEL[item]}
                            </button>
                        )
                    })}
                </div>
            </section>

            {detail ? (
                <section className="space-y-4">
                    <div className="flex items-center gap-3">
                        <button
                            type="button"
                            onClick={() => setDetail(null)}
                            aria-label="返回搜索结果"
                            className="inline-flex size-9 items-center justify-center rounded-xl border border-[var(--border)] hover:bg-[var(--surface-fill-hover)]"
                        >
                            <ArrowLeft className="size-4" aria-hidden="true" />
                        </button>
                        <Cover
                            src={detail.playlist?.coverUrl ?? ""}
                            alt={detail.playlist?.title ?? "汽水歌单"}
                            size="lg"
                            className="rounded-2xl"
                        />
                        <div className="min-w-0">
                            <p className="text-[11px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
                                汽水歌单
                            </p>
                            <h2 className="truncate text-lg font-semibold">
                                {detail.playlist?.title ?? "歌单"}
                            </h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                                {detail.tracks.length} 首歌曲
                            </p>
                        </div>
                    </div>
                    <div className="apple-list-surface divide-y divide-[var(--border)] rounded-2xl p-1.5">
                        {detail.tracks.length === 0 ? (
                            <p className="py-10 text-center text-sm text-muted-foreground">
                                该歌单暂无可播放歌曲
                            </p>
                        ) : (
                            detail.tracks.map((track, index) => (
                                <TrackRow
                                    key={track.id}
                                    track={track}
                                    index={index}
                                    isActive={currentTrack?.id === track.id}
                                    isPlaying={currentTrack?.id === track.id && isPlaying}
                                    showSource
                                    showActions
                                    showAlbumColumn
                                    onPlay={(item) => playOrToggle(item, detail.tracks)}
                                />
                            ))
                        )}
                    </div>
                </section>
            ) : submitted ? (
                <>
                    <div
                        role="tablist"
                        aria-label={`${MODE_LABEL[platform]}搜索结果分类`}
                        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] pb-3"
                    >
                        {tabs.map((item) => {
                            const active = activeTab === item.id
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={active}
                                    onClick={() => setTab(item.id)}
                                    className={cn(
                                        "inline-flex h-8 cursor-pointer items-center rounded-full px-3.5 text-[13px] font-medium transition-colors",
                                        active
                                            ? "bg-foreground text-background"
                                            : "bg-[var(--surface-fill)] text-muted-foreground hover:bg-[var(--surface-fill-hover)] hover:text-foreground",
                                    )}
                                >
                                    {item.label}
                                </button>
                            )
                        })}
                        <span className="ml-auto self-center text-[11px] text-muted-foreground">
                            {MODE_LABEL[platform]} · 「{submitted}」
                        </span>
                    </div>

                    {error ? (
                        <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-fill)] px-6 py-10 text-center">
                            <p className="text-sm font-medium">搜索失败</p>
                            <p className="max-w-md text-xs text-muted-foreground">{error}</p>
                            <button
                                type="button"
                                onClick={() => setRevision((value) => value + 1)}
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-2 text-xs hover:bg-[var(--surface-fill-hover)]"
                            >
                                <RefreshCw className="size-3.5" aria-hidden="true" />
                                重试
                            </button>
                        </div>
                    ) : loading ? (
                        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[var(--border)] px-4 py-12 text-sm text-muted-foreground">
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                            正在搜索「{submitted}」…
                        </div>
                    ) : !hasTabContent ? (
                        <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-12 text-center text-sm text-muted-foreground">
                            没有找到「{submitted}」相关的{MODE_LABEL[platform]}内容
                        </p>
                    ) : activeTab === "tracks" ? (
                        <div className="apple-list-surface divide-y divide-[var(--border)] rounded-2xl p-1.5">
                            {results.tracks.map((track, index) => (
                                <TrackRow
                                    key={track.id}
                                    track={track}
                                    index={index}
                                    isActive={currentTrack?.id === track.id}
                                    isPlaying={currentTrack?.id === track.id && isPlaying}
                                    showSource
                                    showActions
                                    showAlbumColumn
                                    onPlay={(item) => playOrToggle(item, results.tracks)}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                            {cards.map((card) => (
                                <button
                                    key={card.id}
                                    type="button"
                                    onClick={() => handleCardClick(card)}
                                    className="group min-w-0 text-left"
                                >
                                    <Cover
                                        src={card.coverUrl}
                                        alt={card.title}
                                        size="xl"
                                        className="rounded-2xl transition-transform duration-300 group-hover:scale-[1.02]"
                                    />
                                    <p className="mt-2 line-clamp-2 text-sm font-medium">
                                        {card.title}
                                    </p>
                                    <p className="mt-1 truncate text-xs text-muted-foreground">
                                        {card.subtitle}
                                    </p>
                                </button>
                            ))}
                        </div>
                    )}
                </>
            ) : null}
        </div>
    )
}

export { GlobalSearchPage }
