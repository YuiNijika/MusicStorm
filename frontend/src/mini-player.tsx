import { invoke } from "@tauri-apps/api/core"
import { emit, listen } from "@tauri-apps/api/event"
import { getCurrentWindow } from "@tauri-apps/api/window"
import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react"
import { createRoot } from "react-dom/client"

import { useCachedCoverUrl } from "@/hooks/use-cached-cover-url"
import {
  applyDesktopWidgetPrefs,
  readDesktopWidgetPrefs,
  subscribeDesktopWidgetPrefs,
} from "@/lib/app/desktop-widget-prefs"
import { formatDuration } from "@/lib/format"
import {
    bilibiliImageReferrerPolicy,
    isBilibiliImageUrl,
} from "@/lib/bilibili/image"
import { invalidateRemoteCover } from "@/lib/music/remote-cover-cache"
import { initializeKasumiBridge } from "@/lib/tauri/runtime"

initializeKasumiBridge()

interface MiniPlayerState {
  title: string
  artist: string
  coverUrl: string | null
  isPlaying: boolean
  positionMs: number
  durationMs: number
}

// 播放控制复用主窗口的全局命令监听（use-tray-commands）：
// toggle / previous / next 直接发 action 字符串，seek 用 seek-to + positionMs
function sendPlayerCommand(
  action: string,
  positionMs?: number,
): void {
  const payload =
    typeof positionMs === "number" ? { action, positionMs } : action
  void emit("musicstorm:player-command", payload).catch(() => { })
}

function formatTime(ms: number): string {
  return formatDuration(ms)
}

function MusicNotePlaceholder() {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: "var(--fill)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg
        width="28"
        height="28"
        viewBox="0 0 24 24"
        fill="currentColor"
        style={{ opacity: 0.5 }}
      >
        <path d="M9 18.5a2.5 2.5 0 1 1-2.5-2.5c.54 0 1.05.17 1.46.46L8 6.5 18.5 4v10.5a2.5 2.5 0 1 1-2.5-2.5c.54 0 1.05.17 1.46.46V6.28L9.5 8.1v10.4z" />
      </svg>
    </div>
  )
}

