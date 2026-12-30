import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frameMeter, qualityMode, renderRatio } from '../src/render-policy.js'

test('balanced reproduces the original pixel budget exactly, smooth and sharp stay within caps', () => {
  assert.equal(qualityMode('untrusted'), 'auto')
  for (const width of [320, 390, 844, 1280, 1920, 2560, 3840, 8192]) {
    const height = width < 500 ? 860 : Math.round(width / 1.7)
    for (const touch of [false, true])
      for (const dpr of [0.75, 1, 1.5, 2, 3, 4])
        for (const scale of [0.72, 0.86, 1]) {
          const ratio = (mode) => renderRatio(mode, scale, width, height, dpr, touch)
          const old = scale * Math.min(dpr, 1.65, Math.sqrt((touch ? 18e5 : 36e5) / (width * height)))
          assert.equal(old, ratio('auto'))
          assert.equal(ratio(null), old)
          assert.ok(ratio('smooth') <= old * 0.81)
          assert.ok(ratio('sharp') >= old && ratio('sharp') <= dpr)
          assert.ok(ratio('sharp') ** 2 * width * height <= (touch ? 28e5 : 48e5) + 0.1)
        }
  }
  assert.ok(Number.isFinite(renderRatio('auto', 1, 0, 0, 2, false)))
})

test('frame meter records wall time before the physics clamp, not paused or hidden time', () => {
  const meter = frameMeter()
  let t = 1000
  meter.frame(t)
  assert.equal(meter.read().frames, 0)
  for (let i = 0; i < 100; i++) meter.frame((t += 1000 / 60))
  meter.interrupt()
  meter.frame((t += 30000))
  const smooth = meter.read()
  assert.equal(smooth.frames, 100)
  assert.equal(smooth.fps, 60)
  assert.equal(smooth.peak, 17)
  meter.frame((t += 180))
  assert.equal(meter.read().peak, 180)
  assert.equal(meter.read().p95, 17)
  meter.frame(t)
  assert.equal(meter.read().frames, 101)
  for (let i = 0; i < 140; i++) meter.frame((t += 1000 / 30))
  const low = meter.read()
  assert.deepEqual([low.frames, low.fps, low.p95, low.peak], [120, 30, 33, 33])
  assert.equal(low.history.length, 120)
  meter.clear()
  assert.equal(meter.read().frames, 0)
  meter.frame(10)
  meter.frame(9)
  meter.frame(25)
  assert.equal(meter.read().frames, 1)
  assert.ok(meter.read().fps > 0)
})
