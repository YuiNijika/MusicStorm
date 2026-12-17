import { invoke } from "@tauri-apps/api/core"
import type { Playlist, Track } from "@/lib/types"
import {
    builtinAudioUrl,
    builtinLyric,
    builtinPlaylistDetail,
    builtinRecommendPlaylists,
    builtinSearch,
    isBuiltinQishuiRuntime,
} from "@/lib/qishui/builtin"
import * as builtinAll from "@/lib/qishui/builtin"

const BASE_KEY = "musicstorm-qishui-base-url"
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
    return builtinAll.getStoredQishuiCookie()
}

export function setQishuiCookie(cookie: string): void {
    builtinAll.setStoredQishuiCookie(cookie)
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
type QishuiCoverValue =
    | string
    | {
          url?: string
          uri?: string
          urls?: string[]
          template_prefix?: string
          cover_url?: string
      }
type QishuiAlbum = { id?: string; name?: string; cover_url?: string | QishuiCoverValue; url_cover?: QishuiCoverValue }
type QishuiTrackRaw = {
    id?: string | number
    name?: string
    title?: string
    duration?: number
    duration_ms?: number
    cover_url?: string | QishuiCoverValue
    url_cover?: QishuiCoverValue
    cover?: QishuiCoverValue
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
    desc?: string
    intro?: string
    cover_url?: string | QishuiCoverValue
    url_cover?: QishuiCoverValue
    cover?: QishuiCoverValue
    count_tracks?: number
    track_count?: number
    playlist?: QishuiPlaylistRaw
    raw?: QishuiPlaylistRaw
}

function coverTemplateSuffix(templatePrefix: unknown): string {
    return typeof templatePrefix === "string" && templatePrefix.trim()
        ? `~${templatePrefix.trim()}-image.image`
        : ""
}

function ensureQishuiCoverSuffix(url: string): string {
    if (!url || url.includes("~tplv-")) return url
    if (url.startsWith("https://") && url.includes(".douyinpic.com/")) {
        return `${url}~tplv-b829550vbb-image.image`
    }
    return url
}

function pickQishuiCover(value: QishuiCoverValue | undefined | null): string {
    if (!value) return ""
    if (typeof value === "string") return ensureQishuiCoverSuffix(value)
    const suffix = coverTemplateSuffix(value.template_prefix)
    if (Array.isArray(value.urls) && value.urls.length > 0 && value.uri) {
        const base = `${value.urls[0] ?? ""}${value.uri}`
        return ensureQishuiCoverSuffix(base.includes("~tplv-") ? base : `${base}${suffix}`)
    }
    const direct =
        (typeof value.url === "string" && value.url) ||
        (typeof value.cover_url === "string" && value.cover_url) ||
        ""
    if (direct) return ensureQishuiCoverSuffix(direct.includes("~tplv-") ? direct : `${direct}${suffix}`)
    if (typeof value.uri === "string" && value.uri) {
        const base = `https://p3-luna.douyinpic.com/img/${value.uri}`
        return ensureQishuiCoverSuffix(base.includes("~tplv-") ? base : `${base}${suffix}`)
    }
    return ""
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
    const coverUrl =
        pickQishuiCover(source.cover_url) ||
        pickQishuiCover(album.cover_url) ||
        pickQishuiCover(album.url_cover) ||
        pickQishuiCover(source.url_cover) ||
        pickQishuiCover(source.cover) ||
        pickQishuiCover(item.cover_url) ||
        pickQishuiCover(item.url_cover) ||
        ""
    return {
        id,
        title: title || "未知歌曲",
        artist: artist || "未知艺人",
        album: album.name ?? "",
        coverUrl: upgradeUrl(coverUrl),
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
    const raw = source.raw ?? item.raw
    const id = String(source.id ?? "")
    if (!id) return null
    const coverUrl =
        pickQishuiCover(source.cover_url) ||
        pickQishuiCover(source.url_cover) ||
        pickQishuiCover(source.cover) ||
        pickQishuiCover(raw?.cover_url) ||
        pickQishuiCover(raw?.url_cover) ||
        ""
    return {
        id,
        title: source.title ?? source.name ?? "汽水歌单",
        coverUrl: upgradeUrl(coverUrl),
        trackIds: [],
        source: "qishui",
        description: source.description ?? source.desc ?? source.intro ?? raw?.desc ?? "",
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

async function fetchQishuiPlaybackSource(
    trackId: string,
): Promise<{ url: string; path?: string }> {
    const url = await fetchQishuiAudioUrl(trackId)
    if (typeof window !== "undefined" && "__TAURI_INTERNALS__" in window) {
        try {
            let extension = "m4a"
            try {
                const pathname = new URL(url).pathname.toLowerCase()
                const match = /\.(m4a|mp3|flac|aac)$/.exec(pathname)
                if (match?.[1]) extension = match[1]
            } catch {
                // 保持默认 m4a
            }
            const cached = await invoke<{ path?: string; reused?: boolean }>(
                "qishui_cache_audio",
                { url, trackId, extension },
            )
            if (cached?.path) return { url, path: cached.path }
        } catch (error) {
            console.warn("[汽水音乐] 音频缓存失败，回退直连地址", error)
        }
    }
    return { url }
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
    fetchQishuiPlaybackSource,
    fetchQishuiPlaylist,
    fetchQishuiRecommendedPlaylists,
    normalizeQishuiPlaylist,
    normalizeQishuiTrack,
    searchQishui,
}

type QishuiParams = Record<string, string | number | boolean | undefined>

function pickParams(input: Record<string, unknown>): QishuiParams {
    const output: QishuiParams = {}
    for (const [key, value] of Object.entries(input)) {
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
            output[key] = value
        }
    }
    return output
}

async function builtinOrExternal<T>(
    builtinCall: () => Promise<T>,
    externalPath: string,
    params: Record<string, string | number | boolean | undefined> = {},
): Promise<T> {
    if (useBuiltinQishui()) return builtinCall()
    return qishuiRequest<T>(externalPath, params)
}

const qishuiDiscover = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.discover(params) as Promise<unknown>, "discover", pickParams(params))

const qishuiDiscoverMix = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.discoverMix(params) as Promise<unknown>, "discover/mix", pickParams(params))

const qishuiPlaylistFeedMedia = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.playlistFeedMedia(params) as Promise<unknown>, "playlist/feed/media", pickParams(params))

