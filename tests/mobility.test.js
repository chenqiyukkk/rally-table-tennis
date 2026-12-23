import test from 'node:test'
import assert from 'node:assert/strict'
import { Game, contact } from '../src/game.js'
import { blank, dt, H, L, R, W, predict } from '../src/physics.js'
import { jumpAge, jumpLift } from '../src/tactics.js'
import { Match } from '../server/match.js'

function advance(game, n) {
  for (let i = 0; i < n; ++i) game.tick(dt)
}
function receiving(id = 'ma') {
  const g = new Game()
  g.server = -1
  g.athleteId = id
  g.ready()
  return g
}
function incoming(g, ball, remaining = 0) {
  Object.assign(g, { ball, phase: 'play', rally: 3, elapsed: 0, receiver: 1, remaining })
  g.samples = predict(ball, 1, remaining).samples
}

test('both hands meet a rising ordinary drive in midair without a smash opportunity', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const hand of [1, -1]) for (const id of ['ma', 'dazuo']) {
    const g = receiving(id)
    const b = { ...blank((hand === 1 ? 0.4 : -0.15) * g.direction, 0.91, 1.66), vy: 1.3, vz: 3.2 }
    incoming(g, b)
    assert.ok(g.jump())
    g.time += 0.25
    assert.ok(jumpLift(jumpAge(g.human, g.time)) > 0.24)
    g.press(hand)
    g.release(hand)
    assert.equal(g.rally, 4)
    assert.equal(g.human.swing.hand, hand)
    assert.ok(!g.human.airSwing)
    assert.doesNotMatch(g.last, /扣杀|跳跃/)
    assert.ok(g.landing)
  }
})

test('jump-clicks animate before a legal bounce and on the non-receiving PvP seat, without a volley', () => {
  const m = new Match()
  const g = m.current
  g.phase = 'play'
  g.rally = 2
  g.ball = { ...blank(0.4, 1.1, 1.8), vz: -4 }
  g.strike(g.human, 1, 1, '正手攻球')
  m.settle()
  const shot = structuredClone(g.human.swing)
  const flight = structuredClone(m.current.ball)
  for (const seat of [0, 1]) {
    m.input(seat, { op: 'jump' })
    m.input(seat, { op: 'press', v: seat ? 1 : -1 })
    m.input(seat, { op: 'release', v: seat ? 1 : -1 })
    const action = m.state(seat).human.airSwing
    assert.equal(action.hand, seat ? 1 : -1)
    assert.deepEqual(m.state(1 - seat).ai.airSwing, action)
  }
  assert.deepEqual(g.human.swing, shot)
  assert.deepEqual(m.current.ball, flight)
  assert.equal(m.current.remaining, 1)
  assert.equal(m.active, 1)
})

test('serve stance expands in both directions, tossed ball stays fixed while adjusting', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const key of ['KeyA', 'KeyD']) {
    const g = new Game()
    g.keyDown(key, 0)
    g.keyDown('KeyS', 0)
    advance(g, 410)
    assert.ok(Math.abs(g.ball.x) > 0.7)
    assert.ok(g.human.z > 2.9)
    g.stopInput()
    g.start(0.65)
    const { x, z } = g.human
    const toss = { ...g.ball }
    g.keyDown(key === 'KeyA' ? 'KeyD' : 'KeyA', 300)
    g.keyDown('KeyW', 300)
    advance(g, 90)
    assert.equal(g.ball.x, toss.x)
    assert.equal(g.ball.z, toss.z)
    assert.ok(Math.abs(g.human.x - x) > 0.10 && Math.abs(g.human.x - x) < 0.16)
    assert.ok(z - g.human.z > 0.09 && z - g.human.z < 0.13)
    g.press(1)
    g.release(1)
    for (let i = 0; g.phase === 'toss' && i < 300; ++i) g.tick(dt)
    assert.equal(g.human.swing.x, toss.x)
    assert.equal(g.human.swing.z, toss.z)
    assert.ok(g.landing)
  }
})

