import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import { dismissUpdate } from './dismiss-update.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const dir = process.env.RALLY_SCREENSHOTS
const row = '.library-row'
const record = async (p, count = 1, finish = true) =>
  p.evaluate(
    ({ count, finish }) => {
      const { game: g, replay, dt, draw } = window.courtTest()
      for (let i = 0; i < count; i++) {
        replay.reset()
        g.reset()
        g.rivalName = '勿保存用户'
        g.score = [8 - i, 10]
        g.server = -1
        g.ready()
        g.cpuStyle = 0
        g.beginToss()
        for (let n = 0; n < 800 && g.phase !== 'over'; n++) {
          for (let j = 0; j < 5 && g.phase !== 'over'; j++) g.tick(dt)
          replay.tape.capture(g, 5 * dt)
        }
        if (finish && i === count - 1) draw(0)
        else replay.finish(g)
      }
    },
    { count, finish },
  )

try {
  const { p, errors } = await fixedCourt(browser, 1100, 740)
  const snap = (label) => dir && p.screenshot({ path: dir + '/' + label + '.png', animations: 'disabled' })
  await record(p)
  await p.waitForSelector('#matchResult[open]')
  await p.waitForSelector('#saveReplay[data-store=saved]', { timeout: 3500 })
  await p.click('#resultHome')
  const launch = async () => {
    await p.click('#homeReplay')
    await p.waitForSelector('#replayLibrary[open] ' + row)
  }
  const close = () => p.click('#closeLibrary')
  await launch()
  assert.equal(await p.locator(row).count(), 1)
  assert.match(await p.innerText('#libraryList'), /8∶11/)
  assert.doesNotMatch(await p.innerText('#libraryList'), /勿保存用户/)
  await p.click('.library-pin')
  await p.waitForSelector('#libraryPinned[data-count="1"]')
  await p.click('#libraryPinned')
  await p.click('.library-best')
  await p.waitForSelector('#replayDialog[open]')
  assert.equal(await p.inputValue('#replayPoint'), '0')
  assert.ok(await p.isVisible('#replayDrill'))
  await p.click('#replayDrill')
  await p.click('#pause')
  await p.click('#campPauseEdit')
  await p.waitForSelector('#replayDialog[open]')
  await p.click('#replayClose')
  await p.waitForSelector('#replayLibrary[open] .library-row')
  assert.equal(await p.getAttribute('#libraryPinned', 'aria-pressed'), 'true')
  await close()
  await p.click('#homeQuick')
  await record(p, 7)
  await p.click('#resultHome')
  await launch()
  await p.waitForSelector('#libraryRecent[data-count="5"]')
  assert.equal(await p.locator(row).count(), 5)
  assert.match(await p.locator(row).first().innerText(), /2∶11/)
  assert.doesNotMatch(await p.innerText('#libraryList'), /8∶11/)
  for (const [width, height] of [
    [1280, 720],
    [390, 844],
    [320, 568],
    [568, 320],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    const issues = await p.locator('#replayLibrary').evaluate((dialog) => {
      const errors = []
      for (const el of [
        dialog,
        ...dialog.querySelectorAll('button,.library-row,.library-details,#libraryList'),
      ]) {
        if (!el.offsetWidth) continue
        if (el.scrollWidth > el.clientWidth + 1)
          errors.push([el.id || el.className, el.scrollWidth, el.clientWidth])
      }
      if (dialog.scrollHeight > dialog.clientHeight + 1) errors.push('overflow')
      return errors
    })
    assert.deepEqual(issues, [], 'library ' + width + ' ' + JSON.stringify(issues))
    await snap('library-' + width)
  }
  await p.reload()
  await dismissUpdate(p)
  await launch()
  assert.equal(await p.locator(row).count(), 5)
  await p.evaluate(() => {
    for (const id of ['libraryPinned', 'libraryRecent', 'libraryPinned', 'libraryRecent', 'libraryPinned'])
      document.getElementById(id).click()
  })
  await p.waitForSelector('#libraryList:not([aria-busy=true]) .library-main')
  assert.equal(await p.locator(row).count(), 1)
  assert.match(await p.innerText('#libraryList'), /8∶11/)
  await p.click('.library-main')
  await p.waitForSelector('#replayDialog[open]')
  assert.ok(await p.isVisible('#replayDialog'))
  assert.equal(await p.inputValue('#replayPoint'), '-1')
  await p.click('#replayClose')
  await p.click('.library-delete')
  await p.click('#cancelDelete')
  assert.equal(await p.locator(row).count(), 1)
  await p.click('.library-delete')
  await p.click('#confirmDelete')
  await p.waitForSelector('#libraryPinned[data-count="0"]')
  await snap('library-empty')
  await p.click('#libraryAuto')
  await p.waitForSelector('#libraryAuto:enabled:not(:checked)')
  await close()
  await p.click('#homeQuick')
  await record(p)
  await p.waitForSelector('#saveReplay[data-store=off]')
  await p.click('#resultHome')
  await launch()
  assert.equal(await p.isChecked('#libraryAuto'), false)
  assert.equal(await p.locator(row).count(), 5)
  assert.doesNotMatch(await p.innerText('#libraryList'), /8∶11/)
  await close()
  // The browser can deny IndexedDB without affecting replay download or import.
  await p.evaluate(() =>
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw Error('denied')
      },
    }),
  )
  await p.click('#homeQuick')
  await record(p)
  await p.waitForSelector('#saveReplay[data-store=failed]')
  await p.click('#saveReplay')
  assert.ok(await p.isEnabled('#replaySave'))
  await p.click('#replayClose')
  await p.click('#resultHome')
  await p.click('#homeReplay')
  await p.waitForSelector('#libraryAuto:disabled')
  await p.waitForSelector('#libraryList .library-empty')
  assert.match(await p.innerText('#libraryNote'), /无法访问/)
  assert.ok(await p.isEnabled('#openRecording'))
  assert.deepEqual(errors, [])
  console.log(
    'Library passed auto-save, reload, bounded rollover, favorites, five layouts, drills, deletion, opt-out and denied storage.',
  )
} finally {
  await browser.close()
}
