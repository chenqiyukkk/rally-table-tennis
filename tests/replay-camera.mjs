import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'

const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const touch of [false, true]) {
    const { p, errors } = await fixedCourt(browser, touch ? 390 : 1280, touch ? 844 : 720, touch)
    const click = (id) => (touch ? p.tap('#' + id) : p.click('#' + id))
    await p.evaluate(() => {
      const { game: g, replay, draw } = window.courtTest()
      g.reset(1)
      replay.reset()
      const add = (dt = 0.11) => replay.tape.capture(g, dt)
      add()
      for (let i = 0; i < 11; i++) {
        g.ready()
        add()
        g.start(0.32)
        add()
        for (let j = 0; j < 4; j++) {
          g.phase = 'play'
          g.rally = 1
          g.receiver = -g.server
          g.last = '发球'
          Object.assign(g.ball, {
            x: (j - 2) * 0.19,
            y: 1.15 + Math.sin(j) * 0.21,
            z: (j - 1.5) * 0.54 * g.receiver,
            vz: 6 * g.receiver,
          })
          add(j < 2 ? 0.137 : 0.083)
          replay.tape.place({ landingShot: 1, surface: 'table', x: 0.35, z: 0.89 * g.receiver })
        }
        g.point(1, '漏接')
        if (g.timeout) g.tick(g.timeout.remaining + 0.1)
        add()
        add()
      }
      draw(0)
    })
    await click('saveReplay')
    assert.ok(await p.isVisible('#replayAngle'), 'players need a visible camera selector')
    await p.selectOption('#replayPoint', '0')
    await click('replayPlay')
    const at = async () => Number(await p.inputValue('#replaySeek'))
    const start = await at()
    assert.ok(await p.isDisabled('#replayEarlier'))
    await click('replayLater')
    const first = await at()
    assert.ok(first > start)
    await click('replayEarlier')
    assert.equal(await at(), start)
    const frame = await p.locator('#replayCanvas')
    await frame.focus()
    await p.keyboard.press('ArrowRight')
    assert.equal(await at(), first)
    await p.keyboard.press('ArrowLeft')
    assert.equal(await at(), start)
    const pixels = () => frame.evaluate((e) => e.toDataURL('image/jpeg', 0.85))
    const pictures = new Set()
    const snap = async (name) => {
      if (dir) await p.screenshot({ path: dir + '/' + name + '.png', animations: 'disabled' })
    }
    for (let i = 0; i < 4; i++) await click('replayLater')
    const fixed = await at()
    assert.doesNotMatch(
      await p.innerText('#replayTime'),
      /^0:00 \/ 0:00$/,
      'short rallies need subsecond timing',
    )
    for (const key of ['court', 'side', 'top', 'near', 'far']) {
      await p.selectOption('#replayAngle', key)
      assert.equal(await at(), fixed)
      pictures.add(await pixels())
      if (!touch) await snap('view-' + key)
    }
    assert.equal(pictures.size, 5)
    const r = await frame.boundingBox()
    const x = r.x + r.width * 0.4,
      y = r.y + r.height * 0.4
    if (touch) {
      await p.evaluate(() => {
        window.addEventListener('touchstart', (e) => {
          if (e.target.id === 'replayCanvas') window.replayClaimedDrag = e.defaultPrevented
        })
      })
      const cdp = await p.context().newCDPSession(p)
      for (const [type, dx] of [
        ['touchStart', 0],
        ['touchMove', 0.12],
        ['touchMove', 0.18],
        ['touchEnd', 0],
      ])
        await cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x: x + r.width * dx, y }],
        })
    } else {
      await p.mouse.move(x, y)
      await p.mouse.down()
      await p.mouse.move(x + r.width * 0.18, y - r.height * 0.12, { steps: 3 })
      await p.mouse.up()
    }
    await p.waitForFunction(() => document.getElementById('replayAngle').value === 'free', null, {
      polling: 50,
      timeout: 1800,
    })
    pictures.add(await pixels())
    assert.equal(pictures.size, 6)
    assert.equal(await at(), fixed)
    await click('replayPlay')
    assert.ok(await p.isHidden('#replaySteps'))
    if (touch)
      assert.equal(
        await p.evaluate(() => window.replayClaimedDrag),
        true,
        'A camera swipe must not suppress the next native tap on the play button',
      )
    await frame.click()
    assert.equal(await p.innerText('#replayPlay'), '播放')
    const sizes = touch
      ? [
          [390, 844],
          [320, 568],
          [568, 320],
          [844, 390],
        ]
      : [
          [1280, 720],
          [800, 600],
        ]
    for (const [width, height] of sizes) {
      await p.setViewportSize({ width, height })
      const bad = await p.evaluate(() => {
        const d = document.getElementById('replayDialog')
        const list = [d, ...d.querySelectorAll('.replay-heading,button,#replayStage,#replaySteps')]
        return list
          .filter(
            (e) =>
              e.offsetWidth &&
              (e.scrollWidth > e.clientWidth + 2 ||
                e.scrollHeight > e.clientHeight + 2 ||
                e.getBoundingClientRect().top < -0.5 ||
                e.getBoundingClientRect().bottom > innerHeight + 0.5),
          )
          .map((e) => [e.id, e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])
      })
      await snap(width + '-orbit')
      assert.deepEqual(bad, [], width + ' × ' + height + ' ' + JSON.stringify(bad))
    }
    if (!touch) {
      await p.selectOption('#replayAngle', 'top')
      await p.locator('#replaySeek').evaluate((e) => {
        e.value = e.min
        e.dispatchEvent(new Event('input'))
      })
      await frame.evaluate((e) => {
        window.firstOverhead = e.getContext('2d').getImageData(220, 70, 520, 400).data
      })
      await click('replayExport')
      assert.ok(await p.isDisabled('#replayAngle'))
      await p.waitForSelector('#replayDownload', { timeout: 60000 })
      const info = await p.locator('#replayDownload').evaluate(async (link) => {
        const reference = window.firstOverhead
        const v = document.createElement('video')
        v.muted = true
        v.src = link.href
        await new Promise((ok, fail) => {
          v.onloadeddata = ok
          v.onerror = fail
        })
        v.currentTime = 0.01
        await new Promise((ok, fail) => {
          v.onseeked = ok
          v.onerror = fail
        })
        const canvas = document.createElement('canvas')
        canvas.width = 960
        canvas.height = 540
        const c = canvas.getContext('2d')
        c.drawImage(v, 0, 0)
        const data = c.getImageData(220, 70, 520, 400).data
        return {
          deviation: data.reduce((n, v, i) => n + Math.abs(v - reference[i]), 0) / data.length,
          ref: [...reference.slice(0, 4)],
          actual: [...data.slice(0, 4)],
          width: v.videoWidth,
        }
      })
      const { deviation } = info
      console.log('Preview vs decode', info)
      assert.ok(deviation < 9, 'the decoded first frame must match the selected camera, delta ' + deviation)
      console.log('Export vs overhead preview mean absolute RGBA deviation', deviation)
      await p.selectOption('#replayAngle', 'near')
      assert.ok(await p.isHidden('#replayDownload'))
      assert.ok(await p.isVisible('#replayExport'))
    }
    await click('replayClose')
    await click('saveReplay')
    assert.equal(await p.inputValue('#replayAngle'), 'court')
    await click('replayClose')
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log(
    'Replay camera: five presets, orbit, frame stepping, six layouts and selected-angle video verified.',
  )
} finally {
  await browser.close()
}
