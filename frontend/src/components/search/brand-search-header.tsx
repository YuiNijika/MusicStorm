import type { ReactNode } from "react"

import { ModeIcon } from "@/components/mode-icon"
import { GlobalSearchBar, HomeSearchBar } from "@/components/search/global-search-bar"
import type { FrontendMode } from "@/lib/frontend-mode"
import type { AppRoute } from "@/lib/routes"
import { cn } from "@/lib/utils"

const BRAND_EYEBROW: Record<FrontendMode, string> = {
    netease: "NETEASE CLOUD MUSIC",
    qishui: "QISHUI MUSIC",
    bilibili: "BILIBILI MUSIC",
}

type ControlledSearch = {
    value: string
    onChange: (value: string) => void
    onSubmit: (keyword: string) => void
    loading?: boolean
    placeholder?: string
    autoFocus?: boolean
}

type BrandSearchHeaderProps = {
    mode: FrontendMode
    title: string
    eyebrow?: string
    description?: string
    onNavigate?: (route: AppRoute) => void
    placeholder?: string
    search?: ControlledSearch
    actions?: ReactNode
    className?: string
}

/**
 * 三平台统一的页面品牌头：左侧使用 icons 下 SVG 品牌标识，右侧为搜索栏
 */
function BrandSearchHeader({
    mode,
    title,
    eyebrow,
    description,
    onNavigate,
    placeholder = "搜索歌曲、歌手、歌单…",
    search,
    actions,
    className,
}: BrandSearchHeaderProps) {
    return (
        <header
            className={cn(
                "flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between",
                className,
            )}
        >
            <div className="flex min-w-0 items-center gap-3">
                <ModeIcon
                    mode={mode}
                    className="size-11 shrink-0 rounded-2xl shadow-sm"
                />
                <div className="min-w-0">
                    <p className="text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                        {eyebrow ?? BRAND_EYEBROW[mode]}
                    </p>
                    <h1 className="truncate text-2xl font-semibold tracking-tight">
                        {title}
                    </h1>
                    {description ? (
                        <p className="mt-0.5 truncate text-xs text-muted-foreground">
                            {description}
                        </p>
                    ) : null}
                </div>
            </div>
            <div className="flex w-full min-w-0 items-center gap-2 sm:w-auto sm:max-w-xl sm:flex-1 sm:justify-end">
                {search ? (
                    <GlobalSearchBar
                        value={search.value}
                        onChange={search.onChange}
                        onSubmit={search.onSubmit}
                        loading={search.loading}
                        placeholder={search.placeholder ?? placeholder}
                        autoFocus={search.autoFocus}
                        compact
                        className="sm:max-w-xl"
                    />
                ) : (
                    <HomeSearchBar
                        onNavigate={onNavigate}
                        placeholder={placeholder}
                        className="sm:max-w-xl"
                    />
                )}
                {actions}
            </div>
        </header>
    )
}

export { BrandSearchHeader }
export type { BrandSearchHeaderProps, ControlledSearch }
