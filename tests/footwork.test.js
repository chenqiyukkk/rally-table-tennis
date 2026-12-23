import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contact, Game } from '../src/game.js'
import { brushThreshold, divePoseTime, diveTiming } from '../src/motion.js'
import { blank, dt } from '../src/physics.js'

function tap(g, key, time) {
  g.keyDown(key, time)
  g.keyUp(key)
}
function advance(g, n) {
  for (let i = 0; i < n; i++) g.tick(dt)
}
function receiving() {
  const g = new Game()
  g.server = -1
  g.ready()
  return g
}

test('two short taps complete one step; late, mixed and repeated keydowns do not trigger it', () => {
  for (const key of ['KeyA', 'KeyD', 'KeyW', 'KeyS']) {
    const g = receiving()
    tap(g, key, 0)
    tap(g, key, 270)
    advance(g, 22)
    assert.ok(g.dash)
    advance(g, 75)
    const d = Math.hypot(g.human.x, g.human.z - 2.04)
    assert.ok(d > 0.43 && d < 0.67)
    assert.equal(g.dash, null)
  }
  const g = receiving()
  tap(g, 'KeyD', 0)
  tap(g, 'KeyD', 320)
  assert.equal(g.dash, null)
  g.keyDown('KeyA', 400)
  g.keyDown('KeyA', 490)
  assert.equal(g.dash, null)
  g.keyUp('KeyA')
  tap(g, 'KeyA', 510)
  assert.ok(g.dash)
  g.keyDown('KeyD', 570)
  assert.equal(g.dash, null)
  g.stopInput()
  assert.equal(g.keys.size, 0)
  assert.equal(g.chain, null)
})

test('combos need actual movement followed by a timely appropriate shot', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const [key, hand, label] of [
    ['KeyD', 1, '扑正手'],
    ['KeyA', 1, '侧身抢拉'],
    ['KeyW', -1, '上步拧拉'],
    ['KeyS', 1, '退台反拉'],
  ]) {
    for (const expired of [false, true]) {
      const g = receiving()
      g.human.x = key === 'KeyD' ? -0.42 : 0
      tap(g, key, 0)
      tap(g, key, 190)
      advance(g, expired ? 160 : 68)
      const p = g.human
      g.phase = 'play'
      g.remaining = 0
      g.receiver = 1
      g.ball = { ...blank(p.x + (hand === 1 ? 0.41 : -0.14), 1.09, p.z - 0.36), vz: 4 }
      g.samples = [g.ball]
      g.press(hand)
      g.held.start -= 0.33
      g.release(hand)
      assert.equal(g.rally, 1)
      assert.equal(g.last === label, !expired, label)
      if (!expired) {
        assert.equal(g.human.swing.label, label)
        assert.equal(g.step, label)
        assert.ok(g.landing)
      }
    }
  }
})
test('early clicks and held serves meet the descending ball; disabled assistance requires manual timing', () => {
  for (const hold of [true, false]) {
    const g = new Game()
    g.beginToss()
    advance(g, 75)
    g.releaseToss()
    g.press(1)
    if (!hold) g.release(1)
    assert.equal(g.rally, 0)
    for (let i = 0; i < 350 && !g.rally; i++) g.tick(dt)
    assert.equal(g.rally, 1)
    assert.ok(g.human.swing.y < 1.14 && g.human.swing.y > 1.1)
    assert.ok(g.landing)
  }
  const pro = new Game()
  pro.level = 2
  pro.easyServe = false
  pro.start()
  pro.press(1)
  pro.release(1)
  assert.equal(pro.winner, -1)
})
test('the AI telegraphs the exact stroke it will execute', () => {
  for (let i = 0; i < 12; i++) {
    const g = receiving()
    g.start()
    const { top, side } = g.launch.stroke
    for (let k = 0; k < 345 && !g.rally; k++) g.tick(dt)
    assert.equal(g.ai.swing.top, top)
    assert.equal(g.ai.swing.side, side)
  }
})

test('either Shift lowers the player and prevents dashing until the legs straighten', () => {
  for (const shift of ['ShiftLeft', 'ShiftRight']) {
    const g = receiving()
    g.keyDown(shift, 0)
    tap(g, 'KeyD', 10)
    g.keyDown('KeyD', 120)
    advance(g, 65)
    assert.equal(g.step, '下蹲')
    assert.equal(g.human.crouch, 1)
    assert.equal(g.human.cross, false)
    assert.ok(g.human.vx > 0.8 && g.human.vx < 1)
    assert.equal(g.chain, null)
    g.keyUp(shift)
    advance(g, 16)
    assert.equal(g.step, '起身缓冲')
    assert.ok(g.human.vx < 1)
    assert.ok(g.human.crouch > 0 && g.human.crouch < 1)
    advance(g, 62)
    assert.equal(g.step, '并步')
    assert.ok(g.human.vx > 1.75 && g.human.vx < 2)
  }
})

