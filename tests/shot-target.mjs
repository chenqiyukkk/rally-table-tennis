import { chromium } from 'playwright-core'
import { fixedCourt } from './court-fixture.mjs'
import assert from 'node:assert/strict'
const dir = process.env.RALLY_SCREENSHOTS
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
const inspect = process.argv.includes('--inspect')
try {
  for (const [w, h, touch, dpr] of [
    [1280, 720, false, 1],
    [390, 844, true, 2],
    [844, 390, true, 1],
    [320, 568, true, 1],
    [568, 320, true, 1],
    [800, 600, false, 1],
    [1920, 1080, false, 1],
  ]) {
    const { p, errors } = await fixedCourt(browser, w, h, touch, { deviceScaleFactor: dpr })
    const row = await p.evaluate(() => {
      const { game: g, draw, scene, camera, renderer } = window.courtTest()
      g.server = -1
      g.ready()
      const sample = { ...g.ball, x: 0.39, y: 1.06, z: 1.18, vy: -0.1, vz: 3, t: 0.43 }
      Object.assign(g, {
        phase: 'play',
        receiver: 1,
        rally: 4,
        remaining: 1,
        elapsed: 0.31,
        time: 1,
        ball: { ...sample, x: -0.25, z: 0.08, y: 1.25 },
        landing: { x: 0.46, z: 0.71 },
        samples: [sample],
        motion: { aim: 0.7, pitch: 0.14, across: 0, up: 0, speed: 0 },
        held: { hand: 1, start: 0.98 },
      })
      Object.assign(g.human, { x: 0, z: 1.6 })
      draw(0.016)
      const find = (name) => scene.getObjectByName(name)
      const target = find('shot-aim'),
        landing = find('shot-landing')
      if (!target || !landing) {
        const previous = []
        scene.traverse((o) => {
          if (o.geometry?.parameters?.innerRadius === 0.063)
            previous.push({ x: o.position.x, z: o.position.z, visible: o.visible })
        })
        return { previous }
      }
      const gl = renderer.getContext()
      const read = (marker) => {
        const projected = marker.position.clone().project(camera)
        const ratio = gl.drawingBufferWidth / innerWidth
        const side = Math.floor(42 * ratio)
        const x = Math.round((projected.x + 1) * 0.5 * gl.drawingBufferWidth - side / 2)
        const y = Math.round((projected.y + 1) * 0.5 * gl.drawingBufferHeight - side / 2)
        const pixels = () => {
          const a = new Uint8Array(side * side * 4)
          renderer.render(scene, camera)
          gl.readPixels(x, y, side, side, gl.RGBA, gl.UNSIGNED_BYTE, a)
          return a
        }
        const one = pixels()
        const visible = marker.visible
        marker.visible = false
        const two = pixels()
        marker.visible = visible
        let count = 0,
          peak = 0
        for (let i = 0; i < one.length; i += 4) {
          const d = Math.max(...[0, 1, 2].map((j) => Math.abs(one[i + j] - two[i + j])))
          if (d > 50) count++
          peak = Math.max(peak, d)
        }
        return {
          count: Math.round(count / (ratio * ratio)),
          peak,
          visible,
          x: marker.position.x,
          z: marker.position.z,
        }
      }
      const before = JSON.stringify([g.motion, g.ball, g.held, g.score, g.landing])
      const result = { target: read(target), bounce: read(landing) }
      draw(0)
      result.stable = before === JSON.stringify([g.motion, g.ball, g.held, g.score, g.landing])
      return result
    })
    console.log(w, JSON.stringify(row))
    if (dir) await p.screenshot({ path: dir + '/' + w + '-drop.png', animations: 'disabled', scale: 'css' })
    if (!inspect) {
      assert.ok(row.target, 'return aim missing. Legacy position ' + JSON.stringify(row.previous))
      assert.ok(row.stable)
      assert.ok(Math.abs(row.target.z + 0.405 + 0.14 * 0.13) < 1e-5, 'drop should aim short')
      assert.ok(Math.abs(row.target.x - 0.7 * 0.659) < 1e-5)
      assert.equal(row.bounce.x, 0.46)
      assert.equal(row.bounce.z, 0.71)
      for (const item of [row.target, row.bounce]) {
        assert.ok(
          item.visible && item.count > 12 && item.peak > 85,
          'marker is not legible at ' + w + ': ' + JSON.stringify(item),
        )
        assert.ok(item.count < 670, 'marker is too large')
      }
      const phases = await p.evaluate(() => {
        const { game: g, draw, scene } = window.courtTest()
        const target = scene.getObjectByName('shot-aim')
        const landing = scene.getObjectByName('shot-landing')
        const check = () => {
          draw(0)
          return [target.visible, landing.visible]
        }
        g.remaining = 0
        const contact = check()
        g.remaining = 1
        g.assist = document.getElementById('assist').checked = false
        const hidden = check()
        g.assist = document.getElementById('assist').checked = true
        g.receiver = -1
        const other = check()
        g.receiver = 1
        g.phase = 'point'
        const done = check()
        return [contact, hidden, other, done]
      })
      assert.deepEqual(phases, [
        [true, false],
        [false, false],
        [false, false],
        [false, false],
      ])
    }
    assert.deepEqual(errors, [])
    await p.close()
  }
} finally {
  await browser.close()
}
