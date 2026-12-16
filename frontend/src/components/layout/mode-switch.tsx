import { Check, ChevronDown, Headphones, AudioLines, Music2 } from "lucide-react"

import { useFrontendMode } from "@/components/app/frontend-mode-provider"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    FRONTEND_MODE_OPTIONS,
    type FrontendMode,
} from "@/lib/frontend-mode"
import { notifyInfo } from "@/lib/notify"
import type { AppRoute } from "@/lib/routes"
import { suppressNextRouteTransition } from "@/lib/app/route-transition"
import { cn } from "@/lib/utils"

type ModeSwitchProps = {
    variant?: "full" | "icon"
    onNavigate: (route: AppRoute) => void
    className?: string
}

const MODE_ICONS = {
    netease: Music2,
    qishui: Headphones,
    bilibili: AudioLines,
} as const

// 菜单项与触发按钮统一显示 icon + text，窄栏触发按钮只保留 icon
const MODE_LABELS: Record<FrontendMode, string> = {
    netease: "网易云",
    qishui: "汽水音乐",
    bilibili: "哔哩哔哩",
}

const MODE_HINT: Record<FrontendMode, string> = {
    netease: "侧栏模块、首页推荐与搜索已切换为网易云",
    qishui: "侧栏模块、首页推荐与搜索已切换为汽水音乐",
    bilibili: "侧栏模块、首页推荐与搜索已切换为哔哩哔哩",
}

function fallbackRoute(mode: FrontendMode): AppRoute {
    return mode === "bilibili" ? "bilibili" : mode === "qishui" ? "qishui" : "home"
}

function ModeSwitch({
    variant = "full",
    onNavigate,
    className,
}: ModeSwitchProps) {
    const { mode, layouts, setMode } = useFrontendMode()
    const CurrentIcon = MODE_ICONS[mode]
    const currentLabel =
        FRONTEND_MODE_OPTIONS.find((item) => item.id === mode)?.label ?? ""

    function switchMode(next: FrontendMode) {
        if (next === mode) {
            return
        }
        const firstVisible = layouts[next].find((item) => item.visible)
        const nextLabel =
            FRONTEND_MODE_OPTIONS.find((item) => item.id === next)?.label ?? ""
        setMode(next)
        suppressNextRouteTransition()
        onNavigate(firstVisible?.id ?? fallbackRoute(next))
        notifyInfo(`已切换到${nextLabel}`, { description: MODE_HINT[next] })
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                title={`当前工作区：${currentLabel} · 点击选择模式`}
                aria-label={`当前${currentLabel}，点击选择模式`}
                data-mode={mode}
                className={cn(
                    variant === "icon"
                        ? "app-rail-tool app-mode-toggle"
                        : "app-mode-trigger",
                    className,
                )}
            >
                <CurrentIcon
                    className={variant === "icon" ? "size-[18px]" : "size-4"}
                    strokeWidth={1.8}
                    aria-hidden="true"
                />
                {variant === "full" ? (
                    <>
                        <span className="truncate">{MODE_LABELS[mode]}</span>
                        <ChevronDown className="size-3.5 opacity-60" aria-hidden="true" />
                    </>
                ) : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent align={variant === "icon" ? "end" : "start"} side="top" className="min-w-[168px] p-1">
                {FRONTEND_MODE_OPTIONS.map((item) => {
                    const Icon = MODE_ICONS[item.id]
                    const active = mode === item.id
                    return (
                        <DropdownMenuItem
                            key={item.id}
                            onClick={() => switchMode(item.id)}
                            className="flex cursor-pointer items-center gap-2 rounded-lg px-2.5 py-2"
                        >
                            <Icon className="size-4 shrink-0" aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate">{MODE_LABELS[item.id]}</span>
                            {active ? (
                                <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                            ) : null}
                        </DropdownMenuItem>
                    )
                })}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

export { ModeSwitch }
