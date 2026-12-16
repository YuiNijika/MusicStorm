import { memo } from "react"

import type { MusicSource } from "@/lib/types"
import { cn } from "@/lib/utils"

const LABELS: Record<MusicSource, string> = {
    local: "本地",
    netease: "网易云",
    qishui: "汽水音乐",
    bilibili: "哔哩哔哩",
}

type SourceBadgeProps = {
    source: MusicSource
    className?: string
}

// memo：source/className 稳定 props，高频父重渲（200ms tick）时跳过
const SourceBadge = memo(function SourceBadge({ source, className }: SourceBadgeProps) {
    return (
        <span
            className={cn(
                "inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-1.5 py-0.5 text-[10px] font-medium leading-none",
                source === "netease"
                    ? "bg-[color-mix(in_srgb,var(--brand-netease)_14%,transparent)] text-[var(--brand-netease-strong)] dark:bg-[color-mix(in_srgb,var(--brand-netease)_18%,transparent)] dark:text-[var(--brand-netease-soft)]"
                    : source === "qishui"
                        ? "bg-[color-mix(in_srgb,#14b8a6_14%,transparent)] text-teal-700 dark:bg-[color-mix(in_srgb,#14b8a6_20%,transparent)] dark:text-teal-300"
                    : source === "bilibili"
                        ? "bg-[color-mix(in_srgb,var(--brand-bilibili)_14%,transparent)] text-[var(--brand-bilibili-strong)] dark:bg-[color-mix(in_srgb,var(--brand-bilibili)_18%,transparent)] dark:text-[var(--brand-bilibili-soft)]"
                        : "bg-muted text-muted-foreground",
                className,
            )}
        >
            {LABELS[source]}
        </span>
    )
})

export { SourceBadge }
