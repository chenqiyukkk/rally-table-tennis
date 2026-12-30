import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const dir = process.env.RALLY_SCREENSHOTS
try {
  for (const mobile of [false, true]) {
    const { p, errors } = await fixedCourt(browser, mobile ? 390 : 1280, mobile ? 844 : 720, mobile, {
      deviceScaleFactor: mobile ? 3 : 1,
    })
    const click = (sel) => (mobile ? p.tap(sel) : p.click(sel))
    const shot = async (name) => {
      if (dir) await p.screenshot({ path: dir + '/' + name + '.png', scale: 'css' })
    }
    const state = () =>
      p.evaluate(() => {
        const { game: g, replay, renderer } = window.courtTest()
        return {
          clock: replay.tape.clock,
          time: g.time,
          server: g.server,
          score: g.score.slice(),
          ball: g.ball,
          angle: renderer.domElement.dataset.view,
        }
      })
    await p.evaluate(() => {
      const { frame, game: g, renderer, resetTime } = window.courtTest()
      const t = performance.now()
      resetTime(t)
      g.score = [10, 9]
      const render = renderer.render
      renderer.render = () => {}
      for (let i = 0; i <= 80; i++) frame(t + (i * 1000) / 60)
      frame(t + (80 * 1000) / 60 + 160)
      renderer.render = render
    })
    await click('#pause')
    assert.ok(await p.isVisible('#qualityOpen'), 'render budget control needs a visible pause entry')
    const before = await state()
    await click('#qualityOpen')
    assert.equal(await p.innerText('#qualityPeak'), '160 ms')
    assert.equal(await p.innerText('#qualityP95'), '17 ms')
    assert.equal(await p.innerText('#qualityRate'), '54 FPS')
    assert.equal(await p.getAttribute('[data-quality=auto]', 'aria-pressed'), 'true')
    const width = () => p.evaluate(() => window.courtTest().renderer.domElement.width)
    const original = await width()
    await click('[data-quality=smooth]')
    const smaller = await width()
    assert.ok(smaller < original * 0.81)
    assert.match(await p.innerText('#qualitySize'), new RegExp('^' + smaller + ' ×'))
    await click('[data-quality=sharp]')
    assert.ok((await width()) >= original)
    if (mobile) assert.ok((await width()) > original)
    assert.deepEqual(await state(), before, 'rendering settings never advance play, clocks, tape or camera')
    const sizes = mobile
      ? [
          [320, 568],
          [360, 640],
          [390, 844],
          [512, 320],
          [568, 320],
          [844, 390],
          [1024, 768],
        ]
      : [
          [800, 540],
          [1024, 600],
          [1280, 720],
          [1440, 900],
        ]
    for (const [w, h] of sizes) {
      await p.setViewportSize({ width: w, height: h })
      await p.evaluate(() => window.dispatchEvent(new Event('resize')))
      const issues = await p.evaluate(() => {
        const d = document.getElementById('qualityPanel')
        const box = d.getBoundingClientRect()
        return [d, ...d.querySelectorAll('button,dt,dd,small,p,h2')]
          .filter((el) => {
            const r = el.getBoundingClientRect()
            return (
              r.width &&
              (r.left < box.left - 0.5 ||
                r.right > box.right + 0.5 ||
                (r.height && el.scrollWidth > el.clientWidth + 1) ||
                (el === d &&
                  (el.scrollHeight > el.clientHeight + 2 || box.y < 0 || box.bottom > innerHeight + 0.5)))
            )
          })
          .map((el) => [
            el.id || el.outerHTML.slice(0, 32),
            el.clientWidth,
            el.scrollWidth,
            el.clientHeight,
            el.scrollHeight,
          ])
      })
      await shot(w + '-quality')
      assert.deepEqual(issues, [], w + ': ' + JSON.stringify(issues))
      assert.match(
        await p.innerText('#qualitySize'),
        new RegExp('^' + (await width()) + ' ×'),
        'live rotation',
      )
    }
    await click('[data-quality=smooth]')
    await click('#qualityDone')
    assert.ok(await p.isVisible('#menu'))
    await click('#resume')
    await p.reload()
    await p.click('#homeQuick')
    await p.click('#pause')
    await p.click('#qualityOpen')
    assert.equal(await p.getAttribute('[data-quality=smooth]', 'aria-pressed'), 'true')
    assert.equal(await p.innerText('#qualityRate'), '—')
    await p.keyboard.press('Escape')
    assert.ok(await p.isVisible('#menu'))
    await p.click('#qualityOpen')
    await p.evaluate(() => document.getElementById('menu').close())
    await p.waitForSelector('#qualityPanel', { state: 'hidden' })
    assert.deepEqual(errors, [])
    console.log(
      mobile ? 'touch' : 'desktop',
      original,
      smaller,
      sizes.length,
      'layouts, real frame sample, controls, rotation, reload',
    )
    await p.close()
  }
} finally {
  await browser.close()
}
