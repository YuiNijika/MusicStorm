import { KSM, type KSMJsonValue } from "kasumi-bridge"

const LUNA_API = "https://beta-luna.douyin.com"
const PC_API = "https://api.qishui.com"
const UA_APP = "Luna/19.1.0 Android"
const UA_WEB =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36"
const UA_PC = "LunaPC/3.0.0(290101097)"
const DEVICE_KEY = "musicstorm-qishui-device-id"
const INSTALL_KEY = "musicstorm-qishui-install-id"

type QueryValue = string | number | boolean | undefined | null

function isTauriRuntime(): boolean {
    return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window
}

function randomDigits(length: number): string {
    let out = ""
    while (out.length < length) out += String(Math.floor(Math.random() * 10))
    return out
}

function storedDeviceId(key: string, length: number): string {
    if (typeof window === "undefined") return randomDigits(length)
    try {
        const existing = window.localStorage.getItem(key)
        if (existing && /^\d{8,}$/.test(existing)) return existing
        const created = randomDigits(length)
        window.localStorage.setItem(key, created)
        return created
    } catch {
        return randomDigits(length)
    }
}

function appendQuery(url: URL, query: Record<string, QueryValue> | undefined): URL {
    if (!query) return url
    for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === "") continue
        url.searchParams.set(key, String(value))
    }
    return url
}

async function nativeJsonRequest(
    url: string,
    options: {
        method?: "GET" | "POST"
        query?: Record<string, QueryValue>
        body?: Record<string, unknown>
        userAgent?: string
        referer?: string
        cookie?: string
    } = {},
): Promise<Record<string, unknown>> {
    if (!isTauriRuntime()) {
        throw new Error("汽水音乐内置接口仅在桌面应用中可用")
    }
    const target = appendQuery(new URL(url), options.query)
    const headers: Array<{ name: string; value: string }> = [
        { name: "Accept", value: "application/json, text/plain, */*" },
    ]
    if (options.body !== undefined) {
        headers.push({ name: "Content-Type", value: "application/json; charset=utf-8" })
    }
    if (options.cookie) {
        headers.push({ name: "Cookie", value: options.cookie })
    }
    // KSM.http.request 底层同时接受 userAgent / referer 字段，前端类型未显式暴露
    const response = await KSM.http.request({
        url: target.toString(),
        method: options.method ?? "GET",
        headers,
        body:
            options.body === undefined
                ? { kind: "empty" }
                : { kind: "json", value: options.body as KSMJsonValue },
        response: "json",
        timeoutMs: 15000,
        ...(options.userAgent ? { userAgent: options.userAgent } : {}),
        ...(options.referer ? { referer: options.referer } : {}),
    } as Parameters<typeof KSM.http.request>[0])
    if (response.status < 200 || response.status >= 300) {
        throw new Error(`汽水音乐请求失败 HTTP ${response.status}`)
    }
    const body = response.body
    if (body.kind === "json") {
        return (body.value ?? {}) as Record<string, unknown>
    }
    if (body.kind === "text") {
        return JSON.parse(body.text) as Record<string, unknown>
    }
    return {}
}

function asRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {}
}

function asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : []
}

type RawPlaylist = Record<string, unknown>
type RawTrack = Record<string, unknown>
type RawResource = Record<string, unknown>

function unwrapTrack(item: RawResource): RawTrack | null {
    const entity = asRecord(item.entity)
    const wrapper = asRecord(entity.track_wrapper)
    const nested = wrapper.track ?? entity.track ?? item.track
    if (nested && typeof nested === "object") return nested as RawTrack
    return item.id ? item : null
}

function resourcesToTracks(items: unknown[]): RawTrack[] {
    return items
        .map((item) => unwrapTrack(asRecord(item)))
        .filter((track): track is RawTrack => track !== null)
}

async function builtinRecommendPlaylists(count = 12): Promise<{ playlists: RawPlaylist[] }> {
    const body = await nativeJsonRequest(`${LUNA_API}/luna/discover/mix`, {
        method: "POST",
        body: { count },
        userAgent: UA_APP,
    })
    const playlists: RawPlaylist[] = []
    for (const block of asArray(body.inner_block)) {
        const resources = asArray(asRecord(block).resources)
        for (const resource of resources) {
            const entity = asRecord(asRecord(resource).entity)
            const playlist = entity.playlist
            if (playlist && typeof playlist === "object") {
                playlists.push(playlist as RawPlaylist)
            }
        }
    }
    return { playlists }
}

