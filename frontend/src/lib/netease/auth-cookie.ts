import { loginLog } from "./login-log.ts"

// Cookie 存取对齐 YesPlayMusic/src/utils/auth.js；CloudMusicAPI 跨域时通过 query.cookie 透传 MUSIC_U

type NeteaseCredentials = {
    musicU: string
    csrf: string | null
}

// 最近一次「换了新的 MUSIC_U」的时间。
// 登录瞬间并发中的游客请求回包 301 会把刚写入的凭证立刻清掉，
// 表现为「登录成功但仍是未登录」；失效判定据此加一段静默期。
let lastMusicUWriteAt = 0

function getLastMusicUWriteAt(): number {
    return lastMusicUWriteAt
}

// 只有值变化才算一次新登录：资料接口每次都会回传同一枚 MUSIC_U，
// 若每次都刷新时间戳，失效判定会被永久压住
function markMusicUWrite(value: string): void {
    if (window.localStorage.getItem("cookie-MUSIC_U") !== value) {
        lastMusicUWriteAt = Date.now()
    }
}

// 兼容两种上游格式：
// - CloudMusicAPI / 外部源：`a=1;;b=2`，双分号分隔整条 Set-Cookie
// - 仅 `;` 分隔的 `name=value` 列表
function setCookiesFromApi(cookieString: string): void {
    const raw = cookieString.trim()
    if (!raw) {
        return
    }

    const names: string[] = []
    const segments = raw.includes(";;")
        ? raw.split(";;")
        : raw.split(/;(?=\s*[\w-]+=)/)

    for (const segment of segments) {
        const pair = segment.split(";")[0]?.trim()
        if (!pair) {
            continue
        }
        const eq = pair.indexOf("=")
        if (eq <= 0) {
            continue
        }
        const key = pair.slice(0, eq).trim()
        const value = pair.slice(eq + 1).trim()
        if (!key) {
            continue
        }
        try {
            document.cookie = `${key}=${value}`
        } catch {
            // 非同源 document.cookie 可能写不进去，仍落 localStorage
        }
        if (key === "MUSIC_U") {
            markMusicUWrite(value)
        }
        window.localStorage.setItem(`cookie-${key}`, value)
        names.push(key)
    }
    loginLog("cookie 落库", { names })
}

