import test from 'node:test'
import assert from 'node:assert/strict'
import { athlete } from '../src/characters.js'
import { form } from '../src/condition.js'
import { normalizeEquipment } from '../src/equipment.js'
import { blank } from '../src/physics.js'
import { createLobby } from '../server/lobby.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'
import { encodeSnapshot } from '../server/snapshots.js'

const penhold = {
  blade: 'jpen',
  forehand: { type: 'long', color: '#21a4fe' },
  backhand: null,
}
const shakehand = {
  blade: 'shake',
  forehand: { type: 'short', color: '#fa435b' },
  backhand: { type: 'medium', color: '#111115' },
}

function pairedLobby(random) {
  const store = { get: () => null, create: (name) => ({ name, likes: 0 }) }
  const lobby = createLobby(
    store,
    (ws, message) => { ws.last = structuredClone(message) },
    (ws, game, seat, start) => {
      if (start) ws.starts++
      ws.last = JSON.parse(encodeSnapshot(ws, game, seat, start))
    },
  )
  const players = ['甲', '乙'].map(name => {
    const player = {readyState: 1, starts: 0}
    player.send = (op, v, equipment, id = player.room?.id) => lobby.input(player, {op, v, equipment, id})
    player.send('register', name)
    return player
  })
  const [a, b] = players
  a.send(random ? 'queue' : 'create')
  b.send(random ? 'queue' : 'join', a.room?.code)
  return { lobby, a, b, room: a.room }
}

test('friend and random matches wait for four locks in either order, including after a rematch', () => {
  for (const random of [false, true]) {
    const { lobby, a, b, room } = pairedLobby(random)
    const id = room.id
    a.send('lockEquipment', null, penhold)
    assert.deepEqual(room.equipment, [null, null])
    a.send('lockCharacter', 'dazuo', shakehand)
    a.send('lockCharacter', 'ma')
    a.send('lock', 'ma', shakehand)
    assert.deepEqual(room.locked, ['dazuo', null])
    assert.deepEqual(a.last, { locked: ['dazuo', null], rivalLocked: false, equipmentLocked: [false, false] })
    assert.deepEqual(b.last, { locked: [null, null], rivalLocked: true, equipmentLocked: [false, false] })
    assert.equal(lobby.inspect().rooms[0].status, '选角中')
    b.send('lockCharacter', 'toString')
    assert.match(b.last.notice, /角色无效/)
    b.send('lockCharacter', 'gibbon')
    assert.equal(lobby.inspect().rooms[0].status, '选装备中')
    a.send('charge')
    assert.equal(room.game, null)
    for (const bad of [undefined, {}, {blade: 'shake', forehand: penhold.forehand}, {
      blade: 'jpen', forehand: {type: 'long', color: 'orange'},
    }]) {
      b.send('lockEquipment', null, bad)
      assert.match(b.last.notice, /装备无效/)
      assert.equal(room.equipment[1], null)
    }
    b.send('lockEquipment', null, shakehand)
    b.send('lockEquipment', null, penhold)
    assert.deepEqual(a.last, { locked: ['dazuo', null], rivalLocked: true, equipmentLocked: [false, true] })
    assert.deepEqual(b.last, { locked: ['gibbon', null], rivalLocked: true, equipmentLocked: [true, false] })
    assert.deepEqual(room.equipment, [null, shakehand])
    assert.equal(room.game, null)
    assert.equal(a.starts + b.starts, 0)
    a.send('lockEquipment', null, {...penhold, backhand: shakehand.backhand, power: 999, jpenBackhandAttack: true})
    a.send('lockEquipment', null, shakehand)
    assert.deepEqual(room.equipment, [penhold, shakehand])
    assert.equal(a.last.state.athleteId, 'dazuo')
    assert.equal(b.last.state.athleteId, 'gibbon')
    assert.equal(a.last.state.rivalId, 'gibbon')
    assert.equal(b.last.state.rivalId, 'dazuo')
    assert.deepEqual(a.last.state.equipment, penhold)
    assert.deepEqual(b.last.state.rivalEquipment, penhold)
    assert.equal(a.starts, 1)
    assert.equal(b.starts, 1)

    room.game.score = [10, 0]
    room.game.current.point(room.game.active ? -1 : 1, '测试')
    room.game.settle()
    lobby.tick(0.01, 1)
    a.send('rematch')
    b.send('rematch')
    assert.notEqual(room.id, id)
    assert.deepEqual(room.locked, [null, null])
    assert.deepEqual(room.equipment, [null, null])
    a.send('lockCharacter', 'ma')
    a.send('lockEquipment', null, penhold, id)
    assert.deepEqual(room.equipment, [null, null])
    a.send('lockEquipment', null, shakehand)
    assert.deepEqual(b.last, { locked: [null, null], rivalLocked: true, equipmentLocked: [false, true] })
    b.send('lockCharacter', 'fan')
    assert.deepEqual(a.last, { locked: ['ma', null], rivalLocked: true, equipmentLocked: [true, false] })
    assert.equal(room.game, null)
    b.send('lockEquipment', null, penhold)
    assert.equal(a.starts, 2)
    assert.equal(b.starts, 2)
    assert.deepEqual(a.last.state.equipment, shakehand)
    assert.deepEqual(b.last.state.equipment, penhold)
  }
})

