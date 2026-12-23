import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { HELL_LEVEL } from '../src/difficulty.js'
import { blank, dt, predict } from '../src/physics.js'

function receive(side, level, hidden, rally = 1) {
  const g = new Game()
  g.level = level
  g.server = -side
  g.ready()
  Object.assign(g, {
    phase: 'play', rally, receiver: side, remaining: 1, elapsed: 0.3, samples: [],
    launch: { kind: 2, hidden }, ball: blank(side * 0.39, 1.1, side * 1.5),
  })
  if (side === 1) g.queue = { hand: 1, power: 0.65, until: 5 }
  else g.plan = { hand: 1, charge: 0.65, aim: 0, delay: 0.1 }
  const incoming = { ...g.ball }
  g.tryReturn()
  assert.deepEqual(g.ball, incoming)
  assert.equal(g.launch.deflected, undefined)
  g.remaining = 0
  g.tryReturn()
  assert.equal(g.rally, rally + 1)
  return g
}

test('a concealed serve redirects either solo receiver on contact, even a critical return', t => {
  let draw = 0.9
  t.mock.method(Math, 'random', () => draw)
  const speed = b => Math.hypot(b.vx, b.vy, b.vz)
  for (const level of [0, 1, 2, HELL_LEVEL]) for (const side of [1, -1]) {
    draw = level === HELL_LEVEL ? 0.01 : 0.9
    const normal = receive(side, level, false)
    const g = receive(side, level, true)
    assert.equal(normal.launch.deflected, undefined)
    assert.equal(g.launch.deflected, true)
    if (side === -1 && level === HELL_LEVEL) assert.equal(g.ai.swing.critical, true)
    const b = g.ball
    assert.ok(b.vz * side < 0)
    assert.ok(draw > 0.5 ? b.vx * side > 0 && b.vy > 0 : b.vx * side < 0 && b.vy < 0)
    assert.ok(Math.abs(speed(b) - speed(normal.ball)) < 1e-8)
    assert.equal(b.top, normal.ball.top)
    assert.equal(b.side, normal.ball.side)
    assert.deepEqual(g.landing, predict(b, -side, 1).landing)
    for (let i = 0; i < 800 && g.phase === 'play'; i++) g.tick(dt)
    assert.equal(g.winner, -side)
    assert.match(g.cause, /^遮挡发球 · 触拍弹飞/)
  }
})

test('the next stroke by the same receiver is unaffected by concealment', t => {
  t.mock.method(Math, 'random', () => 0.9)
  for (const side of [1, -1]) {
    const later = receive(side, 2, true, 3)
    assert.equal(later.launch.deflected, undefined)
    assert.deepEqual(later.ball, receive(side, 2, false, 3).ball)
  }
})
