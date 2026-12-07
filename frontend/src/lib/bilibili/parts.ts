// 多 P 视频的播放进度：当前在播第几段，以及「下一段」的申请。
// 放在模块级而不是 Track 上，避免把播放状态写进曲目对象（同一首歌可能被多处引用）。

import type { Track, TrackPart } from "@/lib/types"

const partsByTrack = new Map<string, TrackPart[]>()
const indexByTrack = new Map<string, number>()
let pending: { trackId: string; index: number } | null = null

function rememberBilibiliParts(trackId: string, parts: TrackPart[]): void {
    if (parts.length > 0) {
        partsByTrack.set(trackId, parts)
    }
}

function getBilibiliParts(track: Track): TrackPart[] {
    if (track.parts && track.parts.length > 0) {
        return track.parts
    }
    return partsByTrack.get(track.id) ?? []
}

function setActiveBilibiliPart(trackId: string, index: number): void {
    indexByTrack.set(trackId, index)
}

function getActiveBilibiliPart(trackId: string): number {
    return indexByTrack.get(trackId) ?? 0
}

/** 申请播放同一视频的下一段：由解析流程读取一次后失效 */
function requestBilibiliPart(trackId: string, index: number): void {
    pending = { trackId, index }
}

/** 解析时取本次应播的段号；普通起播一律从第 0 段开始 */
function takeBilibiliPart(trackId: string): number {
    if (pending && pending.trackId === trackId) {
        const index = pending.index
        pending = null
        return index
    }
    return 0
}

/** 当前视频是否还有下一段；有则返回目标段号 */
function nextBilibiliPart(track: Track): number | null {
    const parts = getBilibiliParts(track)
    if (parts.length <= 1) {
        return null
    }
    const next = getActiveBilibiliPart(track.id) + 1
    return next < parts.length ? next : null
}

function clearBilibiliParts(trackId: string): void {
    partsByTrack.delete(trackId)
    indexByTrack.delete(trackId)
}

export {
    clearBilibiliParts,
    getActiveBilibiliPart,
    getBilibiliParts,
    nextBilibiliPart,
    rememberBilibiliParts,
    requestBilibiliPart,
    setActiveBilibiliPart,
    takeBilibiliPart,
}
