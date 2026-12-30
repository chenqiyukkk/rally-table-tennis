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
    await click('#homeButton')
    await click('#homeSolo')
    assert.equal(await p.isVisible('#soloPartners'), true)
    await click('#soloPartners')
    await click('#partnerShuffle')
    await click('[data-slot="1"]')
    await click('[data-pick="fan"]')
    await click('[data-slot="3"]')
    await click('[data-pick="dazuo"]')
    await click('[data-slot="2"]')
    await click('[data-pick="sukuna"]')
    await click('[data-first="2"]')
    await click('[data-pace="0"]')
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
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      await p.evaluate(() =>
        Promise.all([...document.querySelectorAll('#partnerSetup img')].map((img) => img.decode())),
      )
      await shot(width + '-partners')
      const broken = await p.evaluate(() => {
        const root = document.getElementById('partnerSetup')
        const r = root.getBoundingClientRect()
        return [root, ...root.querySelectorAll('button')]
          .filter((e) => {
            const b = e.getBoundingClientRect()
            return (
              b.left < r.left - 1 ||
              b.right > r.right + 1 ||
              (e.clientWidth && e.scrollWidth > e.clientWidth + 2) ||
              (e === root && e.scrollHeight > e.clientHeight + 2)
            )
          })
          .map((e) => [e.id || e.innerText, e.clientWidth, e.scrollWidth, e.clientHeight, e.scrollHeight])
      })
      assert.deepEqual(broken, [], JSON.stringify({ width, broken }))
      assert.ok(await p.isVisible('#partnerStart'))
    }
    await click('#partnerStart')
    await paint()
    const state = () =>
      p.evaluate(() => {
        const { game: g, paused } = window.courtTest()
        return {
          lineup: g.doubles?.athleteIds,
          active: g.doubles?.active,
          phase: g.phase,
          time: g.time,
          score: g.score,
          pause: paused,
          partner: g.practiceDoubles?.level,
          online: g.online,
        }
      })
    const s = await state()
    assert.deepEqual(s.lineup, ['ma', 'fan', 'sukuna', 'dazuo'])
    assert.equal(s.partner, 0)
    assert.equal(s.active, 2)
    assert.equal(s.pause, false)
    assert.ok(await p.isHidden('#online'))
    assert.equal(await p.innerText('#turnNow'), '队友发球')
    const advance = async (phase) =>
      p.evaluate((phase) => {
        const { game: g, localStep, draw } = window.courtTest()
        for (let i = 0; i < 360 && g.phase !== phase; i++) localStep(1 / 60)
        draw(0.016)
        return [g.phase, g.rally, g.doubles.active, !!g.ball.critical]
      }, phase)
    assert.deepEqual(await advance('play'), ['play', 1, 3, true])
    assert.ok(await p.isHidden('#serveCards'))
    if (touch) {
      const cast = await p.locator('.skill-cast[data-seat="A2"]').boundingBox()
      assert.ok(cast && cast.y + cast.height < 844 * 0.3, JSON.stringify(cast))
    }
    await shot((touch ? 'phone' : 'desktop') + '-opener')
    await click('#pause')
    assert.equal(await p.innerText('#title'), '暂停搭档练习')
    assert.equal(await p.isHidden('#networkStats'), true)
    const paused = await state()
    assert.equal(paused.pause, true)
    await p.evaluate(() => window.courtTest().localStep(0.08))
    assert.deepEqual(await state(), paused)
    await click('#resume')
    assert.equal((await state()).pause, false)
    await p.evaluate(() => {
      const { game: g, localStep, replay, draw } = window.courtTest()
      let seed = 255
      Math.random = () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
      for (let i = 0; i < 18000 && g.phase !== 'over'; i++) {
        if (g.phase === 'ready' && g.doubles.active === 0) document.getElementById('start').click()
        if (g.phase === 'ready' && g.doubles.active === 0) {
          window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))
          window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }))
        }
        localStep(0.05)
        replay.tape.capture(g, 0.05)
      }
      for (let i = 0; i < 10; i++) draw(0.1)
    })
    const finish = await state()
    assert.equal(finish.phase, 'over')
    assert.equal(await p.isVisible('#matchResult'), true)
    assert.match(await p.innerText('#resultStage'), /搭档练习/)
    assert.equal(await p.innerText('#rematch'), '原班再战')
    assert.equal(await p.isHidden('#ratingResult'), true)
    assert.equal(await p.isHidden('#postMatch'), true)
    assert.match(
      await p.innerText('#recapTotal'),
      new RegExp(finish.score.reduce((v, n) => v + n, 0) + ' 分'),
    )
    await shot((touch ? 'phone' : 'desktop') + '-done')
    await click('#togglePlayers')
    assert.equal(await p.locator('#racketRows button').count(), 4)
    assert.match(await p.innerText('#racketRows'), /A2.*两面宿傩/s)
    assert.match(await p.innerText('#racketRows'), /B2.*大左/s)
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      const broken = await p.evaluate(() => {
        const panel = document.getElementById('matchResult')
        return [panel, ...panel.querySelectorAll('#racketRows button, #racketRows b, #racketRows small')]
          .filter((e) => e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 2)
          .map((e) => [e.id || e.innerText, e.clientWidth, e.scrollWidth, e.clientHeight, e.scrollHeight])
      })
      await shot(width + '-rackets')
      assert.deepEqual(broken, [], JSON.stringify({ width, broken }))
    }
    await click('#togglePlayers')
    await click('#recapMap')
    assert.equal(await p.locator('#mapWho option').count(), 6)
    await p.selectOption('#mapWho', '2')
    assert.match(await p.innerText('#mapWho'), /搭档.*两面宿傩/)
    assert.ok(Number(await p.innerText('#mapCount')) > 0)
    await shot((touch ? 'phone' : 'desktop') + '-partner-map')
    await click('#playLanding')
    assert.ok(Number(await p.inputValue('#replayPoint')) >= 0)
    await click('#replayClose')
    await click('#saveReplay')
    const options = await p.locator('#replayPoint option').count()
    for (let i = 0; i < options - 1; i++) {
      await p.selectOption('#replayPoint', String(i))
      if (await p.isVisible('#replayDrill')) break
    }
    await click('#replayDrill')
    await paint()
    assert.equal(await p.isVisible('#campBoard'), true)
    assert.equal(await p.isHidden('#turnOrder'), true)
    await click('#campEdit')
    await click('#replayClose')
    assert.deepEqual(await state(), finish)
    await click('#rematch')
    await paint()
    assert.equal((await state()).active, 3)
    assert.deepEqual((await state()).score, [0, 0])
    assert.equal((await state()).phase, 'ready')
    await p.evaluate(() => window.dispatchEvent(new Event('blur')))
    assert.ok(await p.isVisible('#menu'))
    assert.equal((await state()).pause, true)
    await click('#resume')
    await p.evaluate(() => window.courtTest().localStep(0.08))
    assert.equal((await state()).pause, false)
    if (touch) await click('#pause')
    else await p.keyboard.press('Escape')
    await click('#restart')
    assert.equal(await p.isVisible('#partnerSetup'), true)
    assert.equal(await p.innerText('[data-slot="2"] b'), '两面宿傩')
    await click('[data-first="0"]')
    await click('#partnerStart')
    await paint()
    assert.equal((await state()).active, 0)
    await click('#homeButton')
    await click('#homeQuick')
    await paint()
    assert.equal((await state()).active, undefined)
    assert.ok(!(await state()).online)
    assert.equal(await p.isHidden('#doublesTurn'), true)
    assert.deepEqual(errors, [])
    await p.close()
  }

  const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, reducedMotion: 'reduce' })
  const sockets = [],
    errors = []
  page.on('websocket', (ws) => sockets.push(ws.url()))
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(pathToFileURL('index.html').href)
  await dismissUpdate(page)
  await page.click('#homeSolo')
  await page.click('#soloPartners')
  await page.click('[data-pick="sukuna"]')
  await page.click('#partnerStart')
  await page.waitForFunction(() => document.getElementById('turnNow').textContent.includes('B2接球'))
  await page.waitForFunction(() => !document.getElementById('turnNow').textContent.includes('B2接球'))
  await page.click('#pause')
  assert.ok(await page.isVisible('#menu'))
  assert.deepEqual(sockets, [])
  assert.deepEqual(errors, [])
  console.log(
    'Practice doubles passed on phone, desktop and the unmodified offline bundle, including critical serve, results, rematch and menu recovery.',
  )
} finally {
  await browser.close()
}