const qishuiPlaylistRelatedMedia = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.playlistRelatedMedia(params) as Promise<unknown>, "playlist/related/media", pickParams(params))

const qishuiRadioList = () =>
    builtinOrExternal(() => builtinAll.radioList() as Promise<unknown>, "radio/list")

const qishuiRadioTracks = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.radioTracks(params) as Promise<unknown>, "radio/tracks", pickParams(params))

const qishuiFeedMode = () =>
    builtinOrExternal(() => builtinAll.feedMode() as Promise<unknown>, "feed/mode")

const qishuiFeedModeGuidance = () =>
    builtinOrExternal(() => builtinAll.feedModeGuidance() as Promise<unknown>, "feed/mode/guidance")

const qishuiDailyMix = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.dailyMix(params) as Promise<unknown>, "daily/mix", pickParams(params))

const qishuiFeedListenVideo = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.feedListenVideo(params) as Promise<unknown>, "feed/listen/video", pickParams(params))

const qishuiSearchTrack = (keyword: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.searchTrack(keyword, params) as Promise<unknown>, "search/track", { ...pickParams(params), keywords: keyword })

const qishuiSearchMixed = (keyword: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.searchMixed(keyword, params) as Promise<unknown>, "search", { ...pickParams(params), keywords: keyword })

const qishuiSearchPlaylists = (keyword: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.searchPlaylists(keyword, params) as Promise<unknown>, "search/playlist", { ...pickParams(params), keywords: keyword })

const qishuiTrackDetail = (trackId: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.trackDetail(trackId, params) as Promise<unknown>, "track/detail", { ...pickParams(params), track_id: trackId })