test('leaving mid-selection clears the table, and a legacy opponent cannot skip the new player’s racket step', () => {
  const { lobby, a, b } = pairedLobby(false)
  a.send('lockCharacter', 'ma')
  b.send('lock', 'fan', penhold)
  assert.deepEqual(a.last, { locked: ['ma', null], rivalLocked: true, equipmentLocked: [false, true] })
  assert.deepEqual(b.last, { locked: ['fan', null], rivalLocked: true, equipmentLocked: [true, false] })
  assert.equal(a.room.game, null)
  lobby.disconnect(b)
  assert.equal(a.last.left, true)
  assert.equal(a.room, null)
  assert.equal(lobby.inspect().rooms.length, 0)
  a.send('lockEquipment', null, shakehand)
  assert.equal(a.starts + b.starts, 0)
})

test('rackets stay with the correct seat through service, court rotation and the next serve', () => {
  const rackets = [penhold, shakehand]
  for (const first of [0, 1]) {
    const m = new Match(['dazuo', 'dazuo'], first, rackets)
    const clients = [{}, {}]
    for (const seat of [0, 1]) {
      const { state } = JSON.parse(encodeSnapshot(clients[seat], m, seat, true))
      assert.deepEqual(state.equipment, rackets[seat])
      assert.deepEqual(state.rivalEquipment, rackets[1 - seat])
      const { patch } = JSON.parse(encodeSnapshot(clients[seat], m, seat))
      assert.equal('equipment' in patch || 'rivalEquipment' in patch, false)
    }
    m.input(first, { op: 'charge' })
    m.input(first, { op: 'toss' })
    m.input(first, { op: 'press', v: 1 })
    for (let i = 0; i < 60 && m.active === first; i++) m.update(0.01)
    assert.equal(m.active, 1 - first)
    assert.deepEqual(m.current.equipment, rackets[1 - first])
    assert.deepEqual(m.current.rivalEquipment, rackets[first])
    assert.deepEqual(m.state(1 - first).rivalEquipment, rackets[first])
    m.score = [1, 1]
    m.ready()
    assert.equal(m.active, 1 - first)
    assert.deepEqual(m.current.equipment, rackets[1 - first])
  }
})

test('the server resolves identical backhand input by blade and mirrors the resulting shot', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const seat of [0, 1]) {
    const m = new Match(['ma', 'ma'], seat, [penhold, shakehand])
    const g = m.current
    Object.assign(g.human, { x: 0, z: 1.54 })
    g.phase = 'play'
    g.receiver = 1
    g.remaining = 0
    g.rally = 2
    g.ball = { ...blank(-0.14, 1, 1.1), vz: 4, top: 100 }
    g.samples = [g.ball]
    m.input(seat, { op: 'press', v: -1 })
    g.time += 0.28 * g.pace
    m.input(seat, { op: 'release', v: -1, m: { up: 0.32 } })
    assert.equal(m.active, 1 - seat)
    const own = m.state(seat),
      other = m.state(1 - seat)
    assert.match(own.last, seat === 0 ? /推挡/ : /拧拉/)
    if (seat === 0) assert.ok(own.ball.top > 0 && own.ball.top < 4, 'only the receiver’s weak upward brush remains')
    assert.equal(other.ai.swing.label, own.last)
    assert.equal(other.ball.top, own.ball.top)
    assert.equal(other.ball.vz, -own.ball.vz)
  }
})

