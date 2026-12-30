import test from 'node:test'
import assert from 'node:assert/strict'
import { PadReader, standardPad, padAim } from '../src/gamepad.js'
import { ViewMotion } from '../src/motion.js'

const pad = () => ({
  mapping: 'standard',
  connected: true,
  index: 0,
  id: 'Controller',
  axes: [0, 0, 0, 0],
  buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false })),
})

test('ignore drift, missing devices, malformed axes and nonstandard controller layouts', () => {
  const p = pad()
  assert.equal(standardPad(null), false)
  assert.equal(standardPad({ ...p, mapping: '' }), false)
  assert.equal(standardPad({ ...p, connected: false }), false)
  assert.equal(standardPad(p), true)
  const reader = new PadReader()
  p.axes = [-0.14, 0.12, 0.12, 0.12]
  const frame = reader.sample(p, 0, 'court')
  assert.ok(!frame.active && !frame.blocked)
  assert.equal(frame.aim, null)
  p.axes = [NaN, Infinity, NaN, -Infinity]
  assert.equal(reader.sample(p, 20, 'court').active, false)
})

test('a partly squeezed trigger fires once with hysteresis and releases exactly once', () => {
  const p = pad(),
    r = new PadReader()
  const sample = (value) => {
    p.buttons[7] = { pressed: false, value }
    return r.sample(p, 5, 'court')
  }
  assert.deepEqual(sample(0).down, [])
  assert.deepEqual(sample(0.55).down, ['Forehand'])
  for (const n of [0.98, 0.49, 0.34, 0.23]) {
    const frame = sample(n)
    assert.deepEqual(frame.down, [])
    assert.deepEqual(frame.up, [])
  }
  assert.deepEqual(sample(0.12).up, ['Forehand'])
  assert.deepEqual(sample(0).up, [])
})

test('menu confirm, disconnect, refocus and cancellation all require neutral before resuming', () => {
  const p = pad(),
    r = new PadReader()
  const read = (screen) => r.sample(p, 0, screen)
  read('menu')
  p.buttons[0].pressed = true
  assert.deepEqual(read('menu').down, ['Space'])
  assert.ok(read('court').blocked)
  assert.deepEqual(read('court').down, [])
  p.buttons[0].pressed = false
  assert.deepEqual(read('court').up, [])
  p.buttons[0].pressed = true
  assert.deepEqual(read('court').down, ['Space'])
  assert.ok(r.sample(null, 0, 'court').lost)
  assert.equal(r.sample(null, 0, 'court').lost, false)
  assert.ok(read('court').blocked)
  p.buttons[0].pressed = false
  p.axes[0] = 1
  assert.ok(read('court').blocked)
  p.axes[0] = 0
  assert.ok(!read('court').blocked)
  r.block()
  p.buttons[7].value = 1
  assert.ok(read('court').blocked)
})

test('aim stays put on stick recoil and a second flick can reverse spin', () => {
  const p = pad(),
    r = new PadReader(),
    look = new ViewMotion()
  let ms = 0
  const move = (x, y) => {
    p.axes[2] = x
    p.axes[3] = y
    const { aim } = r.sample(p, (ms += 1000 / 60), 'court')
    if (aim) padAim(look, aim)
    return look.read(ms / 1000)
  }
  move(0, 0)
  move(0.02, -0.42)
  const top = move(0.1, -0.99)
  assert.ok(top.up > 0.65 && top.pitch > 0.94)
  for (const y of [-0.66, -0.38, -0.1, 0.08, 0]) {
    const recoil = move(0.04, y)
    assert.ok(recoil.pitch > 0.94 && recoil.up >= 0)
  }
  assert.ok(move(0, 0.95).up < -0.65)
  const diagonal = move(0.71, 0.71)
  assert.ok(diagonal.aim > 0.92 && diagonal.pitch < -0.91, 'full range into corners')
})

test('slow precision aiming adds no artificial speed on 30, 60 or 144Hz devices', () => {
  for (const hz of [30, 60, 144]) {
    const p = pad(),
      r = new PadReader(),
      look = new ViewMotion()
    for (let i = 0; i <= hz * 2; i++) {
      p.axes[2] = i / (hz * 2)
      const { aim } = r.sample(p, (i * 1000) / hz, 'court')
      if (aim) padAim(look, aim)
    }
    const m = look.read(2)
    assert.equal(m.aim, 1)
    assert.equal(m.speed, 0)
  }
})
