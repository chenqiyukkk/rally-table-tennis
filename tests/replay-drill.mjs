import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { fixedCourt } from './court-fixture.mjs'

const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [width, height, touch] of [
    [1280, 720, false],
    [390, 844, true],
    [568, 320, true],
    [320, 568, true],
  ]) {
    const { p, paint, errors } = await fixedCourt(browser, width, height, touch)
    const capture = async (label) => {
      if (dir) await p.screenshot({ path: dir + '/' + width + '-' + label + '.png', animations: 'disabled' })
    }
    await p.evaluate(() => {
      const { game: g, draw, replay, dt } = window.courtTest()
      window.originalGame = g
      g.score = [8, 10]
      g.server = -1
      g.ready()
      g.cpuStyle = 0
      g.beginToss()
      for (let i = 0; i < 800 && g.phase !== 'over'; i++) {
        for (let j = 0; j < 5 && g.phase !== 'over'; j++) g.tick(dt)
        replay.tape.capture(g, 5 * dt)
      }
      draw(0)
    })
    assert.ok(await p.isVisible('#matchResult'))
    assert.ok(await p.isVisible('#trainLosses'), 'direct loss practice shortcut')
    assert.ok(
      await p.evaluate(() =>
        [...document.querySelectorAll('.recap-plays button')].every(
          (b) =>
            b.clientWidth > 0 && b.scrollWidth <= b.clientWidth + 1 && b.scrollHeight <= b.clientHeight + 1,
        ),
      ),
      'practice row ' + width,
    )
    await capture('summary')
    await p.click('#trainLosses')
    await paint()
    assert.equal(await p.innerText('#campName'), '失分加练')
    assert.match(await p.innerText('#campEditLabel'), /返回结算/)
    assert.match(await p.innerText('#campTask'), /第 19 分/)
    await capture('losses')
    await p.click('#campEdit')
    assert.ok(await p.isHidden('#replayDialog'))
    assert.ok(await p.isVisible('#matchResult'))
    assert.ok(await p.evaluate(() => window.courtTest().game === window.originalGame))
    await p.click('#saveReplay')
    await p.selectOption('#replayPoint', '0')
    assert.ok(await p.isVisible('#replayDrill'), 'practice the selected receive')
    const original = await p.evaluate(() => ({
      score: window.courtTest().game.score,
      rows: window.courtTest().replay.tape.count,
      time: document.getElementById('replaySeek').value,
    }))
    assert.deepEqual(original.score, [8, 11])
    assert.ok(
      await p
        .locator('#replayDialog')
        .evaluate(
          (e) =>
            e.scrollWidth <= e.clientWidth + 1 &&
            e.scrollHeight <= e.clientHeight + 1 &&
            [...e.querySelectorAll('button')].every(
              (b) => !b.offsetWidth || b.scrollWidth <= b.clientWidth + 1,
            ),
        ),
      width + ' drill controls',
    )
    await capture('picker')
    await p.click('#replayDrill')
    await paint()
    assert.ok(await p.isHidden('#matchResult'))
    assert.ok(await p.isHidden('#replayDialog'))
    assert.ok(await p.isVisible('#campBoard'))
    assert.match(await p.innerText('#campName'), /来球加练/)
    assert.match(await p.innerText('#campTask'), /第 19 分/)
    assert.equal(await p.innerText('#campProgress'), '0 / 5')
    await capture('ready')
    assert.ok(
      await p.locator('#campTask').evaluate((e) => e.getBoundingClientRect().height < 23),
      'one line ' + width,
    )
    const tip = await p.evaluate(() => window.courtTest().scene.getObjectByName('drillTrail')?.visible)
    assert.equal(tip, true)
    assert.ok(
      await p.evaluate(() =>
        window
          .courtTest()
          .scene.getObjectByName('drillTrail')
          .children.every((c) => !c.material.depthTest),
      ),
    )
    assert.ok(await p.isHidden('#online'))
    await p.click('#start')
    await paint()
    assert.equal(await p.evaluate(() => window.courtTest().game.phase), 'play')
    assert.equal(
      await p.evaluate(() => window.courtTest().scene.getObjectByName('drillTrail').visible),
      false,
    )
    await p.evaluate(() => {
      const { game: g, draw, dt } = window.courtTest()
      for (let i = 0; i < 5; i++) {
        if (i) g.beginToss()
        for (let f = 0; f < 1200 && g.phase === 'play'; f++) g.tick(dt)
      }
      for (let f = 0; f < 500; f++) g.tick(dt)
      draw(0.02)
    })
    assert.ok(await p.isVisible('#campResult'))
    assert.match(await p.innerText('#campResultTitle'), /来球加练/)
    await capture('report')
    await p.click('#campAgain')
    await paint()
    assert.equal(await p.innerText('#campProgress'), '0 / 5')
    await p.click('#pause')
    await p.click('#campPauseEdit')
    assert.ok(await p.isVisible('#replayDialog'))
    assert.equal(await p.inputValue('#replayPoint'), '0')
    assert.equal(await p.inputValue('#replaySeek'), original.time)
    assert.ok(await p.evaluate(() => window.courtTest().game === window.originalGame))
    assert.equal(await p.evaluate(() => window.courtTest().replay.tape.count), original.rows)
    const download = p.waitForEvent('download')
    await p.click('#replaySave')
    const file = await (await download).path()
    await p.click('#replayClose')
    assert.ok(await p.isVisible('#matchResult'))
    await p.click('#resultHome')
    await p.setInputFiles('#replayFile', file)
    await p.waitForSelector('#replayDialog[open]')
    assert.equal(await p.innerText('#replayDrill'), '练失分')
    await p.click('#replayDrill')
    await paint()
    assert.equal(await p.innerText('#campName'), '失分加练')
    await p.click('#campEdit')
    assert.ok(await p.isVisible('#replayDialog'))
    assert.equal(await p.inputValue('#replayPoint'), '-1')
    await p.selectOption('#replayPoint', '0')
    await p.click('#replayDrill')
    await paint()
    if (touch) await p.tap('#campEdit')
    else await p.keyboard.press('t')
    assert.ok(await p.isVisible('#replayDialog'))
    await p.click('#replayClose')
    assert.ok(await p.isVisible('#homeMenu'))
    await p.click('#homeCamp')
    await p.click('#campStart')
    await paint()
    assert.match(await p.innerText('#campEdit'), /设置/)
    assert.equal(await p.evaluate(() => !!window.courtTest().game.drill), false)
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log(
    'Last incoming serve, five repeat balls, pause, report, original result, saved file, ordinary camp and small-screen touch passed.',
  )
} finally {
  await browser.close()
}
