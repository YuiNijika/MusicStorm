import type { Playlist, Track } from "@/lib/types"
import {
    builtinAudioUrl,
    builtinLyric,
    builtinPlaylistDetail,
    builtinRecommendPlaylists,
    builtinSearch,
    isBuiltinQishuiRuntime,
} from "@/lib/qishui/builtin"

const BASE_KEY = "musicstorm-qishui-base-url"
const QISHUI_COOKIE_STORAGE = ["musicstorm", "qishui", "cookie"].join("-")
const DEFAULT_BASE = "https://api.miomoe.cn/qishui"

export function getQishuiBaseUrl(): string {
    if (typeof window === "undefined") return DEFAULT_BASE
    try {
        const stored = window.localStorage.getItem(BASE_KEY)
        if (stored && stored.trim()) return stored.trim().replace(/\/+$/, "")
    } catch {
        // ignore storage errors
    }
    const envBase = import.meta.env.VITE_QISHUI_API_BASE as string | undefined
    return (envBase || DEFAULT_BASE).replace(/\/+$/, "")
}

export function setQishuiBaseUrl(value: string): void {
    if (typeof window === "undefined") return
    try {
        if (value.trim()) window.localStorage.setItem(BASE_KEY, value.trim())
        else window.localStorage.removeItem(BASE_KEY)
    } catch {
        // ignore
    }
}

function useBuiltinQishui(): boolean {
    if (!isBuiltinQishuiRuntime()) return false
    try {
        return window.localStorage.getItem(["musicstorm", "qishui", "mode"].join("-")) !== "external"
    } catch {
        return true
    }
}

export function getQishuiCookie(): string {
    if (typeof window === "undefined") return ""
    try {
        return window.localStorage.getItem(QISHUI_COOKIE_STORAGE) ?? ""
    } catch {
        return ""
    }
}

type Envelope = {
    success?: boolean
    code?: number
    message?: string
    msg?: string
    data?: unknown
}

function upgradeUrl(value: string): string {
    if (!value) return ""
    if (value.startsWith("http://")) return "https://" + value.slice(7)
    if (value.startsWith("//")) return `https:${value}`
    return value
}

async function qishuiRequest<T>(
    path: string,
    params: Record<string, string | number | boolean | undefined> = {},
): Promise<T> {
    const url = new URL(
        path.replace(/^\/+/, ""),
        `${getQishuiBaseUrl()}/`,
    )
    for (const [key, value] of Object.entries(params)) {
        if (value !== undefined && value !== "") url.searchParams.set(key, String(value))
    }
    const headers: Record<string, string> = { Accept: "application/json" }
    const cookie = getQishuiCookie()
    if (cookie) headers["X-Qishui-Cookie"] = cookie
    const response = await fetch(url, { headers })
    let body: Envelope
    try {
        body = (await response.json()) as Envelope
    } catch {
        throw new Error(`汽水音乐返回了无效响应（HTTP ${response.status}）`)
    }
    // api-next 包：{success, code:200, message, data}；直连 qishui-api：{code:0, message, data}
    const isApiNext = typeof body.success === "boolean"
    const ok = isApiNext
        ? body.success === true
        : body.code === 0 || body.code === 200
    if (!ok) {
        throw new Error(body.message || body.msg || "汽水音乐请求失败")
    }
    return (body.data ?? null) as T
}

type QishuiArtist = { id?: string; name?: string }
type QishuiAlbum = { id?: string; name?: string; cover_url?: string }
type QishuiTrackRaw = {
    id?: string | number
    name?: string
    title?: string
    duration?: number
    duration_ms?: number
    cover_url?: string
    album?: QishuiAlbum
    artists?: QishuiArtist[]
    artist?: string
    track?: QishuiTrackRaw
    raw?: QishuiTrackRaw
}
type QishuiPlaylistRaw = {
    id?: string | number
    title?: string
    name?: string
    description?: string
    intro?: string
    cover_url?: string
    count_tracks?: number
    track_count?: number
    playlist?: QishuiPlaylistRaw
}

function normalizeDuration(raw: QishuiTrackRaw): number {
    const value = Number(raw.duration_ms ?? raw.duration ?? 0)
    if (!Number.isFinite(value) || value <= 0) return 0
    return value < 10_000 ? Math.round(value * 1000) : Math.round(value)
}

function normalizeQishuiTrack(item: QishuiTrackRaw | null | undefined): Track | null {
    if (!item) return null
    const source = item.track ?? item.raw ?? item
    const id = String(source.id ?? item.id ?? "")
    if (!id) return null
    const title = source.name ?? source.title ?? item.name ?? ""
    const artists = (source.artists ?? []).filter((artist) => artist && artist.name)
    const artist = source.artist ?? artists.map((a) => a.name).filter(Boolean).join(" / ")
    const album = source.album ?? {}
    return {
        id,
        title: title || "未知歌曲",
        artist: artist || "未知艺人",
        album: album.name ?? "",
        coverUrl: upgradeUrl(source.cover_url ?? album.cover_url ?? item.cover_url ?? ""),
        durationMs: normalizeDuration(source),
        source: "qishui",
        artists: artists.map((entry) => ({
            id: String(entry.id ?? ""),
            name: entry.name ?? "",
        })),
    }
}

