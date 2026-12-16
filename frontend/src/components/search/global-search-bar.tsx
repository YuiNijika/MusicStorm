import { Loader2, Search } from "lucide-react"
import { useState, type FormEvent } from "react"

import type { AppRoute } from "@/lib/routes"
import { requestGlobalSearch } from "@/lib/global-search"
import { addSearchHistory } from "@/lib/search-history"
import { cn } from "@/lib/utils"

type SearchBarProps = {
    value: string
    onChange: (value: string) => void
    onSubmit: (keyword: string) => void
    loading?: boolean
    placeholder?: string
    autoFocus?: boolean
    className?: string
    compact?: boolean
}

function GlobalSearchBar({
    value,
    onChange,
    onSubmit,
    loading = false,
    placeholder = "搜索歌曲、歌手、歌单…",
    autoFocus = false,
    className,
    compact = false,
}: SearchBarProps) {
    function submit(event: FormEvent) {
        event.preventDefault()
        const keyword = value.trim()
        if (!keyword || loading) return
        addSearchHistory(keyword)
        onSubmit(keyword)
    }

    return (
        <form
            onSubmit={submit}
            className={cn(
                "flex w-full items-center gap-2",
                compact ? "max-w-xl" : "max-w-2xl",
                className,
            )}
            role="search"
        >
            <div className="relative min-w-0 flex-1">
                <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                />
                <input
                    type="search"
                    value={value}
                    autoFocus={autoFocus}
                    onChange={(event) => onChange(event.target.value)}
                    placeholder={placeholder}
                    aria-label={placeholder}
                    autoComplete="off"
                    spellCheck={false}
                    className={cn(
                        "w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-fill)] pl-10 pr-3 text-sm outline-none transition-[border-color,background-color] placeholder:text-muted-foreground focus:border-primary/50 focus:bg-[var(--surface-fill-hover)]",
                        compact ? "h-10" : "h-11",
                    )}
                />
            </div>
            <button
                type="submit"
                disabled={loading || !value.trim()}
                className={cn(
                    "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50",
                    compact ? "h-10" : "h-11",
                )}
            >
                {loading ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                    <Search className="size-4" aria-hidden="true" />
                )}
                搜索
            </button>
        </form>
    )
}

type HomeSearchBarProps = {
    onNavigate?: (route: AppRoute) => void
    placeholder?: string
    className?: string
}

function HomeSearchBar({
    onNavigate,
    placeholder = "搜索歌曲、歌手、歌单…",
    className,
}: HomeSearchBarProps) {
    const [value, setValue] = useState("")
    return (
        <GlobalSearchBar
            value={value}
            onChange={setValue}
            onSubmit={(keyword) => {
                requestGlobalSearch(keyword)
                onNavigate?.("search")
            }}
            placeholder={placeholder}
            compact
            className={className}
        />
    )
}

export { GlobalSearchBar, HomeSearchBar }
export type { HomeSearchBarProps, SearchBarProps }
