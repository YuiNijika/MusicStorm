import { LogIn, LogOut } from "lucide-react"

import {
    ACCOUNT_TRIGGER_COMPACT_CLASS,
    ACCOUNT_TRIGGER_PROFILE_CLASS,
    AccountTriggerFallback,
} from "@/components/layout/account-trigger"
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
    side?: "top" | "bottom"
    align?: "start" | "end"
    className?: string
}

function QishuiAccountMenu({
    variant = "compact",
    side = "top",
    align = "start",
    className,
}: QishuiAccountMenuProps) {
    const { profile, loggedIn, loginOpen, openLogin, logout } = useQishuiSession()
    const initial = profile?.nickname?.slice(0, 1)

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
                    variant === "compact"
                        ? ACCOUNT_TRIGGER_COMPACT_CLASS
                        : ACCOUNT_TRIGGER_PROFILE_CLASS,
                    className,
                )}
            >
                {variant === "profile" ? (
                    <>
                        {loggedIn && profile?.avatar_url ? (
                            <img
                                src={profile.avatar_url}
                                alt=""
                                referrerPolicy="no-referrer"
                                loading="lazy"
                                decoding="async"
                                className="app-rail-avatar"
                            />
                        ) : (
                            <AccountTriggerFallback pixels={24}>
                                {loggedIn && initial ? (
                                    <span className="text-[11px] font-medium">
                                        {initial}
                                    </span>
                                ) : undefined}
                            </AccountTriggerFallback>
                        )}
                        <span className="app-rail-copy">
                            <span className="app-rail-copy-title">
                                {loggedIn ? profile?.nickname ?? "已登录" : "未登录"}
                            </span>
                            <span className="app-rail-copy-desc">
                                {loggedIn
                                    ? profile?.is_vip
                                        ? `汽水音乐 · VIP${profile.vip_stage ? ` · ${profile.vip_stage}` : ""}`
                                        : "汽水音乐账号"
                                    : "登录 / 注册"}
                            </span>
                        </span>
                    </>
                ) : loggedIn && profile?.avatar_url ? (
                    <img
                        src={profile.avatar_url}
                        alt=""
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        decoding="async"
                        className="size-6 rounded-full object-cover"
                    />
                ) : (
                    <AccountTriggerFallback pixels={24}>
                        {loggedIn && initial ? (
                            <span className="text-[11px] font-medium">
                                {initial}
                            </span>
                        ) : undefined}
                    </AccountTriggerFallback>
                )}
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align={align}
                side={side}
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
