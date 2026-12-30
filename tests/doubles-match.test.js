import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { Playback } from '../src/playback.js'
import { normalizeEquipment } from '../src/equipment.js'
import { blank, H, R } from '../src/physics.js'

const ids = ['ma', 'fan', 'liuge', 'waixie']
const kits = ids.map((_, i) => normalizeEquipment(i === 2 ? { blade: 'jpen' } : {}))
function until(match, done) {
  for (let frame = 0; frame < 450 && !done(); frame++) match.update(0.01)
  assert.ok(done(), JSON.stringify([match.current.phase, match.active, match.current.rally, match.current.cause]))
}
function toss(match) {
  match.input(match.active, { op: 'charge' })
  match.input(match.active, { op: 'toss' })
  match.input(match.active, { op: 'press', v: 1 })
}

test('only the server and designated receiver can arm the first two shots', () => {
  const m = new Match(ids, 3)
  for (const i of [0, 1, 2]) {
    m.input(i, { op: 'charge' })
    m.input(i, { op: 'toss' })
  }
  assert.equal(m.current.phase, 'ready')
  toss(m)
  m.input(0, { op: 'press', v: -1 })
  for (const i of [1, 2]) {
    m.input(i, { op: 'release', v: -1 })
    m.input(i, { op: 'press', v: 1 })
    m.input(i, { op: 'cancel' })
    m.input(i, { op: 'pause', v: true })
    assert.equal(m.state(i).receiveHand, null)
  }
  assert.equal(m.state(0).receiveHand, -1)
  until(m, () => m.active === 0)
  assert.equal(m.current.held.hand, -1)
  assert.equal(m.current.held.start, m.games[3].human.swing.time)
  m.input(0, { op: 'cancel' })
  for (const i of [1, 2, 3]) m.input(i, { op: 'press', v: 1 })
  until(m, () => m.current.phase === 'point')
  assert.deepEqual(m.score, [0, 1])
  assert.equal(m.current.rally, 1)
  for (const i of [0, 1, 2, 3]) {
    const s = m.state(i)
    assert.equal(s.winner, i % 2 ? 1 : -1)
    assert.equal(s.events.find(e => e[0] === 'point')[1], s.winner)
    assert.deepEqual(s.score, i % 2 ? [1, 0] : [0, 1])
    assert.equal(s.conditions[0].streak, i % 2)
  }
})

test('a real rally cycles through all four rackets and preserves each client’s pose and court', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const m = new Match(ids, 2, kits)
  const clients = ids.map(() => ({ ws: { compact: true }, playback: new Playback() }))
  const positions = m.games.map(g => g.human.x)
  toss(m)
  for (let stroke = 1; stroke <= 8; stroke++) {
    until(m, () => m.current.rally === stroke)
    const active = (2 + stroke) % 4
    assert.equal(m.active, active)
    assert.equal(m.current.phase, 'play')
    assert.equal(m.current.conditions[1], m.games[(active + 3) % 4].conditions[0])
    assert.equal(m.current.rivalEquipment, m.games[(active + 3) % 4].equipment)
    for (const [seat, { ws, playback }] of clients.entries()) {
      const view = m.state(seat)
      const side = seat % 2 === active % 2 ? 1 : -1
      const rival = side === 1 ? (active + 3) % 4 : active
      assert.deepEqual(view.doubles, { active, seat, rival, server: 2, athleteIds: ids, equipment: kits })
      assert.equal(view.receiver, side)
      assert.equal(view.server, seat % 2 ? -1 : 1)
      assert.equal(view.ball.x, m.current.ball.x * side)
      assert.equal(view.ball.z, m.current.ball.z * side)
      assert.equal(view.human, m.games[seat].human)
      assert.equal(view.partner.x, m.games[seat ^ 2].human.x)
      assert.equal(view.ai.x, -m.games[rival].human.x)
      assert.equal(view.rivalPartner.z, -m.games[rival ^ 2].human.z)
      assert.equal(view.time, m.games[seat].time)
      const hit = view.events.findLast(e => e[0] === 'bat')
      assert.equal(hit[2].x, -side * m.games[(active + 3) % 4].human.swing.x)
      const packet = JSON.parse(encodeSnapshot(ws, m, seat, stroke === 1))
      const decoded = playback.accept(packet, m.current.time * 1000)
      assert.deepEqual(decoded, JSON.parse(encodeSnapshot({}, m, seat, true)).state)
    }
    m.events.length = 0
    m.input(active, { op: 'press', v: 1 })
  }
  assert.ok(m.games.every((g, seat) => g.human.swing && g.conditions[0].spent > 0 && g.human.x !== positions[seat]))
})

