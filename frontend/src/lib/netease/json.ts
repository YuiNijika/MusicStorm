// 上游响应解析：宿主/后端可能给响应体挂上 BOM、空行、warning 文本，甚至尾部补 NUL，
// 直接 JSON.parse 会整段失败，表现为「返回了 JSON 却说不是 JSON」。

function escapeControlChars(value: string): string {
    return value.replace(/[\u0000-\u001F\u007F]/g, (ch) =>
        `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`,
    )
}

/**
 * 从响应体里截出第一段完整的 JSON。
 * 优先按括号配对截取，容忍前后杂质；空响应按空对象处理。
 */
function extractJsonPayload(body: string | undefined): string {
    const raw = (body ?? "").replace(/^\uFEFF/, "").replace(/[\u0000\s]+$/, "")
    if (!raw.trim()) {
        return "{}"
    }
    const start = raw.search(/[[{]/)
    if (start < 0) {
        return raw.trim()
    }
    const open = raw[start]
    const close = open === "{" ? "}" : "]"
    let depth = 0
    let inString = false
    let escaped = false
    for (let index = start; index < raw.length; index += 1) {
        const ch = raw[index]
        if (inString) {
            if (escaped) {
                escaped = false
            } else if (ch === "\\") {
                escaped = true
            } else if (ch === '"') {
                inString = false
            }
            continue
        }
        if (ch === '"') {
            inString = true
            continue
        }
        if (ch === open) {
            depth += 1
        } else if (ch === close) {
            depth -= 1
            if (depth === 0) {
                return raw.slice(start, index + 1)
            }
        }
    }
    // 没有闭合括号：内容被截断，原样返回让 JSON.parse 抛出
    return raw.slice(start).trim()
}

function describeJsonFailure(body: string | undefined, error: unknown): string {
    const raw = (body ?? "").replace(/^\uFEFF/, "")
    const head = escapeControlChars(raw.trim().slice(0, 120))
    const tail = escapeControlChars(raw.slice(-40))
    const reason = error instanceof Error ? error.message : ""
    if (!raw.trim()) {
        return "接口响应不是 JSON（响应体为空）"
    }
    return [
        `接口响应不是 JSON（${raw.length} 字`,
        `尾部 ${tail || "空"}）`,
        reason ? `: ${reason}` : "",
        head ? ` · 开头 ${head}` : "",
    ].join("")
}

function parseJsonBody<T>(body: string | undefined, label = "接口"): T {
    try {
        return JSON.parse(extractJsonPayload(body)) as T
    } catch (error) {
        throw new Error(
            describeJsonFailure(body, error).replace(/^接口/, label),
        )
    }
}

export { describeJsonFailure, escapeControlChars, extractJsonPayload, parseJsonBody }
