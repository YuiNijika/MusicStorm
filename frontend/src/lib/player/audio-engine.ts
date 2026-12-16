type AudioEngineHandlers = {
    onTimeUpdate?: (positionMs: number, durationMs: number) => void
    onEnded?: () => void
    onPlay?: () => void
    onPause?: () => void
    onError?: (message: string) => void
}

type AudioEngine = {
    /** 可同步或异步；调用方应 await Promise.resolve(engine.load(...)) */
    load: (url: string) => void | Promise<void>
    play: () => Promise<void>
    pause: () => void
    /** opts.resume：本地原生引擎快进后是否继续播 */
    seek: (positionMs: number, opts?: { resume?: boolean }) => void | Promise<void>
    setVolume: (volume: number) => void
    setMuted: (muted: boolean) => void
    /** 倍速播放：0.5–2，1 为正常 */
    setSpeed: (rate: number) => void
    /** 10 段均衡器：gains 为各频段增益 dB，enabled 关闭时等效平直 */
    setEq: (gains: number[], enabled: boolean) => void
    getPositionMs: () => number
    getDurationMs: () => number
    destroy: () => void
}

// 10 段均衡器中心频率，与 eq-prefs.ts 的 EQ_BAND_FREQUENCIES 对齐
const EQ_FREQUENCIES = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]

