import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const { p, errors } = await fixedCourt(browser, 800, 600)
  const result = await p.evaluate(() => {
    const { frame, renderer, game: g, resetTime } = window.courtTest()
    const render = renderer.render
    // Exercise the real UI loop, keeping geometry updates but skipping GPU submission.
    renderer.render = () => {}
    const runs = []
    for (const fps of [15, 30, 60, 144, 240, 0]) {
      g.level = 1
      g.time = 0
      g.reset()
      g.server = 1
      g.ready()
      g.start(0.2)
      g.press(1)
      resetTime(0)
      if (fps) {
        for (let n = 1; n <= 2 * fps; n++) frame((n * 1000) / fps)
      } else {
        for (let i = 0; i < 2000; i += 100) for (const ms of [80, 88, 100]) frame(i + ms)
      }
      runs.push({
        fps,
        state: [g.phase, g.rally, g.time, g.elapsed, g.ball.x, g.ball.y, g.ball.z, g.ball.top],
      })
    }
    renderer.render = render
    return runs
  })
  const reference = result[0].state
  assert.deepEqual(reference.slice(0, 2), ['play', 1])
  for (const { fps, state } of result) assert.deepEqual(state, reference, 'FPS ' + fps)
  assert.deepEqual(errors, [])
  console.log('Same ball, position and spin at 15/30/60/144/240 Hz and a repeating 80 ms stall:', reference)
} finally {
  await browser.close()
}
