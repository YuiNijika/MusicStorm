import { AudioLines, Music2 } from "lucide-react"

import { useFrontendMode } from "@/components/app/frontend-mode-provider"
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
    bilibili: AudioLines,
} as const

// 侧栏只有 244px，"网易云模式/B站模式" 会被挤断；分组本身已有 aria-label 说明是模式
const SHORT_LABEL: Record<FrontendMode, string> = {
    netease: "网易云",
    bilibili: "B站",
}

// 切换工作区会换掉整条侧栏与首页内容，切换后给一次明确反馈，避免用户以为只是换了个筛选
const MODE_HINT: Record<FrontendMode, string> = {
    netease: "侧栏模块、首页推荐与搜索已切换为网易云",
    bilibili: "侧栏模块、首页推荐与搜索已切换为 B站",
}

function ModeSwitch({
    variant = "full",
    onNavigate,
    className,
}: ModeSwitchProps) {
    const { mode, layouts, setMode } = useFrontendMode()

    function switchMode(next: FrontendMode) {
        if (next === mode) {
            return
        }
        const firstVisible = layouts[next].find((item) => item.visible)
        const fallback = next === "bilibili" ? "bilibili" : "home"
        const nextLabel =
            FRONTEND_MODE_OPTIONS.find((item) => item.id === next)?.label ?? ""
        setMode(next)
        suppressNextRouteTransition()
        onNavigate(firstVisible?.id ?? fallback)
        notifyInfo(`已切换到${nextLabel}`, { description: MODE_HINT[next] })
    }

    if (variant === "icon") {
        const next = mode === "netease" ? "bilibili" : "netease"
        const current = FRONTEND_MODE_OPTIONS.find((item) => item.id === mode)
        const nextLabel =
            FRONTEND_MODE_OPTIONS.find((item) => item.id === next)?.label ??
            ""
        const Icon = MODE_ICONS[mode]
        return (
            <button
                type="button"
                title={`工作区：${current?.label ?? ""} · 点击切换到${nextLabel}`}
                aria-label={`当前${current?.label ?? ""}，切换到${nextLabel}`}
                data-mode={mode}
                onClick={() => switchMode(next)}
                className={cn("app-rail-tool app-mode-toggle", className)}
            >
                <Icon className="size-[18px]" strokeWidth={1.8} />
                {/* 窄栏没有文字，用品牌色小圆点标出当前工作区 */}
                <span className="app-mode-dot" aria-hidden="true" />
            </button>
        )
    }

    return (
        <div
            role="group"
            aria-label="前端模式"
            title="切换网易云 / B站工作区：侧栏模块、首页推荐与搜索结果会一起切换"
            className={cn("app-mode-switch", className)}
        >
            {FRONTEND_MODE_OPTIONS.map((item) => {
                const Icon = MODE_ICONS[item.id]
                const active = mode === item.id
                return (
                    <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        aria-label={item.label}
                        title={item.description}
                        onClick={() => switchMode(item.id)}
                    >
                        <Icon className="size-3.5" aria-hidden="true" />
                        <span className="truncate">{SHORT_LABEL[item.id]}</span>
                    </button>
                )
            })}
        </div>
    )
}

export { ModeSwitch }
