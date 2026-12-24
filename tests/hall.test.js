import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLobby } from '../server/lobby.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { createProfiles } from '../src/player-profiles.js'

function fixture() {
  const store = createProfiles([], () => {})
  const emit = (ws, packet) => ws.packets.push(structuredClone(packet))
  const lobby = createLobby(store, emit, (ws, game, seat, start, frame) => {
    if (!ws.skip) emit(ws, JSON.parse(encodeSnapshot(ws, game, seat, start, frame)))
  })
  function client(name) {
    const ws = {
      readyState: 1,
      packets: [],
      close() { ws.readyState = 3 },
      send(op, v, id = ws.room?.id) { lobby.input(ws, { op, v, id }) },
      last(key) { return ws.packets.findLast(p => key in p)?.[key] },
    }
    if (name) ws.send('register', name)
    return ws
  }
  function play(rated = false) {
    const a = client('近台'), b = client('远台')
    if (rated) {
      a.send('queue', 'rated')
      b.send('queue', 'rated')
    } else {
      a.send('create')
      b.send('join', a.room.code)
    }
    a.send('lock', 'ma')
    b.send('lock', 'fan')
    if (rated) lobby.tick(4.6, 1)
    return { a, b, room: a.room }
  }
  function watch(room, name) {
    const w = client(name)
    w.send('hall', true)
    w.send('watch', room.id)
    return w
  }
  return { store, lobby, client, play, watch }
}

test('legacy solo names can log in once, retaining their spelling and exclusive profile', () => {
  const { store, lobby, client } = fixture()
  store.legacyName = name => name.toLowerCase() === 'ace' ? 'Ace' : ''
  const a = client(), b = client()
  assert.equal(lobby.canRank(a), false)
  a.send('register', 'ace')
  assert.match(a.last('notice'), /已注册/)
  a.send('login', 'ace')
  assert.equal(a.profile.name, 'Ace')
  b.send('login', 'ACE')
  assert.match(b.last('notice'), /在线/)
  assert.ok(lobby.canRank(a))
  a.send('hall', true)
  assert.equal(lobby.canRank(a), false)
  a.send('hall', false)
  assert.ok(lobby.canRank(a))
  a.send('queue')
  assert.equal(lobby.canRank(a), false)
  lobby.disconnect(a)
  assert.equal(lobby.canRank(a), false)
  b.send('login', 'ACE')
  assert.equal(b.profile, a.profile)
  assert.equal(store.size, 1)
})

test('public chat is authenticated, bounded and rate-limited across reconnects', t => {
  let now = 10000
  t.mock.method(Date, 'now', () => now)
  const { client, lobby } = fixture()
  const a = client('甲'), b = client('乙'), other = client('丙'), guest = client()
  guest.send('hall', true)
  assert.ok(guest.last('error'))
  a.send('hall', true)
  b.send('hall', true)
  assert.equal(b.last('hall').online, 3)
  for (const text of [' ', 'a'.repeat(101), null, { name: '乙' }, '\u200b', 'abc\u202e', 'a\x01']) {
    a.send('chat', text)
    assert.ok(a.packets.at(-1).hallError)
  }
  a.send('chat', '  你好\n  🏓  ')
  assert.deepEqual(b.last('chat'), { name: '甲', text: '你好 🏓', at: now })
  assert.deepEqual(a.last('chat'), b.last('chat'))
  assert.equal(other.last('chat'), undefined)
  lobby.disconnect(a)
  const again = client()
  again.send('login', '甲')
  again.send('hall', true)
  again.send('chat', '再发')
  assert.match(again.last('hallError'), /太快/)
  for (let i = 1; i <= 41; i++) {
    now += 1000
    again.send('chat', String(i))
  }
  other.send('hall', true)
  const { history } = other.last('hall')
  assert.equal(history.length, 40)
  assert.equal(history[0].text, '2')
  assert.equal(history.at(-1).text, '41')
  other.send('queue')
  b.send('chat', '有人打球吗')
  assert.equal(other.last('chat'), undefined)
})

test('only started PvP matches appear, without room codes or blind picks, and listings update live', () => {
  const { client, lobby } = fixture()
  const a = client('A'), b = client('B'), w = client('W')
  a.send('create')
  b.send('join', a.room.code)
  a.send('lock', 'ma')
  w.send('hall', true)
  assert.deepEqual(w.last('hall').matches, [])
  w.send('watch', a.room.id)
  assert.ok(w.last('hallError'))
  b.send('lock', 'fan')
  lobby.tick(0.26, 1)
  const [match] = w.last('hall').matches
  assert.deepEqual(match, {
    id: a.room.id, players: ['A', 'B'], score: [0, 0], rated: false, random: false, paused: false, viewers: 0,
  })
  assert.equal(lobby.canRank(a), false)
  a.send('watch', match.id)
  assert.ok(a.last('hallError'))
  a.room.game.score[0]++
  lobby.tick(0.26, 2)
  assert.deepEqual(w.last('hall').matches[0].score, [1, 0])
  const size = w.packets.length
  lobby.tick(0.26, 3)
  assert.equal(w.packets.length, size)
  a.send('leave')
  lobby.tick(0.26, 4)
  assert.deepEqual(w.last('hall').matches, [])
})

