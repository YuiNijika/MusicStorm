const SEARCH_REQUEST_EVENT = "musicstorm:global-search-request"
const PENDING_STORAGE_KEY = ["musicstorm", "global-search-pending"].join("-")
let pendingQuery = ""

function requestGlobalSearch(keyword: string): void {
    const next = keyword.trim()
    if (!next) return
    pendingQuery = next
    try {
        window.sessionStorage.setItem(PENDING_STORAGE_KEY, next)
    } catch {
        // 内存暂存仍可完成当前会话跳转
    }
    if (typeof window !== "undefined") {
        window.dispatchEvent(
            new CustomEvent<string>(SEARCH_REQUEST_EVENT, { detail: next }),
        )
    }
}

function consumeGlobalSearchRequest(): string {
    let value = pendingQuery
    if (!value && typeof window !== "undefined") {
        try {
            value = window.sessionStorage.getItem(PENDING_STORAGE_KEY) ?? ""
        } catch {
            value = ""
        }
    }
    pendingQuery = ""
    if (typeof window !== "undefined") {
        try {
            window.sessionStorage.removeItem(PENDING_STORAGE_KEY)
        } catch {
            // ignore
        }
    }
    return value
}

function peekGlobalSearchRequest(): string {
    return pendingQuery
}

export {
    SEARCH_REQUEST_EVENT,
    consumeGlobalSearchRequest,
    peekGlobalSearchRequest,
    requestGlobalSearch,
}
