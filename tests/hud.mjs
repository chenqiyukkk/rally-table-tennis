import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { fixedCourt } from './court-fixture.mjs'

const dir = process.env.RALLY_SCREENSHOTS
const inspect = process.argv.includes('--inspect')
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [w, h, touch] of [
    [1280, 720],
    [390, 844, true],
    [844, 390, true],
    [568, 320, true],
    [320, 568, true],
    [390, 844],
    [600, 600],
    [800, 600],
    [960, 640],
    [1160, 690],
    [1920, 1080],
  ]) {
    const { p, errors } = await fixedCourt(browser, w, h, touch)
    const shot = async (name) => {
      if (dir) await p.screenshot({ path: dir + '/' + w + '-' + name + '.png', animations: 'disabled' })
    }
    const match = (a, b, receive = false) =>
      p.evaluate(
        ({ a, b, receive }) => {
          const { game: g, draw, dt } = window.courtTest()
          g.score = [a, b]
          g.server = receive ? -1 : 1
          g.ready()
          if (receive) {
            g.cpuStyle = 0
            g.beginToss()
            for (let i = 0; i < 1200 && (g.phase !== 'play' || g.elapsed < 0.28); i++) g.tick(dt)
          }
          draw(0.025)
        },
        { a, b, receive },
      )
    await match(0, 0)
    await shot('ready')
    await match(10, 8)
    await shot('match')
    if (!inspect) {
      assert.ok(await p.isVisible('#pressure'), 'match point should be visible on ' + w)
      assert.match(await p.innerText('#pressure'), /我方赛点/)
      assert.equal(await p.innerText('#me'), '10')
      assert.ok(await p.isHidden('#receiveTiming'))
    }
    await match(11, 11)
    if (!inspect) assert.match(await p.innerText('#pressure'), /平分/)
    await match(9, 10, true)
    await shot('receive')
    if (!inspect) {
      assert.match(await p.innerText('#pressure'), /对方赛点/)
      assert.equal(await p.isVisible('#receiveTiming'), true, w + ' incoming stroke')
      assert.equal(await p.isVisible('#cpuServe'), true)
      const issues = await p.evaluate(() => {
        const vis = (sel) => [...document.querySelectorAll(sel)].filter((e) => e.offsetWidth)
        const errors = []
        for (const el of vis(
          '#pressure,#me,#them,#scoreboard,#receiveTiming,#hint,#shot,#pause,#servePanel',
        )) {
          const r = el.getBoundingClientRect()
          if (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5)
            errors.push(el.id + ' offscreen')
          if (['pressure', 'me', 'them'].includes(el.id) && el.scrollWidth > el.clientWidth + 1)
            errors.push(el.id + ' clipped')
        }
        for (const panel of vis('#rally,#challengeServe,#readServe')) {
          const a = panel.getBoundingClientRect()
          if (a.left < -0.5 || a.right > innerWidth + 0.5) errors.push(panel.id + ' offscreen')
          for (const other of vis(
            '#scoreboard,nav button,#servePanel,#timing,#spinMonitor,#force,#challengeServe,#readServe',
          )) {
            if (panel === other) continue
            const b = other.getBoundingClientRect()
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
              errors.push(other.id + ' overlaps ' + panel.id)
          }
        }
        return errors
      })
      assert.deepEqual(issues, [], w + 'x' + h + ': ' + issues)
      if (w === 1280) {
        const read = await p.evaluate(() => {
          const { game: g, draw } = window.courtTest()
          const ball = { ...g.ball, x: 0.41, y: 1.1, z: 1.65, top: 0, vz: 4, vy: 0.1 }
          Object.assign(g, {
            phase: 'play',
            receiver: 1,
            remaining: 0,
            elapsed: 0.3,
            ball,
            samples: [{ ...ball, t: 0.31 }],
            held: { hand: 1, start: g.time - 0.2 },
          })
          Object.assign(g.human, { x: 0, z: 2.01 })
          Object.assign(g.motion, { speed: 0.8, up: 0.74, across: 0.6 })
          draw(0)
          const text = () => document.getElementById('powerText').textContent
          const loop = text()
          g.motion.across = 0.4
          draw(0)
          const high = text()
          g.tryReturn()
          return [loop, high, g.human.swing?.label]
        })
        assert.deepEqual(read, ['前冲弧圈', '高调弧圈', '高调弧圈'])
      }
      await p.evaluate(() => {
        const { game, draw } = window.courtTest()
        game.score = [5, 5]
        game.ready()
        game.rally = 4
        game.receiver = -1
        game.point(-1, '下旋未托起 · 下网')
        draw(0.02)
      })
      await shot('advice')
      assert.ok(await p.isVisible('#pointAdvice'))
      assert.match(await p.textContent('#pointAdvice'), /上刷/)
      assert.ok(
        await p.locator('#toast').evaluate((el) => {
          const r = el.getBoundingClientRect()
          const s = document.getElementById('scoreboard').getBoundingClientRect()
          return (
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.bottom <= innerHeight &&
            (r.top >= s.bottom || r.left >= s.right || r.right <= s.left)
          )
        }),
        'correction overlaps the score on ' + w,
      )
      await p.evaluate(() => {
        const { game, draw } = window.courtTest()
        game.assist = false
        document.getElementById('assist').checked = false
        draw(0)
      })
      assert.ok(await p.isHidden('#pointAdvice'))
      assert.ok(await p.isHidden('#receiveTiming'))
      await match(0, 0)
      assert.ok(await p.isHidden('#pressure'))
      assert.ok(await p.isHidden('#receiveTiming'))
    }
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log('Scoreboard, key points, receive timing and disabled assists passed.')
} finally {
  await browser.close()
}
