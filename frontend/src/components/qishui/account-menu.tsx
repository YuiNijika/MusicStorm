import { LogIn, LogOut, User } from "lucide-react"

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuGroup,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useQishuiSession } from "@/hooks/use-qishui-session"
import { cn } from "@/lib/utils"

type QishuiAccountMenuProps = {
    variant?: "compact" | "profile"
    className?: string
}

function QishuiAvatar({
    profile,
    className,
}: {
    profile: { nickname: string; avatar_url: string } | null
    className?: string
}) {
    if (profile?.avatar_url) {
        return (
            <img
                src={profile.avatar_url}
                alt=""
                referrerPolicy="no-referrer"
                loading="lazy"
                decoding="async"
                className={cn("rounded-full object-cover", className)}
            />
        )
    }
    return (
        <span
            className={cn(
                "flex items-center justify-center rounded-full bg-teal-500/15 text-[11px] font-medium text-teal-700 dark:text-teal-300",
                className,
            )}
        >
            {profile?.nickname ? profile.nickname.slice(0, 1) : <User className="size-3.5 opacity-70" />}
        </span>
    )
}

function QishuiAccountMenu({
    variant = "compact",
    className,
}: QishuiAccountMenuProps) {
    const { profile, loggedIn, loginOpen, openLogin, logout } = useQishuiSession()

    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                aria-label={loggedIn ? "汽水音乐账号" : "登录汽水音乐"}
                title={
                    loggedIn
                        ? profile?.nickname ?? "汽水音乐已登录"
                        : "登录汽水音乐"
                }
                className={cn(
                    variant === "compact" ? "app-rail-account" : "app-rail-account",
                    className,
                )}
            >
                {variant === "profile" ? (
                    <>
                        <QishuiAvatar profile={profile} className="app-rail-avatar" />
                        <span className="app-rail-copy">
                            <span className="app-rail-copy-title">
                                {loggedIn ? profile?.nickname ?? "已登录" : "未登录"}
                            </span>
                            <span className="app-rail-copy-desc">
                                {loggedIn
                                    ? profile?.is_vip
                                        ? `汽水音乐 · VIP${profile.vip_stage ? ` · ${profile.vip_stage}` : ""}`
                                        : "汽水音乐账号"
                                    : "登录汽水音乐"}
                            </span>
                        </span>
                    </>
                ) : (
                    <QishuiAvatar profile={profile} className="app-rail-avatar" />
                )}
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align={variant === "compact" ? "end" : "start"}
                side={variant === "compact" ? "top" : "right"}
                className="min-w-[180px]"
            >
                {loggedIn ? (
                    <>
                        <DropdownMenuGroup>
                            <DropdownMenuLabel>
                                <span className="block truncate text-[13px] font-medium">
                                    {profile?.nickname || "汽水音乐用户"}
                                </span>
                                <span className="mt-0.5 block truncate text-[11px] font-normal text-muted-foreground">
                                    {profile?.douyin_id
                                        ? `抖音号 ${profile.douyin_id}`
                                        : profile?.is_vip
                                          ? "汽水音乐会员"
                                          : "汽水音乐已登录"}
                                </span>
                            </DropdownMenuLabel>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                            onClick={logout}
                            className="flex cursor-pointer items-center gap-2 text-destructive focus:text-destructive"
                        >
                            <LogOut className="size-3.5" aria-hidden="true" />
                            退出登录
                        </DropdownMenuItem>
                    </>
                ) : (
                    <DropdownMenuItem
                        onClick={() => {
                            if (loginOpen) return
                            openLogin()
                        }}
                        className="flex cursor-pointer items-center gap-2"
                    >
                        <LogIn className="size-3.5" aria-hidden="true" />
                        登录汽水音乐
                    </DropdownMenuItem>
                )}
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

export { QishuiAccountMenu }
