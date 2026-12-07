// 反馈与提议统一走 GitHub Issues：列表直接读 GitHub 公开接口，不需要自建后端

import { GITHUB_REPO_URL } from "@/lib/open-external"

const REPO_PATH = GITHUB_REPO_URL.replace(/^https:\/\/github\.com\//, "")
const ISSUES_API = `https://api.github.com/repos/${REPO_PATH}/issues`
const ISSUES_PAGE_URL = `${GITHUB_REPO_URL}/issues`
const NEW_ISSUE_URL = `${GITHUB_REPO_URL}/issues/new/choose`

type GithubIssueLabel = {
    name: string
    /** GitHub 给的是不带 # 的十六进制色，渲染时自己补 */
    color: string
}

type GithubIssue = {
    number: number
    title: string
    state: "open" | "closed"
    htmlUrl: string
    createdAt: string
    author: string
    comments: number
    labels: GithubIssueLabel[]
}

type RawIssue = {
    number?: number
    title?: string
    state?: string
    html_url?: string
    created_at?: string
    comments?: number
    user?: { login?: string } | null
    labels?: { name?: string; color?: string }[]
    pull_request?: unknown
}

async function fetchGithubIssues(signal?: AbortSignal): Promise<GithubIssue[]> {
    const response = await fetch(
        `${ISSUES_API}?state=all&per_page=30&sort=created&direction=desc`,
        {
            headers: { Accept: "application/vnd.github+json" },
            signal,
        },
    )
    if (response.status === 403 || response.status === 429) {
        throw new Error(
            "GitHub 接口触发了频率限制，稍后再试，或直接到 GitHub 查看",
        )
    }
    if (!response.ok) {
        throw new Error(`GitHub 返回 ${response.status}，暂时读不到 issues`)
    }
    const list = (await response.json()) as RawIssue[]
    if (!Array.isArray(list)) {
        throw new Error("GitHub 返回的数据格式不对")
    }
    return list
        .filter((item) => !item.pull_request && typeof item.number === "number")
        .map((item) => ({
            number: item.number as number,
            title: item.title ?? "（无标题）",
            state: item.state === "closed" ? "closed" : "open",
            htmlUrl: item.html_url ?? ISSUES_PAGE_URL,
            createdAt: item.created_at ?? "",
            author: item.user?.login ?? "ghost",
            comments: item.comments ?? 0,
            labels: (item.labels ?? [])
                .filter((label) => Boolean(label.name))
                .map((label) => ({
                    name: label.name as string,
                    color: label.color ?? "8b949e",
                })),
        }))
}

export { ISSUES_PAGE_URL, NEW_ISSUE_URL, fetchGithubIssues }
export type { GithubIssue, GithubIssueLabel }