function createHtml5Engine(handlers: AudioEngineHandlers = {}): AudioEngine {
    const MEDIA_READY_TIMEOUT_MS = 15_000
    const audio = new Audio()
    // 远程流必须让浏览器主动缓冲到可播：preload=metadata 时 canplay/HAVE_FUTURE_DATA
    // 可能一直不触发，play() 会卡在等待可播事件上导致进度停在 0
    audio.preload = "auto"
    audio.setAttribute("playsinline", "")
    // 移动端（Android WebView / iOS WKWebView）需要允许内联播放，
    // 否则 play() 会被系统拦截仅允许全屏
 //网易云等跨域媒体需要 CORS模式，B站代理地址与本地媒体保持同源或可跨域
 audio.crossOrigin = "anonymous"

    // 加载完成后 resolve 的 Promise；切曲时取消等待避免卡死
    let readyPromise: Promise<void> | null = null
    let readyCancel = false
    // load() 会重置 playbackRate，需在换源后按当前倍速重新设置
    let currentRate = 1
    // Kasumi 的 app.local 本地文件响应不支持 Range，直接作为音频源无法 seek
    // （拖进度会回到 0）。先整文件转 Blob URL，Blob 由浏览器内存支持任意 seek。
    const LOCAL_FILE_URL_PATTERN = /^https://////app//.local///__ksm_file(?:[?#]|$)/i
    let currentBlobUrl: string | null = null
    let loadedSourceUrl: string | null = null
    let loadToken = 0
    let destroyed = false

    function releaseBlobUrl(): void {
        if (currentBlobUrl) {
            URL.revokeObjectURL(currentBlobUrl)
            currentBlobUrl = null
        }
    }

    async function toSeekableSource(url: string): Promise<string> {
        if (!LOCAL_FILE_URL_PATTERN.test(url)) {
            return url
        }
        try {
            const response = await fetch(url, {
                method: "GET",
                cache: "no-store",
            })
            if (!response.ok) {
                return url
            }
            const blob = await response.blob()
            if (!blob.size) {
                return url
            }
            return URL.createObjectURL(blob)
        } catch {
            return url
        }
    }
    // Web Audio 均衡器：惰性创建，仅启用 EQ 时才接管音频输出
    let eqContext: AudioContext | null = null
    let eqFilters: BiquadFilterNode[] = []
    // 后台恢复：记录播放状态，visibilitychange 时恢复
    let wasPlayingBeforeHidden = false
    let hiddenByVisibilityChange = false
    // 元数据未就绪时 currentTime 赋值会被浏览器丢弃/钳制（恢复进度丢到从头播）：
    // 挂起待 loadedmetadata 后再落地
    let pendingSeekMs: number | null = null

    function ensureEqGraph(): void {
        if (eqContext) {
            return
        }
        const Ctor =
            window.AudioContext ??
            (
                window as unknown as {
                    webkitAudioContext?: typeof AudioContext
                }
            ).webkitAudioContext
        if (!Ctor) {
            return
        }
        const context = new Ctor()
        // createMediaElementSource 对同一元素只能调用一次，之后音频统一经 graph 输出
        const source = context.createMediaElementSource(audio)
        const filters = EQ_FREQUENCIES.map((freq, index) => {
            const filter = context.createBiquadFilter()
            filter.frequency.value = freq
            filter.type =
                index === 0
                    ? "lowshelf"
                    : index === EQ_FREQUENCIES.length - 1
                      ? "highshelf"
                      : "peaking"
            filter.Q.value = 1.0
            filter.gain.value = 0
            return filter
        })
        source.connect(filters[0]!)
        for (let i = 0; i < filters.length - 1; i += 1) {
            filters[i]!.connect(filters[i + 1]!)
        }
        filters[filters.length - 1]!.connect(context.destination)
        eqContext = context
        eqFilters = filters
    }

    // 浏览器自动播放策略下 AudioContext 可能以 suspended 启动，
    // 不 resume 时接到 graph 的媒体元素会没有输出/进度不推进
    const resumeEqGraph = () => {
        if (eqContext?.state === "suspended") {
            void eqContext.resume().catch(() => {})
        }
    }

    const onCanPlay = () => {
        readyPromise = null
    }
    // 元数据就绪后落地挂起的 seek：恢复播放等场景先 seek 后 play，
    // 元数据未加载时 currentTime 赋值无效，进度会丢回开头
    const onLoadedMetadata = () => {
        const positionMs = pendingSeekMs
        if (positionMs == null) {
            return
        }
        pendingSeekMs = null
        const duration = safeDurationMs(audio)
        const nextSec =
            duration > 0
                ? Math.min(Math.max(0, positionMs), duration) / 1000
                : Math.max(0, positionMs) / 1000
        audio.currentTime = nextSec
        handlers.onTimeUpdate?.(audio.currentTime * 1000, duration)
    }
    const onTimeUpdate = () => {
        handlers.onTimeUpdate?.(audio.currentTime * 1000, safeDurationMs(audio))
    }
    const onEnded = () => handlers.onEnded?.()
    const onPlay = () => handlers.onPlay?.()
    const onPause = () => handlers.onPause?.()
    const onError = () => {
        readyPromise = null
        handlers.onError?.(audio.error?.message ?? "音频加载失败")
    }

    audio.addEventListener("canplay", onCanPlay)
    audio.addEventListener("canplaythrough", onCanPlay)
    audio.addEventListener("loadedmetadata", onLoadedMetadata)
    audio.addEventListener("timeupdate", onTimeUpdate)
    audio.addEventListener("durationchange", onTimeUpdate)
    audio.addEventListener("ended", onEnded)
    audio.addEventListener("play", onPlay)
    audio.addEventListener("pause", onPause)
    audio.addEventListener("error", onError)

    // WebView 进入后台会暂停 Audio 元素，回到前台后需手动恢复
    const onVisibilityChange = () => {
        if (document.hidden) {
            wasPlayingBeforeHidden = !audio.paused
            hiddenByVisibilityChange = true
        } else if (hiddenByVisibilityChange && wasPlayingBeforeHidden) {
            hiddenByVisibilityChange = false
            if (audio.ended || audio.error) {
                return
            }
            // 延迟恢复，等待系统音频设备就绪
            setTimeout(() => {
                if (wasPlayingBeforeHidden && audio.paused && !audio.ended && !audio.error) {
                    audio.play().catch(() => {})
                }
                wasPlayingBeforeHidden = false
            }, 100)
        }
    }
    document.addEventListener("visibilitychange", onVisibilityChange)

    // Tauri/Android resume 事件：原生应用从后台回到前台
    const onResume = () => {
        if (wasPlayingBeforeHidden && audio.paused && !audio.ended && !audio.error) {
            setTimeout(() => {
                if (wasPlayingBeforeHidden && audio.paused && !audio.ended && !audio.error) {
                    audio.play().catch(() => {})
                }
                wasPlayingBeforeHidden = false
            }, 150)
        }
    }
    window.addEventListener("focus", onResume)
    window.addEventListener("resume", onResume as EventListener)

    return {
        async load(url) {
            if (loadedSourceUrl === url && audio.src) {
                return
            }
            // 换源后旧的挂起 seek 作废
            pendingSeekMs = null
            readyCancel = true
            readyPromise = null
            loadedSourceUrl = url
            const token = ++loadToken
            if (destroyed) {
                return
            }
            const playableUrl = await toSeekableSource(url)
            if (token !== loadToken || destroyed) {
                if (playableUrl !== url) {
                    URL.revokeObjectURL(playableUrl)
                }
                return
            }
            releaseBlobUrl()
            if (playableUrl !== url) {
                currentBlobUrl = playableUrl
            }
            audio.src = playableUrl
            audio.load()
            readyCancel = false
            // 元数据未就绪时设置 playbackRate 等价于改 defaultPlaybackRate，加载后仍生效
            audio.playbackRate = currentRate
        },
        async play() {
            resumeEqGraph()
            // 移动端 WebView 中，load() 尚未完成时 play() 会抛 AbortError。
            // 等待 canplay 事件确认媒体可播后再调用 play()。
            if (audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA && !readyPromise) {
                readyPromise = new Promise<void>((resolve, reject) => {
                    let timer: ReturnType<typeof setTimeout> | undefined
                    const onReady = () => {
                        cleanup()
                        if (readyCancel) return
                        resolve()
                    }
                    const onErr = () => {
                        cleanup()
                        if (readyCancel) return
                        resolve()
                    }
                    const cleanup = () => {
                        if (timer !== undefined) {
                            clearTimeout(timer)
                        }
                        audio.removeEventListener("canplay", onReady)
                        audio.removeEventListener("canplaythrough", onReady)
                        audio.removeEventListener("error", onErr)
                    }
                    // 已经 ready 了（事件在我们注册之前触发）
                    if (audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
                        cleanup()
                        resolve()
                        return
                    }
                    audio.addEventListener("canplay", onReady)
                    audio.addEventListener("canplaythrough", onReady)
                    audio.addEventListener("error", onErr)
                    timer = setTimeout(() => {
                        cleanup()
                        readyPromise = null
                        reject(new Error("在线音频加载超时"))
                    }, MEDIA_READY_TIMEOUT_MS)
                })
            }
            if (readyPromise) {
                await readyPromise
            }
            await audio.play()
        },
        pause() {
            audio.pause()
        },
        seek(positionMs, _opts) {
            if (!Number.isFinite(positionMs)) {
                return
            }
            // 元数据未就绪时时间轴还不存在，设置 currentTime 会被浏览器忽略，
            // 恢复进度会从头播放；挂起到 loadedmetadata 后再落地
            if (audio.readyState < HTMLMediaElement.HAVE_METADATA) {
                pendingSeekMs = Math.max(0, positionMs)
                return
            }
            pendingSeekMs = null
            const duration = safeDurationMs(audio)
            const nextSec =
                duration > 0
                    ? Math.min(Math.max(0, positionMs), duration) / 1000
                    : Math.max(0, positionMs) / 1000
            audio.currentTime = nextSec
            handlers.onTimeUpdate?.(audio.currentTime * 1000, duration)
        },
        setVolume(volume) {
            audio.volume = Math.min(1, Math.max(0, volume))
        },
        setMuted(muted) {
            audio.muted = muted
        },
        setSpeed(rate) {
            const clamped = Math.min(2, Math.max(0.5, rate))
            currentRate = clamped
            // WebView2/WKWebView 默认 preservePitch，变速不变调
            audio.playbackRate = clamped
        },
        setEq(gains, enabled) {
            if (!enabled) {
                // 旁路：graph 已建时增益归零等效平直；未建则 audio 直接输出，无需处理
                for (const filter of eqFilters) {
                    filter.gain.value = 0
                }
                return
            }
            ensureEqGraph()
            resumeEqGraph()
            for (let i = 0; i < eqFilters.length; i += 1) {
                eqFilters[i]!.gain.value = gains[i] ?? 0
            }
        },
        getPositionMs() {
            return audio.currentTime * 1000
        },
        getDurationMs() {
            return safeDurationMs(audio)
        },
        destroy() {
            destroyed = true
            loadToken += 1
            loadedSourceUrl = null
            releaseBlobUrl()
            document.removeEventListener("visibilitychange", onVisibilityChange)
            window.removeEventListener("focus", onResume)
            window.removeEventListener("resume", onResume as EventListener)

            audio.pause()
            audio.removeEventListener("timeupdate", onTimeUpdate)
            audio.removeEventListener("loadedmetadata", onLoadedMetadata)
            audio.removeEventListener("durationchange", onTimeUpdate)
            audio.removeEventListener("ended", onEnded)
            audio.removeEventListener("play", onPlay)
            audio.removeEventListener("pause", onPause)
            audio.removeEventListener("error", onError)
            audio.removeAttribute("src")
            audio.load()
            void eqContext?.close()
            eqContext = null
            eqFilters = []
        },
    }
}

/** @deprecated 使用 createHtml5Engine；保留别名兼容 */
const createAudioEngine = createHtml5Engine

function safeDurationMs(audio: HTMLAudioElement): number {
    if (!Number.isFinite(audio.duration) || audio.duration <= 0) {
        return 0
    }
    return audio.duration * 1000
}

export { createAudioEngine, createHtml5Engine }
export type { AudioEngine, AudioEngineHandlers }