test('a partner can move during service and retain manual positioning through rotation', () => {
  const m = new Match(ids)
  const x = m.state(0).partner.x
  m.input(2, { op: 'down', v: 'KeyA' })
  m.update(0.1)
  m.input(2, { op: 'up', v: 'KeyA' })
  assert.ok(m.state(0).partner.x < x)
  toss(m)
  until(m, () => m.active === 1)
  for (let n = 0; n < 6; n++) m.update(0.1)
  assert.ok(m.state(0).partner.x < x)
  assert.equal(m.state(2).human.x, m.state(0).partner.x)
})

test('doubles serve defaults work with both dominant hands and all four styles', t => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const id of ['ma', 'captain']) for (let kind = 0; kind < 4; kind++) {
    const m = new Match([id, 'fan', 'ma', 'fan'])
    for (let n = 0; n < kind; n++) m.input(0, { op: 'cycle', v: 1 })
    assert.ok(m.current.ball.x > 0)
    toss(m)
    until(m, () => m.current.phase === 'point')
    const bounces = m.state(0).events.filter(e => e[0] === 'bounce')
    assert.ok(bounces[0][2].x > 0 && bounces[1][2].x < 0)
    assert.deepEqual(m.score, [1, 0])
  }
})

test('each service bounce must be on the right, including the centre line, with free placement afterward', () => {
  for (const remaining of [2, 1]) for (const x of [-0.14, 0, 0.14]) {
    const m = new Match(ids)
    const sign = remaining === 2 ? -1 : 1
    m.active = 1
    const ball = { ...blank(x * sign, H + R + 0.00001, 0.6 * sign), vy: -1, vx: -2 * sign }
    Object.assign(m.current, { phase: 'play', receiver: 1, rally: 1, remaining, ball, elapsed: 0 })
    m.update(0.01)
    if (x < 0) {
      assert.match(m.current.cause, /右半台/)
      assert.deepEqual(m.score, [0, 1])
    } else {
      assert.equal(m.current.phase, 'play')
      assert.equal(m.current.remaining, remaining - 1)
    }
  }
  const m = new Match(ids)
  const ball = { ...blank(-0.4, H + R + 0.00001, 0.6), vy: -1 }
  Object.assign(m.current, { phase: 'play', receiver: 1, rally: 2, remaining: 1, last: '挡球', ball, elapsed: 0 })
  m.update(0.01)
  assert.equal(m.current.remaining, 0)
  assert.equal(m.current.phase, 'play')
})

test('service passes to the receiver every two points, every point at deuce, and wins require two clear', () => {
  const m = new Match(ids, 3)
  for (let total = 0; total < 24; total++) {
    const expected = total < 20 ? [3, 3, 0, 0, 1, 1, 2, 2][total % 8] : [1, 2, 3, 0][total - 20]
    assert.equal(m.active, expected)
    const winner = total < 22 ? total % 2 : 0
    m.current.point(m.active % 2 === winner ? 1 : -1, '测试')
    m.settle()
    m.settle()
    assert.equal(m.score[0] + m.score[1], total + 1)
    if (total < 23) until(m, () => m.current.phase === 'ready')
  }
  assert.equal(m.current.phase, 'over')
  assert.deepEqual(m.score, [13, 11])
  assert.equal(m.winner, 0)
  assert.equal(m.state(2).winner, 1)
  assert.equal(m.state(3).winner, -1)
})

test('a timeout belongs to both teammates and grants recovery to all four players', () => {
  const m = new Match(['captain', 'sukuna', 'dazuo', 'gojo'])
  m.score = [1, 1]
  m.ready()
  for (const g of m.games) g.conditions[0].stamina = 10
  m.input(3, { op: 'timeout' })
  for (const i of [0, 1, 2, 3]) {
    const { timeout, conditions } = m.state(i)
    assert.equal(timeout.seat, 1 - (i % 2))
    assert.equal(conditions[0].timeoutUsed, i % 2 === 1)
    assert.equal(timeout.gains[0].stamina, Math.round(conditions[0].stamina - 10))
    assert.ok(timeout.gains[0].stamina > 0)
  }
  m.update(7)
  m.input(1, { op: 'timeout' })
  assert.equal(m.timeout, null)
  m.input(2, { op: 'timeout' })
  assert.equal(m.timeout.seat, 0)
})
