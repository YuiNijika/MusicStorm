import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import { getCurrentWindow } from "@tauri-apps/api/window"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { createRoot } from "react-dom/client"

import {
  applyDesktopWidgetPrefs,
  readDesktopWidgetPrefs,
  subscribeDesktopWidgetPrefs,
} from "@/lib/app/desktop-widget-prefs"
import { initializeKasumiBridge } from "@/lib/tauri/runtime"

initializeKasumiBridge()

interface LyricLine {
  timeMs: number
  text: string
  translation?: string
}

interface DesktopLyricState {
  positionMs: number
  lines: LyricLine[]
  trackTitle: string
  trackArtist: string
}

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
  } catch {
    return false
  }
}

function DesktopLyricApp() {
  const [state, setState] = useState<DesktopLyricState>({
    positionMs: 0,
    lines: [],
    trackTitle: "",
    trackArtist: "",
  })
  const viewportRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<HTMLDivElement | null>(null)
  const offsetRef = useRef(0)
  const measuredRef = useRef(false)
  const [offset, setOffset] = useState(0)
  // 换歌 / 跳转时位移过大，直接落到目标位置，不从上一首滚一遍
  const [instant, setInstant] = useState(false)

  useEffect(() => {
    applyDesktopWidgetPrefs(readDesktopWidgetPrefs())
    return subscribeDesktopWidgetPrefs((prefs) =>
      applyDesktopWidgetPrefs(prefs),
    )
  }, [])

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
      // 交互控件不触发拖窗，否则系统拖拽循环会吞掉 click
      if (target?.closest("button, a, input, textarea, [role='slider']")) {
        return
      }
      event.preventDefault()
      void win.startDragging().catch(() => { })
    }
    document.addEventListener("mousedown", onMouseDown)

    invoke<DesktopLyricState>("get_desktop_lyric_state")
      .then(setState)
      .catch(() => { })

    const unlisten = listen<DesktopLyricState>("musicstorm:desktop-lyric-update", (event) => {
      setState(event.payload)
    })

    return () => {
      document.removeEventListener("mousedown", onMouseDown)
      unlisten.then((fn) => fn())
    }
  }, [])

  const activeIndex = state.lines.findIndex((line, index) => {
    const nextLine = state.lines[index + 1]
    return state.positionMs >= line.timeMs && (!nextLine || state.positionMs < nextLine.timeMs)
  })

  // 让当前行始终停在视口垂直中央：量当前行的 offsetTop 再反推轨道位移。
  // 之前把所有行堆在 flex 里居中，唱到后面当前行会被挤出窗口，看起来就是「不滚动」。
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const active = activeRef.current
    if (!viewport || !active) {
      return
    }
    const next = active.offsetTop + active.offsetHeight / 2 - viewport.clientHeight / 2
    // 首次测量（窗口刚打开、可能已经唱到第 20 行）和换歌都不要滚一遍整首
    const jump =
      !measuredRef.current ||
      Math.abs(next - offsetRef.current) > viewport.clientHeight * 3
    measuredRef.current = true
    offsetRef.current = next
    if (jump) {
      setInstant(true)
    }
    setOffset(next)
  }, [activeIndex, state.lines])

  useEffect(() => {
    if (!instant) {
      return
    }
    // 先无动画落到新位置，下一帧再恢复过渡
    const id = window.requestAnimationFrame(() => setInstant(false))
    return () => window.cancelAnimationFrame(id)
  }, [instant])

  const trackStyle = {
    transform: `translate3d(0, ${-offset}px, 0)`,
    transition:
      instant || prefersReducedMotion()
        ? "none"
        : "transform 460ms cubic-bezier(0.32, 0.72, 0, 1)",
  } as const

  if (state.lines.length === 0) {
    return (
      <div id="root">
        <div className="lyric-viewport">
          <div className="no-lyric">
            {state.trackTitle ? "暂无歌词" : "播放歌曲后显示歌词"}
          </div>
        </div>
        {state.trackTitle && (
          <div className="track-info">
            {state.trackTitle} · {state.trackArtist}
          </div>
        )}
      </div>
    )
  }

  return (
    <div id="root">
      <div className="lyric-viewport" ref={viewportRef}>
        <div className="lyric-track" style={trackStyle}>
          {state.lines.map((line, index) => {
            const active = index === activeIndex
            return (
              <div
                key={`${line.timeMs}-${index}`}
                ref={active ? activeRef : undefined}
                className={`lyric-line ${active ? "active" : ""}`}
              >
                {line.text}
                {line.translation && (
                  <div className="lyric-translation">
                    {line.translation}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
      <div className="track-info">
        {state.trackTitle} · {state.trackArtist}
      </div>
    </div>
  )
}

createRoot(document.getElementById("root")!).render(<DesktopLyricApp />)
