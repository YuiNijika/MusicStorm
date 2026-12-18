import { User } from "lucide-react"
import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

// 全站账号/登录入口统一尺寸与交互：紧凑态 40px 圆形按钮，经典侧栏使用 app-rail-account 行
const ACCOUNT_TRIGGER_COMPACT_CLASS = cn(
    "flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full",
    "transition-[background-color,transform] hover:bg-[var(--surface-fill-hover)] active:scale-[0.95] active:duration-[var(--duration-press)]",
    "focus-visible:outline-2 focus-visible:outline-ring",
)

const ACCOUNT_TRIGGER_PROFILE_CLASS = "app-rail-account"

function AccountTriggerSkeleton({ pixels }: { pixels: number }) {
    return (
        <span
            aria-hidden="true"
            className="animate-pulse rounded-full bg-[var(--surface-fill)]"
            style={{ width: pixels, height: pixels }}
        />
    )
}

function AccountTriggerFallback({
    pixels,
    children,
}: {
    pixels: number
    children?: ReactNode
}) {
    return (
        <span
            aria-hidden="true"
            className="flex shrink-0 items-center justify-center rounded-full bg-[var(--surface-fill)] text-muted-foreground"
            style={{ width: pixels, height: pixels }}
        >
            {children ?? <User className="size-4" strokeWidth={1.9} />}
        </span>
    )
}

export {
    ACCOUNT_TRIGGER_COMPACT_CLASS,
    ACCOUNT_TRIGGER_PROFILE_CLASS,
    AccountTriggerFallback,
    AccountTriggerSkeleton,
}