const qishuiVideoDetail = (videoId: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.videoDetail(videoId, params) as Promise<unknown>, "video/detail", { ...pickParams(params), video_id: videoId })

const qishuiMediaPlayer = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.mediaPlayer(params) as Promise<unknown>, "media/player", pickParams(params))

const qishuiComment = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.comment(params) as Promise<unknown>, "comment", pickParams(params))

const qishuiSongDetail = (trackId: string) =>
    builtinOrExternal(() => builtinAll.songDetail(trackId) as Promise<unknown>, "song/detail", { track_id: trackId })

const qishuiLyric = (trackId: string) =>
    builtinOrExternal(() => builtinAll.lyric(trackId) as Promise<unknown>, "lyric", { track_id: trackId })

const qishuiAudioInfo = (trackId: string) =>
    builtinOrExternal(() => builtinAll.audioInfo(trackId) as Promise<unknown>, "audio/info", { track_id: trackId })

const qishuiDownloadUrl = (trackId: string) =>
    builtinOrExternal(() => builtinAll.downloadUrl(trackId) as Promise<unknown>, "download/url", { track_id: trackId })

const qishuiH5SeoTrack = (trackId: string) =>
    builtinOrExternal(() => builtinAll.h5SeoTrack(trackId) as Promise<unknown>, "h5/seo/track", { track_id: trackId })

const qishuiShareResolve = (url: string) =>
    builtinAll.shareResolve(url)

type QishuiQrSession = {
    token: string
    qrcode: string
    qrcode_index_url: string
    copywriting: string
    copywritingTitle: string
    copywritingPageTitle: string
    scan_app: string
    expire_time: number
}

function cleanCopywritingTag(value: string): string {
    return value
        .replace(/\[color=[^\]]*\]/gi, "")
        .replace(/\[\/color\]/gi, "")
        .replace(/\[\/\]/g, "")
        .replace(/\[[^\]]+\]/g, "")
        .trim()
}

function normalizeQrcodePayload(data: Record<string, unknown>): QishuiQrSession {
    const token = String(data.token ?? "")
    let text = String(data.copywriting ?? "")
    let title = String(data.copywriting_title ?? data.title ?? "")
    let pageTitle = String(data.copywriting_page_title ?? data.page_title ?? "")
    if (text.trim().startsWith("{")) {
        try {
            const parsed = JSON.parse(text) as Record<string, unknown>
            title = String(parsed.title ?? title)
            pageTitle = String(parsed.page_title ?? pageTitle)
            text = cleanCopywritingTag(String(parsed.desc ?? ""))
        } catch {
            // keep raw text
        }
    } else {
        text = cleanCopywritingTag(text)
    }
    // 优先使用后端已拼好的有效扫码深链，兼容旧代理返回已下线的 sdk-next 地址
    const rawUrl = String(data.qrcode_index_url ?? "")
    const scanUrl = rawUrl.includes("/light/invoke/scan_login")
        ? rawUrl
        : token
          ? `https://bff-pc.qishui.com/light/invoke/scan_login?${new URLSearchParams({
                token,
                os: "Windows",
                computer_name: "Windows-PC",
            }).toString()}`
          : rawUrl
    return {
        token,
        qrcode: String(data.qrcode ?? ""),
        qrcode_index_url: scanUrl,
        copywriting: text || "请使用汽水音乐 App 扫码登录",
        copywritingTitle: title,
        copywritingPageTitle: pageTitle,
        scan_app: String(data.scan_app ?? ""),
        expire_time: Number(data.expire_time ?? 0) || 0,
    }
}

let inflightQrRequest: Promise<QishuiQrSession> | null = null

function qishuiAuthQrcode(): Promise<QishuiQrSession> {
    // React StrictMode 下弹窗 effect 会连续执行两次，复用同一个在途请求避免重复拉码触发风控
    if (inflightQrRequest) return inflightQrRequest
    const request = (async () => {
        if (useBuiltinQishui()) {
            return normalizeQrcodePayload((await builtinAll.authQrcode()) as Record<string, unknown>)
        }
        return normalizeQrcodePayload(
            await qishuiRequest<Record<string, unknown>>("auth/qrcode", {}),
        )
    })()
    inflightQrRequest = request
    void request.finally(() => {
        if (inflightQrRequest === request) inflightQrRequest = null
    }).catch(() => {})
    return request
}

