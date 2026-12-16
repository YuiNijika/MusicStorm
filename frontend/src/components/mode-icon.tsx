import cloudmusicIcon from "@/assets/mode-icons/cloudmusic.svg"
import bilibiliIcon from "@/assets/mode-icons/bilibili.svg"
import qishuiIcon from "@/assets/mode-icons/qishui.svg"
import type { FrontendMode } from "@/lib/frontend-mode"
import { cn } from "@/lib/utils"

const MODE_ICON_SOURCES: Record<FrontendMode, string> = {
    netease: cloudmusicIcon,
    qishui: qishuiIcon,
    bilibili: bilibiliIcon,
}

type ModeIconProps = {
    mode: FrontendMode
    className?: string
}

function ModeIcon({ mode, className }: ModeIconProps) {
    return (
        <img
            src={MODE_ICON_SOURCES[mode]}
            alt=""
            aria-hidden="true"
            draggable={false}
            className={cn("size-4 shrink-0 select-none object-contain", className)}
        />
    )
}

export { ModeIcon }
