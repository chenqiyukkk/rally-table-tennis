import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const inspect = process.argv.includes('--inspect')
try {
  for (const touch of [false, true]) {
    const { p, errors } = await fixedCourt(browser, touch ? 390 : 1280, touch ? 844 : 720, touch, {
      reducedMotion: 'no-preference',
    })
    const stats = await p.evaluate(() => {
      const { game: g, draw, frame, renderer, runTeam, resetTime } = window.courtTest()
      const record = new MutationObserver(() => {})
      const measure = (f, n) => {
        f(0)
        f(0)
        record.observe(document.body, {
          subtree: true,
          childList: true,
          attributes: true,
          attributeOldValue: true,
        })
        const counts = {}
        let changes = 0
        for (let i = 0; i < n; i++) {
          f(i + 1)
          const list = record.takeRecords()
          for (const r of list) {
            const k =
              (r.target.id || r.target.parentElement?.id || r.target.className || r.target.tagName) +
              ' ' +
              (r.attributeName ?? 'text')
            counts[k] = (counts[k] ?? 0) + 1
          }
          changes += list.length
        }
        record.disconnect()
        return {
          changes,
          details: Object.fromEntries(
            Object.entries(counts)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 12),
          ),
        }
      }
      const original = renderer.render
      renderer.render = (scene, camera) => {
        scene.updateMatrixWorld()
        camera.updateMatrixWorld()
      }
      try {
        g.reset(1)
        const ready = measure(() => draw(0), 60)
        g.start(0.32)
        const toss = measure(() => draw(0), 60)
        g.phase = 'play'
        g.receiver = 1
        g.rally = 1
        g.server = -1
        g.remaining = 1
        Object.assign(g.ball, { x: 0.27, y: 1.25, z: 0.39, vz: 5, top: -66 })
        const receive = measure(() => draw(0), 60)
        g.score = [10, 4]
        g.point(1, '二跳未接')
        for (let i = 0; i < 160 && !document.getElementById('matchResult').open; i++) draw(0.05)
        if (!document.getElementById('matchResult').open) throw Error('result not visible')
        resetTime(0)
        const result = measure((i) => frame((i * 1000) / 60), 120)
        const bot = runTeam({ lineup: ['gojo', 'ma', 'sukuna', 'waixie'], level: 1, first: 0 })
        const doubles = measure(() => draw(0), 60)
        resetTime(0)
        const active = measure((i) => {
          bot.think()
          frame((i * 1000) / 30)
        }, 900)
        return { ready, toss, receive, result, doubles, active }
      } finally {
        renderer.render = original
      }
    })
    console.log(touch ? 'touch' : 'desktop', JSON.stringify(stats))
    assert.deepEqual(errors, [])
    if (!inspect) {
      for (const [label, values] of Object.entries(stats)) {
        if (label === 'active') continue
        assert.ok(
          values.changes <= 3,
          label + ' idle HUD should stay unchanged ' + JSON.stringify(values.details),
        )
      }
    }
    await p.close()
  }
} finally {
  await browser.close()
}
