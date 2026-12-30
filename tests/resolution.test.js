import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createResolutionScaler } from '../src/resolution.js'

test('pending changes never allocate buffers for a hidden court',()=>{
  const scaler = createResolutionScaler()
  for(let i=0;i<72;i++)scaler.step(4000+i*35,.035,true)
  assert.equal(scaler.pending,.86)
  assert.equal(scaler.step(7100,.05,false,true),null)
  assert.equal(scaler.scale,1)
  assert.equal(scaler.step(7200,.016,false),.86)
})

test('transient stutter defers downscale out of rallies and recovers on steady 60 Hz frames', () => {
  const scaler = createResolutionScaler()
  assert.equal(scaler.scale, 1)

  // 72 slow frames (30 ms) during a rally queue a downscale without reallocating mid-rally.
  let now = 4000
  for (let i = 0; i < 72; i++) {
    now += 30
    assert.equal(scaler.step(now, 0.03, true), null)
  }
  assert.equal(scaler.scale, 1)
  assert.equal(scaler.pending, 0.86)

  // Between points the deferred downscale applies once.
  now += 16.67
  assert.equal(scaler.step(now, 1 / 60, false), 0.86)
  assert.equal(scaler.scale, 0.86)
  assert.equal(scaler.pending, null)

  // Before the 8-second scale-up cooldown elapses, steady 60 Hz frames do not bounce back immediately.
  const scaledAt = now
  while (now - scaledAt < 7500) {
    now += 1000 / 60
    assert.equal(scaler.step(now, 1 / 60, false), null)
  }
  assert.equal(scaler.scale, 0.86)

  // After the 8-second cooldown, steady 60 Hz (16.67 ms) recovers step by step back to 1.0.
  let recovered = false
  for (let i = 0; i < 120; i++) {
    now += 1000 / 60
    const next = scaler.step(now, 1 / 60, false)
    if (next != null) {
      assert.ok(Math.abs(next - 0.93) < 1e-9)
      recovered = true
      break
    }
  }
  assert.ok(recovered, '60 Hz display should recover from 0.86 to 0.93')

  const secondAt = now
  while (now - secondAt < 8000) {
    now += 1000 / 60
    scaler.step(now, 1 / 60, false)
  }
  let full = false
  for (let i = 0; i < 120; i++) {
    now += 1000 / 60
    const next = scaler.step(now, 1 / 60, false)
    if (next != null) {
      assert.equal(next, 1)
      full = true
      break
    }
  }
  assert.ok(full, '60 Hz display should recover all the way back to 1.0')
})
