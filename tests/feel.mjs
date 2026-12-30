import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import { fixedCourt } from './court-fixture.mjs'
import { dismissUpdate } from './dismiss-update.mjs'
const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const inspect = process.argv.includes('--inspect')
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const touch of [false, true]) {
    const { p, errors } = await fixedCourt(browser, touch ? 390 : 1280, touch ? 844 : 720, touch)
    const click = (id) => (touch ? p.tap(id) : p.click(id))
    const snap = async (name) => {
      if (dir) await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
    }
    const open = async () => {
      await click('#homeSettings')
      assert.ok(await p.isVisible('#editFeel'), 'the control dialog needs a feel tab')
      await click('#editFeel')
      assert.ok(await p.isVisible('#feelPane'))
    }
    await click('#homeButton')
    await open()
    const profile = () =>
      p.evaluate(() =>
        ['feelAim', 'feelBrush', 'feelSteady'].map((id) => document.getElementById(id).valueAsNumber),
      )
    assert.deepEqual(await profile(), [100, 100, 0])
    const sample = () =>
      p.evaluate(() => {
        const { look } = window.courtTest()
        look.center()
        look.relative(0, 0, 0)
        look.relative(0.18, 0.085, 0.025)
        return look.read(0.025)
      })
    const original = await sample()
    await click('#feelTry')
    const target = () => p.innerText('#feelDirection')
    const first = await target()
    assert.notEqual(first, '居中')
    await click('[data-feel=precise]')
    const second = await target()
    assert.notEqual(first, second, 'the identical sample must replay with the new settings')
    const vivid = await sample()
    assert.ok(vivid.aim < original.aim / 2)
    assert.equal(vivid.up, original.up)
    await click('[data-feel=light]')
    assert.ok((await sample()).up > original.up)
    const slider = p.locator('#feelAim')
    await slider.focus()
    await p.keyboard.press('Home')
    assert.equal((await profile())[0], 55)
    assert.equal(await p.innerText('#feelAimValue'), '55%')
    assert.equal(await p.locator('[data-feel][aria-pressed=true]').count(), 0)
    const stored = await profile()
    await click('#closeControls')
    await p.reload()
    await dismissUpdate(p)
    await open()
    assert.deepEqual(await profile(), stored)
    assert.deepEqual(errors, [])
    await click('[data-feel=normal]')
    assert.deepEqual(await sample(), original)
    const r = await p.locator('#feelPad').boundingBox()
    const x = r.x + r.width * 0.45,
      y = r.y + r.height * 0.55
    if (touch) {
      const client = await p.context().newCDPSession(p)
      for (const [type, touchPoints] of [
        ['touchStart', [{ x, y }]],
        ['touchMove', [{ x: x - 24, y: y - 18 }]],
        ['touchEnd', []],
      ])
        await client.send('Input.dispatchTouchEvent', { type, touchPoints })
    } else {
      await p.mouse.move(x, y)
      await p.mouse.down()
      await p.mouse.move(x - 94, y + 48, { steps: 3 })
      await p.mouse.up()
    }
    assert.match(await target(), /左/)
    await snap(touch ? 'touch' : 'mouse')
    await click('#feelTry')
    const sizes = touch
      ? [
          [390, 844],
          [844, 390],
          [568, 320],
          [320, 568],
          [360, 640],
          [768, 1024],
          [667, 375],
        ]
      : [
          [1440, 900],
          [1280, 720],
          [800, 600],
          [540, 720],
          [744, 400],
        ]
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      await click('[data-feel=precise]')
      const defects = await p.evaluate(() => {
        const box = document.getElementById('controlSettings'),
          pane = document.getElementById('feelPane')
        const b = box.getBoundingClientRect()
        return [
          box,
          pane,
          ...box.querySelectorAll('button, #feelPad, input, h2, #feelDirection, #feelEffort'),
        ]
          .filter((e) => {
            const r = e.getBoundingClientRect()
            if (!r.width) return false
            return (
              r.left < b.left - 1 ||
              r.right > b.right + 1 ||
              r.top < b.top - 1 ||
              r.bottom > b.bottom + 1 ||
              e.scrollWidth > e.clientWidth + 1 ||
              e.scrollHeight > e.clientHeight + 2
            )
          })
          .map((e) => [e.id || e.innerText, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])
      })
      if (inspect) console.log(width, defects)
      else assert.deepEqual(defects, [], width + ' ' + JSON.stringify(defects))
      await snap(width + '-feel')
    }
    await p.evaluate(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('Private mode', 'SecurityError')
      }
    })
    await click('[data-feel=light]')
    assert.match(await p.innerText('#feelSaved'), /本次/)
    assert.ok((await sample()).up > original.up)
    await click('#closeControls')
    assert.ok(await p.isVisible('#homeMenu'))
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log(
    'Stored feel profiles, identical-gesture comparison, independent live input, private browsing and 12 layouts passed.',
  )
} finally {
  await browser.close()
}
