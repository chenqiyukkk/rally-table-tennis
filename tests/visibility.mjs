import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import { dismissUpdate } from './dismiss-update.mjs'

const dir = process.env.RALLY_SCREENSHOTS
if (dir) await mkdir(dir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const inspect = process.argv.includes('--inspect')
try {
  for (const [width, height, touch] of [
    [1280, 720, false],
    [844, 390, true],
    [390, 844, true],
    [568, 320, true],
    [320, 568, true],
    [1024, 768, true],
    [800, 600, false],
  ]) {
    const { p, errors, paint } = await fixedCourt(browser, width, height, touch, {
      reducedMotion: 'no-preference',
      deviceScaleFactor: touch ? 2 : 1,
    })
    const snap = async (name) => {
      if (dir)
        await p.screenshot({
          path: dir + '/' + width + '-' + name + '.png',
          animations: 'disabled',
          scale: 'css',
        })
    }
    const pause = () => p.click('#pause')
    await pause()
    await snap('pause')
    assert.ok(await p.isVisible('#ballFocus'), 'missing ball focus option')
    assert.equal(await p.isChecked('#ballFocus'), touch, 'default follows input mode')
    const issues = await p.evaluate(() => {
      const menu = document.getElementById('menu')
      const list = []
      if (menu.scrollWidth > menu.clientWidth + 1) list.push('horizontal scroll')
      if (menu.scrollHeight > menu.clientHeight + 2) list.push('resume below fold')
      for (const e of menu.querySelectorAll('.play-options label, button, .setting input')) {
        if (!e.offsetWidth) continue
        const r = e.getBoundingClientRect()
        if (r.right > innerWidth || r.left < 0 || e.scrollWidth > e.clientWidth + 1)
          list.push(e.id || e.innerText)
      }
      return list
    })
    if (!inspect) assert.deepEqual(issues, [], width + ' pause: ' + issues.join(', '))
    else console.log(width, issues)
    await p.check('#ballFocus')
    await p.uncheck('#assist')
    await p.uncheck('#easyServe')
    await p.check('#calmCamera')
    await p.click('#resume')
    await paint()
    const shape = await p.evaluate(() => {
      const { game: g, scene, draw, renderer, camera } = window.courtTest()
      const ring = scene.getObjectByName('ball-focus')
      if (!ring || ring.visible || g.assist || g.easyServe) return 'unexpected ready state'
      g.server = -1
      g.ready()
      g.phase = 'play'
      g.receiver = g.remaining = g.rally = 1
      g.elapsed = 0.18
      g.launch = { kind: 0 }
      Object.assign(g.ball, { x: 0.36, y: 1.26, z: -0.7 })
      const frozen = JSON.stringify(g.ball)
      draw(0)
      if (!ring.visible || !ring.material.depthTest || ring.material.depthWrite) return 'invalid ring'
      const gl = renderer.getContext()
      const { drawingBufferWidth: w, drawingBufferHeight: h } = gl
      const c = ring.position.clone().project(camera)
      const x = Math.round(((c.x + 1) * w) / 2) - 20,
        y = Math.round(((c.y + 1) * h) / 2) - 20
      const pixels = (show) => {
        ring.visible = show
        renderer.render(scene, camera)
        const data = new Uint8Array(40 * 40 * 4)
        gl.readPixels(x, y, 40, 40, gl.RGBA, gl.UNSIGNED_BYTE, data)
        return data
      }
      const off = pixels(false),
        on = pixels(true)
      let count = 0,
        maxRadius = 0,
        minRadius = Infinity
      for (let i = 0; i < off.length; i += 4) {
        if (
          Math.abs(off[i] - on[i]) + Math.abs(off[i + 1] - on[i + 1]) + Math.abs(off[i + 2] - on[i + 2]) <
          35
        )
          continue
        const r = (Math.hypot(((i / 4) % 40) - 19.5, Math.floor(i / 160) - 19.5) * innerHeight) / h
        minRadius = Math.min(minRadius, r)
        maxRadius = Math.max(maxRadius, r)
        count++
      }
      return { count, maxRadius, minRadius, unchanged: JSON.stringify(g.ball) === frozen }
    })
    console.log(width + 'px', shape)
    assert.ok(
      shape.unchanged &&
        shape.count > 20 &&
        shape.maxRadius > 5 &&
        shape.maxRadius < 17 &&
        shape.minRadius > 0.5,
      'visible, hollow and no change to physics',
    )
    await snap('focus')
    assert.equal(
      await p.evaluate(() => {
        const { game, scene, draw } = window.courtTest()
        game.launch.kind = 2
        draw(0)
        return scene.getObjectByName('ball-focus').visible
      }),
      false,
      'hook serves remain concealed',
    )
    if (width === 1280 || width === 390) {
      await p.reload()
      await dismissUpdate(p)
      await p.click('#homeQuick')
      await paint()
      await pause()
      for (const id of ['ballFocus', 'calmCamera', 'assist', 'easyServe'])
        assert.equal(
          await p.isChecked('#' + id),
          ['ballFocus', 'calmCamera'].includes(id),
          id + ' survives reload',
        )
      await p.uncheck('#calmCamera')
      await p.emulateMedia({ reducedMotion: 'reduce' })
      await p.waitForSelector('#calmCamera:disabled:checked')
      await p.emulateMedia({ reducedMotion: 'no-preference' })
      await p.waitForSelector('#calmCamera:enabled:not(:checked)')
    }
    assert.deepEqual(errors, [])
    await p.close()
  }
  console.log('Adaptive focus, real rendered pixels, hidden serves, motion and persistent aids passed.')
} finally {
  await browser.close()
}