function normalizeQishuiPlaylist(item: QishuiPlaylistRaw | null | undefined): Playlist | null {
    if (!item) return null
    const source = item.playlist ?? item
    const id = String(source.id ?? "")
    if (!id) return null
    return {
        id,
        title: source.title ?? source.name ?? "汽水歌单",
        coverUrl: upgradeUrl(source.cover_url ?? ""),
        trackIds: [],
        source: "qishui",
        description: source.description ?? source.intro ?? "",
        trackCount: source.count_tracks ?? source.track_count,
    }
}

export type QishuiSearchResult = {
    tracks: Track[]
    playlists: Playlist[]
}

async function searchQishui(keyword: string): Promise<QishuiSearchResult> {
    const data = useBuiltinQishui()
        ? await builtinSearch(keyword)
        : await qishuiRequest<{
              tracks?: QishuiTrackRaw[]
              playlists?: QishuiPlaylistRaw[]
          }>("search", { keywords: keyword, keyword, q: keyword, count: 30 })
    return {
        tracks: (data?.tracks ?? []).map(normalizeQishuiTrack).filter((item): item is Track => item !== null),
        playlists: (data?.playlists ?? [])
            .map(normalizeQishuiPlaylist)
            .filter((item): item is Playlist => item !== null),
    }
}

async function fetchQishuiRecommendedPlaylists(count = 12): Promise<Playlist[]> {
    const data = useBuiltinQishui()
        ? await builtinRecommendPlaylists(count)
        : await qishuiRequest<{ playlists?: QishuiPlaylistRaw[] }>(
              "recommend/playlist",
              { count },
          )
    return (data?.playlists ?? [])
        .map(normalizeQishuiPlaylist)
        .filter((item): item is Playlist => item !== null)
}

export type QishuiPlaylistDetail = {
    playlist: Playlist | null
    tracks: Track[]
}

async function fetchQishuiPlaylist(id: string): Promise<QishuiPlaylistDetail> {
    const data = useBuiltinQishui()
        ? await builtinPlaylistDetail(id)
        : await qishuiRequest<{
              playlist?: QishuiPlaylistRaw
              media_resources?: Array<
                  QishuiTrackRaw & {
                      entity?: {
                          track_wrapper?: { track?: QishuiTrackRaw }
                          track?: QishuiTrackRaw
                      }
                  }
              >
              tracks?: QishuiTrackRaw[]
          }>("playlist/detail", { playlist_id: id, count: 50 })
    const raw = data as {
        playlist?: QishuiPlaylistRaw | null
        media_resources?: Array<
            QishuiTrackRaw & {
                entity?: {
                    track_wrapper?: { track?: QishuiTrackRaw }
                    track?: QishuiTrackRaw
                }
            }
        >
        tracks?: QishuiTrackRaw[]
    }
    const media = raw?.media_resources ?? []
    const tracks = media
        .map((item) => {
            const entity = item.entity
            const track = entity?.track_wrapper?.track ?? entity?.track ?? item.track ?? item
            return normalizeQishuiTrack(track)
        })
        .filter((item): item is Track => item !== null)
    const extra = (raw?.tracks ?? [])
        .map(normalizeQishuiTrack)
        .filter((item): item is Track => item !== null)
    const seen = new Set<string>()
    return {
        playlist: normalizeQishuiPlaylist(raw?.playlist),
        tracks: [...tracks, ...extra].filter((track) => {
            if (seen.has(track.id)) return false
            seen.add(track.id)
            return true
        }),
    }
}

async function fetchQishuiAudioUrl(trackId: string): Promise<string> {
    if (useBuiltinQishui()) {
        return upgradeUrl(await builtinAudioUrl(trackId))
    }
    const data = await qishuiRequest<{
        audio_url?: string
        url?: string
        main_url?: string
    }>("download/url", { track_id: trackId })
    const url = data?.audio_url ?? data?.url ?? data?.main_url ?? ""
    if (!url) throw new Error("汽水音乐暂未返回可用播放地址")
    return upgradeUrl(url)
}

async function fetchQishuiLyric(trackId: string): Promise<string> {
    try {
        if (useBuiltinQishui()) {
            return await builtinLyric(trackId)
        }
        const data = await qishuiRequest<{
            lrc?: string
            lyric?: string
            content?: string
        }>("lyric", { track_id: trackId })
        return data?.lrc ?? data?.lyric ?? data?.content ?? ""
    } catch {
        return ""
    }
}

export {
    fetchQishuiAudioUrl,
    fetchQishuiLyric,
    fetchQishuiPlaylist,
    fetchQishuiRecommendedPlaylists,
    normalizeQishuiPlaylist,
    normalizeQishuiTrack,
    searchQishui,
}
