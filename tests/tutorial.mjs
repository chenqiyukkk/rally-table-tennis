import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const inspect = process.argv.includes('--inspect')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [width, height, touch, blocked] of [
    [1100, 670, false, false],
    [800, 600, false, false],
    [390, 844, true, false],
    [320, 568, true, false],
    [568, 320, true, false],
    [844, 390, true, false],
    [1000, 650, false, true],
  ]) {
    const { p, errors, paint } = await fixedCourt(browser, width, height, touch)
    await p.click('#homeButton')
    if (blocked)
      await p.evaluate(() => {
        const canvas = document.getElementById('coachDemo')
        canvas.getContext = () => null // secondary WebGL context unavailable
      })
    await p.click('#homeTutorial')
    await paint()
    if (blocked) assert.ok(await p.isHidden('#coachScreen'))
    const snap = async (label) => {
      const issues = await p.evaluate(() => {
        const panel = document.getElementById('lessonPanel'),
          bounds = panel.getBoundingClientRect()
        return [panel, ...panel.querySelectorAll('button, p, b, #lessonFlow span')]
          .filter((e) => {
            const r = e.getBoundingClientRect()
            if (!r.width) return false
            return (
              e.scrollHeight > e.clientHeight + 3 ||
              e.scrollWidth > e.clientWidth + 1 ||
              r.top < 0 ||
              r.bottom > innerHeight + 1 ||
              r.left < 0 ||
              r.right > innerWidth + 1 ||
              (e.tagName === 'P' && r.bottom > bounds.bottom + 2)
            )
          })
          .map((e) => [e.id, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])
      })
      if (dir) await p.screenshot({ path: dir + '/' + width + '-' + label + '.png', animations: 'disabled' })
      if (inspect) console.log({ width, label, issues })
      else assert.deepEqual(issues, [], [width, label, JSON.stringify(issues)].join(' '))
    }
    const stage = () => p.getAttribute('#lessonPanel', 'data-step')
    const status = () => p.innerText('#lessonStatus')
    await snap('start')
    await p.keyboard.press('a')
    await p.keyboard.press('d')
    await paint()
    assert.match(await status(), /2 \/ 2/)
    if (!touch) await p.keyboard.press('Space')
    else await p.tap('#lessonNext')
    await paint()
    assert.equal(
      await p.innerText('#lessonTitle'),
      '正手攻球',
      'a completed lesson must advance with Space or the touch button',
    )
    await snap('attack')
    const run = async (action, ticks = 0) =>
      p.evaluate(
        ({ action, ticks }) => {
          const { game: g, draw, dt } = window.courtTest()
          if (action === 'feed') g.beginToss()
          if (action === 'hold') g.press(g.currentLesson.hand)
          if (action === 'release') g.release(g.currentLesson.hand)
          for (let i = 0; i < ticks && g.phase !== 'point'; i++) g.tick(dt)
          draw(0.01)
        },
        { action, ticks },
      )
    await run('feed', 75)
    assert.ok(await p.isVisible('#lessonFlow'))
    assert.equal(await stage(), 'wait')
    await run('hold', 7)
    assert.equal(await stage(), 'wind')
    await run('', 35)
    assert.equal(await stage(), 'swing')
    assert.match(await status(), /松/)
    await snap('swing')
    await run('release', 3)
    assert.equal(await stage(), 'queued')
    await run('', 35)
    assert.match(await status(), /已击球/)
    await run('', 700)
    assert.match(await status(), /有效回球 1/)
    await run('feed', 100)
    await run('hold', 12)
    await run('release', 710)
    assert.match(await status(), /蓄力太短/)
    await snap('correction')
    await p.evaluate(() => window.courtTest().game.next(3))
    await run('feed', 75)
    await run('hold', 35)
    assert.match(await status(), /上刷|上滑/)
    await snap('brush')
    await p.evaluate(() => {
      const { game: g } = window.courtTest()
      g.next(9)
      g.beginToss()
    })
    await run('', 38)
    assert.equal(await stage(), 'wind')
    await p.evaluate(() => window.courtTest().game.releaseToss())
    await run('hold', 5)
    assert.equal(await stage(), 'toss')
    await snap('toss')
    await run('', 111)
    assert.equal(await stage(), 'swing')
    await run('', 710)
    assert.match(await status(), /扫/)
    await snap('hook')
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log(
    'Tutorial stroke pacing, gate sequence, serve sweep, retry and 7 layouts including secondary context denial passed.',
  )
} finally {
  await browser.close()
}
