import './trial-profile.js'
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { H, R, blank, advance, predict, dt } from '../src/physics.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'
import { normalizeEquipment } from '../src/equipment.js'
import { armShot, boostReturn, canArm, newStriker, settleFireReply } from '../src/striker.js'
import { conditionProfile } from '../src/condition.js'

beforeEach(t => t.mock.method(Math, 'random', () => 0.5))
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' != ' + b)
const counters = s => [s.slice, s.drive, s.fire]
function solo() {
  const g = new Game()
  g.athleteId = 'striker'
  g.reset()
  return g
}
function feed(g, overrides = {}, side = 1, hand = 1) {
  const ball = { ...blank((hand === 1 ? .404 : -.156) * side, 1.21, 1.7 * side), vz: 4 * side, ...overrides }
  Object.assign(side === 1 ? g.human : g.ai, { x: 0, z: side * 2.04 })
  Object.assign(g, { phase: 'play', receiver: side, remaining: 0, elapsed: .4, ball,
    rally: Math.max(g.rally, 2), samples: [{ ...ball, z: side * 2 }],
    queue: side === 1 ? { hand, power: .69 } : null,
    plan: side === -1 ? { hand, charge: .69, aim: 0, delay: 0 } : null })
}
function hit(g, kind, overrides, side = 1, hand = 1) {
  feed(g, overrides, side, hand)
  if (kind) assert.ok(armShot(g, kind))
  const rally = g.rally
  g.tryReturn()
  assert.equal(g.rally, rally + 1)
}
function bounce(g) {
  Object.assign(g.ball, { x: 0, y: H + R + .001, z: g.receiver * .72, vy: -2, vz: g.receiver * 4 })
  g.tick(dt)
  assert.equal(g.remaining, 0)
}

test('serve, review, training, timeout, cutscene and spectators cannot activate a shot', () => {
  const g = solo()
  for (const phase of ['ready', 'toss', 'point', 'over']) {
    g.phase = phase
    assert.equal(armShot(g, 'fire'), false)
  }
  g.phase = 'play'
  for (const key of ['review', 'training', 'timeout', 'diveCut', 'waiting', 'spectating']) {
    assert.equal(canArm({ phase: 'play', [key]: true }, g.striker, 'slice'), false)
  }
  assert.ok(!armShot(g, 'purple') && !armShot(g, '__proto__') && !armShot(g, { kind: 'fire' }))
  assert.equal(armShot(new Game(), 'fire'), false)
  assert.deepEqual(g.striker, newStriker('striker'))
})

test('a miss cannot spend stamina, launch a shot, or suppress the normal point result', () => {
  const g = solo()
  feed(g, { x: 3 })
  const original = g.conditions[0].stamina
  armShot(g, 'fire')
  g.tryReturn()
  assert.equal(g.rally, 2)
  assert.equal(g.conditions[0].stamina, original)
  assert.equal(g.striker.armed, 'fire')
  g.point(-1, '未接')
  assert.deepEqual(g.striker, newStriker('striker'))
  assert.deepEqual(g.score, [0, 1])
})

test('passive applies to the actual contact, caps both spin axes at 12%, total pace at 35%', () => {
  const g = solo()
  for (let i = 1; i <= 5; i++) {
    const out = { top: -80, side: 30 }
    const factor = 1 + .04 * Math.min(3, i)
    near(boostReturn(g.striker, out, 1), 1 / factor)
    near(out.top, -80 * factor)
    near(out.side, 30 * factor)
    hit(g, null, {}, 1, i % 2 ? 1 : -1)
    assert.equal(g.striker.stacks, Math.min(i, 3))
  }
  armShot(g, 'fire')
  near(boostReturn(g.striker, { top: 0, side: 0 }, 1), 1 / 1.35)
  g.point(1, '得分')
  assert.deepEqual(g.striker, newStriker('striker'))
})

test('Q, E, C replace each other until impact and cool down independently on subsequent scores', () => {
  const m = new Match(['striker', 'striker'])
  const g = m.current, s = g.striker
  feed(g)
  for (const v of ['slice', 'fire', 'drive']) m.input(0, { op: 'armShot', v })
  assert.deepEqual(counters(s), [0, 0, 0])
  g.tryReturn()
  assert.equal(g.ball.attack, 'drive')
  assert.deepEqual(counters(s), [0, 4, 0])
  hit(g, 'fire')
  assert.equal(g.ball.attack, 'fire')
  assert.equal(armShot(g, 'fire'), false)
  hit(g, 'slice')
  assert.equal(s.armed, null)
  for (let n = 0; n <= 5; n++) {
    m.current.point(m.active === 0 ? 1 : -1, '测试')
    m.settle()
    m.settle()
    assert.deepEqual(m.score, [n + 1, 0])
    assert.deepEqual(counters(s), [3, 4, 5].map(x => Math.max(0, x - n)))
    assert.equal(s.stacks, 0)
    m.ready()
    m.current.phase = 'play'
    assert.equal(canArm(m.current, s, 'fire'), n === 5)
    m.current.warning = true
    m.current.phase = 'point'
    m.settle()
    m.ready()
  }
  hit(g, 'fire')
  assert.equal(s.fire, 5)
})

