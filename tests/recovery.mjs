import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { fixedCourt } from './court-fixture.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [w, h, touch] of [
    [1280, 720, false],
    [844, 390, true],
  ]) {
    const { p, errors, paint } = await fixedCourt(browser, w, h, touch)
    const resize = (width, height, dpr) =>
      p.evaluate(
        ({ width, height, dpr }) => {
          const { camera, renderer, draw } = window.courtTest()
          const canvas = renderer.domElement
          const observer = new MutationObserver(() => {})
          observer.observe(canvas, { attributes: true, attributeFilter: ['width', 'height'] })
          for (const [key, value] of Object.entries({
            innerWidth: width,
            innerHeight: height,
            devicePixelRatio: dpr,
          }))
            Object.defineProperty(window, key, { configurable: true, value })
          window.dispatchEvent(new Event('resize'))
          draw(0)
          const updates = observer.takeRecords().map((r) => r.attributeName)
          observer.disconnect()
          return {
            updates,
            w: canvas.width,
            h: canvas.height,
            finite: camera.projectionMatrix.elements.every(Number.isFinite),
          }
        },
        { width, height, dpr },
      )
    const base = { updates: [], w, h, finite: true }
    assert.deepEqual(await resize(w, h, 1), base)
    assert.deepEqual(await resize(0, 0, 1), base)
    assert.deepEqual(await resize(h, w, 1), { ...base, w: h, h: w, updates: ['width', 'height'] })
    assert.deepEqual(await resize(h, w, 1.25), {
      ...base,
      w: Math.floor(h * 1.25),
      h: Math.floor(w * 1.25),
      updates: ['width', 'height'],
    })
    assert.deepEqual(await resize(w, h, 1), { ...base, updates: ['width', 'height'] })
    const state = () =>
      p.evaluate(() => {
        const { game: g } = window.courtTest()
        return {
          score: g.score,
          phase: g.phase,
          rally: g.rally,
          time: g.time,
          ball: g.ball,
          keys: g.keys.size,
          held: g.held,
          charging: g.charging,
          queue: g.queue,
        }
      })
    const lose = async () => {
      const supported = await p.evaluate(() => {
        const { renderer } = window.courtTest()
        const ext = renderer.getContext().getExtension('WEBGL_lose_context')
        if (!ext) return false
        window.ext = ext
        window.lost = false
        renderer.domElement.addEventListener(
          'webglcontextlost',
          () => {
            window.lost = true
          },
          { once: true },
        )
        ext.loseContext()
        return true
      })
      assert.ok(supported)
      await p.waitForFunction(() => window.lost, null, { polling: 20 })
      assert.ok(await p.isVisible('#graphicsStatus'), 'explain the lost context')
      assert.ok(await p.isVisible('#menu'))
      assert.ok(await p.isDisabled('#resume'))
      await p.keyboard.press('Escape')
      assert.ok(await p.isVisible('#menu'), 'Esc never resumes into a blank court')
    }
    const restore = async () => {
      await p.evaluate(() => window.ext.restoreContext())
      await p.waitForFunction(() => !window.courtTest().renderer.getContext().isContextLost(), null, {
        polling: 35,
      })
      await p.waitForSelector('#resume:enabled')
      assert.ok(await p.isHidden('#graphicsStatus'))
      assert.ok(await p.isVisible('#menu'), 'do not resume until player is ready')
      const visible = await p.evaluate(() => {
        const { renderer, draw } = window.courtTest()
        draw(0)
        const gl = renderer.getContext()
        const pixels = new Uint8Array(16 * 16 * 4)
        gl.readPixels(
          (gl.drawingBufferWidth >> 1) - 8,
          (gl.drawingBufferHeight >> 1) - 8,
          16,
          16,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          pixels,
        )
        return [...pixels].some((v, i) => i % 4 !== 3 && v > 45)
      })
      assert.ok(visible, 'the scene was repainted')
      await p.click('#resume')
      await paint()
    }
    await p.keyboard.down('Space')
    await paint()
    assert.notEqual((await state()).charging, null)
    await lose()
    await p.keyboard.up('Space')
    assert.equal((await state()).charging, null)
    await restore()
    assert.equal((await state()).phase, 'ready')
    await p.evaluate(() => {
      const { game: g, draw, dt } = window.courtTest()
      g.score = [9, 10]
      g.server = -1
      g.ready()
      g.cpuStyle = 0
      g.beginToss()
      for (let i = 0; i < 1600 && (g.phase !== 'play' || g.elapsed < 0.16); i++) g.tick(dt)
      draw(0.016)
    })
    const before = await state()
    assert.equal(before.phase, 'play')
    await p.keyboard.down('KeyA')
    await lose()
    await p.keyboard.up('KeyA')
    await restore()
    assert.deepEqual(await state(), before, 'rally state retained and input cleared')
    await p.keyboard.press('Escape')
    await lose()
    await restore()
    assert.deepEqual(await state(), before)
    await p.evaluate(() => {
      const { game: g, dt, draw } = window.courtTest()
      for (let i = 0; i < 60; i++) g.tick(dt)
      draw(0.016)
    })
    assert.ok((await state()).time > before.time)
    assert.deepEqual(errors, [])
    await p.close()
  }
  const unavailable = await browser.newPage()
  const startupErrors = []
  unavailable.on('pageerror', (e) => startupErrors.push(e.message))
  await unavailable.addInitScript(() => {
    const context = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...options) {
      return kind.startsWith('webgl') ? null : context.call(this, kind, ...options)
    }
  })
  await unavailable.goto(new URL('../index.html', import.meta.url).href)
  await unavailable.waitForSelector('#startupFailure', { timeout: 5000 })
  assert.match(await unavailable.innerText('#startupFailure'), /WebGL/)
  assert.ok(await unavailable.isVisible('#startupFailure button'))
  assert.deepEqual(startupErrors, [])
  await unavailable.close()
  console.log(
    'WebGL loss/restore on charge, in play and paused, repeated on desktop and phone. Startup fallback passed.',
  )
} finally {
  await browser.close()
}