function canonicalQrStatus(raw: unknown): string {
    const value = String(raw ?? "").trim().toLowerCase()
    if (value === "1" || value === "new" || value === "waiting") return "waiting"
    if (value === "2" || value === "scanned" || value === "scan") return "scanned"
    if (value === "3" || value === "confirmed" || value === "confirm") return "confirmed"
    if (value === "4" || value === "expired") return "expired"
    return "unknown"
}

async function qishuiAuthQrcodeStatus(token: string): Promise<{
    status: string
    error_code: number
    scan_app_id: number
    sessionid: string
}> {
    if (useBuiltinQishui()) {
        const data = (await builtinAll.authQrcodeStatus(token)) as Record<string, unknown>
        const auth = (data.auth ?? {}) as Record<string, unknown>
        const sessionid = String(auth.sessionid ?? "")
        if (sessionid && sessionid !== "__confirmed__" && !getQishuiCookie()) {
            setQishuiCookie(`sessionid=${sessionid}`)
        }
        return {
            status: canonicalQrStatus(data.status),
            error_code: Number(data.error_code ?? 0) || 0,
            scan_app_id: Number(data.scan_app_id ?? 0) || 0,
            sessionid,
        }
    }
    const data = await qishuiRequest<Record<string, unknown>>("auth/qrcode/status", { token })
    const auth = (data.auth ?? {}) as Record<string, unknown>
    const sessionid = String(auth.sessionid ?? "")
    if (sessionid && !getQishuiCookie()) setQishuiCookie(`sessionid=${sessionid}`)
    return {
        status: canonicalQrStatus(data.status),
        error_code: Number(data.error_code ?? 0) || 0,
        scan_app_id: Number(data.scan_app_id ?? 0) || 0,
        sessionid,
    }
}

async function qishuiAuthMe(): Promise<{
    id: string
    nickname: string
    douyin_id: string
    is_vip: boolean
    vip_stage: string
    avatar_url: string
}> {
    const data = (useBuiltinQishui()
        ? await builtinAll.authMe()
        : await qishuiRequest<Record<string, unknown>>("auth/me", {})) as Record<string, unknown>
    const profile = ((data.profile ?? data) as Record<string, unknown>) ?? {}
    return {
        id: String(profile.id ?? ""),
        nickname: String(profile.nickname ?? ""),
        douyin_id: String(profile.douyin_id ?? ""),
        is_vip: Boolean(profile.is_vip),
        vip_stage: String(profile.vip_stage ?? ""),
        avatar_url: String(profile.avatar_url ?? ""),
    }
}

async function qishuiMePlaylists(): Promise<{ playlists: Playlist[]; total_num: number }> {
    const data = (useBuiltinQishui()
        ? await builtinAll.mePlaylists()
        : await qishuiRequest<Record<string, unknown>>("me/playlists", {})) as Record<string, unknown>
    return {
        playlists: (Array.isArray(data.playlists) ? data.playlists : [])
            .map((item) => normalizeQishuiPlaylist(item as QishuiPlaylistRaw))
            .filter((item): item is Playlist => item !== null),
        total_num: Number(data.total_num ?? 0) || 0,
    }
}

async function qishuiMeCollectionMixed(): Promise<unknown> {
    if (useBuiltinQishui()) return builtinAll.meCollectionMixed()
    return qishuiRequest("me/collection/mixed", {})
}

async function qishuiDailyCheckin(): Promise<{
    ok: boolean
    state: "success" | "already" | "failed"
    message: string
}> {
    if (!useBuiltinQishui()) {
        throw new Error("汽水音乐自动签到需在桌面/移动应用内使用")
    }
    const result = (await builtinAll.dailyCheckin()) as {
        ok?: boolean
        state?: "success" | "already" | "failed"
        message?: string
    }
    return {
        ok: result?.ok !== false,
        state: result?.state ?? "success",
        message: result?.message ?? "签到成功",
    }
}

