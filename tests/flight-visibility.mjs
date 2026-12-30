import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const layouts = process.argv.includes('--small')
  ? [
      [320, 568],
      [350, 600],
    ]
  : [
      [320, 568],
      [350, 600],
      [360, 640],
      [375, 667],
      [390, 844],
      [568, 320],
      [844, 390],
      [768, 1024],
      [1280, 720],
    ]
const inspect = process.argv.includes('--inspect')
try {
  const { p, errors } = await fixedCourt(browser, 390, 844, true, {
    reducedMotion: process.argv.includes('--effects') ? 'no-preference' : 'reduce',
  })
  await p.evaluate(() => {
    window.flightLosses = []
    window.courtTest().renderer.domElement.addEventListener('webglcontextlost', () => {
      window.flightLosses.push([innerWidth, innerHeight])
    })
  })
  const results = []
  for (const [width, height] of layouts) {
    await p.setViewportSize({ width, height })
    // This fixture bypasses the normal frame loop. During GPU recovery draw()
    // leaves the last projected ball and controls in place. Never simulate a
    // new point against those stale coordinates. RAF is disabled by fixedCourt.
    await p.waitForFunction(
      () => !document.getElementById('resume').disabled && !window.courtTest().renderer.getContext().isContextLost(),
      null,
      { polling: 30 },
    )
    const result = await p.evaluate((inspect) => {
      window.dispatchEvent(new Event('resize'))
      Math.random = () => 0.5
      const driver = window
        .courtTest()
        .runTeam({ lineup: ['ma', 'gojo', 'sukuna', 'waixie'], first: 2, level: 1 })
      const { renderer, scene, game: g, camera, draw, localStep } = window.courtTest()
      const glDraw = renderer.render
      renderer.render = () => camera.updateMatrixWorld()
      let seed = 37967
      const gameRandom = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
      const ring = scene.getObjectByName('ball-focus')
      const els = [
        ...document.querySelectorAll(
          '#scoreboard,#teamMeter,body>header nav,#pointerHint,#rally,#timing,#spinMonitor,#servePanel,#touchStick,#touchCenter,#touchJump,#touchCrouch,#touchForehand,#touchBackhand,#skillCasts,#readServe,#smashCue,#skillDock,#challengeServe,#skillButton,#start,#force',
        ),
      ]
      const collisions = {},
        examples = {},
        hits = new Set()
      let frames = 0,
        edge = 0,
        obscured = 0
      const { innerWidth: w, innerHeight: h } = window
      for (let i = 0; i < 2000 && g.phase !== 'over'; i++) {
        Math.random = gameRandom
        driver.think()
        localStep(1 / 30)
        Math.random = () => 0.5
        draw(1 / 30)
        if (!ring.visible || g.phase !== 'play') continue
        const b = g.ball
        if (Math.abs(b.z) > 2.75 || b.y < 0.18 || Math.abs(b.x) > 1.75) continue
        const proj = ring.position.clone().project(camera)
        const x = (proj.x + 1) * w * 0.5,
          y = (1 - proj.y) * h * 0.5
        frames++
        hits.add(g.score.join('-') + '-' + g.rally)
        if (x < 6 || x > w - 6 || y < 6 || y > h - 6) {
          edge++
          continue
        }
        for (const e of els) {
          const r = e.getBoundingClientRect()
          if (!r.width || !r.height || x < r.left || y < r.top || x > r.right || y > r.bottom) continue
          const id = e.id || e.tagName
          collisions[id] = (collisions[id] ?? 0) + 1
          examples[id] ??= []
          if (examples[id].length < 8)
            examples[id].push([
              Math.round(x),
              Math.round(y),
              i,
              g.rally,
              g.doubles.active,
              Math.round(b.z * 100),
              g.queue?.hand || g.held?.hand || 0,
            ])
          if (inspect) {
            renderer.render = glDraw
            draw(0)
            return { w, h, frames, first: id, examples }
          }
          obscured++
          break
        }
      }
      renderer.render = glDraw
      if (renderer.getContext().isContextLost()) throw new Error('WebGL interrupted the flight sample at ' + w + 'x' + h)
      return { w, h, frames, hits: hits.size, obscured, edge, collisions, examples }
    }, inspect)
    console.log(JSON.stringify(result))
    assert.deepEqual([result.w, result.h], [width, height])
    if (inspect && result.first && process.env.RALLY_SCREENSHOTS)
      await p.screenshot({
        path: process.env.RALLY_SCREENSHOTS + '/' + width + '-blocked.png',
        animations: 'disabled',
      })
    results.push(result)
  }
  // Present once more so an interrupted final landscape frame cannot look
  // like success just because the next operation would close the browser.
  await p.setViewportSize({ width: 390, height: 844 })
  await p.screenshot({ animations: 'disabled' })
  assert.deepEqual(await p.evaluate(() => window.flightLosses), [])
  assert.ok(await p.evaluate(() => !window.courtTest().renderer.getContext().isContextLost()))
  assert.deepEqual(errors, [])
  if (!inspect)
    for (const r of results) {
      assert.ok(r.frames > 250)
      assert.equal(r.obscured, 0)
    }
} finally {
  await browser.close()
}
