import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Camp, landingZone, machineBall, spins, zones } from '../src/camp.js'
import { blank, drive, dt, predict } from '../src/physics.js'
import { jumpAge, jumpLift, jumpTiming, longDepth, smashCue, smashHeight } from '../src/tactics.js'
import { landedReturn } from '../src/condition.js'
import { prepareStroke } from '../src/capture.js'
import { styles } from '../src/motion.js'
import { Match } from '../server/match.js'

function until(g, check) {
  for (let i = 0; i < 900; i++) {
    if (check()) return
    if (g.phase === 'point') break
    g.tick(dt)
  }
  assert.fail([g.phase, g.rally, g.last, g.cause].join(' '))
}

function serve(depth, z = 1.525, up = 0.4) {
  const g = new Game()
  g.server = -1
  g.ready()
  g.cpuStyle = 1
  g.ai.x = -styles[g.cpuStyle].start
  g.start()
  Object.assign(g.launch.stroke, { depth, aim: 0, side: 0, top: -60 })
  until(g, () => g.phase === 'play')
  assert.ok(g.landing && Math.abs(g.landing.z - depth) < 0.05)
  g.human.x = 0.15
  g.human.z = z
  g.motion.up = up
  g.press(-1)
  until(g, () => g.rally === 2)
  return g
}

test('flicking a deep serve jams the wrist, including when the bounce is almost at the end line', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const depth of [1.07, 1.25]) {
    const g = serve(depth)
    assert.equal(g.last, '拧拉冒高')
    assert.ok(g.landing && g.plan.attack && Math.abs(g.ball.top) < 25)
    assert.ok(Math.max(...g.samples.map((k) => k.y)) > 1.5)
    assert.equal(smashCue(g), null)
    until(g, () => g.rally === 3)
    assert.equal(g.last, '大力扣杀')
    assert.equal(g.ai.swing.hand, 1)
    assert.ok(jumpLift(jumpAge(g.ai, g.time)) > 0.2)
    assert.ok(g.ball.vz > 15 && g.ball.vy < 0 && g.landing)
    assert.deepEqual(g.score, [0, 0])
    until(g, () => g.phase === 'point')
    assert.deepEqual(g.score, [0, 1])
  }
  assert.equal(serve(0.57).last, '反手拧拉')
  assert.equal(serve(1.17, 2.04).last, '反手弧圈')
  assert.match(serve(1.17, 1.525, -0.42).last, /搓球|削球/)
})

test('the CPU can serve long or short with the same spin, including backspin', (t) => {
  let draw = 0.1
  t.mock.method(Math, 'random', () => draw)
  for (const level of [0, 1, 2]) {
    for (draw of [0.1, 0.5]) {
      const g = new Game()
      g.level = level
      g.server = -1
      g.ready()
      g.start()
      assert.ok(g.launch.stroke.top < 0)
      until(g, () => g.phase === 'play')
      assert.equal(g.landing.z >= longDepth, draw === 0.1)
    }
  }
})

test('an attack draws a retreat and lob, a short touch draws the defender back in', (t) => {
  t.mock.method(Math, 'random', () => 0.35)
  const g = new Game()
  g.human.x = 0
  g.phase = 'play'
  g.rally = 3
  g.ball = drive(blank(0, 1.1, 1.6), 0, -1, 2.6 / 8.25, 138, 10)
  g.strike(g.human, 1, 1, '正手弧圈', false, 1)
  assert.ok(g.plan.retreat)
  assert.equal(g.ai.z, -1.94)
  until(g, () => g.rally === 5)
  assert.ok(g.ai.z < -2.46)
  assert.equal(g.last, '放高球')
  assert.ok(g.landing && smashCue(g))
  until(g, () => g.elapsed > 0.85)
  assert.ok(g.ai.z < -2.7)
  g.ball = drive(blank(0, 1.1, 1.2), 0, -0.45, 0.72, -35)
  g.strike(g.human, 1, 1, '摆短', false, 0.1)
  assert.ok(!g.plan.retreat && g.plan.z > -2)
  const start = g.ai.z
  until(g, () => g.elapsed > 0.53)
  assert.ok(g.ai.z > start + 0.2)
})

