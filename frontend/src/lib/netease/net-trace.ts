// 网络请求调试通道。
// 桌面端网易云请求经宿主 HTTP 代理发出（inner-net / nativeHttpRequest），
// 不经过 WebView 网络栈，所以 F12 Network 面板看不到；这里把关键请求的
// 方法、地址（脱敏）、状态、耗时、业务码写进控制台与全局环形缓冲，
// 既能在 DevTools Console 里直接看，也能在代码里通过 window.__MUSICSTORM_NETWORK__ 检查。

type NetVia = "native-http" | "native-integrated" | "web-fetch"

type NetTraceEntry = {
    id: number
    at: string
    method: string
    path: string
    url: string
    via: NetVia
    status: "pending" | number | "error"
    durationMs?: number
    ok?: boolean
    code?: number
    bytes?: number
    cookieNames?: string[]
    error?: string
}

const MAX_ENTRIES = 300
const entries: NetTraceEntry[] = []
let nextId = 1

const SECRET_QUERY_KEYS = new Set([
    "cookie",
    "password",
    "md5_password",
    "captcha",
    "phone",
    "email",
])

function maskUrl(raw: string): string {
    try {
        const url = new URL(raw)
        for (const key of [...url.searchParams.keys()]) {
            if (SECRET_QUERY_KEYS.has(key.toLowerCase())) {
                url.searchParams.set(key, "***")
            }
        }
        return url.toString()
    } catch {
        return raw.replace(/(cookie|password|md5_password|captcha|phone|email)=[^&\s]*/gi, "$1=***")
    }
}

function maskHeaders(headers: Record<string, string | number | boolean | undefined> | undefined): string {
    if (!headers) {
        return ""
    }
    return Object.entries(headers)
        .filter(([, value]) => value !== undefined && value !== "")
        .map(([key, value]) => {
            const lowered = key.toLowerCase()
            if (SECRET_QUERY_KEYS.has(lowered) || lowered === "cookie") {
                return `${key}=***`
            }
            return `${key}=${String(value)}`
        })
        .join(" ")
}

function pushEntry(entry: NetTraceEntry): void {
    entries.push(entry)
    if (entries.length > MAX_ENTRIES) {
        entries.splice(0, entries.length - MAX_ENTRIES)
    }
}

function emitUpdate(): void {
    if (typeof window === "undefined") {
        return
    }
    try {
        window.dispatchEvent(new CustomEvent("musicstorm:network", { detail: entries[entries.length - 1] }))
    } catch {
        // 事件广播失败不影响请求本身
    }
}

type StartInput = {
    method: string
    url: string
    path?: string
    via: NetVia
    params?: Record<string, string | number | boolean | undefined>
}

function startNetTrace(input: StartInput): (patch: Partial<NetTraceEntry>) => void {
    const entry: NetTraceEntry = {
        id: nextId++,
        at: new Date().toISOString(),
        method: input.method.toUpperCase(),
        path: input.path ?? "",
        url: maskUrl(input.url),
        via: input.via,
        status: "pending",
    }
    pushEntry(entry)
    const startedAt = performance.now()
    if (typeof console !== "undefined") {
        console.debug(
            `[net] → ${entry.method} ${entry.path || entry.url} (${entry.via})` +
                (input.params ? ` ${maskHeaders(input.params)}` : ""),
        )
    }
    let finished = false
    return (patch) => {
        if (finished) {
            return
        }
        finished = true
        entry.durationMs = Math.round(performance.now() - startedAt)
        Object.assign(entry, patch)
        if (typeof console !== "undefined") {
            const status = typeof entry.status === "number" ? entry.status : entry.status
            const detail = entry.error
                ? entry.error
                : `code=${entry.code ?? "-"}`
            console.log(
                `[net] ← ${entry.path || entry.url} ${status} ${entry.durationMs}ms ${detail}` +
                    (entry.cookieNames?.length ? ` cookies=${entry.cookieNames.join(",")}` : ""),
            )
        }
        emitUpdate()
    }
}

function getNetworkTrace(): NetTraceEntry[] {
    return entries.map((entry) => ({ ...entry }))
}

function clearNetworkTrace(): void {
    entries.length = 0
    emitUpdate()
}

function installNetworkTraceConsole(): void {
    if (typeof window === "undefined") {
        return
    }
    const api = {
        list: getNetworkTrace,
        clear: clearNetworkTrace,
        dump: () => {
            console.table(getNetworkTrace())
            return getNetworkTrace()
        },
    }
    const globalWindow = window as unknown as {
        __MUSICSTORM_NETWORK__?: typeof api
        dumpNetworkLogs?: () => NetTraceEntry[]
    }
    globalWindow.__MUSICSTORM_NETWORK__ = api
    globalWindow.dumpNetworkLogs = api.dump
}

installNetworkTraceConsole()

export { clearNetworkTrace, getNetworkTrace, startNetTrace }
export type { NetTraceEntry, NetVia }