test('a forehand power loop needs a live mirrored dash, and holding Shift never triggers it', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const id of ['ma', 'dazuo']) {
    for (const mode of ['double', 'hold', 'shift-first', 'shift-last']) {
      const g = receiving()
      g.athleteId = id
      const key = g.direction === 1 ? 'KeyA' : 'KeyD'
      if (mode === 'double' || mode === 'hold') tap(g, key, 0)
      if (mode === 'shift-first') g.keyDown('ShiftLeft', 0)
      g.keyDown(key, 150)
      if (mode === 'shift-last') g.keyDown('ShiftRight', 160)
      if (mode === 'double') g.keyUp(key)
      if (mode === 'hold') advance(g, 64)
      else assert.equal(g.chain, null)
      const p = g.human
      if (mode === 'shift-last') p.z = 1.55
      const wide = mode === 'double'
      g.ball = { ...blank(p.x + g.direction * (wide ? 0.82 : 0.39), wide ? 1.65 : 1.12, p.z - 0.36), vz: 4 }
      const hit = contact(p, g.ball, 1, 1, false, 0, id)
      assert.ok(hit.valid)
      if (wide) assert.ok(hit.fit < 0.4)
      if (mode === 'shift-last') assert.ok(hit.over)
      Object.assign(g, { phase: 'play', remaining: 0, receiver: 1, samples: [g.ball], rally: 2 })
      g.motion.up = mode === 'double' || mode === 'shift-last' ? brushThreshold : 0
      g.press(1)
      g.held.start -= 0.41
      g.release(1)
      const dive = !mode.startsWith('shift')
      assert.equal(g.last === '倒地爆冲', dive, id + ' ' + mode)
      assert.equal(g.diveCut, dive ? 0 : null)
    }
  }
})

test('walking, a finished step, the opposite direction and other strokes do not start a dive', () => {
  for (const id of ['ma', 'dazuo']) {
    const g = receiving()
    g.athleteId = id
    const key = g.direction === 1 ? 'KeyA' : 'KeyD'
    const opposite = key === 'KeyA' ? 'KeyD' : 'KeyA'
    const drive = () => g.divingDrive(1, 1, '正手弧圈')
    g.keyDown(key, 0)
    assert.equal(drive(), false)
    g.keyUp(key)
    tap(g, key, 150)
    assert.equal(drive(), true)
    advance(g, 68)
    assert.ok(g.chain && g.chain.until > g.time)
    assert.equal(drive(), false)
    g.keyDown('ShiftRight', 400)
    g.keyDown(opposite, 410)
    assert.equal(drive(), false)
    g.keyDown(key, 430)
    assert.equal(drive(), false)
    g.keyUp(opposite)
    assert.equal(drive(), false)
    g.keyUp('ShiftRight')
    g.keyUp(key)
    tap(g, key, 550)
    tap(g, key, 610)
    assert.equal(drive(), true)
    assert.equal(g.divingDrive(-1, 1, '反手弧圈'), false)
    assert.equal(g.divingDrive(1, 0.5, '正手弧圈'), false)
    for (const label of ['搓球', '削球', '扣杀', '大力扣杀']) assert.equal(g.divingDrive(1, 1, label), false)
    g.phase = 'play'
    assert.ok(g.jump())
    assert.equal(drive(), false)
  }
})

test('a diving forehand hits harder but cannot buffer the next shot while down', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  function drive(combo) {
    const g = receiving()
    tap(g, 'KeyA', 0)
    tap(g, 'KeyA', 165)
    advance(g, 32)
    const p = g.human
    if (!combo) g.resetSteps()
    g.phase = 'play'
    g.rally = 2
    g.remaining = 0
    g.receiver = 1
    g.ball = { ...blank(p.x + 0.41, 1.26, p.z - 0.36), vz: 4 }
    g.samples = [g.ball]
    g.motion.up = 0.57
    g.motion.speed = 0.57
    g.press(1)
    g.held.start -= 0.46
    g.release(1)
    return g
  }
  const g = drive(true), ordinary = drive(false)
  assert.equal(g.last, '倒地爆冲')
  assert.equal(g.human.swing.label, g.last)
  assert.ok(g.landing)
  assert.ok(Math.abs(g.ball.vz) > Math.abs(ordinary.ball.vz))
  assert.ok(g.ball.top > ordinary.ball.top && g.ball.top >= 155)
  assert.equal(ordinary.recovering, false)
  assert.equal(ordinary.diveCut, null)
  const contactTime = g.time
  const ball = { ...g.ball }
  const cutTicks = Math.ceil(diveTiming.cut * g.rate / dt)
  advance(g, cutTicks - 1)
  assert.equal(g.time, contactTime)
  assert.deepEqual(g.ball, ball)
  const poseTime = divePoseTime(g.human, g.time, g.diveCut)
  assert.ok(poseTime > contactTime + diveTiming.plant)
  advance(g, 1)
  assert.equal(g.diveCut, null)
  assert.ok(Math.abs(divePoseTime(g.human, g.time, null) - poseTime) < 0.01)
  // A quick counter arrives within reach during the push off the floor.
  g.receiver = 1
  g.remaining = 0
  g.plan = null
  g.time += 0.6
  g.keyDown('KeyD', 720)
  g.move(dt)
  assert.equal(g.step, '转身收腿')
  assert.ok(g.human.vx <= 0)
  g.ball = { ...blank(g.human.x + 0.41, 1.1, g.human.z - 0.36), vz: 4 }
  g.samples = [g.ball]
  g.press(1)
  g.release(1)
  assert.equal(g.held, null)
  assert.equal(g.queue, null)
  assert.equal(g.rally, 3)
  g.stopInput()
  assert.ok(g.recovering)
  g.time += 0.63
  g.move(dt)
  assert.equal(g.step, '撑地起身')
  assert.ok(g.recovering)
  g.time += 0.2
  assert.equal(g.recovering, false)
  g.press(1)
  g.release(1)
  assert.equal(g.rally, 4)
  const fresh = drive(true)
  fresh.ready()
  assert.equal(fresh.recovering, false)
  assert.equal(fresh.diveCut, null)
})