test('receivers can retreat beyond four metres and move along either sideline without crossing the table', () => {
  for (const key of ['KeyA', 'KeyD']) {
    const g = receiving()
    g.keyDown(key, 0)
    g.keyDown('KeyS', 0)
    advance(g, 720)
    assert.ok(Math.abs(g.human.x) > 2.6 && g.human.z > 5)
    g.stopInput()
    g.keyDown('KeyW', 0)
    advance(g, 750)
    assert.ok(g.human.z > 0 && g.human.z < 0.7)
    g.keyDown(key === 'KeyA' ? 'KeyD' : 'KeyA', 0)
    advance(g, 660)
    assert.ok(Math.abs(g.human.x) > W && g.human.z < L)
  }
})

test('a crouch can rescue a low legal bounce before floor contact, including beyond the old baseline', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const hand of [1, -1]) for (const z of [1.9, 4.8]) for (const save of [false, true]) {
    const g = receiving()
    if (save) g.keyDown('ShiftLeft', 0)
    advance(g, 25)
    g.human.z = z + 0.44
    incoming(g, { ...blank(hand > 0 ? 0.4 : -0.15, 0.13, z), vy: -2.4, vz: 2.5 })
    assert.ok(g.samples.at(-1).y < 0.06)
    advance(g, 6)
    assert.equal(g.phase, 'play')
    assert.ok(g.ball.y > R && g.ball.y < 0.08)
    g.press(hand)
    g.release(hand)
    if (save) {
      assert.equal(g.rally, 4)
      assert.equal(g.last, '放高球')
      assert.ok(g.landing && g.landing.z < 0)
      assert.equal(g.human.swing.hand, hand)
      assert.ok(g.human.swing.y < 0.08)
    } else {
      advance(g, 9)
      assert.equal(g.phase, 'point')
      assert.ok(g.ball.y <= R)
      assert.equal(g.rally, 3)
      assert.deepEqual(g.score, [0, 1])
    }
    assert.equal(contact({ ...g.human, crouch: 1 }, blank(0.4, R, z), 1, 1).valid, false)
  }
})

test('standing up has real recovery and crouching cannot rescue a double bounce', () => {
  const g = receiving()
  g.keyDown('ShiftRight', 0)
  advance(g, 25)
  incoming(g, { ...blank(0.4, H + R + 0.001, 1.17), vy: -2.4, vz: 0.35 })
  assert.ok(!g.jump())
  g.keyUp('ShiftRight')
  g.move(0.10)
  assert.ok(!g.jump())
  g.move(0.13)
  assert.ok(g.jump())
  g.tick(dt)
  assert.equal(g.cause, '二跳未接')
  assert.deepEqual(g.score, [0, 1])
})

test('Shift, delayed stand and late save are authoritative and mirrored in PvP', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const seat of [0, 1]) {
    const m = new Match(['ma', 'ma'], seat)
    m.input(seat, { op: 'down', v: 'ShiftLeft' })
    m.update(0.1)
    m.update(0.1)
    assert.equal(m.state(seat).human.crouch, 1)
    assert.equal(m.state(1 - seat).ai.crouch, 1)
    const g = m.current
    g.human.x = 0
    g.human.z = 5.1
    incoming(g, { ...blank(0.35, 0.24, 4.7), vy: -2.4, vz: 2 })
    m.input(seat, { op: 'press', v: 1 })
    m.update(0.02)
    assert.equal(m.active, 1 - seat)
    assert.equal(m.current.last, '放高球')
    assert.equal(m.state(seat).human.swing.y, m.state(1 - seat).ai.swing.y)
    assert.ok(m.current.landing)
    m.input(seat, { op: 'up', v: 'ShiftLeft' })
    m.update(0.1)
    assert.equal(m.state(seat).step, '起身缓冲')
    assert.ok(m.state(1 - seat).ai.crouch > 0)
  }
})
