import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Match } from '../server/match.js'
import { Camp } from '../src/camp.js'
import { Tutorial } from '../src/tutorial.js'
import { dt } from '../src/physics.js'

function captain() {
  const g = new Game()
  g.athleteId = 'captain'
  return g
}

function hook(g, hidden = true) {
  g.kind = 2
  g.setConcealment(hidden)
  g.start()
  g.press(1)
  g.release(1)
  for (let n = 0; n < 240 && g.phase === 'toss'; n++) g.tick(dt)
  assert.equal(g.rally, 1)
}

test('only the captain may arm a skill, and only before a match serve', () => {
  for (const id of ['ma', 'fan', 'unknown', 'constructor']) {
    const g = new Game()
    g.athleteId = id
    assert.equal(g.useSkill(), false)
  }
  for (const g of [new Tutorial(), new Camp({ mode: 'serve', kind: 2, count: 4, zone: -1 })]) {
    g.athleteId = 'captain'
    g.kind = 2
    g.setConcealment(true)
    assert.equal(g.hideServe, false)
    assert.equal(g.useSkill(), false)
  }
  const g = captain()
  g.server = -1
  assert.equal(g.useSkill(), false)
  g.server = 1
  g.beginToss()
  assert.equal(g.useSkill(), true)
  assert.equal(g.useSkill(), false)
  g.releaseToss()
  assert.equal(g.launch.penaltyFactor, undefined)
  g.point(-1, 'missed')
  g.ready()
  assert.equal(g.skillCooldown, 0)
  assert.equal(g.skillActive, false)
  g.start()
  assert.equal(g.useSkill(), false)
})

test('the captain changes only the hook decision, not the toss, ball, or probability of a challenge', (t) => {
  const random = t.mock.method(Math, 'random', () => 0.3)
  const normal = captain(),
    guarded = captain()
  hook(normal)
  assert.equal(guarded.useSkill(), true)
  hook(guarded)
  assert.equal(normal.warning, true)
  assert.equal(guarded.warning, false)
  assert.equal(guarded.challenged, true)
  assert.equal(guarded.launch.penaltyFactor, 0.2)
  assert.equal(guarded.challenge(1), false)
  assert.deepEqual(guarded.cards, [0, 0])
  assert.deepEqual(normal.ball, guarded.ball)
  assert.equal(normal.launch.headGap, guarded.launch.headGap)
  random.mock.mockImplementation(() => 0.05)
  const visible = captain()
  visible.useSkill()
  hook(visible, false)
  assert.equal(visible.challenged, true)
  assert.deepEqual(visible.cards, [0, 0])
})

test('warnings replay the same point, then exactly two subsequent scored points cool the skill', (t) => {
  t.mock.method(Math, 'random', () => 0.12)
  const g = captain()
  g.useSkill()
  hook(g)
  assert.equal(g.warning, true)
  assert.deepEqual(g.score, [0, 0])
  g.ready()
  assert.equal(g.skillActive, true)
  assert.equal(g.skillCooldown, 0)
  hook(g)
  assert.equal(g.cause, '遮挡发球 · 罚分')
  assert.deepEqual(g.score, [0, 1])
  assert.equal(g.skillActive, false)
  for (const remaining of [2, 1]) {
    g.ready()
    assert.equal(g.skillCooldown, remaining)
    assert.equal(g.useSkill(), false)
    g.point(1, 'point')
  }
  g.ready()
  assert.equal(g.skillCooldown, 0)
  assert.equal(g.useSkill(), false) // Still receiving.
  g.point(-1, 'point')
  g.ready()
  assert.equal(g.useSkill(), true)
  g.reset()
  assert.equal(g.athleteId, 'captain')
  assert.equal(g.skillActive, false)
  assert.deepEqual(g.cards, [0, 0])
  assert.equal(g.canUseSkill, true)
})

function send(match, seat, op, v) {
  match.input(seat, { op, v })
}
function advanceTo(match, phase) {
  for (let i = 0; i < 120 && match.current.phase !== phase; i++) match.update(0.05)
  assert.equal(match.current.phase, phase)
}
function serve(match, i) {
  send(match, i, 'charge')
  send(match, i, 'toss')
  send(match, i, 'press', 1)
  send(match, i, 'release', 1)
  advanceTo(match, 'play')
  assert.equal(match.active, 1 - i)
}

test('a let retains the effect and a new game clears an unfinished cooldown', () => {
  const g = captain()
  g.kind = 2
  g.useSkill()
  g.start()
  g.phase = 'play'
  g.receiver = -1
  g.rally = 1
  g.letServe = true
  g.remaining = 1
  Object.assign(g.ball, { x: 0, y: 0.781, z: -0.5, vx: 0, vy: -1, vz: -1 })
  g.tick(dt)
  assert.equal(g.warning, true)
  assert.match(g.cause, /擦网/)
  g.ready()
  g.start()
  assert.equal(g.launch.penaltyFactor, 0.2)
  g.point(-1, 'missed')
  assert.equal(g.skillCooldown, 2)
  g.reset()
  assert.equal(g.canUseSkill, true)
})

