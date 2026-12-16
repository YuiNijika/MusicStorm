// 设备/访客 cookie 对齐 CloudMusicAPI processCookieObject
// 扫码风控关键：MUSIC_A 必须与签发它的 deviceId 全程一致

import CryptoJS from "crypto-js"

// CloudMusicAPI osMap.pc.appver — 与 eapi 登录链路一致
const PC_APPVER = "3.1.17.204416"
const DESKTOP_UA_APPVER = "3.1.29.205117"

const DEVICE_ID_KEY = "netease-device-id"
const NMTID_KEY = "netease-nmtid"
const WNMCID_KEY = "netease-wnmcid"
const NTES_NUID_KEY = "netease-ntes-nuid"
const MUSIC_A_KEY = "cookie-MUSIC_A"
const CSRF_KEY = "cookie-__csrf"

const ID_XOR_KEY = "3go8&$8*3*3h0k(2)2"

function readLocal(key: string): string | null {
    try {
        return window.localStorage.getItem(key)
    } catch {
        return null
    }
}

function writeLocal(key: string, value: string): void {
    try {
        window.localStorage.setItem(key, value)
    } catch {
        // 匿名态设备信息非关键路径，写入失败不影响流程
    }
}

function removeLocal(key: string): void {
    try {
        window.localStorage.removeItem(key)
    } catch {
        // 清除失败时下次写入会覆盖旧值，可忽略
    }
}

function randomHex(len: number, upper = false): string {
    const chars = upper ? "0123456789ABCDEF" : "0123456789abcdef"
    let out = ""
    for (let i = 0; i < len; i += 1) {
        out += chars[Math.floor(Math.random() * chars.length)]
    }
    return out
}

// 对齐 CloudMusicAPI generateDeviceId：52 位大写 hex
function generateDeviceId(): string {
    return randomHex(52, true)
}

function isCanonicalDeviceId(value: string | null | undefined): boolean {
    return Boolean(value && /^[0-9A-Fa-f]{52}$/.test(value))
}

function getOrCreate(key: string, factory: () => string): string {
    const existing = readLocal(key)
    if (existing) {
        return existing
    }
    const next = factory()
    writeLocal(key, next)
    return next
}

// 全局唯一 deviceId；旧版 20 位字母数字与 MUSIC_A 错位触发风控，强制迁移
function getOrCreateDeviceId(): string {
    const existing = readLocal(DEVICE_ID_KEY)
    if (isCanonicalDeviceId(existing)) {
        return existing as string
    }
    // 指纹形态变了：清游客 token，强制重新匿名注册
    if (existing) {
        removeLocal(MUSIC_A_KEY)
        removeLocal("netease-anon-device-id")
    }
    const next = generateDeviceId()
    writeLocal(DEVICE_ID_KEY, next)
    return next
}

function getOrCreateNmtid(): string {
    return getOrCreate(NMTID_KEY, () => randomHex(32))
}

function getOrCreateWnmcid(): string {
    return getOrCreate(WNMCID_KEY, () => {
        const chars = "abcdefghijklmnopqrstuvwxyz"
        let s = ""
        for (let i = 0; i < 6; i += 1) {
            s += chars[Math.floor(Math.random() * chars.length)]
        }
        return `${s}.${Date.now()}.01.0`
    })
}

function getOrCreateNtesNuid(): string {
    return getOrCreate(NTES_NUID_KEY, () => randomHex(32))
}

function cloudmusicDllEncodeId(deviceId: string): string {
    let xored = ""
    for (let i = 0; i < deviceId.length; i += 1) {
        const code =
            deviceId.charCodeAt(i) ^
            ID_XOR_KEY.charCodeAt(i % ID_XOR_KEY.length)
        xored += String.fromCharCode(code)
    }
    const digest = CryptoJS.MD5(CryptoJS.enc.Utf8.parse(xored))
    return CryptoJS.enc.Base64.stringify(digest)
}

function buildAnonymousUsername(deviceId: string): string {
    const encoded = `${deviceId} ${cloudmusicDllEncodeId(deviceId)}`
    return CryptoJS.enc.Base64.stringify(CryptoJS.enc.Utf8.parse(encoded))
}

function getStoredMusicA(): string | null {
    return readLocal(MUSIC_A_KEY)
}

function storeMusicA(token: string): void {
    if (!token) {
        return
    }
    writeLocal(MUSIC_A_KEY, token)
}

// 扫码登录（eapi）不下发 __csrf，创建歌单等 weapi 接口需要它；
// 在 weapi 响应 Set-Cookie 里捕获并持久化，key 与 auth-cookie getCookie 一致
function storeCsrf(token: string): void {
    if (!token) {
        return
    }
    writeLocal(CSRF_KEY, token)
}

function clearAnonymousSession(): void {
    removeLocal(MUSIC_A_KEY)
}

const IDENTITY_SCHEMA_KEY = "netease-identity-schema"
const LEGACY_DEVICE_ID_KEYS = [
    "netease-device-id",
    "netease-anon-device-id",
    "musicstorm-netease-device-id",
]
const IDENTITY_KEYS = [
    DEVICE_ID_KEY,
    NMTID_KEY,
    WNMCID_KEY,
    NTES_NUID_KEY,
    "netease-ntes-nnid",
    "netease-ntes-nuid",
    "netease-anon-device-id",
    "musicstorm-netease-device-id",
    "musicstorm-netease-active-uid",
]

/**
 * 轮换设备/游客身份：
 * - 旧 deviceId 被网易云风控标记后，二维码确认会从 802 掉到 800；
 * - 同时清掉绑定旧设备的游客/会话 cookie，避免旧 MUSIC_A/NMTID 继续串入请求；
 * - 同步清理 document.cookie，防止 getCookie 回退读到缓存里的旧凭证。
 */
