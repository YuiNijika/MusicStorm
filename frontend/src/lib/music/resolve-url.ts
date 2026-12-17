import { convertFileSrc, invoke } from "@tauri-apps/api/core"

import { resolveBilibiliAudio } from "@/lib/bilibili/playback"
import {
    findFallbackSource,
    forgetFallbackSource,
    isCopyrightUnavailable,
} from "@/lib/music/fallback-source"
import { isAndroid } from "@/lib/platform"
import { getNeteaseQualityBr } from "@/lib/netease/quality"
import {
    describeSongUrlFailure,
    hasUsableTrial,
    isSongUrlPlayable,
    pickRicherSongUrlEntry,
    type SongUrlItem,
} from "@/lib/netease/song-privilege"
import { fetchSongUrl } from "@/lib/netease/track"
import type { Track } from "@/lib/types"
import { isWebMode } from "@/lib/web-mode"
import { fetchQishuiPlaybackSource } from "@/lib/qishui/client"

export type ResolvePlayableResult =
    | {
          ok: true
          url: string
          filePath?: string
          track: Track
          trial?: boolean
          fallbackSource?: "bilibili"
      }
    | { ok: false; reason: string; entry?: SongUrlItem }

/**
 * 网易云仍可能下发 HTTP CDN 地址。macOS WKWebView 会按 App Transport
 * Security 拒绝这类混合内容，而同一地址的 HTTPS 端点可直接使用。
 * 桌面版仅升级网易云域 126.net / 163.com，避免改写不确定支持 TLS 的第三方地址；
 * 网页版本身是 HTTPS 页面，任何 http 资源都会被浏览器拦截，一律升级尝试。
 */
function normalizeNeteaseMediaUrl(url: string): string {
    try {
        const parsed = new URL(url)
        if (parsed.protocol !== "http:") {
            return url
        }
        const isNeteaseDomain =
            parsed.hostname === "126.net" ||
            parsed.hostname.endsWith(".126.net") ||
            parsed.hostname === "163.com" ||
            parsed.hostname.endsWith(".163.com")
        if (isNeteaseDomain || isWebMode()) {
            parsed.protocol = "https:"
            return parsed.toString()
        }
    } catch {
        // 保留原值，由音频引擎报告格式错误。
    }
    return url
}

// 本地直接 convertFileSrc；网易云始终重新取链，无 url / 无版权 / VIP 未购 → ok:false
async function resolvePlayableUrl(track: Track): Promise<ResolvePlayableResult> {
    if (track.filePath && track.source === "local") {
        // 网页版导入的本地歌 filePath 即 blob URL，可直接播放，无需 Tauri 转换
        if (isWebMode()) {
            return {
                ok: true,
                url: track.filePath,
                filePath: track.filePath,
                track,
            }
        }
        // Android 原生 MediaPlayer 直接吃原始绝对路径；asset:// 协议它不识别
        if (isAndroid()) {
            return {
                ok: true,
                url: track.filePath,
                filePath: track.filePath,
                track,
            }
        }
        let playablePath = track.filePath
        try {
            // Kasumi 的本地文件协议只允许 app://data/cache/tmp；
            // 真实磁盘文件先由原生插件硬链接/复制到 app://cache/local-media
            const prepared = await invoke<string | null>("prepare_local_media", {
                path: track.filePath,
            })
            if (prepared) {
                playablePath = prepared
            }
        } catch {
            // 非 Kasumi 宿主或旧版插件：沿用原路径转换
        }
        try {
            return {
                ok: true,
                url: convertFileSrc(playablePath),
                filePath: track.filePath,
                track,
            }
        } catch {
            return { ok: false, reason: "本地文件无法打开" }
        }
    }

    if (track.source === "netease") {
        if (!/^\d+$/.test(track.id)) {
            return { ok: false, reason: "无效的歌曲 id" }
        }

        const preferredBr = getNeteaseQualityBr()
        const tryOrder = [preferredBr, 320_000, 192_000, 128_000].filter(
            (br, index, list) => list.indexOf(br) === index,
        )

        let bestEntry: SongUrlItem | undefined

        for (const br of tryOrder) {
            try {
                const result = await fetchSongUrl(track.id, br)
                const entry = result.data?.[0]
                bestEntry = pickRicherSongUrlEntry(bestEntry, entry)
                if (isSongUrlPlayable(entry) && entry?.url) {
                    // 检测是否为试听：fee=1(VIP) 或有可用试听权限
                    const isTrial = hasUsableTrial(entry)
                    return {
                        ok: true,
                        url: normalizeNeteaseMediaUrl(entry.url),
                        track,
                        trial: isTrial,
                    }
                }
            } catch {
                // 尝试下一档
            }
        }

        const reason = describeSongUrlFailure(bestEntry)
        if (!isWebMode() && isCopyrightUnavailable(bestEntry, reason)) {
            const fallback = await findFallbackSource(track)
            if (fallback) {
                try {
                    const audio = await resolveBilibiliAudio(fallback)
                    const fallbackUrl = audio.path
                        ? convertFileSrc(audio.path)
                        : (audio.url ?? "")
                    if (!fallbackUrl) {
                        throw new Error("备用音源没有可用地址")
                    }
                    return {
                        ok: true,
                        url: fallbackUrl,
                        filePath: audio.path,
                        track: {
                            ...track,
                            bvid: audio.track.bvid,
                            aid: audio.track.aid,
                            cid: audio.track.cid,
                            audioId: audio.track.audioId,
                            bitrateKbps:
                                audio.track.bitrateKbps ??
                                track.bitrateKbps,
                            filePath: audio.path,
                            webUrl: audio.track.webUrl,
                        },
                        fallbackSource: "bilibili",
                    }
                } catch {
                    forgetFallbackSource(track)
                    // Keep the original failure when the fallback is unavailable
                }
            }
        }

        return {
            ok: false,
            reason,
            entry: bestEntry,
        }
    }

    if (track.source === "qishui") {
        try {
            const source = await fetchQishuiPlaybackSource(track.id)
            if (source.path) {
                return {
                    ok: true,
                    url: convertFileSrc(source.path),
                    filePath: source.path,
                    track,
                }
            }
            return { ok: true, url: source.url, track }
        } catch (error) {
            return {
                ok: false,
                reason:
                    error instanceof Error
                        ? error.message
                        : "汽水音乐音频暂时不可用",
            }
        }
    }

    if (track.source === "bilibili") {
        try {
            const resolved = await resolveBilibiliAudio(track)
            const resolvedUrl = resolved.path
                ? convertFileSrc(resolved.path)
                : (resolved.url ?? "")
            if (!resolvedUrl) {
                return { ok: false, reason: "哔哩哔哩音频地址为空" }
            }
            return {
                ok: true,
                url: resolvedUrl,
                filePath: resolved.path,
                track: resolved.track,
            }
        } catch (error) {
            return {
                ok: false,
                reason:
                    error instanceof Error
                        ? error.message
                        : "哔哩哔哩音频暂时不可用",
            }
        }
    }

    if (track.url) {
        return { ok: true, url: normalizeNeteaseMediaUrl(track.url), track }
    }

    if (track.filePath) {
        if (isWebMode()) {
            return {
                ok: true,
                url: track.filePath,
                filePath: track.filePath,
                track,
            }
        }
        try {
            return {
                ok: true,
                url: convertFileSrc(track.filePath),
                filePath: track.filePath,
                track,
            }
        } catch {
            return { ok: false, reason: "本地文件无法打开" }
        }
    }

    return { ok: false, reason: "没有可用的播放地址" }
}

export { resolvePlayableUrl }