test('spectators only watch, compete for eight seats atomically and release them on exit', () => {
  const { play, watch, lobby, client } = fixture()
  const { a, b, room } = play()
  const w = watch(room, '看客'), v = watch(room, '观众'), c = client('聊天')
  assert.equal(w.last('watching').seat, null)
  assert.equal(w.last('state').athleteId, 'ma')
  assert.equal(w.last('start'), true)
  assert.equal(lobby.canRank(w), false)
  assert.equal(w.last('audience').viewers, 2)
  assert.deepEqual(w.last('audience').seats, Array(8).fill(null))
  const before = structuredClone(room.game.state(0))
  for (const op of ['queue', 'create', 'join', 'charge', 'press', 'toss', 'timeout', 'like', 'emote', 'motion'])
    w.send(op, 1, room.id)
  assert.equal(w.room, undefined)
  assert.equal(lobby.inspect().queued, 0)
  assert.deepEqual(room.game.state(0), before)
  w.send('seat', 0)
  v.send('seat', 7)
  assert.equal(a.last('audience').mirrored, false)
  assert.equal(b.last('audience').mirrored, true)
  assert.equal(b.last('audience').seats[7], '观众')
  assert.deepEqual(a.last('audience'), v.last('audience'))
  w.send('seat', 7)
  assert.match(w.last('hallError'), /已有人/)
  assert.equal(w.last('audience').seats[0], '看客')
  v.send('seat', 8)
  assert.match(v.last('hallError'), /有效/)
  w.send('seat', null)
  assert.equal(v.last('audience').seats[0], null)
  assert.equal(w.last('audience').viewers, 2)
  c.send('hall', true)
  c.send('chat', '聊天测试')
  assert.equal(w.last('chat'), undefined)
  v.send('unwatch')
  assert.ok(v.last('watchEnded'))
  assert.equal(v.last('hall').history.at(-1).text, '聊天测试')
  assert.equal(v.last('hall').matches[0].viewers, 1)
  w.send('seat', 7)
  assert.equal(a.last('audience').seats[7], '看客')
  lobby.disconnect(w)
  assert.equal(a.last('audience').viewers, 0)
  assert.equal(room.players.length, 2)
  v.send('watch', room.id)
  v.send('leave')
  assert.equal(a.last('audience').viewers, 0)
  assert.ok(lobby.canRank(v))
})

test('one serialized court per side, with independent catch-up after a viewer drops a delta', t => {
  const { play, watch, lobby } = fixture()
  const { a, room } = play()
  const w = watch(room, '快'), v = watch(room, '慢')
  const state = t.mock.method(room.game, 'state')
  lobby.tick(0.13, 1)
  assert.equal(state.mock.callCount(), 2)
  assert.equal(w.baseline, a.baseline)
  assert.equal(w.baseline, v.baseline)
  v.skip = true
  room.game.score[1]++
  lobby.tick(0.13, 2)
  assert.deepEqual(w.last('patch').score, [0, 1])
  assert.notEqual(w.baseline, v.baseline)
  v.skip = false
  lobby.tick(0.13, 3)
  assert.equal(w.last('patch').score, undefined)
  assert.deepEqual(v.last('patch').score, [0, 1])
  assert.equal(w.baseline, v.baseline)
})

test('a finished rated match returns viewers to the hall without scoring them', () => {
  const { play, watch, lobby } = fixture()
  const { room } = play(true)
  const w = watch(room, '观众')
  assert.equal(w.last('watching').rated, true)
  assert.equal(w.last('watching').random, true)
  room.game.score = [10, 0]
  room.game.current.point(room.game.active ? -1 : 1, '测试')
  room.game.settle()
  lobby.tick(0.01, 2)
  assert.deepEqual(w.last('state').score, [11, 0])
  assert.equal(w.last('state').phase, 'over')
  assert.equal(w.last('rating'), undefined)
  assert.equal(w.result, undefined)
  assert.equal(w.baseline, null)
  assert.match(w.last('watchEnded'), /11∶0/)
  assert.deepEqual(w.last('hall').matches, [])
  w.send('watch', room.id)
  assert.ok(w.last('hallError'))
})

test('moderation, player disconnect and expiry all detach viewers without closing their accounts', () => {
  for (const action of ['close', 'kick', 'disconnect', 'expire']) {
    const { play, watch, lobby } = fixture()
    const { room, a } = play()
    const w = watch(room, '观众'), v = watch(room, '边座')
    v.send('seat', 2)
    const admin = lobby.inspect()
    const viewer = admin.users.find(user => user.name === '边座')
    assert.equal(viewer.status, '观战中')
    assert.ok(lobby.manage({ op: 'kick', ...viewer }))
    assert.equal(a.last('audience').seats[2], null)
    if (action === 'close') lobby.manage({ op: action, ...admin.rooms[0] })
    if (action === 'kick') lobby.manage({ op: action, ...admin.users[0] })
    if (action === 'disconnect') lobby.disconnect(a)
    if (action === 'expire') lobby.expire(room.last + 900001)
    assert.equal(room.viewers.size, 0)
    assert.ok(w.last('watchEnded'))
    assert.deepEqual(w.last('hall').matches, [])
    w.send('chat', '回来啦')
    assert.equal(w.last('chat').name, '观众')
    assert.equal(v.last('chat'), undefined)
  }
})
