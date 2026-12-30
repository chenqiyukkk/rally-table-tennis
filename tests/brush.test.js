import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { PerspectiveCamera, Vector3 } from 'three'
import { turnView, ViewMotion, neutral, styles, serviceStroke } from '../src/motion.js'
import { blank, dt } from '../src/physics.js'
import { rallyPath, servicePose } from '../src/strokes.js'
import { prepareStroke, sampleStroke } from '../src/capture.js'

test('windup reads the same diagonal, high loop, crowded flick and low save as live contact', t => {
  t.mock.method(Math, 'random', () => .5)
  for (const [hand, x, y, up, across, expected] of [
    [1, .41, 1.12, .73, .63, '前冲弧圈'],
    [1, .41, 1.12, .73, .48, '高调弧圈'],
    [-1, -.16, 1.04, .72, 0, '拧拉冒高'],
    [1, .41, .47, .82, 0, '放高球'],
  ]) {
    const g = new Game()
    const z = hand < 0 ? 1.30 : 1.76
    const ball = { ...blank(x, y, z), vz: 4, vy: .1 }
    Object.assign(g, {
      phase: 'play', receiver: 1, remaining: 0, rally: 1, elapsed: .3, time: 1, ball,
      landing: { x, z: 1.23 }, launch: { stroke: {} }, samples: [{ ...ball, t: .3 }],
      motion: { ...neutral, up, across, speed: .83 }, held: { hand, start: .8 },
    })
    Object.assign(g.human, { x: 0, z: z + .32, crouch: y < .5 ? 1 : 0 })
    const before = prepareStroke(g)
    g.tryReturn()
    assert.equal(g.human.swing?.label, expected)
    assert.equal(before.label, expected)
  }
})

test('a released stroke keeps the brush while waiting for the ball but aim and reversals stay live', t => {
  t.mock.method(Math, 'random', () => .5)
  for (const sign of [-1, 1]) {
    const g = new Game()
    Object.assign(g, { phase: 'play', receiver: 1, remaining: 0, elapsed: 0,
      ball: { ...blank(.39, 1.15, 1.21), vz: 3.5, vy: .1 }, samples: [{ z: 2 }] })
    g.human.x = 0
    g.motion = { ...neutral, up: sign * .78, speed: .85 }
    g.press(1)
    g.time += .23
    g.release(1)
    assert.ok(g.queue)
    Object.assign(g.motion, { ...neutral, aim: .55 })
    for (let i = 0; i < 100 && !g.human.swing; i++) g.tick(dt)
    assert.equal(g.human.swing?.brush.y, sign * .78)
    assert.ok(g.ball.top * sign > 0)
    assert.ok(g.landing.x > .15)
    assert.equal(g.strokeMotion.up, 0)
  }
})

test('assisted early serve saves a cut, allows a later reversal and clears it after contact', t => {
  t.mock.method(Math, 'random', () => .5)
  for (const reverse of [false, true]) {
    const g = new Game()
    g.easyServe = true
    g.start(.35)
    g.motion = { ...neutral, speed: .7, up: -.72 }
    g.press(1)
    g.release(1)
    assert.ok(g.pendingServe)
    g.motion = { ...neutral, aim: .4 }
    g.tick(dt)
    if (reverse) {
      g.motion.up = .6
      g.tick(dt)
      g.motion.up = 0
    }
    for (let i = 0; i < 350 && g.phase === 'toss'; i++) g.tick(dt)
    assert.equal(g.phase, 'play')
    assert.ok(reverse ? g.launch.stroke.top > 35 : g.launch.stroke.top < -35)
    assert.ok(g.launch.stroke.aim > .15)
    assert.equal(g.strokeMotion.up, 0)
  }
})