test('two Liu players keep separate bonuses through a backhand attack, recovery and rematch', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const m = new Match(['liuge', 'liuge'], 0, [penhold, shakehand])
  const pen = athlete('liuge', penhold)
  const shake = athlete('liuge', shakehand)
  function assertOpening() {
    const [a, b] = m.state(0).conditions
    assert.deepEqual([a.stamina, a.morale], [pen.stamina, pen.morale])
    assert.deepEqual([b.stamina, b.morale], [shake.stamina, shake.morale])
    assert.ok(form(a).speed > form(b).speed)
    assert.deepEqual(m.state(1).conditions, [b, a])
  }
  assertOpening()
  const g = m.current
  Object.assign(g.human, { x: 0, z: 2 })
  Object.assign(g, { phase: 'play', receiver: 1, remaining: 0, rally: 2 })
  g.ball = { ...blank(-0.156, 1.1, 1.56), vz: 4 }
  g.samples = [g.ball]
  m.input(0, { op: 'press', v: -1 })
  g.time += 0.45 * g.pace
  m.input(0, { op: 'release', v: -1 })
  assert.equal(m.active, 1)
  assert.equal(m.state(1).ai.swing.label, '直板反手攻')
  const [a, b] = m.state(0).conditions
  assert.ok(a.stamina < pen.stamina)
  assert.equal(b.stamina, shake.stamina)
  m.current.point(-1, '测试')
  m.settle()
  assert.equal(a.stamina, pen.stamina)
  assert.equal(b.stamina, shake.stamina)
  m.score = [10, 0]
  m.ready()
  m.current.point(m.active ? -1 : 1, '测试')
  m.settle()
  for (const seat of [0, 1]) m.input(seat, { op: 'charge' })
  assertOpening()
})

test('each lock accepts only one racket, rejects injected stats, and resets on a rematch', () => {
  const store = { get: () => null, create: (name) => ({ name, likes: 0 }) }
  const lobby = createLobby(
    store,
    () => {},
    (ws, game, seat, start) => {
      ws.last = JSON.parse(encodeSnapshot(ws, game, seat, start))
    },
  )
  const a = { readyState: 1 },
    b = { readyState: 1 }
  lobby.input(a, { op: 'register', v: '一' })
  lobby.input(b, { op: 'register', v: '二' })
  lobby.input(a, { op: 'create' })
  lobby.input(b, { op: 'join', v: a.room.code })
  const room = a.room,
    id = room.id
  const lock = (ws, equipment) => lobby.input(ws, { op: 'lock', id: room.id, v: 'ma', equipment })
  lock(a, { ...penhold, power: 1000, backhand: shakehand.backhand, penAttack: true })
  lock(a, shakehand)
  lock(b, shakehand)
  assert.deepEqual(a.last.state.equipment, penhold)
  assert.deepEqual(a.last.state.rivalEquipment, shakehand)
  assert.deepEqual(b.last.state.rivalEquipment, penhold)
  lobby.input(a, { op: 'motion', id, equipment: shakehand })
  assert.deepEqual(room.game.games[0].equipment, penhold)

  room.game.score = [10, 4]
  room.game.current.point(1, '测试')
  room.game.settle()
  lobby.tick(0.01, 1)
  lobby.input(a, { op: 'rematch', id })
  lobby.input(b, { op: 'rematch', id })
  assert.notEqual(room.id, id)
  lobby.input(a, { op: 'lock', id, v: 'ma', equipment: penhold })
  lock(b, { blade: 'other', forehand: { type: '__proto__', color: 'invalid' } })
  lock(a) // Previous client versions send only the athlete identifier.
  assert.equal(room.game.first, 1)
  assert.deepEqual(a.last.state.equipment, normalizeEquipment())
  assert.deepEqual(a.last.state.rivalEquipment, normalizeEquipment())
})

test('server-ranked games use the normalized player racket and a separate default CPU racket', () => {
  const ranked = new RankedGame(1, '甲', null, 'ma', { ...penhold, backhand: shakehand.backhand })
  const state = ranked.state()
  assert.deepEqual(state.equipment, penhold)
  assert.deepEqual(state.rivalEquipment, normalizeEquipment())
  const [player, cpu] = new RankedGame(1, '乙', null, 'liuge', penhold).state().conditions
  assert.equal(player.stamina, athlete('liuge', penhold).stamina)
  assert.equal(cpu.stamina, athlete('fan').stamina)
})
