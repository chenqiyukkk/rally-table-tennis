import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLobby } from '../server/lobby.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { createProfiles } from '../src/player-profiles.js'
import { normalizeEquipment } from '../src/equipment.js'

function fixture() {
  const store = createProfiles([], () => {})
  const send = (ws, packet) => ws.log.push(structuredClone(packet))
  const lobby = createLobby(store, send, (ws, game, seat, start, frame) =>
    send(ws, JSON.parse(encodeSnapshot(ws, game, seat, start, frame))))
  const client = name => {
    const ws = {
      readyState: 1,
      log: [],
      send(op, v, extra) { lobby.input(ws, { op, v, id: ws.room?.id, ...extra }) },
      last(key) { return ws.log.findLast(packet => key in packet)?.[key] },
    }
    ws.send('register', name)
    return ws
  }
  const players = ['A1', 'B1', 'A2', 'B2'].map(client)
  function invite() {
    players[0].send('create', 'doubles')
    const room = players[0].room
    for (const i of [2, 1, 3]) players[i].send('join', room.code)
    return room
  }
  return { store, lobby, client, players, invite }
}

test('doubles invites seat friends together, retain teams after a vacancy and require four players', () => {
  const { lobby, client, players } = fixture()
  const [a, b, c, d] = players
  a.send('create', 'doubles')
  const room = a.room
  assert.deepEqual(a.log.at(-1), { room: room.code, doubles: true, players: ['A1', null, null, null], seat: 0 })
  c.send('join', room.code)
  assert.equal(c.last('seat'), 2)
  b.send('join', room.code)
  assert.equal(b.last('seat'), 1)
  assert.equal(lobby.inspect().rooms[0].status, '等候好友')
  a.send('lock', 'ma')
  assert.equal(a.last('paired'), undefined)
  assert.ok(!room.locked)
  c.send('leave')
  assert.deepEqual(b.last('players'), ['A1', 'B1', null, null])
  c.send('join', room.code)
  assert.equal(c.last('seat'), 2)
  d.send('join', room.code)
  for (const [seat, ws] of players.entries()) {
    const paired = ws.last('paired')
    assert.equal(paired.id, room.id)
    assert.equal(paired.doubles, true)
    assert.equal(paired.rated, false)
    assert.equal(paired.random, false)
    assert.equal(paired.seat, seat)
    assert.equal(paired.first, 0)
    assert.equal(paired.serve, seat === 0)
    assert.deepEqual(paired.players.map(p => p.name), ['A1', 'B1', 'A2', 'B2'])
  }
  const extra = client('替补')
  extra.send('join', room.code)
  assert.match(extra.last('notice'), /满员/)
  lobby.disconnect(c)
  for (const other of [a, b, d]) {
    assert.ok(!other.room)
    assert.equal(other.last('left'), true)
  }
  assert.equal(lobby.inspect().rooms.length, 0)
})

test('the host can close a partially filled doubles table and administrators can pause its queue', () => {
  const { lobby, players } = fixture()
  const [a, b, c, d] = players
  a.send('create', 'doubles')
  const code = a.room.code
  b.send('join', code)
  c.send('join', code)
  a.send('leave')
  assert.ok(b.last('left') && c.last('left'))
  d.send('join', code)
  assert.match(d.last('notice'), /已关闭/)
  for (const p of [a, b, c]) p.send('queue', 'doubles')
  lobby.disconnect(b)
  assert.equal(a.last('count'), 2)
  lobby.manage({ op: 'pause', value: true })
  assert.ok(a.last('idle') && c.last('idle'))
  d.send('queue', 'doubles')
  assert.match(d.last('notice'), /暂停/)
  assert.equal(lobby.inspect().queued, 0)
  assert.ok(lobby.canRank(a) && lobby.canRank(c))
})

test('doubles matchmaking tracks cancellations without mixing singles and ranked queues', () => {
  const { lobby, players, client } = fixture()
  const [a, b, c, d] = players
  const single = client('单打'), ranked = client('排位')
  single.send('queue')
  ranked.send('queue', 'rated')
  for (const player of [a, b, c]) player.send('queue', 'doubles')
  assert.deepEqual(a.log.at(-1), { queued: true, doubles: true, count: 3 })
  b.send('leave')
  assert.equal(c.last('count'), 2)
  d.send('queue', 'doubles')
  assert.equal(c.last('count'), 3)
  assert.equal(lobby.inspect().queued, 5)
  b.send('queue', 'doubles')
  assert.equal(lobby.inspect().queued, 2)
  assert.ok(!ranked.room && !single.room)
  assert.ok([0, 1, 2, 3].includes(a.room.first))
  for (const ws of players) {
    assert.equal(ws.room, a.room)
    assert.equal(ws.last('paired').random, true)
    assert.equal(ws.last('paired').code, '')
    assert.equal(ws.last('paired').rated, false)
    assert.equal(ws.last('paired').seat, a.room.players.indexOf(ws))
  }
  d.send('leave')
  a.send('queue')
  b.send('queue', 'rated')
  assert.equal(a.room, single.room)
  assert.equal(b.room, ranked.room)
  assert.equal(a.room.players.length, 2)
  assert.equal(b.room.players.length, 2)
})