function rotateDeviceIdentity(): string {
    if (typeof window === "undefined") {
        return ""
    }
    const cookieKeys: string[] = []
    try {
        for (let index = 0; index < window.localStorage.length; index += 1) {
            const key = window.localStorage.key(index)
            if (key?.startsWith("cookie-")) {
                cookieKeys.push(key)
            }
        }
    } catch {
        // localStorage 不可用时下面仍会清理已知键
    }
    for (const key of [...IDENTITY_KEYS, ...cookieKeys]) {
        removeLocal(key)
    }
    if (typeof document !== "undefined") {
        for (const storageKey of cookieKeys) {
            const name = storageKey.slice("cookie-".length)
            if (!name) {
                continue
            }
            try {
                document.cookie = `${name}=; Max-Age=0; path=/`
            } catch {
                // 清除失败不影响后续 localStorage 重建
            }
        }
    }
    const next = generateDeviceId()
    writeLocal(DEVICE_ID_KEY, next)
    try {
        window.localStorage.setItem(IDENTITY_SCHEMA_KEY, "2")
    } catch {
        // 记录迁移版本失败不阻塞登录
    }
    return next
}

/** 首次升级到新身份体系时执行一次指纹轮换，修复历史遗留的失效 deviceId */
function migrateDeviceIdentityForQr(): boolean {
    if (typeof window === "undefined") {
        return false
    }
    try {
        if (window.localStorage.getItem(IDENTITY_SCHEMA_KEY) === "2") {
            return false
        }
    } catch {
        return false
    }
    // 老版本遗留了 deviceId 才需要轮换；全新环境直接标记版本并生成新指纹
    const hadExistingIdentity = IDENTITY_KEYS.some((key) => Boolean(readLocal(key))) ||
        LEGACY_DEVICE_ID_KEYS.some((key) => Boolean(readLocal(key)))
    const next = generateDeviceId()
    writeLocal(DEVICE_ID_KEY, next)
    if (hadExistingIdentity) {
        // 复用轮换逻辑清掉旧凭证，但保留刚生成的新 deviceId
        const generated = next
        rotateDeviceIdentity()
        writeLocal(DEVICE_ID_KEY, generated)
    }
    try {
        window.localStorage.setItem(IDENTITY_SCHEMA_KEY, "2")
    } catch {
        // ignore
    }
    return hadExistingIdentity
}

// 对齐 processCookieObject；登录路径不加 NMTID
function ensureDeviceCookies(
    jar: Record<string, string>,
    options?: { isLoginPath?: boolean },
): Record<string, string> {
    const next = { ...jar }
    const nuid = getOrCreateNtesNuid()
    const deviceId = getOrCreateDeviceId()

    if (!next.__remember_me) {
        next.__remember_me = "true"
    }
    if (!next.ntes_kaola_ad) {
        next.ntes_kaola_ad = "1"
    }
    if (!next._ntes_nuid) {
        next._ntes_nuid = nuid
    }
    if (!next._ntes_nnid) {
        next._ntes_nnid = `${nuid},${Date.now()}`
    }
    if (!next.WNMCID) {
        next.WNMCID = getOrCreateWnmcid()
    }
    if (!next.WEVNSM) {
        next.WEVNSM = "1.0.0"
    }

    next.os = next.os || "pc"
    next.appver = next.appver || PC_APPVER
    next.osver =
        next.osver || "Microsoft-Windows-10-Professional-build-19045-64bit"
    next.resolution = next.resolution || "1920x1080"
    next.channel = next.channel || "netease"
    next.deviceId = isCanonicalDeviceId(next.deviceId)
        ? (next.deviceId as string)
        : deviceId

    if (!options?.isLoginPath && !next.NMTID) {
        next.NMTID = getOrCreateNmtid()
    }
    if (options?.isLoginPath) {
        // 只清 NMTID（与 tauri_old 一致）。
        // __csrf 不能清：实测清空后 163 直接回 code 10004 / hitType 800003
        // 的风控响应，比带着旧值更糟。
        delete next.NMTID
    }

    if (!next.MUSIC_U) {
        const musicA = next.MUSIC_A || getStoredMusicA()
        if (musicA) {
            next.MUSIC_A = musicA
        }
    }
    return next
}

function cookieToRecord(cookie: string | null | undefined): Record<string, string> {
    const out: Record<string, string> = {}
    if (!cookie) {
        return out
    }
    for (const part of cookie.split(";")) {
        const idx = part.indexOf("=")
        if (idx <= 0) {
            continue
        }
        const key = part.slice(0, idx).trim()
        const value = part.slice(idx + 1).trim()
        if (key) {
            out[key] = value
        }
    }
    return out
}

function cookieHeader(jar: Record<string, string>): string {
    return Object.entries(jar)
        .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
        .join("; ")
}

function eapiHeaderCookie(header: Record<string, string>): string {
    return Object.entries(header)
        .map(
            ([k, v]) =>
                `${encodeURIComponent(k)}=${encodeURIComponent(v ?? "")}`,
        )
        .join("; ")
}

export {
    IDENTITY_SCHEMA_KEY,
    buildAnonymousUsername,
    clearAnonymousSession,
    cookieHeader,
    cookieToRecord,
    DESKTOP_UA_APPVER,
    eapiHeaderCookie,
    ensureDeviceCookies,
    getOrCreateDeviceId,
    getStoredMusicA,
    migrateDeviceIdentityForQr,
    PC_APPVER,
    rotateDeviceIdentity,
    storeCsrf,
    storeMusicA,
}