test('both seats share hook rulings, replays, points and cards, even after switching servers', () => {
  const m = new Match(['ma', 'fan'])
  for (const server of [0, 1]) {
    const receiver = 1 - server
    const play = (...args) => send(m, server, ...args)
    const challenge = () => send(m, receiver, 'challenge')
    assert.equal(m.active, server)
    assert.equal(m.state(server).server, 1)
    play('cycle', 1)
    play('cycle', 1)
    play('conceal', true)
    play('skill')
    challenge()
    assert.equal(m.state(server).skillActive, false)
    serve(m, server)
    assert.equal(m.state(receiver).launch.hidden, true)
    play('challenge')
    assert.equal(m.state(server).challenged, false)
    challenge()
    challenge()
    assert.equal(m.state(server).warning, true)
    assert.equal(m.state(receiver).warning, true)
    assert.equal(m.state(server).cards[0], 1)
    assert.equal(m.state(receiver).cards[1], 1)
    assert.equal(m.score[server] + m.score[receiver], server * 2)
    advanceTo(m, 'ready')
    assert.equal(m.active, server)
    serve(m, server)
    challenge()
    assert.equal(m.state(receiver).cause, '遮挡发球 · 罚分')
    assert.equal(m.state(server).winner, -1)
    assert.equal(m.state(receiver).winner, 1)
    assert.equal(m.state(server).cards[0], 2)
    assert.equal(m.state(receiver).cards[1], 2)
    advanceTo(m, 'ready')
    play('conceal', false)
    serve(m, server)
    challenge()
    assert.equal(m.state(server).note, '质疑未成立 · 发球有效')
    assert.equal(m.state(receiver).challenged, true)
    assert.equal(m.current.phase, 'play')
    advanceTo(m, 'point')
    advanceTo(m, 'ready')
  }
  assert.equal(m.score[0] + m.score[1], 4)
})

test('PvP skills follow the server through ball handoff and cannot be retried or borrowed', (t) => {
  const rng = t.mock.method(Math, 'random', () => 0.2)
  const m = new Match(['captain', 'captain'])
  assert.equal(m.state(1).rivalId, 'captain')
  send(m, 1, 'skill')
  send(m, 1, 'conceal', true)
  assert.equal(m.state(1).skillActive, false)
  assert.equal(m.state(1).hideServe, false)
  send(m, 0, 'cycle', 1)
  send(m, 0, 'cycle', 1)
  send(m, 0, 'conceal', true)
  send(m, 0, 'skill')
  serve(m, 0)
  assert.equal(m.current.launch.penaltyFactor, 0.2)
  send(m, 1, 'challenge')
  assert.equal(m.current.phase, 'play')
  rng.mock.mockImplementation(() => 0.01)
  send(m, 1, 'challenge')
  assert.deepEqual(m.state(0).cards, [0, 0])
  advanceTo(m, 'ready')
  assert.equal(m.state(0).skillCooldown, 2)
  assert.equal(m.state(1).skillCooldown, 0)
  send(m, 0, 'skill')
  serve(m, 0)
  assert.equal(m.current.launch.penaltyFactor, undefined)
  send(m, 1, 'challenge')
  assert.equal(m.current.warning, true)
  advanceTo(m, 'ready')
  assert.equal(m.state(0).skillCooldown, 2)
  serve(m, 0)
  send(m, 1, 'challenge')
  advanceTo(m, 'ready')
  assert.equal(m.state(0).skillCooldown, 1)
  assert.equal(m.active, 1)
  send(m, 1, 'cycle', 1)
  send(m, 1, 'cycle', 1)
  send(m, 1, 'conceal', true)
  send(m, 1, 'skill')
  serve(m, 1)
  send(m, 0, 'challenge')
  assert.equal(m.current.warning, true)
  advanceTo(m, 'ready')
  assert.equal(m.state(1).skillActive, true)
  serve(m, 1)
  send(m, 0, 'challenge')
  assert.equal(m.state(1).skillCooldown, 2)
  assert.equal(m.state(0).skillCooldown, 0)
  m.score = [10, 0]
  m.current.phase = 'over'
  for (const i of [0, 1]) send(m, i, 'charge')
  for (const i of [0, 1]) {
    assert.deepEqual(m.state(i).cards, [0, 0])
    assert.equal(m.state(i).skillCooldown, 0)
    assert.equal(m.state(i).hideServe, false)
    assert.equal(m.state(i).athleteId, 'captain')
  }
})
