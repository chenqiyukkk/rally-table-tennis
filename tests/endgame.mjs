import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import { dismissUpdate } from './dismiss-update.mjs'

const dir = process.env.RALLY_SCREENSHOTS
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const touch of [false, true]) {
    const { p, errors, paint } = await fixedCourt(browser, touch ? 390 : 1366, touch ? 844 : 768, touch)
    const click = (selector) => (touch ? p.tap(selector) : p.click(selector))
    const shot = async (name) => {
      if (dir) await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
    }
    const stage = () =>
      p.evaluate(() => {
        const { game: g } = window.courtTest()
        return [g.endgame?.id ?? null, g.level, ...g.score, g.server, g.series.bestOf]
      })
    await click('#homeButton')
    await click('#homeSolo')
    const sizes = touch
      ? [
          [320, 568],
          [568, 320],
          [844, 390],
          [390, 844],
        ]
      : [
          [800, 600],
          [1024, 640],
          [1440, 900],
          [1366, 768],
        ]
    assert.equal(await p.locator('[data-endgame]').count(), 3)
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      await shot('solo-' + width)
      const broken = await p.evaluate(() => {
        const root = document.getElementById('soloMenu')
        return [root, ...root.querySelectorAll('button:not([hidden]),#endgameList')]
          .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
          .map((e) => [e.id || e.textContent, e.clientWidth, e.scrollWidth])
      })
      assert.deepEqual(broken, [], String(width) + ': ' + JSON.stringify(broken))
      if (touch)
        assert.ok(
          await p.evaluate(
            () =>
              document.querySelector('#endgameList').getBoundingClientRect().bottom <=
              document.querySelector('#soloMenu').getBoundingClientRect().bottom,
          ),
          'endgame cards visible at ' + width,
        )
    }
    await click('#soloLevels [data-level="0"]')
    await click('#formats [data-bo="5"]')
    await click('[data-endgame=save]')
    await paint()
    assert.deepEqual(await stage(), ['save', 0, 8, 10, -1, 1])
    assert.equal(await p.innerText('#pressure'), '对方赛点')
    await shot('save-' + (touch ? 'phone' : 'desktop'))
    await click('#pause')
    assert.ok(await p.isHidden('#difficulty'))
    assert.match(await p.innerText('#restart'), /重试本关/)
    await click('#restart')
    await paint()
    assert.deepEqual(await stage(), ['save', 0, 8, 10, -1, 1])
    const score = async (sides) =>
      p.evaluate((sides) => {
        const { game: g, draw, replay } = window.courtTest()
        for (const side of sides) {
          g.ready()
          replay.tape.capture(g, 0.13)
          g.start(0.22)
          for (let i = 0; i < 5; i++) replay.tape.capture(g, 0.13)
          g.point(side, '发球失误')
          replay.tape.capture(g, 0.13)
        }
        for (let i = 0; i < 7; i++) draw(0.1)
      }, sides)
    await score([-1])
    assert.ok(await p.isVisible('#matchResult'))
    assert.equal(await p.innerText('#rematch'), '重试本关')
    await click('#rematch')
    await paint()
    assert.deepEqual(await stage(), ['save', 0, 8, 10, -1, 1])
    await score([1, 1, 1, 1])
    assert.equal(await p.innerText('#resultTitle'), '挑战成功')
    assert.equal(await p.innerText('#recapTotal'), '本关 4 分')
    assert.ok(await p.isHidden('#ratingResult'))
    await shot('win-' + (touch ? 'phone' : 'desktop'))
    await click('#resultHome')
    await click('#homeSolo')
    assert.equal(await p.locator('[data-endgame=save]').getAttribute('data-cleared'), 'true')
    await click('#soloLevels [data-level="1"]')
    assert.equal(await p.locator('[data-endgame=save]').getAttribute('data-cleared'), 'false')
    await click('[data-endgame=hold]')
    await paint()
    await score([1])
    assert.match(await p.innerText('#rematch'), /平分抢二/)
    await click('#rematch')
    await paint()
    assert.deepEqual(await stage(), ['deuce', 1, 10, 10, 1, 1])
    await click('#homeButton')
    await click('#homeQuick')
    await paint()
    assert.deepEqual(await stage(), [null, 1, 0, 0, 1, 1], 'challenge leaves quick play untouched')
    await click('#pause')
    assert.ok(await p.isVisible('#difficulty'))
    assert.deepEqual(errors, [])
    await p.close()
  }
  // Play an actual point in the uninstrumented export. Only control
  // external clocks and shot variation, never the score or trajectories.
  const court = await browser.newPage({ viewport: { width: 960, height: 640 }, reducedMotion: 'reduce' })
  const errors = []
  court.on('pageerror', (e) => errors.push(e.message))
  await court.addInitScript(() => {
    const pending = []
    window.requestAnimationFrame = (fn) => pending.push(fn)
    window.advanceFrame = () => {
      window.frameTime = Math.max(window.frameTime ?? 0, performance.now()) + 1000 / 20
      for (const fn of pending.splice(0)) fn(window.frameTime)
    }
  })
  await court.goto(new URL('../index.html', import.meta.url).href)
  await dismissUpdate(court)
  await court.click('#homeSolo')
  await court.click('#soloLevels [data-level="0"]')
  await court.evaluate(() => {
    Math.random = () => 0.65
  })
  await court.click('[data-endgame=hold]')
  await court.evaluate(() => window.advanceFrame())
  await court.keyboard.press('Space')
  const advanceUntil = (predicate) =>
    court.evaluate((predicate) => {
      for (let i = 0; i < 160; i++) {
        window.advanceFrame()
        if (predicate === 'rally' && document.querySelector('#shot').textContent.startsWith('1 拍'))
          return true
        if (predicate === 'end' && document.querySelector('#matchResult').open) return true
      }
      return [
        document.querySelector('#me').innerText,
        document.querySelector('#them').innerText,
        document.querySelector('#shot').textContent,
        document.querySelector('#pointReason').textContent,
      ]
    }, predicate)
  assert.equal(await advanceUntil('rally'), true)
  await court.keyboard.down('f')
  assert.equal(await advanceUntil('end'), true)
  await court.keyboard.up('f')
  assert.equal(await court.innerText('#resultMine'), '11')
  assert.equal(await court.innerText('#resultTheirs'), '8')
  assert.match(await court.innerText('#reason'), /3 拍/)
  assert.ok(await court.isVisible('#recapMap'))
  await court.click('#recapMap')
  const placements = await court.innerText('#mapCount')
  assert.ok(Number(placements) > 0)
  await court.click('#mapClose')
  await court.waitForSelector('#saveReplay[data-store=saved]')
  await court.reload()
  await dismissUpdate(court)
  await court.click('#homeReplay')
  await court.waitForSelector('#libraryList .library-main')
  assert.match(await court.innerText('#libraryList'), /11∶8/)
  assert.match(await court.innerText('#libraryList'), /决胜时刻/)
  await court.click('.library-best')
  await court.waitForSelector('#replayDialog[open]')
  assert.equal(await court.inputValue('#replayPoint'), '0')
  await court.click('#replayMap')
  assert.equal(await court.innerText('#mapCount'), placements)
  await court.click('#mapClose')
  await court.click('#replayClose')
  await court.waitForSelector('#replayLibrary[open]')
  assert.deepEqual(errors, [])
  console.log(
    'Pressure starts, retry, four-point recap, marks and eight menu sizes passed. A real serve, F return and AI counter finished 11–8.',
  )
} finally {
  await browser.close()
}
