import type { LyricLine } from "@/lib/lyric/parse"

const LINE_HEAD = /^\[(\d+),(\d+)\]/
const WORD_MARK = /<(\d+),(\d+),?\d*>/g

/**
 * 汽水 KRC 歌词解析：`[句起ms,句长ms]<词偏移ms,词长ms,升调?>词…`
 * 输出与 LRC 解析一致的 LyricLine，供播放器歌词视图统一渲染。
 */
function parseQishuiKrc(content: string): LyricLine[] {
    if (!content || !content.trim()) return []
    const lines: LyricLine[] = []
    for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (!line) continue
        const head = LINE_HEAD.exec(line)
        if (!head) continue
        const start = Number(head[1])
        const rest = line.slice(head[0].length)
        const marks: Array<{ at: number; tagEnd: number; offset: number }> = []
        WORD_MARK.lastIndex = 0
        let match: RegExpExecArray | null
        while ((match = WORD_MARK.exec(rest))) {
            marks.push({
                at: match.index,
                tagEnd: match.index + match[0].length,
                offset: Number(match[1]),
            })
        }
        if (marks.length === 0) {
            const text = rest.trim()
            if (text) lines.push({ timeMs: start, text })
            continue
        }
        const words = marks.map((mark, index) => {
            const end = index + 1 < marks.length ? marks[index + 1]!.at : rest.length
            return rest.slice(mark.tagEnd, end)
        })
        const text = words.join("").trim()
        if (!text) continue
        lines.push({ timeMs: start, text })
    }
    lines.sort((a, b) => a.timeMs - b.timeMs)
    return lines
}

export { parseQishuiKrc }
