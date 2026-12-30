import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ViewMotion, neutral } from '../src/motion.js'
import { padAim } from '../src/gamepad.js'

function gesture(profile = {}, dx = 0.156, dy = 0.091, duration = 0.091, steps = 9, absolute = false) {
  const look = new ViewMotion(profile)
  if (absolute) look.sample(0, 0, 0)
  else look.relative(0, 0, 0)
  for (let i = 1; i <= steps; i++) {
    const t = (duration * i) / steps
    if (absolute) look.sample((dx * i) / steps, (dy * i) / steps, t)
    else look.relative(dx / steps, dy / steps, t)
  }
  return look.read(duration)
}
const close = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) < tolerance, a + ' vs ' + b)

test('standard handling survives malformed settings, and aiming and brush effort are independent', () => {
  const original = gesture()
  assert.deepEqual(gesture({ aim: 100, brush: 100, steady: 0 }), original)
  assert.deepEqual(gesture({ aim: '10', brush: Infinity, steady: {} }), original)
  assert.deepEqual(gesture({ aim: 700, brush: -89, steady: 102 }), original)
  const precise = gesture({ aim: 60 })
  const lively = gesture({ aim: 150 })
  assert.ok(precise.aim < original.aim && lively.aim > original.aim)
  assert.ok(precise.pitch < original.pitch && lively.pitch > original.pitch)
  for (const key of ['up', 'across', 'speed']) assert.equal(precise[key], lively[key])
  const heavy = gesture({ brush: 60 }),
    light = gesture({ brush: 155 })
  for (const key of ['up', 'across', 'speed'])
    assert.ok(heavy[key] < original[key] && light[key] > original[key])
  assert.equal(heavy.aim, light.aim)
  assert.equal(heavy.pitch, light.pitch)
  close(original.aim, 0.156 * 1.28)
  close(original.pitch, 0.091)
})

test('steady strokes damp only the fast target movement with matching relative and fallback input', () => {
  for (const absolute of [true, false])
    for (const steps of [4, 9, 18, 30]) {
      const fast = gesture({}, -0.42, 0.247, 0.075, steps, absolute)
      const precision = gesture({ steady: 80 }, -0.42, 0.247, 0.075, steps, absolute)
      close(fast.aim * 0.2, precision.aim)
      close(fast.pitch * 0.2, precision.pitch)
      for (const key of ['up', 'across', 'speed']) close(fast[key], precision[key])
      const slow = gesture({ steady: 100 }, -0.23, 0.26, 0.34, steps, absolute)
      close(slow.aim, -0.23 * 1.28)
      close(slow.pitch, 0.26)
    }
  const view = new ViewMotion({ steady: 100 })
  view.sample(0, 0, 0)
  view.sample(0.3, 0.2, 0.02)
  assert.equal(view.read(0.02).aim, 0)
  view.sample(0.34, 0.21, 0.13)
  close(view.read(0.13).aim, 0.04 * 1.28)
  view.center()
  assert.deepEqual(view.read(0.13), neutral)
})

test('all response curves are monotonic, symmetric and retain full gamepad reach', () => {
  for (const aim of [55, 75, 100, 120, 160]) {
    const look = new ViewMotion({ aim, steady: 95, brush: 150 })
    let previous = -2
    for (let i = -100; i <= 100; i++) {
      const x = i / 100
      padAim(look, { x, y: -x, dx: 0, dy: 0, t: 0, span: 0.01 })
      const hit = look.read(0)
      assert.ok(hit.aim > previous && Math.abs(hit.aim) <= 1)
      close(hit.aim, -hit.pitch)
      if (!i || Math.abs(i) === 100) close(hit.aim, x)
      previous = hit.aim
    }
  }
})

test('changing feel clears latent spin and never raises the legal input ceilings', () => {
  const look = new ViewMotion()
  look.relative(0.15, -0.26, 0.01)
  assert.notEqual(look.read(0.01).up, 0)
  look.setFeel({ aim: 75, brush: 130, steady: 30 })
  assert.equal(look.read(0.01).up, 0)
  assert.notEqual(look.read(0.01).aim, 0)
  look.relative(20, 10, 0.02)
  const hit = look.read(0.02)
  for (const [key, n] of Object.entries(hit)) assert.ok(Number.isFinite(n) && Math.abs(n) <= 1, key)
  assert.equal(hit.up, 1)
  look.center()
  assert.deepEqual(look.read(0.03), neutral)
})
