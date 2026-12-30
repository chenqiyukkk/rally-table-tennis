import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { Match } from '../server/match.js'
import { Game, returnDepth } from '../src/game.js'
import { canArm } from '../src/striker.js'
import { conditionProfile } from '../src/condition.js'
import { incomingStriker } from '../src/doubles.js'
import { dt, blank, H, R } from '../src/physics.js'

beforeEach(t => t.mock.method(Math, 'random', () => 0.5))
const seats = [0, 1, 2, 3]
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' != ' + b)
function until(m, done) {
  for (let n = 0; n < 500 && !done(); n++) m.update(.01)
  assert.ok(done(), JSON.stringify([m.current.phase, m.active, m.current.rally, m.current.cause]))
}
function serve(m) {
  m.input(m.server, { op: 'charge' })
  m.input(m.server, { op: 'toss' })
  m.input(m.server, { op: 'press', v: 1 })
  until(m, () => m.current.rally === 1)
}
function client(m, seat) {
  return Object.assign(new Game(), { online: true }, structuredClone(m.state(seat)))
}
function score(m) {
  m.current.point(1, '测试')
  m.settle()
  until(m, () => m.current.phase === 'ready')
}

test('captain can only cast on their own service, and only the receiver can counter it', () => {
  for (const first of seats) {
    const ids = seats.map(i => i % 2 === first % 2 ? 'captain' : 'sukuna')
    const m = new Match(ids, first)
    const receiving = m.next(first)
    assert.ok(client(m, first).canUseSkill)
    assert.equal(client(m, first ^ 2).canUseSkill, false)
    for (const i of seats) m.input(i, { op: 'skill' })
    assert.deepEqual(m.games.map(g => g.skillActive), seats.map(i => i === first))
    for (const i of [receiving, receiving ^ 2]) m.input(i, { op: 'armShot', v: 'drive' })
    serve(m)
    assert.ok(m.current.launch.captainServe)
    m.input(receiving, { op: 'press', v: 1 })
    until(m, () => m.current.rally === 2)
    assert.equal(m.active, first ^ 2)
    assert.equal(m.current.launch.neutralizedBy, 'drive')
    assert.equal(m.games[receiving].striker.drive, 2)
    assert.equal(m.games[receiving ^ 2].striker.armed, 'drive')
    for (const i of seats) {
      const events = m.state(i).events.filter(([kind]) => kind === 'skillCast')
      assert.deepEqual(events.map(([, v]) => [v.skill, v.seat, v.mine]), [
        ['藏锋', first, i % 2 === first % 2], ['捌', receiving, i % 2 === receiving % 2],
      ])
    }
    score(m)
    assert.equal(m.games[first].skillCooldown, 2)
    assert.equal(m.games[first ^ 2].skillCooldown, 0)
    assert.equal(m.games[receiving].striker.drive, 2)
  }
})

test('shout targets the following seat and only cancels the caster’s held receive', () => {
  const m = new Match(['ma', 'dazuo', 'dazuo', 'dazuo'])
  m.input(0, { op: 'charge' })
  m.input(0, { op: 'toss' })
  m.input(1, { op: 'press', v: 1 })
  const before = m.games.map(g => g.conditions[0].morale)
  m.input(3, { op: 'skill' })
  const after = m.games.map(g => g.conditions[0].morale)
  assert.ok(after[3] > before[3] && after[0] < before[0])
  assert.deepEqual(after.slice(1, 3), before.slice(1, 3))
  assert.equal(m.receiveHand, 1)
  m.input(1, { op: 'skill' })
  assert.equal(m.receiveHand, null)
  assert.ok(m.games[2].conditions[0].morale < before[2])
})

test('six eyes uses only the designated receiver on all four views, including partner windup', () => {
  for (const receiver of [1, 3]) {
    const m = new Match(['ma', 'gojo', 'ma', 'ma'], receiver - 1)
    serve(m)
    m.input(receiver, { op: 'press', v: 1 })
    until(m, () => m.current.ball.z > .4)
    const g = m.current
    assert.equal(g.sixEyes, receiver === 1)
    for (const i of seats) {
      const view = client(m, i)
      near(view.ballRate, g.ballRate)
      if (receiver === 1 && i === 3) {
        assert.equal(view.partner.windup.hand, 1)
        near(returnDepth(view, false, false, 0), returnDepth(g, false, false, 0))
      }
    }
  }
})

