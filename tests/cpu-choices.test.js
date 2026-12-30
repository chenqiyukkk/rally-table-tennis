import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { drive, blank, dt } from '../src/physics.js'

function feed({
  level = 2,
  x = 0.6,
  z = 1.98,
  depth = 0.99,
  history = 4,
  pace = 0.43,
  top = 25,
  vx = 0,
} = {}) {
  const g = new Game()
  g.level = level
  g.phase = 'play'
  g.rally = history
  Object.assign(g.human, { x, z, vx })
  g.ball = drive(blank(0, 1.1, 1.46), 0, -depth, pace, top, 0)
  g.strike(g.human, 1, -1, '反手快拨', false, 0.4)
  assert.ok(g.plan)
  return g
}
function returnBall(g) {
  const count = g.rally
  for (let i = 0; i < 720 && g.rally === count && g.phase === 'play'; i++) g.tick(dt)
  assert.equal(g.rally, count + 1, g.cause)
  assert.equal(g.receiver, 1)
}

test('an exposed sideline draws a committed placement and is still open to a recovery', (t) => {
  t.mock.method(Math, 'random', () => 0.23)
  for (const level of [1, 2])
    for (const side of [1, -1]) {
      const g = feed({ level, x: side * 0.7 })
      const aim = g.plan.aim
      assert.ok(aim * side < -0.55)
      assert.ok(g.plan.delay > 0.1)
      g.human.x = -side * 0.7
      g.motion.aim = -side
      returnBall(g)
      assert.ok(g.landing?.x * side < -0.28, JSON.stringify(g.landing))
    }
})

test('a deep defender can be drawn to the net by a short, reachable reply', (t) => {
  t.mock.method(Math, 'random', () => 0.18)
  const g = feed({ z: 2.95, x: 0.2, depth: 0.46, pace: 0.67, top: -28 })
  assert.ok(g.plan.z > -1.8)
  assert.ok(g.plan.charge < 0.29)
  returnBall(g)
  assert.equal(g.last, '摆短')
  assert.ok(g.landing?.z > 0 && g.landing.z < 0.62)
  assert.ok(g.ai.z > -1.85)
})

test('advanced blocks at the body and occasionally wrong-foots a moving player', (t) => {
  t.mock.method(Math, 'random', () => 0.15)
  const body = feed({ x: 0, z: 1.68 })
  assert.ok(Math.abs(body.plan.aim) < 0.4)
  assert.ok(body.plan.motion.pitch > 0)
  const comeback = feed({ x: 0.37, vx: -1.5 })
  assert.ok(comeback.plan.aim > 0.54)
  returnBall(comeback)
  assert.ok(comeback.landing.x > 0.25)
})

test('early feeds, beginner play and specialised returns keep their original movement and decisions', (t) => {
  t.mock.method(Math, 'random', () => 0.35)
  assert.equal(feed({ history: 1 }).plan.aim, undefined)
  assert.equal(feed({ level: 0 }).plan.aim, undefined)
  const smash = feed({ level: 1, pace: 0.29, top: 138 })
  assert.equal(smash.plan.retreat, true)
  assert.equal(smash.plan.lob, true)
  assert.equal(smash.plan.aim, undefined)
  const far = feed({ x: 0.65, z: 2.87, depth: 1.13 })
  assert.ok(far.plan.charge == null || far.plan.charge > 0.28)
})

test('a slow return after a long exchange invites a deep, early attack with a real recovery cost', (t) => {
  t.mock.method(Math, 'random', () => 0.22)
  for (const side of [1, -1]) {
    const build = (options = {}) =>
      feed({ x: 0.51 * side, history: 12, depth: 1.02, pace: 0.58, top: 10, ...options })
    const attack = build()
    const ordinary = build({ history: 4 })
    assert.ok(attack.plan.charge > 0.75)
    assert.ok(attack.plan.motion.pitch > 0.45)
    assert.ok(attack.plan.aim * side < -0.75)
    assert.ok(ordinary.plan.charge < attack.plan.charge)
    assert.ok(build({ top: -85 }).plan.charge < attack.plan.charge)
    assert.ok(build({ level: 1 }).plan.charge < attack.plan.charge)
    assert.ok(build({ level: 0 }).plan.charge == null)
    returnBall(attack)
    returnBall(ordinary)
    assert.ok(attack.landing?.z > 1, JSON.stringify(attack.landing))
    assert.ok(attack.landing.x * side < -0.32)
    assert.ok(attack.ai.swing.cost > ordinary.ai.swing.cost)
    assert.ok(attack.samples.length)
  }
})