async function qishuiCheckinStatus(): Promise<Record<string, unknown>> {
    if (!useBuiltinQishui()) {
        throw new Error("汽水音乐签到状态需在桌面/移动应用内查询")
    }
    return (await builtinAll.checkinStatus()) as Record<string, unknown>
}

function qishuiLogout(): void {
    setQishuiCookie("")
}

async function qishuiCallEndpoint(key: string, args: Record<string, unknown> = {}): Promise<unknown> {
    if (!useBuiltinQishui()) {
        throw new Error("通用汽水接口调用仅支持应用内置接口")
    }
    return builtinAll.callQishuiEndpoint(key, args)
}

const qishuiEndpointNames: string[] = [...builtinAll.QISHUI_ENDPOINT_NAMES]

const qishuiAlbumDetail = (albumId: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.albumDetail(albumId, params) as Promise<unknown>, "album/detail", { album_id: albumId, ...pickParams(params) })

const qishuiArtistDetail = (artistId: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.artistDetail(artistId, params) as Promise<unknown>, "artist/detail", { artist_id: artistId, ...pickParams(params) })

const qishuiArtistAlbums = (artistId: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.artistAlbums(artistId, params) as Promise<unknown>, "artist/albums", { artist_id: artistId, ...pickParams(params) })

const qishuiArtistTracks = (artistId: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.artistTracks(artistId, params) as Promise<unknown>, "artist/tracks", { artist_id: artistId, ...pickParams(params) })

const qishuiSug = (keyword: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.sug(keyword, params) as Promise<unknown>, "sug", { q: keyword, ...pickParams(params) })

const qishuiH5TrackV2 = (trackId: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.h5TrackV2(trackId, params) as Promise<unknown>, "h5/track_v2", { track_id: trackId, device_platform: "web", ...pickParams(params) })

const qishuiCreatePlaylist = (params: Record<string, unknown>) =>
    builtinOrExternal(() => builtinAll.createPlaylist(params) as Promise<unknown>, "playlist/create", pickParams(params))

const qishuiUpdatePlaylistInfo = (params: Record<string, unknown>) =>
    builtinOrExternal(() => builtinAll.updatePlaylistInfo(params) as Promise<unknown>, "playlist/update", pickParams(params))

const qishuiDeletePlaylists = (playlistIds: Array<string | number>) =>
    builtinOrExternal(() => builtinAll.deletePlaylists(playlistIds) as Promise<unknown>, "playlist/delete", { playlist_ids: playlistIds.join(",") })

const qishuiAppendPlaylistMedia = (playlistId: string, media: unknown[]) =>
    builtinOrExternal(() => builtinAll.appendPlaylistMedia(playlistId, media) as Promise<unknown>, "playlist/media/append", { playlist_id: playlistId })

const qishuiDeletePlaylistMedia = (playlistId: string, media: unknown[]) =>
    builtinOrExternal(() => builtinAll.deletePlaylistMedia(playlistId, media) as Promise<unknown>, "playlist/media/delete", { playlist_id: playlistId })

const qishuiDeletePlaylistTracks = (playlistId: string, trackIds: string[]) =>
    builtinOrExternal(() => builtinAll.deletePlaylistTracks(playlistId, trackIds) as Promise<unknown>, "playlist/track/delete", { playlist_id: playlistId, delete_track_ids: trackIds.join(",") })

const qishuiCollectTracks = (trackIds: string[]) =>
    builtinOrExternal(() => builtinAll.collectTracks(trackIds) as Promise<unknown>, "collection/track", { track_ids: trackIds.join(",") })
const qishuiCollectAlbums = (albumIds: string[]) =>
    builtinOrExternal(() => builtinAll.collectAlbums(albumIds) as Promise<unknown>, "collection/album", { album_ids: albumIds.join(",") })
