import {
    ArrowLeft,
    History as HistoryIcon,
    Loader2,
    RefreshCw,
    Search as SearchIcon,
    X,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useState } from "react"

import { Cover } from "@/components/music/cover"
import { SimpleTrackRow } from "@/components/music/simple-track-row"
import { GlobalSearchBar } from "@/components/search/global-search-bar"
import { useFrontendMode } from "@/components/app/frontend-mode-provider"
import { useMusicNavigation } from "@/hooks/use-music-navigation"
import { usePlayer } from "@/hooks/use-player"
import { consumeGlobalSearchRequest } from "@/lib/global-search"
import { searchBilibiliMusic } from "@/lib/bilibili/search"
import { searchOnline } from "@/lib/music/online-search"
import type { FrontendMode } from "@/lib/frontend-mode"
import {
    fetchQishuiPlaylist,
    searchQishui,
} from "@/lib/qishui/client"
import {
    addSearchHistory,
    clearSearchHistory,
    getSearchHistory,
} from "@/lib/search-history"
import type { Playlist, Track } from "@/lib/types"
import { cn } from "@/lib/utils"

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

const MODE_LABEL: Record<FrontendMode, string> = {
    netease: "网易云",
    qishui: "汽水音乐",
    bilibili: "哔哩哔哩",
}

const MODE_PLACEHOLDER: Record<FrontendMode, string> = {
    netease: "搜索网易云歌曲、歌手、专辑或歌单…",
    qishui: "搜索汽水音乐歌曲、歌单…",
    bilibili: "搜索 B 站音乐、翻唱或现场…",
}

const MODE_TABS: Record<FrontendMode, Array<{ id: SearchTab; label: string }>> = {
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
}

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : "搜索暂时不可用"
}