test('slice is forecast, changes only lateral velocity on the legal bounce and never twice', () => {
  const g = solo()
  for (const hand of [1, -1]) {
    const match = solo()
    hit(match, 'slice', {}, 1, hand)
    const ball = match.ball
    const expected = predict(ball, -1, 1).landing
    assert.ok(expected)
    const normal = { ...ball }
    delete normal.slash
    let event
    for (let i = 0; i < 400; i++) {
      event = advance(ball, dt)
      advance(normal, dt)
      if (event === 'table' || event === 'edge') break
      near(ball.x, normal.x)
      near(ball.vx, normal.vx)
    }
    near(ball.vx, expected.vx)
    // Only the remaining fraction of this integration step sees the new drag.
    near(ball.vz, expected.vz)
    assert.ok(Math.abs(ball.vz - normal.vz) < .005)
    assert.ok((ball.vx - normal.vx) * hand > .5)
    assert.equal(ball.slash, undefined)
  }
  hit(g, 'slice')
  Object.assign(g.ball, { x: 0, z: .6, y: H + R + .001, vy: -2, vz: -5 })
  g.tick(dt)
  assert.equal(g.ball.slash, 1)
  assert.deepEqual(g.score, [0, 1])
})

test('E resists incoming spin, preserves long-pips immunity and does not alter game time', () => {
  function compare(kind, spin, long) {
    const g = solo()
    if (long) g.equipment = normalizeEquipment({ forehand: { type: 'long' } })
    feed(g, { side: spin })
    const rate = g.rate, time = g.time
    if (kind) armShot(g, kind)
    g.tryReturn()
    assert.equal(g.rate, rate)
    assert.equal(g.time, time)
    return g.ball
  }
  const plain = compare(null, 0), drive = compare('drive', 0)
  const delta = kind => Math.abs(compare(kind, 260).vx - compare(kind, 0).vx)
  assert.ok(delta('drive') < delta(null) * .5)
  assert.ok(Math.abs(drive.vz / plain.vz) > 1.15)
  for (const kind of [null, 'drive']) {
    const long = compare(kind, 260, true)
    assert.ok(Number.isFinite(long.vx) && Number.isFinite(long.top))
    assert.equal(long.attack, kind ?? undefined)
  }
})

test('fire counter charges only on a legal landing and never propagates the marker', () => {
  for (const ai of [false, true]) {
    const g = solo(), control = solo()
    hit(control, null, {}, ai ? -1 : 1)
    hit(g, null, { attack: 'fire' }, ai ? -1 : 1)
    const c = g.conditions[ai ? 1 : 0], plain = control.conditions[ai ? 1 : 0]
    near(c.stamina, plain.stamina)
    assert.equal(g.ball.fireReply, true)
    assert.equal(g.ball.attack, undefined)
    bounce(control)
    bounce(g)
    near(c.spent - plain.spent, conditionProfile(c).stamina * .15)
    near(c.stamina, plain.stamina - conditionProfile(c).stamina * .15)
    assert.equal(c.rallyMorale, -10)
    near(c.morale, plain.morale - 10)
    const paid = c.stamina
    settleFireReply(g.ball, c)
    near(c.stamina, paid)
  }
  const miss = solo()
  hit(miss, null, { attack: 'fire' })
  Object.assign(miss.ball, { x: 0, y: .85, z: .001, vz: -6, vy: 0 })
  miss.tick(dt)
  assert.deepEqual(miss.score, [0, 1])
  assert.equal(miss.conditions[0].lastPoint.fireCost, undefined)
  assert.equal(miss.conditions[0].lastPoint.rallyMorale, 0)
})

test('long pips neutralize hidden spin even when a shot is armed, including on the backhand', () => {
  function block(hand, kind, spin) {
    const g = solo()
    g.equipment = normalizeEquipment({ forehand: { type: 'long' }, backhand: { type: 'long' } })
    g.server = -1
    g.ready()
    feed(g, { y: 1.1, z: 1.56, vz: 5, top: -spin, side: spin }, 1, hand)
    g.human.z = 2
    g.queue.power = .23
    g.rally = 1
    g.launch = { kind: 2, hidden: true }
    armShot(g, kind)
    g.tryReturn()
    assert.equal(g.launch.neutralized, true)
    assert.equal(g.ball.attack, kind)
    assert.equal(g.spinFault, '')
    return g.ball
  }
  for (const hand of [1, -1]) for (const kind of ['slice', 'drive', 'fire']) {
    assert.deepEqual(block(hand, kind, 140), block(hand, kind, 0))
  }
})