function getCookie(key: string): string | null {
    const fromStorage = window.localStorage.getItem(`cookie-${key}`)
    if (fromStorage) {
        return fromStorage
    }

    if (typeof document === "undefined") {
        return null
    }
    const match = document.cookie
        .split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${key}=`))
    return match ? match.slice(key.length + 1) : null
}

function removeCookie(key: string): void {
    window.localStorage.removeItem(`cookie-${key}`)
    try {
        document.cookie = `${key}=; Max-Age=0; path=/`
    } catch {
        // localStorage 已兜底，cookie 删除失败可忽略
    }
}

function isNeteaseLoggedIn(): boolean {
    return Boolean(getCookie("MUSIC_U"))
}

function clearNeteaseSession(): void {
    removeCookie("MUSIC_U")
    removeCookie("__csrf")
}

function snapshotNeteaseCredentials(): NeteaseCredentials | null {
    const musicU = getCookie("MUSIC_U")
    if (!musicU) {
        return null
    }
    return {
        musicU,
        csrf: getCookie("__csrf"),
    }
}

// 手动粘贴的 Cookie 可能是整串、多行键值或只有 MUSIC_U 的值，
// 统一解析出登录需要的两项，拿不到 MUSIC_U 就判为无效
function parseNeteaseCookieInput(input: string): NeteaseCredentials | null {
    const raw = input.trim()
    if (!raw) {
        return null
    }
    // 没有等号说明贴的是值本身，从开发者工具整行复制时会带出 MUSIC_U 名称
    if (!raw.includes("=")) {
        const tokens = raw.split(/\s+/).filter(Boolean)
        const value =
            tokens.length > 1 && tokens[0] === "MUSIC_U" ? tokens[1] : raw
        return { musicU: value, csrf: null }
    }
    let musicU: string | null = null
    let csrf: string | null = null
    for (const segment of raw.split(/[;\n]+/)) {
        const pair = segment.trim()
        const eq = pair.indexOf("=")
        if (eq <= 0) {
            continue
        }
        const key = pair.slice(0, eq).trim()
        const value = pair.slice(eq + 1).trim()
        if (!value) {
            continue
        }
        if (key === "MUSIC_U") {
            musicU = value
        } else if (key === "__csrf") {
            csrf = value
        }
    }
    if (!musicU) {
        return null
    }
    return { musicU, csrf }
}

function applyNeteaseCredentials(credentials: NeteaseCredentials): void {
    try {
        document.cookie = `MUSIC_U=${credentials.musicU}`
    } catch {
        // localStorage 已兜底，cookie 写入失败可忽略
    }
    markMusicUWrite(credentials.musicU)
    window.localStorage.setItem("cookie-MUSIC_U", credentials.musicU)

    if (credentials.csrf) {
        try {
            document.cookie = `__csrf=${credentials.csrf}`
        } catch {
            // localStorage 已兜底，cookie 写入失败可忽略
        }
        window.localStorage.setItem("cookie-__csrf", credentials.csrf)
    } else {
        removeCookie("__csrf")
    }
}

// 对齐 CloudMusicAPI generateDeviceId：52 位大写 hex，UUID 会被网易云判设备异常
function generateDeviceId(): string {
    const chars = "0123456789ABCDEF"
    let out = ""
    for (let i = 0; i < 52; i += 1) {
        out += chars[Math.floor(Math.random() * chars.length)]
    }
    return out
}

function isCanonicalDeviceId(value: string | null): boolean {
    return Boolean(value && /^[0-9A-Fa-f]{52}$/.test(value))
}

function getNeteaseDeviceId(): string {
    // 必须与 native 游客注册（device-cookie getOrCreateDeviceId）共用同一枚 deviceId：
    // 扫码登录请求带游客 MUSIC_A，而 MUSIC_A 绑定了游客注册时的 deviceId，
    // 若登录请求的 deviceId 与它不一致，网易云按「设备不匹配」风控，签发出的
    // MUSIC_U 在隐私类接口（收藏歌手/MV/云盘）被判 301
    const KEY = "netease-device-id"
    const LEGACY = "musicstorm-netease-device-id"
    try {
        const cached = window.localStorage.getItem(KEY)
        if (isCanonicalDeviceId(cached)) {
            return cached as string
        }
        // 旧 key 迁移：登录态曾绑定的 deviceId 迁到统一 key，避免登录态凭空失效
        const legacy = window.localStorage.getItem(LEGACY)
        if (isCanonicalDeviceId(legacy)) {
            window.localStorage.setItem(KEY, legacy as string)
            window.localStorage.removeItem(LEGACY)
            return legacy as string
        }
        const id = generateDeviceId()
        window.localStorage.setItem(KEY, id)
        return id
    } catch {
        // 存储不可用每次新值，扫码登录可能不绑定
        return generateDeviceId()
    }
}

function getNeteaseCookieParam(): string {
    // deviceId 恒带：扫码登录前就要与后端对齐设备标识，登录态才绑定
    const parts = [`deviceId=${getNeteaseDeviceId()}`]
    const musicU = getCookie("MUSIC_U")
    if (musicU) {
        const csrf = getCookie("__csrf")
        parts.push(`MUSIC_U=${musicU}`)
        if (csrf) {
            parts.push(`__csrf=${csrf}`)
        }
    }
    return `${parts.join("; ")};`
}

const MUSIC_U_PATTERN = /MUSIC_U=([^;,\s"']+)/

/**
 * 从任意登录响应里挖出 MUSIC_U。
 * 不同 API 源的放置位置完全不一样：顶层 cookie、data.cookie、data.data.cookie、
 * cookies 数组、甚至直接给 musicU 值。只认某一种形状就会出现「扫码成功但没登录态」。
 */
function extractMusicUFromPayload(payload: unknown, depth = 0): string | null {
    if (payload == null || depth > 5) {
        return null
    }
    if (typeof payload === "string") {
        const hit = MUSIC_U_PATTERN.exec(payload)
        return hit?.[1] ? `MUSIC_U=${hit[1]}` : null
    }
    if (Array.isArray(payload)) {
        for (const item of payload) {
            const hit = extractMusicUFromPayload(item, depth + 1)
            if (hit) {
                return hit
            }
        }
        return null
    }
    if (typeof payload !== "object") {
        return null
    }

    const record = payload as Record<string, unknown>
    // 直给值形态：{ musicU: "xxx" } / { MUSIC_U: "xxx" }
    for (const key of ["musicU", "music_u", "MUSIC_U", "musicUToken"]) {
        const value = record[key]
        if (typeof value === "string" && value.trim() && !value.includes("=")) {
            return `MUSIC_U=${value.trim()}`
        }
    }
    // 常见承载字段优先，避免被无关字符串里的同名片段误导
    for (const key of ["cookie", "cookies", "data", "body", "result"]) {
        const hit = extractMusicUFromPayload(record[key], depth + 1)
        if (hit) {
            return hit
        }
    }
    for (const value of Object.values(record)) {
        const hit = extractMusicUFromPayload(value, depth + 1)
        if (hit) {
            return hit
        }
    }
    return null
}

/** 响应里是否存在 MUSIC_U（用于区分「没回 cookie」和「cookie 里没 MUSIC_U」） */
function payloadHasCookieField(payload: unknown): boolean {
    if (payload == null || typeof payload !== "object") {
        return false
    }
    const record = payload as Record<string, unknown>
    const nested = record.data as Record<string, unknown> | undefined
    return (
        typeof record.cookie === "string" ||
        typeof nested?.cookie === "string" ||
        Array.isArray(record.cookies)
    )
}

const COOKIE_ATTRS = new Set([
    "Max-Age",
    "Expires",
    "Path",
    "Domain",
    "HttpOnly",
    "SameSite",
    "Secure",
    "Priority",
])

/**
 * 列出响应 cookie 里出现的键名（不含值），用于诊断
 * 「接口到底回了哪些 cookie」这类问题，避免把凭证打进日志/提示
 */
/**
 * 从 check 响应里挑出真正能登录的 cookie。
 * 只要带 MUSIC_U 就算——不管 code 是 803 还是 800：
 * 手机端确认后 163 只发一次 803，网关或代理重试一次就会把它吃掉，
 * 前端只能拿到 800，但会话 cookie 已经随响应回来了。
 */
function pickLoginCookie(payload: unknown): string | null {
    if (payload && typeof payload === "object") {
        const record = payload as {
            cookie?: unknown
            data?: { cookie?: unknown }
        }
        for (const candidate of [record.cookie, record.data?.cookie]) {
            if (
                typeof candidate === "string" &&
                /(?:^|;\s*)MUSIC_U=/.test(candidate)
            ) {
                return candidate
            }
        }
    }
    return extractMusicUFromPayload(payload)
}

function cookieNamesFromPayload(payload: unknown, depth = 0): string[] {
    const names = new Set<string>()
    const collect = (value: unknown, level: number) => {
        if (value == null || level > 5) {
            return
        }
        if (typeof value === "string") {
            for (const match of value.matchAll(/(?:^|[;\s])([A-Za-z0-9_-]+)=/g)) {
                const name = match[1]
                if (name && !COOKIE_ATTRS.has(name)) {
                    names.add(name)
                }
            }
            return
        }
        if (Array.isArray(value)) {
            for (const item of value) {
                collect(item, level + 1)
            }
            return
        }
        if (typeof value === "object") {
            for (const item of Object.values(value as Record<string, unknown>)) {
                collect(item, level + 1)
            }
        }
    }
    collect(payload, depth)
    return [...names]
}

export {
    pickLoginCookie,
    applyNeteaseCredentials,
    clearNeteaseSession,
    cookieNamesFromPayload,
    extractMusicUFromPayload,
    getCookie,
    getLastMusicUWriteAt,
    getNeteaseCookieParam,
    getNeteaseDeviceId,
    isNeteaseLoggedIn,
    parseNeteaseCookieInput,
    payloadHasCookieField,
    removeCookie,
    setCookiesFromApi,
    snapshotNeteaseCredentials,
}
export type { NeteaseCredentials }