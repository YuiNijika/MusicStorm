import { ArrowRight, Check } from "lucide-react"

import { ModeIcon } from "@/components/mode-icon"
import { useState } from "react"

import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import {
    FRONTEND_MODE_OPTIONS,
    type FrontendMode,
} from "@/lib/frontend-mode"
import { cn } from "@/lib/utils"

const MODE_BUTTON_LABEL: Record<FrontendMode, string> = {
    netease: "网易云",
    qishui: "汽水音乐",
    bilibili: "B站",
}

type FirstModeDialogProps = {
    mode: FrontendMode
    onSelect: (mode: FrontendMode) => void
}

function FirstModeDialog({ mode, onSelect }: FirstModeDialogProps) {
    const [selectedMode, setSelectedMode] = useState<FrontendMode>(mode)

    return (
        <Dialog open onOpenChange={() => { }}>
            <DialogContent
                className="first-mode-dialog overflow-hidden border border-[var(--border)] p-0"
                showCloseButton={false}
            >
                <div className="relative max-h-[min(92dvh,720px)] overflow-y-auto overscroll-contain">
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 top-0 h-48"
                        style={{
                            background:
                                "radial-gradient(120% 100% at 50% 0%, color-mix(in srgb, var(--primary) 24%, transparent), transparent 72%)",
                        }}
                    />
                    <div className="relative space-y-6 p-5 sm:p-6">
                        <DialogHeader className="gap-3 text-left">
                            <div className="flex items-center gap-3">
                                <span className="flex size-11 shrink-0 items-center justify-center rounded-[14px] bg-[var(--surface-fill)] shadow-sm ring-1 ring-[var(--border)]">
                                    <img
                                        src="/icon.svg"
                                        alt=""
                                        aria-hidden="true"
                                        draggable={false}
                                        className="size-8 rounded-[9px]"
                                    />
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[10px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                                        MusicStorm
                                    </p>
                                    <DialogTitle className="mt-0.5 text-[20px] leading-tight sm:text-[22px]">
                                        选择默认模式
                                    </DialogTitle>
                                </div>
                            </div>
                            <DialogDescription className="max-w-[44ch] text-[13px] leading-relaxed text-muted-foreground">
                                先选一个常用的音乐来源，首页与导航会按它展示。之后可在「设置 → 布局」中随时切换。
                            </DialogDescription>
                        </DialogHeader>

                        <div
                            className="grid gap-2.5 sm:grid-cols-3 sm:gap-3"
                            role="radiogroup"
                            aria-label="默认模式"
                        >
                            {FRONTEND_MODE_OPTIONS.map((option) => {
                                const selected = selectedMode === option.id
                                return (
                                    <button
                                        key={option.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={selected}
                                        onClick={() =>
                                            setSelectedMode(option.id)
                                        }
                                        style={
                                            selected
                                                ? {
                                                      boxShadow:
                                                          "0 0 0 1px color-mix(in srgb, var(--primary) 50%, transparent), 0 18px 36px -24px color-mix(in srgb, var(--primary) 70%, transparent)",
                                                  }
                                                : undefined
                                        }
                                        className={cn(
                                            "group relative flex w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 text-left",
                                            "transition-[border-color,background-color,box-shadow,transform] duration-200 active:scale-[0.99]",
                                            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                                            "sm:min-h-[168px] sm:flex-col sm:items-start sm:justify-between sm:gap-4 sm:p-4",
                                            selected
                                                ? "border-primary/70 bg-[var(--surface-fill-hover)]"
                                                : "border-[var(--border)] bg-[var(--surface-fill)] hover:border-foreground/15 hover:bg-[var(--surface-fill-hover)]",
                                        )}
                                    >
                                        <span
                                            className={cn(
                                                "flex size-11 shrink-0 items-center justify-center rounded-[13px] ring-1 ring-inset transition-colors sm:size-12",
                                                selected
                                                    ? "bg-primary/10 ring-primary/25"
                                                    : "bg-background/40 ring-foreground/10",
                                            )}
                                        >
                                            <ModeIcon
                                                mode={option.id}
                                                className="size-6 sm:size-7"
                                            />
                                        </span>
                                        <span className="min-w-0 flex-1 sm:flex-none">
                                            <span className="block text-[14px] font-semibold tracking-[-0.01em] text-foreground sm:text-[15px]">
                                                {option.label}
                                            </span>
                                            <span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground sm:mt-1">
                                                {option.description}
                                            </span>
                                        </span>
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                "ml-auto flex size-5 shrink-0 items-center justify-center rounded-full border transition-all duration-200 sm:absolute sm:top-4 sm:right-4",
                                                selected
                                                    ? "border-primary bg-primary text-primary-foreground"
                                                    : "border-[var(--border)] text-transparent group-hover:border-foreground/25",
                                            )}
                                        >
                                            <Check
                                                className="size-3"
                                                strokeWidth={2.8}
                                            />
                                        </span>
                                    </button>
                                )
                            })}
                        </div>

                        <div className="space-y-3">
                            <Button
                                type="button"
                                size="lg"
                                className="h-12 w-full gap-2 rounded-2xl text-[14px] font-semibold shadow-none"
                                style={{
                                    boxShadow:
                                        "0 14px 30px -18px color-mix(in srgb, var(--primary) 85%, transparent)",
                                }}
                                onClick={() => onSelect(selectedMode)}
                            >
                                <span>
                                    使用{MODE_BUTTON_LABEL[selectedMode]}模式
                                </span>
                                <ArrowRight className="size-4 opacity-80 transition-transform group-hover/button:translate-x-0.5" />
                            </Button>
                            <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
                                登录状态与本地曲库独立保存，切换模式不会丢失数据
                            </p>
                        </div>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    )
}

export { FirstModeDialog }
