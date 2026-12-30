import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import { mkdir } from 'node:fs/promises'
const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const failures = []
  let checks = 0
  for (const touch of [true, false]) {
    const { p, errors } = await fixedCourt(browser, 390, 844, touch)
    await p.evaluate(() => {
      const { runTeam } = window.courtTest()
      runTeam({ shared: true, level: 1, first: 2, lineup: ['ma', 'dazuo', 'fan', 'captain'] })
    })
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [480, 1080],
      [600, 820],
      [1024, 768],
      [844, 390],
      [568, 320],
      [1280, 720],
    ]) {
      await p.setViewportSize({ width, height })
      const cases = await p.evaluate(() => {
        window.dispatchEvent(new Event('resize'))
        const { game: g, localTable, draw, camera, localStep } = window.courtTest()
        const m = localTable.match
        const issues = []
        function test(name, x, y, z, pad) {
          const v = camera.position.clone().set(x, y, z).project(camera)
          const left = (v.x + 1) * innerWidth * 0.5,
            top = (1 - v.y) * innerHeight * 0.5
          const reserved = ['scoreboard', 'teamMeter', 'rally', 'pressure', 'pointerHint']
          const zone = reserved.find((id) => {
            const e = document.getElementById(id),
              r = e.getBoundingClientRect()
            return (
              r.width &&
              left + pad > r.left &&
              left - pad < r.right &&
              top + pad > r.top &&
              top - pad < r.bottom
            )
          })
          if (zone || left - pad < 0 || left + pad > innerWidth || top - pad < 0 || top + pad > innerHeight)
            issues.push({
              name,
              zone: zone ?? 'edge',
              left: Math.round(left),
              top: Math.round(top),
              server: m.server,
              phase: g.phase,
            })
        }
        for (const first of [0, 1, 3, 2]) {
          m.first = first
          m.ready()
          localStep(0)
          g.score = [10, 10]
          draw(0)
          for (const [seat, player] of [g.human, g.ai, g.partner, g.rivalPartner].entries())
            test('head' + seat, player.x, 1.62, player.z, 8)
          test('ball', g.ball.x, g.ball.y, g.ball.z, 7)
          m.input(first, { op: 'charge' })
          m.input(first, { op: 'toss' })
          localStep(0)
          g.score = [10, 10]
          g.ball.y = 2.97
          g.ball.vy = -0.2
          draw(0)
          test('toss', g.ball.x, g.ball.y, g.ball.z, 7)
          const box = (id) => document.getElementById(id).getBoundingClientRect()
          const r = box('rally')
          for (const key of ['teamMeter', 'scoreboard']) {
            const b = box(key)
            if (
              r.width &&
              b.width &&
              b.top < r.bottom &&
              r.top < b.bottom &&
              b.left < r.right &&
              r.left < b.right
            )
              issues.push({ name: 'rally overlaps ' + key })
          }
          g.ball.y = 1.1
          draw(0)
          const gate = camera.projectionMatrix.elements.slice()
          g.phase = 'play'
          g.rally = 1
          draw(0)
          if (gate.some((n, i) => Math.abs(n - camera.projectionMatrix.elements[i]) > 1e-5))
            issues.push({ name: 'abrupt zoom' })
          for (const z of [-1.37, 1.37]) for (const x of [-0.7625, 0.7625]) test('table', x, 0.76, z, 3)
        }
        m.ready()
        localStep(0)
        draw(0)
        return issues
      })
      if (dir)
        await p.screenshot({
          path: dir + '/' + (touch ? 'touch-' : 'desktop-') + width + '.png',
          animations: 'disabled',
        })
      checks += 40
      if (cases.length) {
        console.log({
          touch,
          width,
          failed: cases.length,
          types: [...new Set(cases.map((i) => i.name + ' ' + i.zone))],
          first: cases[0],
        })
        failures.push(...cases)
      }
    }
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log('Shared doubles head / ball / table projections', checks, 'occluded', failures.length)
  assert.equal(failures.length, 0)
} finally {
  await browser.close()
}
