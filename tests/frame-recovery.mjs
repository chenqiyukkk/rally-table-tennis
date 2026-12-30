import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const touch of [false, true]) {
    const { p, errors } = await fixedCourt(browser, touch ? 390 : 1280, touch ? 844 : 720, touch)
    await p.evaluate(() => {
      const api = window.courtTest()
      const { frame, game: g, renderer } = api
      g.score = [9, 10]
      g.server = -1
      g.ready()
      g.cpuStyle = 0
      g.beginToss()
      for (let i = 0; i < 1600 && (g.phase !== 'play' || g.elapsed < 0.16); i++) g.tick(api.dt)
      window.queued = [frame]
      window.reported = []
      window.reportError = (error) => window.reported.push(error.message)
      window.requestAnimationFrame = (fn) => {
        if (fn === frame) window.queued.push(fn)
        return 1
      }
      const paint = renderer.render.bind(renderer)
      window.draws = 0
      window.faults = 0
      renderer.render = (...args) => {
        if (window.faults > 0) {
          window.faults--
          throw Error('injected draw failure')
        }
        window.draws++
        return paint(...args)
      }
      window.originTime = performance.now()
      api.resetTime(window.originTime)
      window.step = (ms) => {
        const fn = window.queued.shift()
        let thrown = ''
        try {
          fn?.(window.originTime + ms)
        } catch (e) {
          thrown = e.message
        }
        const { game: g, replay, paused } = window.courtTest()
        return {
          draws: window.draws,
          scheduled: window.queued.length,
          thrown,
          paused,
          errors: window.reported.length,
          score: g.score,
          ball: [g.ball.x, g.ball.y, g.ball.z],
          time: g.time,
          clock: replay.tape.clock,
        }
      }
    })
    const step = (ms, n) =>
      p.evaluate(
        ([ms, n]) => {
          if (n != null) window.faults = n
          return window.step(ms)
        },
        [ms, n],
      )
    const a = await step(16, 1)
    assert.equal(a.scheduled, 1, 'A single failed paint must never stop the animation loop')
    assert.equal(a.errors, 1, 'preserve the original exception for developer diagnostics')
    assert.equal(a.thrown, '')
    assert.equal(a.draws, 0)
    const b = await step(60)
    assert.deepEqual({ ...b, draws: 0 }, a, 'the retry must not integrate or record the same frame twice')
    assert.equal(b.draws, 1)
    const c = await step(76)
    assert.ok(c.time > b.time)
    assert.equal(c.draws, 2)
    assert.ok(await p.isHidden('#menu'))
    // Two broken paints close together must put the player in control.
    const d = await step(92, 3)
    assert.equal(d.scheduled, 1)
    assert.ok(d.paused)
    assert.equal(d.errors, 2)
    assert.ok(await p.isVisible('#graphicsStatus'))
    assert.ok(await p.isVisible('#backHomeFromPause'))
    assert.ok(await p.isEnabled('#resume'))
    await p.click('#resume')
    assert.ok(await p.isVisible('#menu'), 'a failed retry must keep the escape route open')
    const e = await step(3000)
    assert.deepEqual(
      [e.scheduled, e.paused, e.clock, e.time, e.ball, e.score],
      [1, true, d.clock, d.time, d.ball, [9, 10]],
    )
    await p.evaluate(() => {
      window.faults = 0
    })
    await p.click('#resume')
    assert.ok(await p.isHidden('#graphicsStatus'))
    assert.ok(await p.isHidden('#menu'))
    assert.deepEqual(
      await p.evaluate(() => {
        const { game: g } = window.courtTest()
        return [g.time, g.score]
      }),
      [d.time, [9, 10]],
    )
    await p.evaluate(() => window.courtTest().resetTime(window.originTime + 3000))
    const f = await step(3016)
    assert.ok(f.time > d.time)
    assert.equal(f.scheduled, 1)
    assert.equal(f.paused, false)
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log(
    'Failed paints retained one RAF, reported the error, preserved the 9–10 rally and tape, retried without ticking, and recovered safely on desktop + touch.',
  )
} finally {
  await browser.close()
}
