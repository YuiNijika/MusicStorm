// 二维码登录状态机的自动化测试：node --test frontend/tests/qr-login.test.ts
// 覆盖「登录成功后二维码还在刷新」这一类回归：旧轮询链必须彻底失效，
// UI 因状态回到 idle 再次触发 start 也不能开出新会话。

import test from "node:test"
import assert from "node:assert/strict"

import {
    createQrLoginController,
    type QrUiState,
} from "../src/lib/netease/qr-login-machine.ts"

type Deferred<T> = {
    promise: Promise<T>
    resolve: (value: T) => void
    reject: (reason?: unknown) => void
}

function deferred<T>(): Deferred<T> {
    let resolve!: (value: T) => void
    let reject!: (reason?: unknown) => void
    const promise = new Promise<T>((res, rej) => {
        resolve = res
        reject = rej
    })
    return { promise, resolve, reject }
}

const flush = () => new Promise<void>((resolve) => setImmediate(resolve))

function createHarness(
    options: { failSuccess?: boolean; loggedIn?: boolean } = {},
) {
    let loggedIn = options.loggedIn ?? false
    const timers = new Map<number, () => void>()
    const created: string[] = []
    const polled: string[] = []
    const states: QrUiState[] = []
    const polls: Deferred<number>[] = []
    let timerSeq = 1
    let clock = 1_000_000
    let sessionSeq = 0
    let successCount = 0

    const controller = createQrLoginController({
        createSession: async () => {
            sessionSeq += 1
            const key = `k${sessionSeq}`
            created.push(key)
            return { key, qrimg: `img:${key}` }
        },
        poll: (key) => {
            polled.push(key)
            const pending = deferred<number>()
            polls.push(pending)
            return pending.promise
        },
        onSuccess: () => {
            successCount += 1
            if (options.failSuccess) {
                throw new Error("没有拿到 MUSIC_U")
            }
        },
        onState: (state) => states.push(state),
        isLoggedIn: () => loggedIn,
        now: () => clock,
        intervalMs: 1_000,
        setTimeoutFn: (handler) => {
            const id = timerSeq++
            timers.set(id, handler)
            return id
        },
        clearTimeoutFn: (id) => {
            timers.delete(id)
        },
    })

    /** 触发当前挂着的定时器（应当只有一个） */
    function fireTimer(): void {
        assert.ok(timers.size >= 1, "没有待触发的轮询定时器")
        const [id, handler] = [...timers.entries()][0]!
        timers.delete(id)
        handler()
    }

    return {
        controller,
        setLoggedIn: (value: boolean) => {
            loggedIn = value
        },
        advance: (ms: number) => {
            clock += ms
        },
        created,
        polled,
        states,
        polls,
        timers,
        fireTimer,
        get successCount() {
            return successCount
        },
        lastState: () => states[states.length - 1],
    }
}

test("start 只创建一次会话，并进入等待扫码", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    assert.deepEqual(h.created, ["k1"])
    assert.equal(h.lastState()?.kind, "waiting")
    assert.equal(h.timers.size, 1)
})

test("重复 start（StrictMode 双 effect）不会开出第二个会话", async () => {
    const h = createHarness()
    h.controller.start()
    h.controller.start()
    h.controller.start()
    await flush()
    assert.deepEqual(h.created, ["k1"])
    assert.equal(h.timers.size, 1)
})

test("802 更新提示并继续轮询", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.polls[0]!.resolve(802)
    await flush()
    const state = h.lastState()
    assert.equal(state?.kind, "waiting")
    assert.match(state?.kind === "waiting" ? state.hint : "", /确认/)
    assert.equal(h.timers.size, 1)
    assert.deepEqual(h.created, ["k1"])
})

test("803 只回调一次，且 UI 回到 idle 后再 start 也不会重新生成二维码", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.polls[0]!.resolve(803)
    await flush()

    assert.equal(h.successCount, 1)
    assert.equal(h.lastState()?.kind, "idle")
    assert.equal(h.timers.size, 0, "成功后不应再有轮询定时器")

    // 弹窗此时可能因为 kind 变 idle 再触发一次 start（历史 bug 的触发点）
    h.controller.start()
    h.controller.start()
    await flush()
    assert.deepEqual(h.created, ["k1"], "登录成功后不得再创建会话")
    assert.equal(h.successCount, 1)
    assert.equal(h.timers.size, 0)
})

