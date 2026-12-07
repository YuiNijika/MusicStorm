import { useEffect, useState } from "react"
import { ChevronLeft, CircleAlert, MessageSquarePlus, RotateCw } from "lucide-react"

import { PageTitle } from "@/components/music/page-title"
import {
    ISSUES_PAGE_URL,
    NEW_ISSUE_URL,
    fetchGithubIssues,
    type GithubIssue,
} from "@/lib/feedback/github"
import { openExternalUrl } from "@/lib/open-external"
import { isWebMode } from "@/lib/web-mode"

function formatDate(value: string): string {
    if (!value) {
        return ""
    }
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) {
        return ""
    }
    return date.toLocaleDateString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    })
}

function FeedbackPage({ onBack }: { onBack: () => void }) {
    const [issues, setIssues] = useState<GithubIssue[]>([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState("")
    const [attempt, setAttempt] = useState(0)

    useEffect(() => {
        const controller = new AbortController()
        setLoading(true)
        setError("")
        void fetchGithubIssues(controller.signal)
            .then((list) => {
                if (!controller.signal.aborted) {
                    setIssues(list)
                }
            })
            .catch((reason: unknown) => {
                if (!controller.signal.aborted) {
                    setError(
                        reason instanceof Error
                            ? reason.message
                            : "反馈列表加载失败，请重试",
                    )
                }
            })
            .finally(() => {
                if (!controller.signal.aborted) {
                    setLoading(false)
                }
            })
        return () => controller.abort()
    }, [attempt])

    return (
        <div className="space-y-5">
            <PageTitle
                title="反馈与提议"
                subtitle="问题与建议都在 GitHub Issues 里跟进"
                trailing={
                    <a
                        href="#/settings"
                        aria-label="返回设置"
                        title="返回设置"
                        onClick={(event) => {
                            if (
                                isWebMode() &&
                                (event.ctrlKey ||
                                    event.metaKey ||
                                    event.altKey ||
                                    event.shiftKey)
                            ) {
                                return
                            }
                            event.preventDefault()
                            onBack()
                        }}
                        className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-[background-color,color] hover:bg-[var(--surface-fill)] hover:text-foreground"
                    >
                        <ChevronLeft className="size-5" aria-hidden="true" />
                    </a>
                }
            />

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-fill)] px-4 py-3">
                <p className="text-[13px] text-muted-foreground">
                    {loading
                        ? "正在读取 GitHub Issues…"
                        : `共 ${issues.length} 条 · 来自 GitHub`}
                </p>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void openExternalUrl(ISSUES_PAGE_URL)}
                        className="h-8 cursor-pointer rounded-full px-3.5 text-[12px] font-medium text-muted-foreground transition-[background-color,color,transform] hover:bg-[var(--surface-fill-hover)] hover:text-foreground active:scale-[0.97] active:duration-[var(--duration-press)]"
                    >
                        在 GitHub 查看
                    </button>
                    <button
                        type="button"
                        onClick={() => void openExternalUrl(NEW_ISSUE_URL)}
                        className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--accent)] px-3.5 text-[12px] font-semibold text-[var(--accent-foreground)] transition-[filter,transform] hover:brightness-110 active:scale-[0.97] active:duration-[var(--duration-press)]"
                    >
                        <MessageSquarePlus className="size-3.5" aria-hidden="true" />
                        提议 / 反馈
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="space-y-2.5" aria-hidden="true">
                    {[0, 1, 2, 3].map((index) => (
                        <div
                            key={index}
                            className="h-[68px] animate-pulse rounded-2xl border border-[var(--border)] bg-[var(--surface-fill)]"
                        />
                    ))}
                </div>
            ) : error ? (
                <div className="flex flex-col items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-fill)] px-4 py-10 text-center">
                    <CircleAlert
                        className="size-6 text-destructive"
                        aria-hidden="true"
                    />
                    <p role="alert" className="text-[13px] text-muted-foreground">
                        {error}
                    </p>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={() => setAttempt((value) => value + 1)}
                            className="flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[var(--surface-fill-hover)] px-3.5 text-[12px] font-medium transition-[filter,transform] hover:brightness-110 active:scale-[0.97]"
                        >
                            <RotateCw className="size-3.5" aria-hidden="true" />
                            重试
                        </button>
                        <button
                            type="button"
                            onClick={() => void openExternalUrl(ISSUES_PAGE_URL)}
                            className="h-8 cursor-pointer rounded-full px-3.5 text-[12px] font-medium text-muted-foreground transition-[background-color,color] hover:bg-[var(--surface-fill-hover)] hover:text-foreground"
                        >
                            去 GitHub 看
                        </button>
                    </div>
                </div>
            ) : issues.length === 0 ? (
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-fill)] px-4 py-10 text-center text-[13px] text-muted-foreground">
                    还没有 issue，欢迎提第一条
                </div>
            ) : (
                <ul className="space-y-2.5">
                    {issues.map((issue) => (
                        <li key={issue.number}>
                            <a
                                href={issue.htmlUrl}
                                onClick={(event) => {
                                    event.preventDefault()
                                    void openExternalUrl(issue.htmlUrl)
                                }}
                                className="block cursor-pointer rounded-2xl border border-[var(--border)] bg-[var(--surface-fill)] px-4 py-3 transition-[background-color,transform] hover:bg-[var(--surface-fill-hover)] active:scale-[0.995]"
                            >
                                <div className="flex items-start gap-2">
                                    <span
                                        aria-hidden="true"
                                        className={
                                            issue.state === "open"
                                                ? "mt-1.5 size-2 shrink-0 rounded-full bg-[#3fb950]"
                                                : "mt-1.5 size-2 shrink-0 rounded-full bg-[#8b949e]"
                                        }
                                    />
                                    <span className="min-w-0 flex-1 truncate text-[14px] font-medium text-foreground">
                                        {issue.title}
                                    </span>
                                    {issue.comments > 0 ? (
                                        <span className="shrink-0 text-[12px] text-muted-foreground">
                                            {issue.comments} 条评论
                                        </span>
                                    ) : null}
                                </div>
                                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-muted-foreground">
                                    <span>#{issue.number}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{issue.author}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>{formatDate(issue.createdAt)}</span>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                        {issue.state === "open"
                                            ? "进行中"
                                            : "已关闭"}
                                    </span>
                                </div>
                                {issue.labels.length > 0 ? (
                                    <div className="mt-2 flex flex-wrap gap-1.5">
                                        {issue.labels.map((label) => (
                                            <span
                                                key={label.name}
                                                className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                                                style={{
                                                    backgroundColor: `#${label.color}22`,
                                                    color: `#${label.color}`,
                                                    boxShadow: `inset 0 0 0 1px #${label.color}55`,
                                                }}
                                            >
                                                {label.name}
                                            </span>
                                        ))}
                                    </div>
                                ) : null}
                            </a>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}

export { FeedbackPage }