test('four blind loadouts reveal together, every seat gets its own stream and viewers share seat zero', () => {
  const { lobby, client, players, invite } = fixture()
  const room = invite()
  const viewer = client('观众')
  viewer.send('hall', true)
  const ids = ['ma', 'fan', 'heart', 'captain']
  const gear = normalizeEquipment()
  for (const [i, ws] of players.entries()) {
    ws.send('lockCharacter', ids[i])
    assert.deepEqual(players[3].last('locked'), [i === 3 ? ids[3] : null, null])
    assert.equal(players[0].last('pickCount'), i + 1)
    assert.equal(players[0].last('readyCount'), i)
    assert.ok(!room.game && !room.showdown)
    ws.send('lockEquipment', null, { equipment: gear, vs: true })
    assert.equal(players[0].last('readyCount'), i + 1)
  }
  assert.deepEqual(viewer.last('hall').matches, [])
  for (const [i, ws] of players.entries()) {
    assert.equal(ws.last('showdown').seat, i)
    assert.deepEqual(ws.last('showdown').players.map(p => p.athleteId), ids)
  }
  lobby.tick(4.6, 1)
  for (const [i, ws] of players.entries()) {
    assert.equal(ws.last('start'), true)
    assert.equal(ws.last('state').athleteId, ids[i])
  }
  const [match] = viewer.last('hall').matches
  assert.equal(match.doubles, true)
  assert.deepEqual(match.players, ['A1', 'B1', 'A2', 'B2'])
  assert.equal(match.code, undefined)
  viewer.send('watch', room.id)
  assert.equal(viewer.last('watching').doubles, true)
  assert.equal(viewer.last('state').athleteId, ids[0])
  viewer.send('seat', 0)
  room.game.score[0]++
  lobby.tick(0.13, 2)
  for (const [i, ws] of players.entries()) {
    assert.equal(ws.last('audience').mirrored, i % 2 === 1)
    assert.deepEqual(ws.last('patch').score, i % 2 ? [0, 1] : [1, 0])
  }
  assert.equal(viewer.baseline, players[0].baseline)
  lobby.disconnect(players[3])
  assert.ok(viewer.last('watchEnded'))
  assert.deepEqual(viewer.last('hall').matches, [])
})

test('doubles results are unrated, block likes and rotate first serve only on four distinct rematch votes', () => {
  const { lobby, players, invite, store } = fixture()
  const room = invite()
  for (let first = 0; first < 4; first++) {
    const id = room.id
    assert.equal(room.first, first)
    for (const ws of players) ws.send('lock', 'ma')
    room.game.score = [10, 8]
    room.game.current.point(first % 2 ? -1 : 1, '测试')
    room.game.settle()
    lobby.tick(0.1, first)
    for (const [i, ws] of players.entries()) {
      assert.deepEqual(ws.last('state').score, i % 2 ? [8, 11] : [11, 8])
      assert.equal(ws.last('state').winner, i % 2 ? -1 : 1)
    }
    for (const ws of players) ws.send('like')
    for (const ws of players) assert.equal(ws.profile.likes, 0)
    for (const ws of players.slice(0, 3)) ws.send('rematch')
    players[2].send('rematch')
    assert.equal(room.id, id)
    assert.deepEqual(players[3].last('votes'), [false, true, true, true])
    assert.equal(players[2].last('votes')[0], true)
    players[3].send('rematch')
    assert.notEqual(room.id, id)
    assert.equal(room.game, null)
    assert.equal(room.first, (first + 1) % 4)
    players[0].send('lock', 'ma', { id })
    assert.deepEqual(room.locked, [null, null, null, null])
  }
  assert.equal(store.standings().total, 0)
})

