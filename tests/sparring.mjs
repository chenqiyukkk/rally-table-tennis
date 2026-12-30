import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import { dismissUpdate } from './dismiss-update.mjs'
import { pathToFileURL } from 'node:url'

const dir = process.env.RALLY_SCREENSHOTS
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const touch of [false, true]) {
    const { p, errors, paint } = await fixedCourt(browser, touch ? 390 : 1366, touch ? 844 : 768, touch)
    const click = (selector) => (touch ? p.tap(selector) : p.click(selector))
    const shot = async (name) => {
      if (dir) await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
    }
    const sizes = touch
      ? [
          [320, 568],
          [568, 320],
          [375, 667],
          [844, 390],
          [390, 844],
        ]
      : [
          [800, 600],
          [1024, 640],
          [1366, 768],
        ]
    await click('#homeButton')
    await click('#homeSolo')
    assert.ok(await p.isVisible('#soloRival'))
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      const headers = await p.evaluate(() =>
        Array.from(document.querySelectorAll('#soloMenu .solo-heading button'), (e) => {
          const b = e.getBoundingClientRect()
          return (
            b.left >= 0 &&
            b.right <= innerWidth &&
            e.scrollWidth <= e.clientWidth + 1 &&
            e.scrollHeight <= e.clientHeight + 1
          )
        }),
      )
      await shot(width + '-solo')
      assert.deepEqual(headers, [true, true, true], String(width))
      await click('#soloRival')
      await click('[data-pick="sukuna"]')
      await p.evaluate(() =>
        Promise.all([...document.querySelectorAll('#partnerSetup img[src]')].map((img) => img.decode())),
      )
      await shot(width + '-sparring')
      assert.equal(await p.locator('#partnerSetup [data-slot]:visible').count(), 2)
      assert.equal(await p.locator('[data-first]:visible').count(), 2)
      assert.ok(await p.isHidden('#partnerShared'))
      assert.ok(await p.isVisible('#partnerStart'))
      assert.ok(
        await p.evaluate(() => {
          const panel = document.querySelector('#partnerSetup')
          return panel.scrollWidth <= panel.clientWidth + 1 && panel.scrollHeight <= panel.clientHeight + 2
        }),
        String(width),
      )
      await click('#partnerBack')
    }
    await click('#soloRival')
    await click('[data-pick="sukuna"]')
    await click('[data-first="1"]')
    await click('[data-pace="2"]')
    await click('#partnerStart')
    await paint()
    assert.ok(await p.isHidden('#online'))
    assert.ok(await p.isHidden('#doublesTurn'))
    assert.equal(await p.innerText('#opponent'), '电脑')
    assert.match(await p.innerText('#theirAthlete'), /两面宿傩/)
    assert.match(await p.innerText('#formatLabel'), /自选对手.*进阶/)
    const ball = await p.evaluate(() => {
      const { game: g, localStep, replay, draw } = window.courtTest()
      for (let i = 0; i < 360 && g.phase !== 'play'; i++) {
        localStep(1 / 60)
        replay.tape.capture(g, 1 / 60)
      }
      draw(0.016)
      return [g.phase, g.rally, g.server, !!g.ball.critical]
    })
    assert.deepEqual(ball, ['play', 1, -1, true])
    await shot((touch ? 'phone' : 'desktop') + '-serve')
    await click('#pause')
    assert.equal(await p.innerText('#title'), '暂停自选对手')
    assert.ok(await p.isHidden('#networkStats'))
    await click('#backHomeFromPause')
    await click('#homeCharacters')
    await click('[data-profile="fan"]')
    await click('#useCharacter')
    assert.match(await p.innerText('#homeContinue'), /自选对手/)
    await click('#homeContinue')
    await paint()
    assert.equal(await p.innerText('#myAthlete'), '小蓝')
    const finish = await p.evaluate(() => {
      const { game: g, localStep, replay, draw } = window.courtTest()
      for (let i = 0; i < 4000 && g.phase !== 'over'; i++) {
        if (g.phase === 'ready' && g.server === 1) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }))
        }
        localStep(0.05)
        replay.tape.capture(g, 0.05)
      }
      for (let i = 0; i < 10; i++) draw(0.1)
      return [g.phase, ...g.score]
    })
    assert.deepEqual(finish, ['over', 0, 11])
    assert.ok(await p.isVisible('#matchResult'))
    assert.match(await p.innerText('#resultStage'), /自选对手.*进阶/)
    assert.match(await p.innerText('#resultOpponent'), /两面宿傩/)
    assert.match(await p.innerText('#recapTotal'), /11 分/)
    assert.ok(await p.isHidden('#postMatch'))
    await click('#trainLosses')
    await paint()
    const practice = await p.evaluate(() => {
      const { game: g, draw, dt } = window.courtTest()
      const shots = []
      for (let i = 0; i < 5; i++) {
        g.beginToss()
        shots.push(g.drill.number)
        for (let f = 0; f < 1500 && g.phase === 'play'; f++) g.tick(dt)
      }
      for (let i = 0; i < 500; i++) g.tick(dt)
      draw(0.01)
      return shots
    })
    assert.deepEqual(practice, [2, 5, 6, 9, 10])
    assert.match(await p.innerText('#campResultTitle'), /失分加练/)
    await click('#campAdjust')
    assert.ok(await p.isVisible('#matchResult'))
    assert.deepEqual(await p.evaluate(() => window.courtTest().game.score), [0, 11])
    await click('#togglePlayers')
    assert.equal(await p.locator('#racketRows button').count(), 2)
    await shot((touch ? 'phone' : 'desktop') + '-finish')
    await click('#rematch')
    await paint()
    assert.deepEqual(
      await p.evaluate(() => {
        const { game: g } = window.courtTest()
        return [g.server, g.rivalId, ...g.score]
      }),
      [1, 'sukuna', 0, 0],
    )
    assert.equal(await p.innerText('#myAthlete'), '小蓝', 'rematch must retain the recovered lineup')
    assert.equal(await p.evaluate(() => window.courtTest().game.athleteId), 'ma')
    await click('#pause')
    await click('#restart')
    assert.ok(await p.isVisible('#partnerSetup'))
    assert.match(await p.innerText('#partnerHeading'), /自选对手/)
    assert.equal(await p.getAttribute('[data-pick="sukuna"]', 'aria-pressed'), 'true')
    await click('#partnerBack')
    await click('#soloPartners')
    assert.equal(await p.locator('[data-slot]:visible').count(), 4)
    assert.ok(await p.isVisible('#partnerShared'))
    assert.equal(await p.getAttribute('[data-first="2"]', 'aria-pressed'), 'true')
    await click('#partnerBack')
    await click('#soloRival')
    assert.equal(await p.getAttribute('[data-pace="2"]', 'aria-pressed'), 'true')
    assert.deepEqual(errors, [])
    await p.close()
  }
  const p = await browser.newPage()
  const failures = []
  p.on('pageerror', (e) => failures.push(e.message))
  p.on('websocket', (ws) => failures.push(ws.url()))
  await p.goto(pathToFileURL('index.html').href)
  await dismissUpdate(p)
  await p.click('#homeSolo')
  await p.click('#soloRival')
  await p.click('[data-pick="fan"]')
  await p.click('[data-first="0"]')
  await p.click('#partnerStart')
  await p.waitForSelector('#start:visible')
  assert.match(await p.innerText('#theirAthlete'), /小橙/)
  assert.deepEqual(failures, [])
  console.log(
    'Custom rival passed 8 layouts, critical serve, local results, rematch, saved setup and file entry.',
  )
} finally {
  await browser.close()
}
