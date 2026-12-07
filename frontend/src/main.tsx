import React from "react"
import ReactDOM from "react-dom/client"

import { FatalErrorScreen } from "@/components/app/fatal-error-screen"
import { isAndroid } from "@/lib/platform"
import { invoke } from "@tauri-apps/api/core"
import { initializeKasumiBridge } from "@/lib/tauri/runtime"

initializeKasumiBridge()

// 挂平台标记供 CSS 定向降级
if (isAndroid()) {
    document.documentElement.dataset.platform = "android"
}


// 启动失败取证：把早期异常和「#root 是否渲染出东西」写进 api_cache，
// 打包版看不到控制台时可以直接从 musicstorm.db 里读出来。
type BootDiagEntry = { at: number; stage: string; message: string }

const bootDiag: BootDiagEntry[] = []

function recordBootDiag(stage: string, error: unknown): void {
    const message =
        error instanceof Error
            ? `${error.name}: ${error.message}\n${error.stack ?? ""}`
            : String(error)
    bootDiag.push({ at: Date.now(), stage, message })
    if (bootDiag.length > 12) {
        bootDiag.shift()
    }
}

if (typeof window !== "undefined") {
    window.addEventListener("error", (event) => {
        recordBootDiag("error", event.error ?? event.message)
    })
    window.addEventListener("unhandledrejection", (event) => {
        recordBootDiag("rejection", event.reason)
    })
}

async function reportBootDiag(): Promise<void> {
    const root = document.getElementById("root")
    const rendered = Boolean(root && root.childElementCount > 0)
    if (rendered && bootDiag.length === 0) {
        return
    }
    try {
        await invoke("api_cache_set", {
            key: "__boot_diag__",
            body: JSON.stringify({
                at: new Date().toISOString(),
                rendered,
                rootChildren: root?.childElementCount ?? -1,
                entries: bootDiag,
            }),
            ttlMs: 86_400_000,
        })
    } catch {
        // 宿主不可用时无处落盘，只能放弃
    }
}

function consoleLog(): void {
    console.log(`
                                                                                                    
/$$      /$$                     /$$            /$$$$$$   /$$                                      
| $$$    /$$$                    |__/           /$$__  $$ | $$                                      
| $$$$  /$$$$ /$$   /$$  /$$$$$$$ /$$  /$$$$$$$| $$  \__//$$$$$$    /$$$$$$   /$$$$$$/$$$$ 
| $$ $$/$$ $$| $$  | $$ /$$_____/| $$ /$$_____/|  $$$$$$|_  $$_/   /$$__  $$ /$$__  $$| $$_  $$_  $$
| $$  $$$| $$| $$  | $$|  $$$$$$ | $$| $$       \____  $$ | $$ /$$| $$  | $$| $$      | $$ | $$ | $$
| $$\  $ | $$| $$  | $$ \____  $$| $$| $$       /$$  \ $$ | $$ /$$| $$  | $$| $$      | $$ | $$ | $$
| $$ \/  | $$|  $$$$$$/ /$$$$$$$/| $$|  $$$$$$$|  $$$$$$/ |  $$$$/|  $$$$$$/| $$      | $$ | $$ | $$
|__/     |__/ \______/ |_______/ |__/ \_______/ \______/   \___/   \______/ |__/      |__/ |__/ |__/
                                                                                                    
        `)
}

async function mountApp(): Promise<void> {
    try {
        const { default: App } = await import("./App")
        consoleLog()
        ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
            <React.StrictMode>
                <FatalErrorScreen variant="boundary">
                    <App />
                </FatalErrorScreen>
            </React.StrictMode>,
        )
    } catch (error) {
        recordBootDiag("mount", error)
        console.error("[boot] App 加载失败", error)
        document.getElementById("boot-loading")?.remove()
        const root = document.getElementById("root")
        if (root) {
            ReactDOM.createRoot(root).render(<FatalErrorScreen error={error} />)
        }
    }
}

void mountApp().finally(() => {
    window.setTimeout(() => {
        void reportBootDiag()
    }, 4_000)
})

