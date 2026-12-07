// 登录链路日志。
// 目的只有一个：出问题时能直接从控制台看出卡在哪一步。
// 规则：只记录步骤与结构，绝不打印 MUSIC_U / cookie 值本身。

const MAX_ENTRIES = 300

const buffer: string[] = []

function describe(value: unknown): string {
    if (value === undefined) {
        return ""
    }
    if (value === null) {
        return "null"
    }
    if (typeof value === "string") {
        return value
    }
    if (typeof value === "number" || typeof value === "boolean") {
        return String(value)
    }
    try {
        return JSON.stringify(value)
    } catch {
        return String(value)
    }
}

function timestamp(): string {
    const now = new Date()
    const pad = (value: number, size = 2) =>
        String(value).padStart(size, "0")
    return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(
        now.getSeconds(),
    )}.${pad(now.getMilliseconds(), 3)}`
}

/** 记录一步登录流程。detail 只放结构信息，不放凭证。 */
function loginLog(step: string, detail?: unknown): void {
    const line = `${timestamp()} ${step}${detail === undefined ? "" : ` ${describe(detail)}`}`
    buffer.push(line)
    if (buffer.length > MAX_ENTRIES) {
        buffer.shift()
    }
    console.log(`[login] ${line}`)
}

/** 把缓冲的日志整体打出来，便于一次性复制 */
function dumpLoginLogs(): string[] {
    console.log(
        `[login] ===== 最近 ${buffer.length} 条登录日志 =====\n` +
            buffer.join("\n"),
    )
    return [...buffer]
}

if (typeof window !== "undefined") {
    ;(window as unknown as { dumpLoginLogs?: () => string[] }).dumpLoginLogs =
        dumpLoginLogs
}

export { dumpLoginLogs, loginLog }