test('screen and pointer travel agree across both FOVs, aspect ratios and diagonal motion', () => {
  for (const fov of [39, 45, 67])
    for (const aspect of [1, 16 / 9, 21 / 9]) {
      const cam = new PerspectiveCamera(fov, aspect, 0.03, 42)
      cam.position.set(0.7, 2, 3)
      cam.lookAt(0, 1, 0)
      const target = new Vector3(0, 1, 0)
      turnView(cam, { x: 0.37, y: -0.2 })
      cam.updateMatrixWorld()
      target.project(cam)
      assert.ok(Math.abs(target.x + 0.37) < 1e-6 && Math.abs(target.y - 0.2) < 1e-6)
      target.set(0, 1, 0)
      cam.lookAt(target)
      turnView(cam, { x: 0.37, y: -0.2 }, 0.55)
      cam.updateMatrixWorld()
      target.project(cam)
      assert.ok(Math.abs(target.x + 0.37 * 0.55) < 1e-6 && Math.abs(target.y - 0.11) < 1e-6)
    }
})
test('flicks drive the grip without camera catch-up, slow aiming still moves the view', () => {
  const swipe = (seconds) => {
    const view = new ViewMotion()
    for (let i = 0; i <= 10; i++) {
      const now = (i * seconds) / 10
      view.sample(i * 0.04, i * 0.04, now)
      view.animate(seconds / 10, view.read(now))
    }
    return view
  }
  const fast = swipe(0.065)
  const slow = swipe(0.9)
  assert.ok(fast.hand.x > 0.6 && fast.hand.y > 0.6)
  assert.ok(fast.camera.x < 0.01 && fast.camera.y < 0.01)
  assert.ok(slow.camera.x > 0.25 && slow.camera.y > 0.15)
  assert.equal(fast.read(0.065).aim, slow.read(0.9).aim)
  for (let i = 1; i <= 60; i++) fast.animate(1 / 60, fast.read(0.065 + i / 60))
  assert.ok(fast.camera.x < 0.012 && fast.camera.y < 0.012)
  for (let i = 1; i <= 15; i++) {
    fast.sample(0.4 * (1 - i / 15), 0.4 * (1 - i / 15), 1.065 + i * 0.05)
  }
  assert.deepEqual(fast.pan, { x: 0, y: 0 })
  fast.center()
  assert.deepEqual(fast.camera, { x: 0, y: 0 })
  assert.deepEqual(fast.hand, { x: 0, y: 0 })
})
test('reverse the brush at contact without moving the aim off-centre', () => {
  const view = new ViewMotion()
  view.sample(0, 0, 0)
  view.sample(0.34, 0.38, 0.07)
  assert.equal(view.x, 0.34)
  assert.equal(view.y, 0.38)
  view.sample(0.34, 0.299, 0.093)
  assert.ok(view.read(0.097).up < -0.2)
  assert.equal(view.read(0.22).up, 0)
  view.center()
  view.sample(0.35, 0.289, 0.25)
  assert.ok(Math.abs(view.x - 0.01) < 1e-6 && Math.abs(view.y + 0.01) < 1e-6)
})
test('equal power and contact, different brush changes both the physical spin and stroke', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const [z, hand, upShot, downShot] of [
    [1.54, -1, '反手拧拉', '搓球'],
    [2.03, 1, '正手弧圈', '搓球'],
    [2.79, 1, '远台反拉', '削球'],
  ]) {
    for (const up of [-0.32, 0.32]) {
      const g = new Game()
      g.human.x = 0
      g.human.z = z
      g.phase = 'play'
      g.receiver = 1
      g.remaining = 0
      g.ball = { ...blank(hand === 1 ? 0.39 : -0.14, 1, z - 0.91), vz: 4 }
      g.samples = [{ ...g.ball, z: z - 0.44 }]
      g.motion = { ...neutral, up: -up }
      g.press(hand)
      g.time += 0.28 * g.pace
      g.release(hand)
      assert.ok(g.queue)
      g.motion = { ...neutral, up }
      g.ball.z = z - 0.44
      g.tryReturn()
      assert.equal(g.last, up > 0 ? upShot : downShot)
      assert.ok(g.ball.top * up > 0)
      assert.ok(g.landing)
    }
  }
})
test('stance never locks the striking hand or spin on an assisted serve', () => {
  for (const [kind, style] of styles.entries())
    for (const hand of [-1, 1])
      for (const up of [-0.85, 0.85]) {
        const g = new Game()
        g.cycle(kind)
        assert.equal(g.human.x, style.start)
        g.start(0.45)
        g.press(-hand)
        for (let i = 0; i < 12; i++) g.tick(dt)
        const heldPower = g.power
        g.press(hand)
        assert.ok(heldPower > 0 && g.power === heldPower)
        g.release(-hand)
        assert.ok(g.held)
        g.motion = { ...neutral, up: -up }
        g.release(hand)
        assert.equal(g.pendingServe.hand, hand)
        g.motion = { ...neutral, up }
        for (let i = 0; i < 300 && g.phase === 'toss'; i++) g.tick(dt)
        assert.equal(g.human.swing.hand, hand)
        assert.ok(g.ball.top * up > 0 && g.landing)
        assert.deepEqual(
          serviceStroke(kind, 0.7, 0.5, 1.12, g.motion, hand),
          serviceStroke(0, 0.7, 0.5, 1.12, g.motion, hand),
        )
      }
})
test('loading moves the racket, with a lower starting point for a loop than a compact drive', () => {
  for (const [kind, style] of styles.entries()) {
    const prep = (wind) => servicePose(kind, { hand: style.hand }, wind, { vy: 0, y: 1.13 }, 0, null, 0)
    assert.ok(prep(1).centre.distanceTo(prep(0).centre) > 0.09)
  }
  const back = (label, hand, power) => {
    const pose = sampleStroke(hand, -0.15, power, 0.44)
    rallyPath(pose, { hand, label, power, y: 1.09 }, -0.15, hand === 1 ? 0.4 : -0.14, 0.44)
    return pose.path
  }
  assert.ok(back('正手弧圈', 1, 0.85).y < back('正手攻球', 1, 0.46).y - 0.1)
  assert.ok(back('反手弧圈', -1, 0.85).z > back('反手快拨', -1, 0.32).z)
})