const qishuiCollectArtists = (artistIds: string[]) =>
    builtinOrExternal(() => builtinAll.collectArtists(artistIds) as Promise<unknown>, "collection/artist", { artist_ids: artistIds.join(",") })
const qishuiCollectPlaylists = (playlistIds: string[]) =>
    builtinOrExternal(() => builtinAll.collectPlaylists(playlistIds) as Promise<unknown>, "collection/playlist", { playlist_ids: playlistIds.join(",") })

const qishuiMyListenStats = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.myListenStats(params) as Promise<unknown>, "me/listen/stats", pickParams(params))
const qishuiUpdateMyInfo = (params: Record<string, unknown>) =>
    builtinOrExternal(() => builtinAll.updateMyInfo(params) as Promise<unknown>, "me/update", pickParams(params))
const qishuiMyPrivacySetting = () =>
    builtinOrExternal(() => builtinAll.myPrivacySetting() as Promise<unknown>, "me/privacy/setting")
const qishuiRecentPlayedTracks = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.recentPlayedTracks(params) as Promise<unknown>, "me/recently-played", pickParams(params))

const qishuiDiscoverView = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.discoverView(params) as Promise<unknown>, "discover/view", pickParams(params))
const qishuiFeedPlaylistSquare = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.feedPlaylistSquare(params) as Promise<unknown>, "feed/playlist/square", pickParams(params))

const qishuiCreateComment = (params: Record<string, unknown>) =>
    builtinOrExternal(() => builtinAll.createComment(params) as Promise<unknown>, "comment/create", pickParams(params))
const qishuiDeleteComment = (params: Record<string, unknown>) =>
    builtinOrExternal(() => builtinAll.deleteComment(params) as Promise<unknown>, "comment/delete", pickParams(params))
const qishuiCommentAction = (params: Record<string, unknown>) =>
    builtinOrExternal(() => builtinAll.commentAction(params) as Promise<unknown>, "comment/action", pickParams(params))
const qishuiListReplies = (commentId: string, params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.listReplies(commentId, params) as Promise<unknown>, "comment/replies", { comment_id: commentId, ...pickParams(params) })
const qishuiGetComment = (params: Record<string, unknown> = {}) =>
    builtinOrExternal(() => builtinAll.getComment(params) as Promise<unknown>, "comment/detail", pickParams(params))

async function qishuiRunSelfCheck(): Promise<Record<string, unknown>> {
    const defs = builtinAll.QISHUI_ENDPOINT_DATA
    const names = Object.keys(defs)
    const allowedMethods = new Set(["GET", "POST", "DELETE"])
    const invalidPaths: string[] = []
    const invalidMethods: string[] = []
    let paramPaths = 0
    let official = 0
    for (const [name, def] of Object.entries(defs)) {
        if (def.o === 1) official += 1
        for (const [method, path] of def.paths) {
            if (!allowedMethods.has(method.toUpperCase())) invalidMethods.push(`${name}:${method}`)
            if (!path.startsWith("/")) invalidPaths.push(`${name}:${path}`)
            if (path.includes("${")) paramPaths += 1
        }
    }
    const report: Record<string, unknown> = {
        endpointCount: names.length,
        officialCount: official,
        invalidPaths,
        invalidMethods,
        parameterizedPaths: paramPaths,
        cookiePresent: Boolean(getQishuiCookie()),
        checks: [],
    }
    const checks: Array<Record<string, unknown>> = []
    if (useBuiltinQishui()) {
        try {
            const mix = (await builtinAll.discoverMix({ count: 1 })) as Record<string, unknown>
            checks.push({ name: "DiscoverMix", ok: Object.keys(mix).length > 0, blocks: Array.isArray(mix.inner_block) ? mix.inner_block.length : 0 })
            let sampleTrackId = ""
            const walk = (value: unknown) => {
                if (sampleTrackId || !value) return
                if (Array.isArray(value)) { value.forEach(walk); return }
                if (typeof value !== "object") return
                const record = value as Record<string, unknown>
                if (record.entity && typeof record.entity === "object") {
                    const track = (record.entity as Record<string, unknown>).track_wrapper as Record<string, unknown> | undefined
                    const inner = (record.entity as Record<string, unknown>).track as Record<string, unknown> | undefined
                    const id = (track?.track as Record<string, unknown> | undefined)?.id ?? inner?.id
                    if (typeof id === "string" && id) { sampleTrackId = id; return }
                }
                Object.values(record).forEach(walk)
            }
            walk(mix)
            if (sampleTrackId) {
                try {
                    const detail = await builtinAll.h5TrackV2(sampleTrackId)
                    const track = (detail.track ?? {}) as Record<string, unknown>
                    checks.push({ name: "GetH5TrackV2", ok: Boolean(track.name), trackId: sampleTrackId, trackName: String(track.name ?? "") })
                } catch (error) {
                    checks.push({ name: "GetH5TrackV2", ok: false, error: error instanceof Error ? error.message : String(error) })
                }
            }
            if (getQishuiCookie()) {
                try {
                    const me = await qishuiAuthMe()
                    checks.push({ name: "GetMyInfo", ok: Boolean(me.nickname || me.id), nickname: me.nickname })
                } catch (error) {
                    checks.push({ name: "GetMyInfo", ok: false, error: error instanceof Error ? error.message : String(error) })
                }
            }
        } catch (error) {
            checks.push({ name: "DiscoverMix", ok: false, error: error instanceof Error ? error.message : String(error) })
        }
    } else {
        checks.push({ name: "mode", ok: false, note: "网页版使用外部代理，通用接口自检需在桌面/移动应用内执行" })
    }
    report.checks = checks
    console.info("[汽水自检]", report)
    return report
}

