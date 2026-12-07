// 登录成功收尾的自动化测试：node --test frontend/tests/login-success.test.ts
// 重点是「凭证已落库」时必须无条件成功——资料接口抛错不能把成功吞掉。

import test from "node:test"
import assert from "node:assert/strict"

import {
    completeNeteaseLogin,
    MISSING_COOKIE_MESSAGE,
} from "../src/lib/netease/login-success.ts"

function createDeps(options: {
    loggedIn: boolean
    refresh?: () => Promise<{ nickname?: string } | null>
}) {
    const calls = { notify: 0, close: 0, refresh: 0, lastDescription: undefined as string | undefined }
    let loggedIn = options.loggedIn
    return {
        calls,
        deps: {
            refresh: async () => {
                calls.refresh += 1
                return options.refresh ? options.refresh() : null
            },
            isLoggedIn: () => loggedIn,
            notify: (description?: string) => {
                calls.notify += 1
                calls.lastDescription = description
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

test("凭证已落库：即使资料接口抛错也要弹成功并关窗", async () => {
    const h = createDeps({
        loggedIn: true,
        refresh: async () => {
            throw new Error("profile 接口 500")
        },
    })
    await completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
})

test("凭证已落库：资料接口返回 null 也算成功", async () => {
    const h = createDeps({ loggedIn: true, refresh: async () => null })
    await completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
})

test("凭证已落库：不等待资料接口就给出反馈", async () => {
    let releaseRefresh: (() => void) | null = null
    const h = createDeps({
        loggedIn: true,
        refresh: () =>
            new Promise((resolve) => {
                releaseRefresh = () => resolve({ nickname: "阿八" })
            }),
    })
    const pending = completeNeteaseLogin(h.deps)
    // refresh 还挂着，但反馈已经落地
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
    releaseRefresh?.()
    await pending
})

test("凭证未落库 + 资料接口抛错：抛明确原因，不弹成功", async () => {
    const h = createDeps({
        loggedIn: false,
        refresh: async () => {
            throw new Error("network")
        },
    })
    await assert.rejects(
        () => completeNeteaseLogin(h.deps),
        (error: Error) => error.message === MISSING_COOKIE_MESSAGE,
    )
    assert.equal(h.calls.notify, 0)
    assert.equal(h.calls.close, 0)
})

test("凭证未落库 + 资料接口拿到资料：成功并带昵称", async () => {
    const h = createDeps({
        loggedIn: false,
        refresh: async () => ({ nickname: "阿八" }),
    })
    await completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.lastDescription, "阿八")
    assert.equal(h.calls.close, 1)
})

test("凭证未落库但 refresh 期间写入：按成功处理", async () => {
    const h = createDeps({
        loggedIn: false,
        refresh: async () => {
            h.setLoggedIn(true)
            return null
        },
    })
    await completeNeteaseLogin(h.deps)
    assert.equal(h.calls.notify, 1)
    assert.equal(h.calls.close, 1)
})
