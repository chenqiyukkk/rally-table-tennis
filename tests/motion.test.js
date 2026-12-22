import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { ViewMotion, neutral, serviceStroke, zone } from '../src/motion.js'
import { dt, predict } from '../src/physics.js'

function gesture(dx, dy, duration, n) {
  const view = new ViewMotion()
  for (let i = 0; i <= n; i++) {
    view.sample((dx * i) / n, (dy * i) / n, (duration * i) / n)
  }
  return view.read(duration)
}

test('mouse velocity is stable across sample rates, slow aiming and reversing suppress spin', () => {
  const fast = gesture(0.23, 0.22, 0.11, 20)
  const sparse = gesture(0.23, 0.22, 0.11, 4)
  const slow = gesture(0.23, 0.22, 1, 60)
  assert.ok(Math.abs(fast.speed - sparse.speed) < 0.005)
  assert.ok(fast.speed > slow.speed * 5 && slow.aim > 0.25)
  const view = new ViewMotion()
  view.sample(0, 0, 0)
  view.sample(0.33, 0, 0.015)
  view.sample(0, 0, 0.03)
  assert.ok(view.read(0.03).speed < 0.15)
  assert.equal(view.read(0.4).speed, 0)
  view.center()
  assert.deepEqual(view.read(1), neutral)
})

test('locked aim stops at the edge but the brush stays live and reverses immediately', () => {
  const view = new ViewMotion()
  for (let i = 0; i < 20; i++) view.relative(0.2, 0.2, i * 0.01)
  assert.equal(view.x, 1)
  assert.equal(view.y, 1)
  assert.ok(view.read(0.2).up > 0.9)
  view.relative(-0.1, -0.1, 0.21)
  assert.equal(view.x, 0.9)
  assert.equal(view.y, 0.9)
  assert.ok(view.read(0.21).up < 0)
  view.clearStroke()
  assert.equal(view.read(0.22).speed, 0)
  assert.equal(view.y, 0.9)
  view.center()
  view.relative(-0.2, 0.2, 0.25)
  assert.ok(view.read(0.25).across < 0 && view.read(0.25).up > 0)
})

test('direction, mixed spin, speed, toss height and power all affect serving', () => {
  for (let k = 0; k < 4; k++) {
    const stroke = (x, y) => serviceStroke(k, 0.52, 0.8, zone.ideal, gesture(x, y, 0.07, 9))
    assert.ok(stroke(0.55, 0).side > 0 && stroke(-0.55, 0).side < 0)
    assert.ok(stroke(0, 0.55).top > 0 && stroke(0, -0.55).top < 0)
    const diag = stroke(-0.46, 0.43)
    assert.ok(diag.side < 0 && diag.top > 0 && diag.aim < 0)
    assert.ok(diag.power > stroke(0, 0).power)
    const sweep = gesture(0, 0.56, 0.08, 11)
    const strong = serviceStroke(k, 0.72, 1.62, zone.ideal, sweep)
    assert.ok(strong.top > serviceStroke(k, 0.72, 0.22, zone.ideal, sweep).top)
    assert.ok(strong.top > serviceStroke(k, 0.1, 1.62, zone.ideal, sweep).top)
  }
})

function toss(seconds) {
  const g = new Game()
  g.beginToss()
  for (let i = 0; i < (seconds * g.pace) / dt; i++) g.tick(dt)
  assert.equal(g.phase, 'ready')
  g.releaseToss()
  assert.equal(g.phase, 'toss')
  return g
}
test('space duration sets actual apex, only a manual falling-ball stroke can start play', () => {
  for (const seconds of [0, 0.45, 1.1]) {
    const g = toss(seconds)
    let peak = 0
    while (g.ball.vy > 0) {
      g.tick(dt)
      peak = Math.max(peak, g.ball.y)
    }
    assert.ok(Math.abs(peak - 1.13 - g.launch.height) < 0.001)
    assert.ok(seconds === 0 ? peak < 1.36 : peak > 1.75)
    while (g.ball.y > zone.ideal) g.tick(dt)
    assert.ok(g.canServe)
    g.motion = gesture(0.26, 0.17, 0.13, 10)
    g.press(1)
    g.release(1)
    assert.equal(g.rally, 1)
    assert.ok(g.landing && g.landing.x > 0 && g.ball.side > 0 && g.ball.top > 0)
    assert.equal(g.human.swing.kind, 0)
  }
  const early = toss(0.3)
  early.easyServe = false
  early.press(1)
  early.release(1)
  assert.equal(early.winner, -1)
  assert.match(early.cause, /过早/)
  const late = toss(0.85)
  for (let i = 0; i < 400 && late.phase === 'toss'; i++) late.tick(dt)
  assert.equal(late.winner, -1)
  assert.match(late.cause, /错过/)
})
test('heavy chopped AI serve nets a passive touch, active lifting clears the same serve', (t) => {
  t.mock.method(Math, 'random', () => 0.8)
  for (const lift of [false, true]) {
    const g = new Game()
    g.server = -1
    g.ready()
    g.start()
    g.keys.add('KeyW')
    while (g.rally === 0) g.tick(dt)
    assert.equal(g.launch.kind, 3)
    const contact = g.samples.find((b) => b.z > 0.853)
    assert.ok(contact.top < -40)
    g.human.x = contact.x + 0.15
    while (g.elapsed < contact.t - 0.1) g.tick(dt)
    if (lift) g.motion = gesture(0, 0.5, 0.08, 10)
    g.press(-1)
    g.release(-1)
    while (g.rally === 1 && g.phase === 'play') g.tick(dt)
    assert.equal(g.rally, 2)
    if (lift) assert.ok(g.landing && g.ball.top > 0)
    else {
      assert.equal(predict(g.ball, -1, 1).event, 'net')
      while (g.phase === 'play') g.tick(dt)
      assert.equal(g.winner, -1)
      assert.match(g.cause, /下旋/)
    }
  }
})
