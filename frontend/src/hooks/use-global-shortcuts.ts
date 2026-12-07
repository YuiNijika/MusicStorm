import { useEffect, useRef } from "react"

import { usePlayer } from "@/hooks/use-player"
import {
    SHORTCUT_ACTIONS,
    loadGlobalShortcuts,
    updateGlobalShortcut,
} from "@/lib/app/global-shortcut-prefs"
import { isAndroid, isMacOS, isTauriRuntime } from "@/lib/platform"
import { onGlobalShortcutAction } from "@/lib/tauri/core"
import { isWebMode } from "@/lib/web-mode"

function useGlobalShortcuts() {
    const { togglePlay, next, previous } = usePlayer()
    const actionsRef = useRef({ togglePlay, next, previous })
    actionsRef.current = { togglePlay, next, previous }

    useEffect(() => {
        if (isWebMode() || !isTauriRuntime() || isAndroid() || isMacOS()) {
            return
        }

        let disposed = false
        let unsubscribe = () => {}

        void (async () => {
            const shortcuts = await loadGlobalShortcuts()
            if (disposed) {
                return
            }
            for (const item of SHORTCUT_ACTIONS) {
                const combo = shortcuts[item.id].trim()
                if (!combo) {
                    continue
                }
                try {
                    await updateGlobalShortcut(item.id, combo)
                } catch (error) {
                    console.warn(
                        `[shortcut] could not register ${item.id}`,
                        error,
                    )
                }
                if (disposed) {
                    return
                }
            }
            unsubscribe = onGlobalShortcutAction((action) => {
                const { togglePlay, next, previous } = actionsRef.current
                switch (action) {
                    case "toggle":
                        togglePlay()
                        break
                    case "previous":
                        previous()
                        break
                    case "next":
                        next()
                        break
                    default:
                        break
                }
            })
        })()

        return () => {
            disposed = true
            unsubscribe()
        }
    }, [])
}

export { useGlobalShortcuts }