function MiniPlayerApp() {
  const [state, setState] = useState<MiniPlayerState>({
    title: "",
    artist: "",
    coverUrl: null,
    isPlaying: false,
    positionMs: 0,
    durationMs: 0,
  })
  const [coverFailed, setCoverFailed] = useState(false)
  const barRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    // Windows 上以 visible(false) 创建的 WebView2 偶发不触发首帧渲染，
    // 透明窗口表现为完全不可见；挂载后重走一次 hide→show 强制上屏
    const win = getCurrentWindow()
    win.hide().then(() => win.show()).catch(() => { })
    function onMouseDown(event: MouseEvent) {
      if (event.button !== 0) {
        return
      }
      const target = event.target as HTMLElement | null
      if (!target?.closest("[data-tauri-drag-region]")) {
        return
      }
      // 交互控件（关闭/播放/进度条）不能触发拖窗：startDragging 会进入系统拖拽
      // 循环并吞掉 mouseup，click 永远不派发，按钮看起来就是「失效」
      if (target.closest("button, a, input, textarea, [role='slider']")) {
        return
      }
      event.preventDefault()
      void win.startDragging().catch(() => { })
    }
    document.addEventListener("mousedown", onMouseDown)
    return () => document.removeEventListener("mousedown", onMouseDown)
  }, [])

  useEffect(() => {
    applyDesktopWidgetPrefs(readDesktopWidgetPrefs())
    return subscribeDesktopWidgetPrefs((prefs) =>
      applyDesktopWidgetPrefs(prefs),
    )
  }, [])

  useEffect(() => {
    // 刚打开时先拉 Rust 侧缓存的最近状态，避免等下一拍 tick 才有内容
    invoke<MiniPlayerState>("get_mini_player_state")
      .then(setState)
      .catch(() => { })

    const unlisten = listen<MiniPlayerState>(
      "musicstorm:mini-player-state",
      (event) => {
        setState(event.payload)
      },
    )

    return () => {
      unlisten.then((fn) => fn())
    }
  }, [])

  function handleSeek(event: ReactMouseEvent<HTMLDivElement>) {
    const bar = barRef.current
    if (!bar || state.durationMs <= 0) {
      return
    }
    const rect = bar.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
    sendPlayerCommand("seek-to", Math.round(ratio * state.durationMs))
  }

  function handleSeekKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (state.durationMs <= 0) {
      return
    }
    const step = 5_000
    let next = state.positionMs
    if (event.key === "ArrowLeft" || event.key === "ArrowDown") {
      next -= step
    } else if (event.key === "ArrowRight" || event.key === "ArrowUp") {
      next += step
    } else if (event.key === "Home") {
      next = 0
    } else if (event.key === "End") {
      next = state.durationMs
    } else {
      return
    }
    event.preventDefault()
    sendPlayerCommand(
      "seek-to",
      Math.min(state.durationMs, Math.max(0, next)),
    )
  }

  const progress =
    state.durationMs > 0
      ? Math.min(100, (state.positionMs / state.durationMs) * 100)
      : 0
  const coverSrc = useCachedCoverUrl(state.coverUrl ?? "", "thumbnail")
  useEffect(() => {
    setCoverFailed(false)
  }, [coverSrc])

  return (
    <div className="mp-root" data-tauri-drag-region>
      <div className="mp-cover">
        {coverSrc && !coverFailed ? (
          <img
            src={coverSrc}
            alt={state.title ? `${state.title} 封面` : ""}
            referrerPolicy={bilibiliImageReferrerPolicy(state.coverUrl ?? "")}
            draggable={false}
            onError={() => {
              setCoverFailed(true)
              if (state.coverUrl && isBilibiliImageUrl(state.coverUrl)) {
                void invalidateRemoteCover(state.coverUrl)
              }
            }}
          />
        ) : (
          <MusicNotePlaceholder />
        )}
      </div>

      <div className="mp-meta" data-tauri-drag-region>
        <div className="mp-title">{state.title || "未在播放"}</div>
        <div className="mp-artist">{state.artist || "MusicStorm"}</div>
        <div className="mp-progress">
          <span className="mp-time">{formatTime(state.positionMs)}</span>
          <div
            ref={barRef}
            className="mp-track"
            role="slider"
            tabIndex={state.durationMs > 0 ? 0 : -1}
            aria-label="播放进度"
            aria-valuemin={0}
            aria-valuemax={Math.round(state.durationMs)}
            aria-valuenow={Math.round(state.positionMs)}
            aria-valuetext={`${formatTime(state.positionMs)} / ${formatTime(state.durationMs)}`}
            onClick={handleSeek}
            onKeyDown={handleSeekKeyDown}
          >
            <div className="mp-rail">
              <div className="mp-fill" style={{ width: `${progress}%` }} />
            </div>
          </div>
          <span className="mp-time">{formatTime(state.durationMs)}</span>
        </div>
      </div>

      <div className="mp-controls">
        <button
          type="button"
          className="mp-btn"
          aria-label="上一首"
          onClick={() => sendPlayerCommand("previous")}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
            <path d="M6 5h2v14H6V5zm12 .7v12.6L8.7 12 18 5.7z" />
          </svg>
        </button>
        <button
          type="button"
          className="mp-btn mp-play"
          aria-label={state.isPlaying ? "暂停" : "播放"}
          onClick={() => sendPlayerCommand("toggle")}
        >
          {state.isPlaying ? (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
              <path d="M7 5h3.5v14H7V5zm6.5 0H17v14h-3.5V5z" />
            </svg>
          ) : (
            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.5v13l10.5-6.5L8 5.5z" />
            </svg>
          )}
        </button>
        <button
          type="button"
          className="mp-btn"
          aria-label="下一首"
          onClick={() => sendPlayerCommand("next")}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
            <path d="M16 5h2v14h-2V5zM6 5.7 15.3 12 6 18.3V5.7z" />
          </svg>
        </button>
      </div>

      <button
        type="button"
        className="mp-close"
        aria-label="关闭小播放器"
        onClick={() => {
          // 双保险：本窗口自己隐藏（框架级，必定生效），再通知主窗口同步按钮态
          void getCurrentWindow().hide().catch(() => { })
          void invoke("hide_mini_player").catch(() => { })
        }}
      >
        <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor">
          <path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z" />
        </svg>
      </button>
    </div>
  )
}

createRoot(document.getElementById("root")!).render(<MiniPlayerApp />)
