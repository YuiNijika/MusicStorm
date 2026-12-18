import React from "react"
import ReactDOM from "react-dom/client"

import { FatalErrorScreen } from "@/components/app/fatal-error-screen"
import { isAndroid } from "@/lib/platform"
import { initializeKasumiBridge } from "@/lib/tauri/runtime"

initializeKasumiBridge()

// 挂平台标记供 CSS 定向区分：Android 才使用移动壳，Windows 缩窄仍保留标题栏与窗口按钮
document.documentElement.dataset.platform = isAndroid()
    ? "android"
    : typeof navigator !== "undefined" && /Windows/i.test(navigator.userAgent)
      ? "windows"
      : "desktop"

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
        console.error("[boot] App 加载失败", error)
        document.getElementById("boot-loading")?.remove()
        const root = document.getElementById("root")
        if (root) {
            ReactDOM.createRoot(root).render(<FatalErrorScreen error={error} />)
        }
    }
}

void mountApp()

