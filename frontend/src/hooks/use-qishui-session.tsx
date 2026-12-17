import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react"

import { QishuiLoginDialog } from "@/components/qishui/login-dialog"
import {
    getQishuiCookie,
    qishuiAuthMe,
    qishuiLogout,
    qishuiMePlaylists,
} from "@/lib/qishui/client"
import { notifyWarning } from "@/lib/notify"
import type { Playlist } from "@/lib/types"

type QishuiProfile = {
    id: string
    nickname: string
    douyin_id: string
    is_vip: boolean
    vip_stage: string
    avatar_url: string
}

type QishuiSessionContextValue = {
    profile: QishuiProfile | null
    myPlaylists: Playlist[]
    loggedIn: boolean
    loginOpen: boolean
    refreshAccount: () => Promise<void>
    openLogin: () => void
    closeLogin: () => void
    logout: () => void
}

const ACCOUNT_CACHE_KEY = ["musicstorm", "qishui", "account-cache"].join("-")

type QishuiAccountCache = {
    profile: QishuiProfile | null
    myPlaylists: Playlist[]
}

function readAccountCache(): QishuiAccountCache {
    if (typeof window === "undefined") return { profile: null, myPlaylists: [] }
    try {
        const raw = window.localStorage.getItem(ACCOUNT_CACHE_KEY)
        if (!raw) return { profile: null, myPlaylists: [] }
        const parsed = JSON.parse(raw) as Partial<QishuiAccountCache>
        const rawProfile = parsed.profile
        const profile =
            rawProfile && typeof rawProfile === "object"
                ? {
                      id: String(rawProfile.id ?? ""),
                      nickname: String(rawProfile.nickname ?? ""),
                      douyin_id: String(rawProfile.douyin_id ?? ""),
                      is_vip: Boolean(rawProfile.is_vip),
                      vip_stage: String(rawProfile.vip_stage ?? ""),
                      avatar_url: String(rawProfile.avatar_url ?? ""),
                  }
                : null
        const myPlaylists = Array.isArray(parsed.myPlaylists)
            ? parsed.myPlaylists
            : []
        return { profile, myPlaylists }
    } catch {
        return { profile: null, myPlaylists: [] }
    }
}

function writeAccountCache(profile: QishuiProfile | null, myPlaylists: Playlist[]): void {
    if (typeof window === "undefined") return
    try {
        if (!profile && myPlaylists.length === 0) {
            window.localStorage.removeItem(ACCOUNT_CACHE_KEY)
            return
        }
        window.localStorage.setItem(
            ACCOUNT_CACHE_KEY,
            JSON.stringify({ profile, myPlaylists, savedAt: Date.now() }),
        )
    } catch {
        // 缓存不可用时仍保留内存会话
    }
}

function clearAccountCache(): void {
    if (typeof window === "undefined") return
    try {
        window.localStorage.removeItem(ACCOUNT_CACHE_KEY)
    } catch {
        // ignore
    }
}

const QishuiSessionContext = createContext<QishuiSessionContextValue | null>(
    null,
)

function QishuiSessionProvider({ children }: { children: ReactNode }) {
    // 启动时优先恢复本地账号快照，避免刷新瞬间/资料接口抖动时登录态闪掉
    const initialCache = useMemo(
        () => (getQishuiCookie() ? readAccountCache() : { profile: null, myPlaylists: [] }),
        [],
    )
    const [profile, setProfile] = useState<QishuiProfile | null>(
        initialCache.profile,
    )
    const [myPlaylists, setMyPlaylists] = useState<Playlist[]>(
        initialCache.myPlaylists,
    )
    const [loginOpen, setLoginOpen] = useState(false)
    const cacheRef = useRef(initialCache)
    cacheRef.current = { profile, myPlaylists }

    const commitAccount = useCallback(
        (nextProfile: QishuiProfile | null, nextPlaylists: Playlist[]) => {
            cacheRef.current = { profile: nextProfile, myPlaylists: nextPlaylists }
            setProfile(nextProfile)
            setMyPlaylists(nextPlaylists)
            writeAccountCache(nextProfile, nextPlaylists)
        },
        [],
    )

    const refreshAccount = useCallback(async () => {
        if (!getQishuiCookie()) {
            clearAccountCache()
            setProfile(null)
            setMyPlaylists([])
            return
        }
        try {
            const me = await qishuiAuthMe()
            let playlists = cacheRef.current.myPlaylists
            try {
                const result = await qishuiMePlaylists()
                playlists = result.playlists
            } catch {
                // 歌单接口临时失败时保留本地缓存的歌单列表
            }
            commitAccount(me, playlists)
        } catch (error) {
            // 网络抖动/资料接口异常时保留 Cookie 与缓存资料，不清空登录展示
            console.warn("[汽水登录] 账号资料刷新失败", error)
        }
    }, [commitAccount])

    useEffect(() => {
        void refreshAccount()
    }, [refreshAccount])

    const openLogin = useCallback(() => setLoginOpen(true), [])
    const closeLogin = useCallback(() => setLoginOpen(false), [])
    const logout = useCallback(() => {
        qishuiLogout()
        clearAccountCache()
        setProfile(null)
        setMyPlaylists([])
        notifyWarning("已退出汽水音乐账号")
    }, [])

    const value = useMemo<QishuiSessionContextValue>(
        () => ({
            profile,
            myPlaylists,
            loggedIn: Boolean(profile) || Boolean(getQishuiCookie()),
            loginOpen,
            refreshAccount,
            openLogin,
            closeLogin,
            logout,
        }),
        [
            profile,
            myPlaylists,
            loginOpen,
            refreshAccount,
            openLogin,
            closeLogin,
            logout,
        ],
    )

    return (
        <QishuiSessionContext.Provider value={value}>
            {children}
            <QishuiLoginDialog
                open={loginOpen}
                onOpenChange={setLoginOpen}
                onLoggedIn={refreshAccount}
            />
        </QishuiSessionContext.Provider>
    )
}

function useQishuiSession(): QishuiSessionContextValue {
    const context = useContext(QishuiSessionContext)
    if (!context) {
        throw new Error("useQishuiSession must be used within QishuiSessionProvider")
    }
    return context
}

export { QishuiSessionProvider, useQishuiSession }
export type { QishuiProfile }