test('fire is attributed separately from smash penalties and the next point starts clean', () => {
  const g = solo()
  hit(g, 'fire', { attack: 'fire' })
  bounce(g)
  const c = g.conditions[0]
  g.point(1, '落台')
  near(c.lastPoint.fireCost, 19.5)
  assert.equal(c.lastPoint.fireMorale, -10)
  assert.equal(c.lastPoint.rallyMorale, -10)
  assert.equal(c.fireCost, undefined)
  assert.equal(c.fireMorale, undefined)
  g.ready()
  g.point(-1, '未接')
  assert.equal(c.lastPoint.fireCost, undefined)
  assert.equal(c.lastPoint.rallyMorale, 0)
})

test('PvP simultaneous selections, mirrored slice and back-to-back fire debits are seat-specific', () => {
  const m = new Match(['striker', 'striker'])
  const [a, b] = m.games
  feed(a)
  for (const seat of [0, 1]) m.input(seat, { op: 'armShot', v: 'fire', stamina: 0, fire: 99, stacks: 3 })
  a.tryReturn()
  const first = a.conditions[0].stamina
  near(first, 65 - a.human.swing.cost - 9.75)
  m.settle()
  assert.equal(m.state(0).rivalStriker.armed, 'fire')
  assert.equal(m.state(1).rivalStriker.fire, 5)
  assert.equal(m.state(1).ball.attack, 'fire')
  feed(b, { attack: b.ball.attack })
  b.tryReturn()
  const paid = b.conditions[0].stamina
  near(paid, 65 - b.human.swing.cost - 9.75)
  m.settle()
  bounce(a)
  const ca = a.conditions[0], cb = b.conditions[0]
  near(cb.stamina, paid - 9.75 + cb.recovered)
  assert.equal(cb.rallyMorale, -10)
  const debitedMorale = cb.morale
  near(ca.stamina, first + ca.recovered)
  hit(a, 'slice', { attack: a.ball.attack })
  m.settle()
  assert.equal(m.state(1).ball.slash, -1)
  assert.equal(m.state(0).ball.slash, 1)
  assert.deepEqual(counters(m.state(1).rivalStriker), [3, 0, 5])
  assert.deepEqual(counters(m.state(0).rivalStriker), [0, 0, 5])
  m.ready()
  near(cb.stamina, paid + 9.75 + cb.recovered)
  near(cb.morale, debitedMorale + 10)
  assert.deepEqual(a.striker, newStriker('striker'))
  assert.deepEqual(b.striker, newStriker('striker'))
})

test('let does not tick old cooldowns, and clears pending skills before next serve', () => {
  const g = solo()
  g.striker.drive = 2
  feed(g)
  Object.assign(g, { rally: 1, remaining: 1, letServe: true })
  armShot(g, 'fire')
  bounce(g)
  assert.ok(g.warning)
  assert.deepEqual(g.score, [0, 0])
  assert.equal(g.striker.armed, null)
  assert.deepEqual(counters(g.striker), [0, 2, 0])
})

test('opposing void refunds fire before the existing void penalty, no score or cooldown tick', () => {
  const m = new Match(['striker', 'gojo'])
  const g = m.current
  hit(g, 'fire')
  const paid = g.conditions[0].stamina
  m.settle()
  m.input(1, { op: 'armShot', v: 'fire' })
  assert.equal(m.current.striker, null)
  m.input(1, { op: 'gojo', v: 'purple' })
  assert.ok(m.current.warning)
  near(g.conditions[0].stamina, paid + 9.75 - 65 * .6)
  assert.deepEqual(g.striker, newStriker('striker'))
  m.settle()
  assert.deepEqual(m.score, [0, 0])
})

test('ranked server only accepts a valid arm operation, never arbitrary stats or a forged cooldown', () => {
  const m = new RankedGame(2, 'test', null, 'striker')
  feed(m.g)
  const use = v => m.input({ op: 'armShot', v, fire: 0, stamina: 65, score: [11, 0] })
  use('fire')
  assert.equal(m.state().striker.armed, 'fire')
  m.g.tryReturn()
  use('fire')
  use('constructor')
  assert.deepEqual(m.state().score, [0, 0])
  assert.equal(m.state().striker.fire, 5)
  assert.equal(m.state().striker.armed, null)
  assert.ok(m.state().conditions[0].stamina < 55.25)
})