test('fields use the real caster, tick once across handoffs and move both partners in the right direction', () => {
  const m = new Match(['ma', 'ma', 'gojo', 'gojo'])
  serve(m)
  m.input(0, { op: 'gojo', v: 'purple' })
  assert.equal(m.current.phase, 'play')
  m.input(3, { op: 'gojo', v: 'blue' })
  m.input(2, { op: 'gojo', v: 'red' })
  until(m, () => m.games[3].gojo.blue > 0)
  for (const viewer of seats) {
    const casts = m.state(viewer).events.filter(([key]) => key === 'gojo')
    assert.deepEqual(casts.map(([, v]) => [v.kind, v.seat, v.mine]), [
      ['red', 2, viewer % 2 === 0], ['blue', 3, viewer % 2 === 1],
    ])
  }
  const red = m.games[2].gojo.field, blue = m.games[3].gojo.field
  const redAge = red.age, blueAge = blue.age
  const ball = { ...blank(.404, 1.21, 1.7), vz: 4 }
  Object.assign(m.current.human, { x: 0, z: 2.04 })
  Object.assign(m.current, { remaining: 0, ball, samples: [{ ...ball, z: 2 }], queue: { hand: 1, power: .69 } })
  m.current.tryReturn()
  m.settle()
  assert.equal(m.active, 2)
  const g = m.current
  g.tick(dt)
  near(red.age, redAge + dt / g.rate)
  near(blue.age, blueAge + dt / g.rate)
  g.gojo.field = null
  Object.assign(g.ball, { x: .42, y: 1.2, z: .2 })
  m.games[3].gojo.field.age = .3
  for (const [i, p] of m.games.entries()) {
    p.rotationX = null
    Object.assign(p.human, { x: 0, z: 1.65, vx: 0, vz: 0 })
    p.move(dt, 'play', g.rate, g)
    assert.equal(Math.sign(p.human.vx), i % 2 ? -1 : 1)
  }
})

test('purple from any seat voids the point for all four and keeps costs, cooldowns and server independent', () => {
  for (const caster of seats) {
    const m = new Match(seats.map(() => 'gojo'))
    serve(m)
    const target = m.next(caster)
    const before = m.games.map(g => structuredClone(g.conditions[0]))
    m.input(caster ^ 2, { op: 'gojo', v: 'blue' })
    m.input(caster, { op: 'gojo', v: 'red' })
    m.input(caster, { op: 'gojo', v: 'blue' })
    m.input(target, { op: 'gojo', v: 'purple' })
    assert.equal(m.current.purpleActive, true)
    for (const i of seats) {
      const view = client(m, i)
      assert.ok(view.purpleActive)
      assert.deepEqual(view.events.filter(([name]) => name === 'gojo'), [
        ['gojo', { mine: caster % 2 === i % 2, kind: 'purple', seat: caster }],
      ])
      const scale = i === caster ? .5 : i === target ? 1 : 0
      near(view.conditions[0].stamina, before[i].stamina - conditionProfile(before[i]).stamina * .6 * scale)
      near(view.conditions[0].morale, before[i].morale - 40 * scale)
      assert.equal(view.gojo.pending, null)
    }
    until(m, () => m.current.phase === 'ready')
    assert.equal(m.server, 0)
    assert.deepEqual(m.score, [0, 0])
    assert.deepEqual(m.games.map(g => g.gojo.red), seats.map(i => i === caster ? 4 : 0))
    score(m)
    assert.equal(m.games[caster].gojo.red, 3)
  }
})

test('curse follows its caster across rotations, and a countered opening shocks only the returner', () => {
  const m = new Match(['sukuna', 'ma', 'sukuna', 'ma'])
  for (const i of [0, 2]) {
    const view = client(m, i)
    assert.equal(canArm(view, view.striker, 'slice'), i === 2)
    m.input(i, { op: 'armShot', v: 'slice' })
  }
  assert.equal(m.games[0].striker.veil, 0)
  assert.equal(m.games[2].striker.veil, 1.5)
  m.update(.08)
  assert.ok(m.games[2].striker.veil < 1.43 && m.games[2].striker.veil > 1.41)
  m.input(0, { op: 'armShot', v: 'fire' })
  serve(m)
  assert.ok(m.current.ball.critical)
  until(m, () => m.current.remaining === 0 || m.current.phase !== 'play')
  assert.equal(m.current.phase, 'play', m.current.cause)
  const g = m.current
  Object.assign(g.human, { x: 0, z: 2.04 })
  const ball = { ...blank(.404, 1.21, 1.7), vz: 4, critical: true, attack: 'fire' }
  Object.assign(g, { ball, samples: [{ ...ball, z: 2 }], queue: { hand: 1, power: .69 } })
  g.tryReturn()
  assert.ok(g.ball.criticalReply)
  m.settle()
  assert.equal(m.active, 2)
  Object.assign(m.current.ball, { x: 0, y: H + R + .001, z: .7, vy: -2, vz: 4 })
  m.current.tick(dt)
  assert.ok(m.games[0].striker.shockNext)
  assert.ok(!m.games[2].striker.shockNext)
  score(m)
  for (const i of seats) assert.equal(!!incomingStriker(m.state(i))?.shock, i === 1)
})
