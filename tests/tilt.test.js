import test from 'node:test'
import assert from 'node:assert/strict'
import { createTilt } from '../src/tilt.js'
import { stickKeys } from '../src/touch.js'

const rest = { x: 0, y: 0 }
const fire = (target, type, data) => target.dispatchEvent(Object.assign(new Event(type), data))

function phone(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0
  const win = Object.assign(new EventTarget(), {
    performance: { now: () => now },
    screen: { orientation: Object.assign(new EventTarget(), { angle: 0 }) },
    document: Object.assign(new EventTarget(), { hidden: false }),
    DeviceOrientationEvent: {},
    DeviceMotionEvent: {},
    isSecureContext: true,
  })
  const events = []
  const tilt = createTilt({ win, onStatus: event => events.push(event) })
  const wait = ms => { now += ms; t.mock.timers.tick(ms); return tilt.read() }
  const pose = (beta, gamma) => fire(win, 'deviceorientation', { beta, gamma })
  const hold = (beta, gamma) => {
    pose(beta, gamma)
    assert.deepEqual(wait(175), rest)
    assert.equal(tilt.status, 'ready')
  }
  return { win, tilt, wait, pose, hold, events }
}

test('screen directions survive both landscape rotations and a vertical grip', t => {
  const { win, tilt, hold, pose, wait } = phone(t)
  tilt.enable()
  for (const [angle, center, right, forward] of [
    [0, [30, 0], [30, 13], [18, 0]],
    [90, [0, -30], [12, -30], [0, -18]],
    [180, [-30, 0], [-30, -13], [-18, 0]],
    [270, [0, 30], [-12, 30], [0, 18]],
    [0, [90, 0], [78, 90], [78, 0]],
  ]) {
    win.screen.orientation.angle = angle
    fire(win.screen.orientation, 'change')
    assert.deepEqual(tilt.read(), rest)
    assert.equal(tilt.status, 'calibrating')
    hold(...center)
    pose(...right)
    const { x, y } = wait(135)
    assert.deepEqual(stickKeys(x, y), ['KeyD'])
    pose(...forward)
    const next = wait(135)
    assert.deepEqual(stickKeys(next.x, next.y), ['KeyW'])
  }
})

test('small tremors are ignored, a sustained lean is smooth and sensitivity is adjustable', t => {
  const { tilt, hold, pose, wait } = phone(t)
  tilt.enable()
  hold(0, 7)
  pose(1, 10)
  assert.deepEqual(wait(125), rest)
  pose(0, 19)
  const start = wait(16).x, steady = wait(120).x
  assert.ok(start > 0 && start < steady && steady < .7)
  tilt.setSensitivity(160)
  assert.equal(tilt.read().x, 1)
  tilt.setSensitivity(60)
  assert.ok(tilt.read().x < .41)
  tilt.setSensitivity(100)
  pose(0, 10.5)
  assert.ok(wait(130).x > 0, 'keep the step near the engage threshold')
  pose(0, 9)
  assert.deepEqual(wait(100), rest)
  pose(0, 10.5)
  assert.deepEqual(wait(100), rest, 'do not arm a second step from jitter')
  pose(0, -15)
  assert.equal(wait(100).x, -1)
  tilt.recenter()
  assert.deepEqual(tilt.read(), rest)
  hold(0, -15)
})

test('permission starts on tap only, and disabling cancels pending permission and calibration', async t => {
  const { win, tilt, pose, wait, events } = phone(t)
  let resolve
  win.DeviceOrientationEvent.requestPermission = () => new Promise(done => { resolve = done })
  await tilt.enable({ restore: true })
  assert.equal(resolve, undefined)
  assert.equal(tilt.status, 'off')
  const request = tilt.enable()
  assert.equal(typeof resolve, 'function')
  tilt.disable()
  resolve('granted')
  await request
  pose(0, 0)
  wait(3000)
  assert.deepEqual(events, ['permission', 'off'])
  win.DeviceOrientationEvent.requestPermission = async () => { throw new Error('denied') }
  await tilt.enable()
  assert.equal(tilt.status, 'denied')
  win.DeviceOrientationEvent.requestPermission = async () => 'granted'
  await tilt.enable()
  pose(0, 0)
  tilt.disable()
  wait(3000)
  assert.equal(tilt.status, 'off')
})

test('unavailable, invalid and lost sensor readings never leave a movement key held', t => {
  const { win, tilt, wait, pose, hold } = phone(t)
  win.isSecureContext = false
  tilt.enable()
  assert.equal(tilt.status, 'insecure')
  win.isSecureContext = true
  delete win.DeviceMotionEvent
  delete win.DeviceOrientationEvent
  tilt.enable()
  assert.equal(tilt.status, 'unsupported')
  win.DeviceOrientationEvent = {}
  tilt.enable({ restore: true })
  pose(null, null)
  pose(45, NaN)
  assert.deepEqual(wait(3000), rest)
  assert.equal(tilt.status, 'timeout')
  tilt.enable()
  hold(0, 0)
  wait(3000)
  assert.equal(tilt.status, 'ready', 'idle change-only sensors remain usable')
  pose(0, 20)
  assert.equal(wait(150).x, 1)
  assert.deepEqual(wait(550), rest)
  assert.deepEqual(wait(2600), rest)
  assert.equal(tilt.status, 'timeout')
})

test('backgrounding releases motion and returning recalibrates at the new grip', t => {
  const { win, tilt, hold, pose, wait } = phone(t)
  tilt.enable()
  hold(20, 0)
  for (const [pause, resume] of [['blur', 'focus'], ['pagehide', 'pageshow'], [null, null]]) {
    pose(20, 25)
    assert.ok(wait(100).x > .5)
    if (pause) fire(win, pause)
    else { win.document.hidden = true; fire(win.document, 'visibilitychange') }
    assert.deepEqual(tilt.read(), rest)
    pose(0, -30)
    assert.deepEqual(wait(3000), rest)
    if (resume) fire(win, resume)
    else { win.document.hidden = false; fire(win.document, 'visibilitychange') }
    hold(30, 4)
  }
})

test('motion fallback handles both gravity signs, and orientation readings take precedence', t => {
  const { win, tilt, wait, pose } = phone(t)
  delete win.DeviceOrientationEvent
  for (const sign of [1, -1]) {
    const gravity = (x, z) => fire(win, 'devicemotion', {
      accelerationIncludingGravity: { x: sign * x, y: 0, z: sign * z },
    })
    tilt.enable()
    gravity(0, 9.81)
    wait(180)
    assert.equal(tilt.status, 'ready')
    gravity(3.5, 9.1)
    assert.equal(wait(130).x, -1)
    pose(0, 20)
    gravity(3.5, 9.1)
    assert.equal(wait(130).x, 1)
    tilt.disable()
  }
})

test('an upright legacy landscape phone can steer using gravity alone', t => {
  const { win, tilt, wait } = phone(t)
  delete win.screen.orientation
  win.orientation = -90
  tilt.enable()
  const gravity = (x, y) => fire(win, 'devicemotion', {
    accelerationIncludingGravity: { x, y, z: 0 },
  })
  gravity(9.81, 0)
  wait(200)
  gravity(9.2, 3.4)
  assert.equal(wait(150).x, 1)
})