test("会话被作废后，旧轮询链返回 800 不能开出新二维码", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    assert.equal(h.polls.length, 1)

    // 关闭面板 / 重置，旧请求仍在途中
    h.controller.reset()
    h.polls[0]!.resolve(800)
    await flush()

    assert.deepEqual(h.created, ["k1"], "旧链不得触发新会话")
    assert.equal(h.timers.size, 0)
})

test("会话被作废后，旧轮询链返回 803 不能回调成功", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.controller.reset()
    h.polls[0]!.resolve(803)
    await flush()

    assert.equal(h.successCount, 0)
    assert.equal(h.lastState()?.kind, "idle")
})

test("当前链收到 800（二维码过期）会重开一张", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.advance(20_000)
    h.polls[0]!.resolve(800)
    await flush()

    assert.deepEqual(h.created, ["k1", "k2"])
    assert.equal(h.lastState()?.kind, "waiting")
    assert.equal(h.timers.size, 1)
})

test("onSuccess 抛错时进入 error，并且刷新按钮仍可用", async () => {
    const h = createHarness({ failSuccess: true })
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.polls[0]!.resolve(803)
    await flush()

    const state = h.lastState()
    assert.equal(state?.kind, "error")
    assert.match(state?.kind === "error" ? state.message : "", /MUSIC_U/)

    h.controller.refresh()
    await flush()
    assert.deepEqual(h.created, ["k1", "k2"], "报错后应能重新扫码")
})

test("已登录（done）状态下 refresh 不做事", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.polls[0]!.resolve(803)
    await flush()

    h.controller.refresh()
    await flush()
    assert.deepEqual(h.created, ["k1"])
})

test("stop 之后在途请求的结果被丢弃，且不再排定时器", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.controller.stop()
    h.polls[0]!.resolve(802)
    await flush()

    assert.equal(h.timers.size, 0)
    assert.deepEqual(h.created, ["k1"])
})

test("reset 之后可以重新开始（关闭再打开弹窗）", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.polls[0]!.resolve(803)
    await flush()

    h.controller.reset()
    h.controller.start()
    await flush()
    assert.deepEqual(h.created, ["k1", "k2"])
})

test("800 但凭证已落库：按成功处理，不再生成新二维码", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()

    // 手机端已确认、cookie 已写入，但 803 那次检查丢了，下一次拿到 800
    h.setLoggedIn(true)
    h.advance(20_000)
    h.polls[0]!.resolve(800)
    await flush()

    assert.equal(h.successCount, 1)
    assert.deepEqual(h.created, ["k1"], "不得再开新码")
    assert.equal(h.lastState()?.kind, "idle")
    assert.equal(h.timers.size, 0)
})

test("800 且未登录：超过节流间隔后重开一张", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.advance(20_000)
    h.polls[0]!.resolve(800)
    await flush()

    assert.deepEqual(h.created, ["k1", "k2"])
    assert.equal(h.successCount, 0)
})

test("800 来得太快（<15s）不自动重开，转为提示手动刷新", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    h.fireTimer()
    await flush()
    h.advance(3_000)
    h.polls[0]!.resolve(800)
    await flush()

    assert.deepEqual(h.created, ["k1"], "节流内不得再建码")
    assert.equal(h.lastState()?.kind, "error")
    assert.match(
        h.lastState()?.kind === "error" ? h.lastState()!.message : "",
        /稍候/,
    )
    assert.equal(h.timers.size, 0)
})

test("自动重开超过 3 次后要求手动刷新", async () => {
    const h = createHarness()
    h.controller.start()
    await flush()
    for (let i = 0; i < 4; i += 1) {
        h.fireTimer()
        await flush()
        h.advance(20_000)
        h.polls[i]!.resolve(800)
        await flush()
    }
    assert.equal(h.created.length, 4, "最多 1 次初始 + 3 次自动重开")
    assert.equal(h.lastState()?.kind, "error")
    assert.match(
        h.lastState()?.kind === "error" ? h.lastState()!.message : "",
        /手动/,
    )
})
