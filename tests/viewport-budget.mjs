// Detect layout thrashing in a burst of synchronous mobile render updates.
// Real frames still need a style/layout pass at presentation. We measure only
// forced layouts before that pass, with the same four-player clocks and HUD.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const { p, errors } = await fixedCourt(browser, 390, 844, true)
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('Performance.enable')
  // A frame can start after rotation but before the window resize listener.
  // Hold back that notification so this race is deterministic in Chrome.
  await p.evaluate(() => window.addEventListener('resize', (e) => e.stopImmediatePropagation(), true))
  const metrics = async () =>
    Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((v) => [v.name, v.value]))
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [320, 568],
  ]) {
    await p.setViewportSize({ width, height })
    const aspect = await p.evaluate(() => {
      const { camera, frame, resetTime } = window.courtTest()
      resetTime(0)
      frame(16)
      return camera.aspect
    })
    assert.ok(Math.abs(aspect - width / height) < 0.0001, 'rotation must resize the court on its first frame')
    const before = await metrics()
    const stats = await p.evaluate(() => {
      let seed = 9401
      Math.random = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
      const { runTeam, resetTime, renderer } = window.courtTest()
      const me = runTeam({ lineup: ['ma', 'gojo', 'sukuna', 'waixie'], level: 1, first: 2 })
      const { game: g, frame } = window.courtTest()
      const original = renderer.render
      renderer.render = (scene, camera) => {
        camera.updateMatrixWorld()
        scene.updateMatrixWorld()
      }
      const tags = new Set()
      let strokes = 0
      try {
        resetTime(0)
        for (let i = 1; i <= 720; i++) {
          me.think()
          frame((i * 1000) / 30)
          tags.add(g.doubles.active)
          strokes = Math.max(strokes, g.rally)
        }
      } finally {
        renderer.render = original
      }
      return { seats: tags.size, strokes }
    })
    const after = await metrics()
    const layouts = after.LayoutCount - before.LayoutCount
    const styles = after.RecalcStyleCount - before.RecalcStyleCount
    console.log({ width, ...stats, layouts, styles })
    assert.ok(stats.seats === 4 && stats.strokes > 1)
    assert.ok(layouts < 70 && styles < 180, 'viewport reads are forcing layout on a live touch court')
    const geometry = await p.evaluate(() => {
      const b = document.getElementById('touchStick').getBoundingClientRect()
      const { camera, renderer } = window.courtTest()
      return (
        b.width > 20 &&
        b.left >= 0 &&
        b.bottom <= innerHeight + 1 &&
        Math.abs(camera.aspect - renderer.domElement.width / renderer.domElement.height) < 0.01
      )
    })
    assert.ok(geometry, 'touch controls and perspective follow orientation')
    assert.deepEqual(errors, [])
  }
} finally {
  await browser.close()
}