test('a co-op offer needs a current teammate, valid level and two separate confirmations', () => {
  const { lobby, players } = fixture()
  const [host, rival, ally, other] = players
  host.send('create', 'doubles')
  const room = host.room
  assert.equal(host.last('coop'), undefined)
  ally.send('join', room.code)
  const first = host.last('coop')
  assert.ok(first?.id)
  assert.deepEqual(first, ally.last('coop'))
  assert.equal(first.level, null)
  ally.send('coop', { id:first.id, level:1 })
  host.send('coop', { id:first.id, level:'1' })
  host.send('coop', { id:first.id, level:9 })
  host.send('coop', { id:first.id, accept:true })
  ally.send('coop', { id:first.id, accept:true })
  assert.deepEqual(host.last('coop'), first)
  assert.equal(room.players.length, 2)
  host.send('coop', { id:first.id, level:0 })
  const choice = ally.last('coop')
  assert.notEqual(choice.id, first.id)
  assert.equal(choice.level, 0)
  host.send('coop', { id:choice.id, accept:true })
  ally.send('coop', { id:first.id, accept:true })
  assert.equal(room.locked, undefined)
  host.send('coop', { id:choice.id, level:null })
  ally.send('coop', { id:choice.id, accept:true })
  assert.equal(room.locked, undefined)
  assert.equal(ally.last('coop').level, null)
  host.send('coop', { id:host.last('coop').id, level:2 })
  const pending = ally.last('coop')
  lobby.manage({op:'pause', value:true})
  ally.send('coop', { id:pending.id, accept:true })
  assert.match(ally.last('notice'), /暂停/)
  assert.equal(room.locked, undefined)
  lobby.manage({op:'pause', value:false})
  rival.send('join', room.code)
  assert.equal(host.log.at(-1).coop, undefined)
  ally.send('coop', { id:pending.id, accept:true })
  assert.equal(room.locked, undefined)
  assert.equal(room.players.length, 3)
  rival.send('leave')
  ally.send('coop', { id:pending.id, accept:true })
  assert.equal(room.locked, undefined)
  assert.equal(ally.last('coop').level, null)
  assert.notEqual(ally.last('coop').id, pending.id)
  host.send('coop', {id:host.last('coop').id, level:1})
  const oldId = host.last('coop').id
  ally.send('leave')
  other.send('join',room.code)
  other.send('coop',{id:oldId,accept:true})
  assert.equal(room.locked, undefined)
  assert.equal(host.last('coop').level,null)
  rival.send('join',room.code)
  ally.send('join',room.code)
  assert.equal(host.last('paired').coop, undefined)
  assert.deepEqual(room.locked,[null,null,null,null])
})

test('co-op fills only B, hides picks, rotates first serve and counts only real people in hall and votes', () => {
  const { lobby, players, store } = fixture()
  const [host, viewer, ally, extra] = players
  host.send('create', 'doubles')
  const room = host.room
  ally.send('join', room.code)
  host.send('coop',{ id:host.last('coop')?.id, level:0 })
  ally.send('coop',{ id:ally.last('coop')?.id, accept:true })
  assert.equal(host.last('paired')?.coop, 0)
  assert.equal(ally.last('paired').seat, 2)
  assert.deepEqual(ally.last('paired').players.map(p=>p.name), ['A1','电脑 B1','A2','电脑 B2'])
  assert.equal(lobby.inspect().users.length, 4)
  assert.equal(store.get('电脑 B1'), undefined)
  extra.send('join', room.code)
  assert.match(extra.last('notice'), /满员/)
  viewer.send('hall', true)
  const gear = normalizeEquipment()
  let frame = 0
  for (let first=0; first<4; first++) {
    const id = room.id
    assert.equal(room.first, first)
    assert.equal(ally.last('paired').coop, 0)
    assert.deepEqual(room.locked.map(Boolean), [false,true,false,true])
    assert.notEqual(room.locked[1],room.locked[3])
    host.send('lockCharacter','sukuna')
    assert.deepEqual(ally.last('locked'), [null,null])
    assert.equal(ally.last('pickCount'), 3)
    assert.equal(ally.last('readyCount'), 2)
    host.send('lockEquipment',null,{equipment:gear,vs:true})
    ally.send('lockCharacter','fan')
    ally.send('lockEquipment',null,{equipment:gear,vs:true})
    assert.equal(ally.last('showdown').players.length,4)
    lobby.tick(4.6,++frame)
    assert.equal(host.last('start'),true)
    lobby.tick(.25,++frame)
    assert.equal(viewer.last('hall').online,4)
    assert.equal(viewer.last('hall').matches[0].coop,0)
    viewer.send('watch',id)
    assert.equal(viewer.last('watching').coop,0)
    if (first % 2) {
      for (let i=0; i<180 && room.game.active===first; i++) lobby.tick(1/60, ++frame)
      assert.equal(room.game.active, (first+1)%4, 'computer must serve unaided')
      assert.equal(room.game.current.phase,'play')
    }
    room.game.score = [10, 6]
    room.game.current.point(room.game.active % 2 ? -1 : 1,'测试')
    room.game.settle()
    lobby.tick(.1, ++frame)
    assert.equal(host.last('state').winner,1)
    assert.ok(viewer.last('watchEnded'))
    host.send('like')
    assert.equal(ally.profile.likes,0)
    host.send('rematch')
    host.send('rematch')
    assert.equal(room.id,id)
    assert.deepEqual(host.last('votes'),[true,false])
    assert.deepEqual(ally.last('votes'),[false,true])
    ally.send('rematch')
    assert.notEqual(room.id,id)
    assert.equal(room.game,null)
  }
  assert.equal(store.standings().total,0)
  lobby.disconnect(ally)
  assert.equal(lobby.inspect().rooms.length,0)
  assert.ok(host.last('left'))
  assert.ok(lobby.canRank(host))
})