if (typeof window !== "undefined") {
    ;(window as unknown as Record<string, unknown>).__qishui = {
        callEndpoint: qishuiCallEndpoint,
        selfCheck: qishuiRunSelfCheck,
        endpoints: qishuiEndpointNames,
    }
}

export {
    qishuiAudioInfo,
    qishuiAuthMe,
    qishuiAuthQrcode,
    qishuiAuthQrcodeStatus,
    qishuiComment,
    qishuiDailyMix,
    qishuiDiscover,
    qishuiDiscoverMix,
    qishuiDownloadUrl,
    qishuiFeedListenVideo,
    qishuiFeedMode,
    qishuiFeedModeGuidance,
    qishuiH5SeoTrack,
    qishuiLogout,
    qishuiLyric,
    qishuiMediaPlayer,
    qishuiMeCollectionMixed,
    qishuiMePlaylists,
    qishuiPlaylistFeedMedia,
    qishuiPlaylistRelatedMedia,
    qishuiRadioList,
    qishuiRadioTracks,
    qishuiSearchMixed,
    qishuiSearchPlaylists,
    qishuiSearchTrack,
    qishuiShareResolve,
    qishuiSongDetail,
    qishuiTrackDetail,
    qishuiVideoDetail,
    qishuiAlbumDetail,
    qishuiAppendPlaylistMedia,
    qishuiArtistAlbums,
    qishuiArtistDetail,
    qishuiArtistTracks,
    qishuiCallEndpoint,
    qishuiCheckinStatus,
    qishuiDailyCheckin,
    qishuiCollectAlbums,
    qishuiCollectArtists,
    qishuiCollectPlaylists,
    qishuiCollectTracks,
    qishuiCommentAction,
    qishuiCreateComment,
    qishuiCreatePlaylist,
    qishuiDeleteComment,
    qishuiDeletePlaylistMedia,
    qishuiDeletePlaylistTracks,
    qishuiDeletePlaylists,
    qishuiDiscoverView,
    qishuiEndpointNames,
    qishuiFeedPlaylistSquare,
    qishuiGetComment,
    qishuiH5TrackV2,
    qishuiListReplies,
    qishuiMyListenStats,
    qishuiMyPrivacySetting,
    qishuiRecentPlayedTracks,
    qishuiRunSelfCheck,
    qishuiSug,
    qishuiUpdateMyInfo,
    qishuiUpdatePlaylistInfo,
}
