import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

// 页级标题：与 launcher 的 view header 同构（细分割线 + 克制字号 + 右侧操作）
type PageTitleProps = {
    title: string
    subtitle?: string
    trailing?: ReactNode
    className?: string
}

function PageTitle({ title, subtitle, trailing, className }: PageTitleProps) {
    return (
        <header className={cn("page-title-block", className)}>
            <div className="min-w-0">
                <h1 className="truncate">{title}</h1>
                {subtitle ? <p className="truncate">{subtitle}</p> : null}
            </div>
            {trailing ? (
                <div className="flex shrink-0 items-center gap-2">{trailing}</div>
            ) : null}
        </header>
    )
}

export { PageTitle }
