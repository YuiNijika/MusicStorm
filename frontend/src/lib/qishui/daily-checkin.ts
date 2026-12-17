import { qishuiDailyCheckin } from "@/lib/qishui/client"

const AUTO_KEY = ["musicstorm", "qishui", "auto-checkin"].join("-")
const LOG_KEY = ["musicstorm", "qishui", "checkin-log"].join("-")
const EVENT = "musicstorm:qishui-checkin-log"

type QishuiCheckinEntry = {
    day: string
    at: number
    ok: boolean
    state: "success" | "already" | "failed"
    message: string
}

type QishuiCheckinLog = Record<string, QishuiCheckinEntry>

function dayKey(ts: number): string {
    const d = new Date(ts)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function readAutoCheckinEnabled(): boolean {
    try {
        const raw = window.localStorage.getItem(AUTO_KEY)
        return raw === null ? true : raw === "1"
    } catch {
        return true
    }
}

function setAutoCheckinEnabled(enabled: boolean): void {
    try {
        window.localStorage.setItem(AUTO_KEY, enabled ? "1" : "0")
    } catch {
        // ignore
    }
}

function readCheckinLog(): QishuiCheckinLog {
    try {
        const raw = window.localStorage.getItem(LOG_KEY)
        return raw ? (JSON.parse(raw) as QishuiCheckinLog) : {}
    } catch {
        return {}
    }
}

function readCheckinEntry(accountId: string): QishuiCheckinEntry | null {
    return readCheckinLog()[accountId] ?? null
}

function writeCheckinEntry(accountId: string, entry: QishuiCheckinEntry): void {
    try {
        const log = readCheckinLog()
        log[accountId] = entry
        window.localStorage.setItem(LOG_KEY, JSON.stringify(log))
    } catch {
        // ignore
    }
    window.dispatchEvent(new Event(EVENT))
}

let inFlight: Promise<QishuiCheckinEntry> | null = null

async function performQishuiCheckin(accountId: string): Promise<QishuiCheckinEntry> {
    if (!accountId) throw new Error("缺少汽水音乐账号")
    if (inFlight) return inFlight
    const run = async (): Promise<QishuiCheckinEntry> => {
        const day = dayKey(Date.now())
        const prev = readCheckinEntry(accountId)
        if (prev?.day === day && prev.ok) return prev
        try {
            const result = await qishuiDailyCheckin()
            const entry: QishuiCheckinEntry = {
                day,
                at: Date.now(),
                ok: result.state === "success" || result.state === "already",
                state: result.state,
                message: result.message,
            }
            if (entry.ok) writeCheckinEntry(accountId, entry)
            return entry
        } catch (error) {
            return {
                day,
                at: Date.now(),
                ok: false,
                state: "failed",
                message: error instanceof Error ? error.message : "签到请求失败",
            }
        }
    }
    inFlight = run().finally(() => {
        inFlight = null
    })
    return inFlight
}

async function maybeAutoQishuiCheckin(accountId: string): Promise<void> {
    if (!accountId || !readAutoCheckinEnabled()) return
    const today = dayKey(Date.now())
    const prev = readCheckinEntry(accountId)
    if (prev?.day === today && prev.ok) return
    void performQishuiCheckin(accountId)
}

export {
    AUTO_KEY,
    LOG_KEY,
    EVENT as QISHUI_CHECKIN_EVENT,
    dayKey,
    maybeAutoQishuiCheckin,
    performQishuiCheckin,
    readAutoCheckinEnabled,
    readCheckinEntry,
    setAutoCheckinEnabled,
}
export type { QishuiCheckinEntry }