async function builtinPlaylistDetail(id: string): Promise<{
    playlist: RawPlaylist | null
    tracks: RawTrack[]
}> {
    const body = await nativeJsonRequest(`${LUNA_API}/luna/playlist/detail`, {
        method: "POST",
        body: { playlist_id: id, count: 50 },
        userAgent: UA_APP,
    })
    return {
        playlist: body.playlist && typeof body.playlist === "object" ? (body.playlist as RawPlaylist) : null,
        tracks: resourcesToTracks(asArray(body.media_resources)),
    }
}

async function builtinSearch(keyword: string): Promise<{
    tracks: RawTrack[]
    playlists: RawPlaylist[]
}> {
    const deviceId = storedDeviceId(DEVICE_KEY, 16)
    const installId = storedDeviceId(INSTALL_KEY, 16)
    const body = await nativeJsonRequest(`${PC_API}/luna/pc/search/mixed`, {
        method: "GET",
        userAgent: UA_PC,
        query: {
            aid: "386088",
            app_name: "luna_pc",
            region: "cn",
            geo_region: "cn",
            os_region: "cn",
            sim_region: "",
            device_id: deviceId,
            cdid: "",
            iid: installId,
            version_name: "3.0.0",
            version_code: "30000000",
            channel: "official",
            build_mode: "master",
            network_carrier: "",
            ac: "wifi",
            tz_name: "Asia/Shanghai",
            resolution: "",
            device_platform: "windows",
            device_type: "Windows",
            os_version: "Windows 11",
            fp: deviceId,
            q: keyword,
            cursor: 0,
            search_id: "",
            search_method: "input",
            debug_params: "",
            from_search_id: "",
            search_scene: "",
        },
    })
    const tracks: RawTrack[] = []
    const playlists: RawPlaylist[] = []
    for (const group of asArray(body.result_groups)) {
        for (const item of asArray(asRecord(group).data)) {
            const resource = asRecord(item)
            const entity = asRecord(resource.entity)
            const track = unwrapTrack(resource)
            if (track) {
                tracks.push(track)
                continue
            }
            if (entity.playlist && typeof entity.playlist === "object") {
                playlists.push(entity.playlist as RawPlaylist)
            }
        }
    }
    return { tracks, playlists }
}

async function builtinTrackPlayInfo(trackId: string): Promise<{
    audio_url: string
    lyric: string
}> {
    const body = await nativeJsonRequest(`${LUNA_API}/luna/h5/seo_track`, {
        method: "GET",
        query: { track_id: trackId, device_platform: "web" },
        userAgent: UA_WEB,
    })
    const lyricRecord = asRecord(body.lyric)
    const lyric = typeof lyricRecord.content === "string" ? lyricRecord.content : ""
    let videoModel = asRecord(body.video_model)
    const player = asRecord(body.track_player)
    if (typeof player.video_model === "string") {
        try {
            videoModel = asRecord(JSON.parse(player.video_model))
        } catch {
            videoModel = {}
        }
    }
    const videoList = asArray(videoModel.video_list)
    const first = asRecord(videoList[0])
    const url =
        (typeof first.main_url === "string" && first.main_url) ||
        (typeof first.backup_url === "string" && first.backup_url) ||
        ""
    return { audio_url: url, lyric }
}

async function builtinAudioUrl(trackId: string): Promise<string> {
    const info = await builtinTrackPlayInfo(trackId)
    if (!info.audio_url) throw new Error("汽水音乐暂未返回可用播放地址")
    return info.audio_url
}

async function builtinLyric(trackId: string): Promise<string> {
    try {
        return (await builtinTrackPlayInfo(trackId)).lyric
    } catch {
        return ""
    }
}

export {
    builtinAudioUrl,
    builtinLyric,
    builtinPlaylistDetail,
    builtinRecommendPlaylists,
    builtinSearch,
    isTauriRuntime as isBuiltinQishuiRuntime,
}
