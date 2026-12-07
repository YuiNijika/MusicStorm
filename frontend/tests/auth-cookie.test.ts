// 凭证落库路径的自动化测试：node --test frontend/tests/auth-cookie.test.ts
// 这条链决定了「803 到了之后到底算不算登录成功」：
// 接口给的 cookie 串 -> setCookiesFromApi -> isNeteaseLoggedIn。
// 三种上游格式都必须能解析出 MUSIC_U。

import test from "node:test"
import assert from "node:assert/strict"

// 最小 localStorage 垫片：auth-cookie 只依赖 window.localStorage 与 document.cookie
class MemoryStorage {
    private map = new Map<string, string>()
    getItem(key: string): string | null {
        return this.map.has(key) ? this.map.get(key)! : null
    }
    setItem(key: string, value: string): void {
        this.map.set(key, String(value))
    }
    removeItem(key: string): void {
        this.map.delete(key)
    }
    clear(): void {
        this.map.clear()
    }
}

const storage = new MemoryStorage()
// 按浏览器语义实现 document.cookie：赋值即写入，Max-Age=0 视为删除
const cookies = new Map<string, string>()
;(globalThis as unknown as { window: unknown }).window = {
    localStorage: storage,
}
;(globalThis as unknown as { document: unknown }).document = {
    get cookie(): string {
        return [...cookies.entries()]
            .map(([name, value]) => `${name}=${value}`)
            .join("; ")
    },
    set cookie(raw: string) {
        const [pair, ...attributes] = raw.split(";")
        const separator = (pair ?? "").indexOf("=")
        if (separator <= 0) {
            return
        }
        const name = pair!.slice(0, separator).trim()
        const value = pair!.slice(separator + 1).trim()
        const expired = attributes.some((item) =>
            /max-age\s*=\s*0/i.test(item.trim()),
        )
        if (expired || value === "") {
            cookies.delete(name)
            return
        }
        cookies.set(name, value)
    },
}

const {
    clearNeteaseSession,
    getCookie,
    isNeteaseLoggedIn,
    pickLoginCookie,
    setCookiesFromApi,
} = await import("../src/lib/netease/auth-cookie.ts")

function reset(): void {
    storage.clear()
    cookies.clear()
}

test("标准 Set-Cookie 串：解析出 MUSIC_U 与 __csrf", () => {
    reset()
    setCookiesFromApi("MUSIC_U=abc123; __csrf=def456")
    assert.equal(isNeteaseLoggedIn(), true)
    assert.equal(getCookie("MUSIC_U"), "abc123")
    assert.equal(getCookie("__csrf"), "def456")
})

test("CloudMusicAPI 的 ;; 分隔格式", () => {
    reset()
    setCookiesFromApi("MUSIC_U=abc123;;__csrf=def456")
    assert.equal(isNeteaseLoggedIn(), true)
    assert.equal(getCookie("MUSIC_U"), "abc123")
})

test("带 Path/Domain 等属性、顺序靠后也能取到 MUSIC_U", () => {
    reset()
    setCookiesFromApi("NMTID=xyz; Path=/; HttpOnly;;MUSIC_U=abc123; Path=/;;__csrf=def456")
    assert.equal(isNeteaseLoggedIn(), true)
    assert.equal(getCookie("MUSIC_U"), "abc123")
})

test("没有 MUSIC_U 时不算登录", () => {
    reset()
    setCookiesFromApi("NMTID=xyz; __csrf=def456")
    assert.equal(isNeteaseLoggedIn(), false)
})

test("空串不改变登录态", () => {
    reset()
    setCookiesFromApi("   ")
    assert.equal(isNeteaseLoggedIn(), false)
})

test("清除会话后回到未登录", () => {
    reset()
    setCookiesFromApi("MUSIC_U=abc123; __csrf=def456")
    assert.equal(isNeteaseLoggedIn(), true)
    clearNeteaseSession()
    assert.equal(isNeteaseLoggedIn(), false)
})

test("check 响应 800 但带回 MUSIC_U：仍能取到登录 cookie", () => {
    const cookie = pickLoginCookie({
        code: 800,
        message: "二维码不存在或已过期",
        cookie: "MUSIC_U=abc123; Path=/; Max-Age=1",
    })
    assert.equal(cookie, "MUSIC_U=abc123; Path=/; Max-Age=1")
})

test("check 响应 803 且 cookie 在 data 里", () => {
    const cookie = pickLoginCookie({ code: 803, data: { cookie: "MUSIC_U=xyz" } })
    assert.equal(cookie, "MUSIC_U=xyz")
})

test("只有非 MUSIC_U 的 cookie 不算登录", () => {
    assert.equal(pickLoginCookie({ code: 801, cookie: "NMTID=1; __csrf=2" }), null)
})

test("MUSIC_U 藏在别的字段里也能挖出来", () => {
    assert.equal(
        pickLoginCookie({ code: 800, data: { note: "MUSIC_U=deep" } }),
        "MUSIC_U=deep",
    )
})
