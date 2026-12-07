// 登录成功收尾的自动化测试：node --test frontend/tests/login-success.test.ts
// 契约对齐老版本：803 之后必须「提示 + 关窗」，任何资料接口异常都不能抛错。

import test from "node:test"
import assert from "node:assert/strict"

import { completeNeteaseLogin } from "../src/lib/netease/login-success.ts"

function createDeps(options: {
    loggedIn: boolean
    refresh?: () => Promise<{ nickname?: string } | null>
}) {
    const calls = {
        notify: 0,
        close: 0,
        refresh: 0,
    }
    let loggedIn = options.loggedIn
    return {
        calls,
        deps: {
            refresh: async () => {
                calls.refresh += 1
                return options.refresh ? options.refresh() : null
            },
            isLoggedIn: () => loggedIn,
            notify: () => {
                calls.notify += 1
            },
            close: () => {
                calls.close += 1
            },
        },
        setLoggedIn: (value: boolean) => {
            loggedIn = value
        },
    }
}

test("凭证已落库 + 资料接口抛错：仍然提示并关窗，不抛错", async () => {
    const h = createDeps({
        loggedIn: true,
        refresh: async () => {
            throw new Error("profile 接口 500")
        },
    })
    const result = await completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
    assert.equal(result.loggedIn, true)
})

test("凭证已落库 + 资料接口返回 null：仍然成功", async () => {
    const h = createDeps({ loggedIn: true, refresh: async () => null })
    const result = await completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
    assert.equal(result.loggedIn, true)
})

test("不等待资料接口就先给出反馈并关窗", async () => {
    let release: (() => void) | null = null
    const h = createDeps({
        loggedIn: true,
        refresh: () =>
            new Promise((resolve) => {
                release = () => resolve({ nickname: "阿八" })
            }),
    })
    const pending = completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
    release?.()
    await pending
})

test("凭证未落库 + 资料接口抛错：也不抛错，弹窗照样关（老版本行为）", async () => {
    const h = createDeps({
        loggedIn: false,
        refresh: async () => {
            throw new Error("network")
        },
    })
    const result = await completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
    assert.equal(result.loggedIn, false)
})

test("凭证未落库但资料接口拿到资料：成功", async () => {
    const h = createDeps({
        loggedIn: false,
        refresh: async () => ({ nickname: "阿八" }),
    })
    const result = await completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
    assert.equal(result.loggedIn, false)
})

test("资料接口期间写入凭证：判定为已登录", async () => {
    const h = createDeps({
        loggedIn: false,
        refresh: async () => {
            h.setLoggedIn(true)
            return null
        },
    })
    const result = await completeNeteaseLogin(h.deps)
    assert.equal(result.loggedIn, true)
})
