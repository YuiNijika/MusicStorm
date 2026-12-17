import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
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

const QishuiSessionContext = createContext<QishuiSessionContextValue | null>(
    null,
)

function QishuiSessionProvider({ children }: { children: ReactNode }) {
    const [profile, setProfile] = useState<QishuiProfile | null>(null)
    const [myPlaylists, setMyPlaylists] = useState<Playlist[]>([])
    const [loginOpen, setLoginOpen] = useState(false)

    const refreshAccount = useCallback(async () => {
        if (!getQishuiCookie()) {
            setProfile(null)
            setMyPlaylists([])
            return
        }
        try {
            const me = await qishuiAuthMe()
            setProfile(me)
            try {
                const result = await qishuiMePlaylists()
                setMyPlaylists(result.playlists)
            } catch {
                setMyPlaylists([])
            }
        } catch (error) {
            // 网络抖动时不主动清除刚扫码成功的登录 Cookie，避免登录态被误清
            console.warn("[汽水登录] 账号资料刷新失败", error)
            setProfile(null)
            setMyPlaylists([])
        }
    }, [])

    useEffect(() => {
        void refreshAccount()
    }, [refreshAccount])

    const openLogin = useCallback(() => setLoginOpen(true), [])
    const closeLogin = useCallback(() => setLoginOpen(false), [])
    const logout = useCallback(() => {
        qishuiLogout()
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
