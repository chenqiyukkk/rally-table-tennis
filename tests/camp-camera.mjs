import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const dir = process.env.RALLY_SCREENSHOTS
const blocked = []
try {
  const { p, errors } = await fixedCourt(browser, 390, 844, true)
  await p.tap('#homeButton')
  await p.tap('#homeCamp')
  await p.tap('#campModes [data-value="precision"]')
  await p.tap('#campStart')
  let checks = 0
  for (const [width, height] of [
    [320, 568],
    [360, 640],
    [375, 812],
    [390, 844],
    [430, 932],
    [600, 820],
    [768, 1024],
  ]) {
    await p.setViewportSize({ width, height })
    const result = await p.evaluate(() => {
      dispatchEvent(new Event('resize'))
      const { game: g, draw, camera, frame } = window.courtTest()
      frame(performance.now())
      const bad = []
      let checks = 0
      const test = (label, x, y, z, size = 0) => {
        const v = camera.position.clone().set(x, y, z).project(camera)
        const sx = ((v.x + 1) * innerWidth) / 2,
          sy = ((1 - v.y) * innerHeight) / 2
        checks++
        const occluder = [
          'campBoard',
          'servePanel',
          'pause',
          'view',
          'homeButton',
          'touchStick',
          'touchCenter',
        ].find((id) => {
          const r = document.getElementById(id).getBoundingClientRect()
          return (
            r.width && sx > r.left - size && sx < r.right + size && sy > r.top - size && sy < r.bottom + size
          )
        })
        if (occluder || sx < size || sx > innerWidth - size || sy < size || sy > innerHeight - size)
          bad.push([g.athleteId, g.kind, g.phase, label, Math.round(sx), Math.round(sy), occluder || 'edge'])
      }
      for (const id of ['ma', 'dazuo'])
        for (const kind of [0, 1, 2, 3]) {
          g.athleteId = id
          g.kind = kind
          g.arm()
          const p = g.human
          function scan() {
            draw(0)
            test('ball', g.ball.x, g.ball.y, g.ball.z, 6)
            test('head', p.x, 1.68, p.z, 8)
            test('bat', p.x + g.direction * 0.32, 1.02, p.z - 0.3, 10)
            for (const x of [-0.7625, 0.7625]) {
              for (const z of [-1.37, 1.37]) test('corner', x, 0.76, z, 2)
            }
            if (g.phase === 'ready') test('feet', p.x, 0.02, p.z + 0.22, 2)
          }
          scan()
          g.start(0.8)
          g.ball.y = 2.82
          g.ball.vy = -0.12
          scan()
        }
      g.athleteId = 'ma'
      g.kind = 0
      g.arm()
      draw(0)
      return { checks, bad }
    })
    if (dir) await p.screenshot({ path: dir + '/' + width + '-camp.png' })
    console.log(width, result.checks, result.bad.length, JSON.stringify(result.bad.slice(0, 3)))
    checks += result.checks
    blocked.push(...result.bad)
  }
  console.log(checks, 'projections,', blocked.length, 'covered')
  assert.deepEqual(errors, [])
  assert.equal(blocked.length, 0, JSON.stringify(blocked.slice(0, 6)))
} finally {
  await browser.close()
}