function GlobalSearchPage() {
    const { mode } = useFrontendMode()
    const { playOrToggle, currentTrack, isPlaying } = usePlayer()
    const { openArtist, openAlbum, openPlaylist, openRadio } =
        useMusicNavigation()

    const [initialQuery] = useState(() => consumeGlobalSearchRequest())
    const [query, setQuery] = useState(initialQuery)
    const [submitted, setSubmitted] = useState(initialQuery)
    const [tab, setTab] = useState<SearchTab>("tracks")
    const [results, setResults] = useState<SearchResults>(EMPTY_RESULTS)
    const [loading, setLoading] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [revision, setRevision] = useState(0)
    const [history, setHistory] = useState<string[]>(() => getSearchHistory())
    const [detail, setDetail] = useState<{
        playlist: Playlist | null
        tracks: Track[]
    } | null>(null)

    useEffect(() => {
        setTab("tracks")
        setDetail(null)
    }, [mode])

    useEffect(() => {
        if (!submitted.trim()) {
            setResults(EMPTY_RESULTS)
            setError(null)
            setLoading(false)
            return
        }
        let active = true
        setLoading(true)
        setError(null)
        setDetail(null)

        const load = async () => {
            if (mode === "netease") {
                const bundle = await searchOnline(submitted)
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
                        subtitle: item.creatorName || (item.trackCount ? `${item.trackCount} 首` : "歌单"),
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
            if (mode === "qishui") {
                const data = await searchQishui(submitted)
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
            const tracks = await searchBilibiliMusic(submitted, 30)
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
    }, [submitted, mode, revision])

    const runSearch = useCallback((keyword: string) => {
        const next = keyword.trim()
        if (!next) return
        addSearchHistory(next)
        setHistory(getSearchHistory())
        setQuery(next)
        setSubmitted(next)
        setDetail(null)
    }, [])

    async function openQishuiPlaylist(id: string) {
        try {
            const next = await fetchQishuiPlaylist(id)
            setDetail(next)
        } catch (reason) {
            setError(describeError(reason))
        }
    }

    const tabs = MODE_TABS[mode]
    const activeTab = tabs.some((item) => item.id === tab) ? tab : tabs[0]!.id
    const cards = useMemo<SearchCard[]>(() => {
        if (activeTab === "artists") return results.artists
        if (activeTab === "albums") return results.albums
        if (activeTab === "playlists") return results.playlists
        if (activeTab === "radios") return results.radios
        return []
    }, [activeTab, results])

    function handleCardClick(card: SearchCard) {
        if (activeTab === "artists") {
            openArtist(card.id)
        } else if (activeTab === "albums") {
            openAlbum(card.id)
        } else if (activeTab === "radios") {
            openRadio(card.id)
        } else if (activeTab === "playlists") {
            if (mode === "qishui") void openQishuiPlaylist(card.id)
            else openPlaylist(card.id)
        }
    }

    const hasTabContent =
        activeTab === "tracks" ? results.tracks.length > 0 : cards.length > 0

    return (
        <div className="mx-auto w-full max-w-[1200px] space-y-6 pb-8">
            <header className="space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                    <span className="flex size-10 items-center justify-center rounded-2xl bg-[var(--surface-fill)] text-foreground">
                        <SearchIcon className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                        <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                            GLOBAL SEARCH
                        </p>
                        <h1 className="text-2xl font-semibold tracking-tight">搜索</h1>
                    </div>
                    <span className="ml-auto rounded-full border border-[var(--border)] bg-[var(--surface-fill)] px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                        当前平台 · {MODE_LABEL[mode]}
                    </span>
                </div>
                <GlobalSearchBar
                    value={query}
                    onChange={setQuery}
                    onSubmit={runSearch}
                    loading={loading}
                    placeholder={MODE_PLACEHOLDER[mode]}
                    autoFocus={!submitted}
                />
            </header>

            {!submitted ? (
                <section className="space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="flex items-center gap-2 text-sm font-semibold">
                            <HistoryIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                            最近搜索
                        </h2>
                        {history.length > 0 ? (
                            <button
                                type="button"
                                onClick={() => {
                                    clearSearchHistory()
                                    setHistory([])
                                }}
                                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                            >
                                <X className="size-3.5" aria-hidden="true" />
                                清空
                            </button>
                        ) : null}
                    </div>
                    {history.length === 0 ? (
                        <p className="rounded-2xl border border-dashed border-[var(--border)] px-4 py-10 text-center text-sm text-muted-foreground">
                            输入关键词，搜索{MODE_LABEL[mode]}的歌曲、歌手与歌单
                        </p>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {history.map((item) => (
                                <button
                                    key={item}
                                    type="button"
                                    onClick={() => runSearch(item)}
                                    className="rounded-full border border-[var(--border)] bg-[var(--surface-fill)] px-3 py-1.5 text-xs text-foreground transition-colors hover:bg-[var(--surface-fill-hover)]"
                                >
                                    {item}
                                </button>
                            ))}
                        </div>
                    )}
                </section>
            ) : detail ? (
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
                            className="size-16 rounded-2xl"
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
                    <div className="material-surface divide-y divide-[var(--border)] rounded-2xl p-2">
                        {detail.tracks.length === 0 ? (
                            <p className="py-10 text-center text-sm text-muted-foreground">
                                该歌单暂无可播放歌曲
                            </p>
                        ) : (
                            detail.tracks.map((track, index) => (
                                <SimpleTrackRow
                                    key={track.id}
                                    track={track}
                                    queue={detail.tracks}
                                    index={index}
                                    active={
                                        currentTrack?.id === track.id &&
                                        currentTrack?.source === "qishui"
                                    }
                                    playing={isPlaying}
                                    onPlay={playOrToggle}
                                />
                            ))
                        )}
                    </div>
                </section>
            ) : (
                <>
                    <div
                        role="tablist"
                        aria-label={`${MODE_LABEL[mode]}搜索结果分类`}
                        className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] pb-2"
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
                                        "rounded-xl px-3.5 py-1.5 text-xs font-medium transition-colors",
                                        active
                                            ? "bg-primary text-primary-foreground"
                                            : "text-muted-foreground hover:bg-[var(--surface-fill)] hover:text-foreground",
                                    )}
                                >
                                    {item.label}
                                </button>
                            )
                        })}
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
                            没有找到「{submitted}」相关的{MODE_LABEL[mode]}内容
                        </p>
                    ) : activeTab === "tracks" ? (
                        <div className="material-surface divide-y divide-[var(--border)] rounded-2xl p-2">
                            {results.tracks.map((track, index) => (
                                <SimpleTrackRow
                                    key={track.id}
                                    track={track}
                                    queue={results.tracks}
                                    index={index}
                                    active={currentTrack?.id === track.id}
                                    playing={isPlaying}
                                    onPlay={playOrToggle}
                                />
                            ))}
                        </div>
                    ) : (
                        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                            {cards.map((card) => (
                                <button
                                    key={card.id}
                                    type="button"
                                    onClick={() => handleCardClick(card)}
                                    className="group text-left"
                                >
                                    <Cover
                                        src={card.coverUrl}
                                        alt={card.title}
                                        size="lg"
                                        className="aspect-square w-full rounded-2xl transition-transform duration-300 group-hover:scale-[1.02]"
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
            )}
        </div>
    )
}

export { GlobalSearchPage }