test('machine high feeds obey all nine target zones and support both timed mouse buttons', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const zone of zones.keys())
    for (const spin of spins.keys()) {
      const path = predict(machineBall(zone, spin, 3), 1, 1)
      assert.equal(landingZone(path.landing), zone)
      assert.ok(path.samples.some((k) => k.y >= smashHeight))
    }
  for (const [hand, zone, label] of [
    [1, 8, '大力扣杀'],
    [-1, 6, '跳跃反手弧圈'],
  ]) {
    const g = new Camp({ mode: 'machine', kind: 0, spin: 0, speed: 3, zone, count: 1, interval: 0 })
    assert.equal(g.jump(), false)
    g.beginToss()
    assert.equal(smashCue(g).now, false)
    until(g, () => smashCue(g)?.now)
    assert.equal(g.jump(), true)
    g.press(hand)
    g.release(hand)
    assert.equal(g.jump(), false)
    until(g, () => g.remaining === 0)
    assert.equal(g.rally, 1)
    until(g, () => g.time - g.human.jumpAt >= 0.25)
    assert.equal(prepareStroke(g).label, label)
    until(g, () => g.rally === 2)
    assert.equal(g.last, label)
    assert.equal(smashCue(g), null)
    assert.ok(g.landing)
    assert.ok(hand === 1 ? g.ball.vz < -15 && g.ball.vy < 0 : g.ball.top >= 180)
    until(g, () => g.phase === 'point')
    assert.equal(g.valid, 1)
  }
})

test('jump costs stamina once, does not turn a low ball into a smash, and cannot chain until recovery', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const g = new Game()
  g.beginToss()
  assert.equal(g.jump(), false)
  g.releaseToss()
  assert.equal(g.phase, 'toss')
  assert.equal(g.jump(), false)
  g.phase = 'play'
  g.receiver = 1
  g.rally = 3
  g.remaining = 0
  g.ball = { ...blank(g.human.x + 0.4, 1.05, 1.62), vz: 4 }
  g.samples = [{ ...g.ball, t: 0.1 }]
  assert.equal(smashCue(g), null)
  assert.ok(g.jump())
  const energy = g.conditions[0].stamina
  assert.ok(g.conditions[0].spent > 0)
  g.time += 0.26
  assert.ok(jumpLift(jumpAge(g.human, g.time)) > 0.25)
  assert.ok(!g.jump())
  assert.equal(g.conditions[0].stamina, energy)
  g.press(1)
  g.release(1)
  assert.doesNotMatch(g.last, /扣杀/)
  g.time = g.human.jumpAt + jumpTiming.land
  assert.equal(jumpLift(jumpAge(g.human, g.time)), 0)
  assert.ok(!g.jump())
  g.time += 0.2
  assert.ok(g.jump())
  g.ready()
  assert.equal(jumpLift(jumpAge(g.human, g.time)), 0)
})

test('a mistimed jump never prompts a second jump during landing recovery or after the ball has passed', () => {
  const g = new Game()
  g.phase = 'play'
  g.receiver = 1
  g.ball = blank(0.3, 1.65, 1.1)
  g.samples = [{ ...g.ball, z: 1.7, t: 0.3 }]
  g.elapsed = 0
  g.human.x = 0
  assert.ok(smashCue(g).now)
  g.human.jumpAt = g.time - 0.55
  assert.equal(smashCue(g).now, false)
  g.ball.z = g.human.z + 0.01
  assert.equal(smashCue(g), null)
})

test('two heavy smashes saved on the table affect morale just like ordinary smashes', () => {
  const [a, b] = new Game().conditions
  for (let i = 0; i < 2; i++) {
    landedReturn(a, b, '大力扣杀')
    landedReturn(b, a, '放高球')
  }
  assert.equal(a.stalled, 1)
  assert.equal(a.rallyMorale, -3)
  assert.equal(b.rallyMorale, 2)
})

test('friend-match snapshots mirror both the jump and the server-judged smash', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const m = new Match()
  m.input(1, { op: 'jump' })
  assert.equal(m.games[1].human.jumpAt, undefined)
  const g = m.current
  g.phase = 'play'
  g.rally = 2
  g.ball = drive(blank(-0.25, 1.12, 2.42), -0.38, -0.92, 1.1, 23)
  g.strike(g.human, 1, 1, '放高球', false, 0.2)
  m.settle()
  assert.equal(m.active, 1)
  for (let i = 0; i < 300 && !smashCue(m.current)?.now; i++) m.update(0.02)
  assert.ok(smashCue(m.current)?.now)
  m.input(1, { op: 'jump' })
  assert.equal(m.state(0).ai.jumpAt, m.state(1).human.jumpAt)
  assert.ok(Number.isFinite(m.state(1).human.jumpAt))
  m.input(1, { op: 'press', v: 1 })
  for (let i = 0; i < 100 && m.active === 1; i++) m.update(0.02)
  assert.equal(m.active, 0)
  assert.equal(m.state(0).last, '大力扣杀')
  assert.equal(m.state(0).ai.swing.label, m.state(1).human.swing.label)
  assert.equal(m.state(0).ball.vz, -m.state(1).ball.vz)
  assert.ok(m.current.landing)
})
