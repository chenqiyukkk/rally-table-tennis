import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { createLobby } from '../server/lobby.js'
import { ratingGain, ratingOf, playerStore } from '../server/players.js'
import { normalizeEquipment } from '../src/equipment.js'

function fixture(t, existing = []) {
  const dir = mkdtempSync(join(tmpdir(), 'rally-elo-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'players.json')
  writeFileSync(path, JSON.stringify(existing))
  const store = playerStore(path)
  const send = (ws, packet) => ws.log.push(structuredClone(packet))
  const lobby = createLobby(store, send, (ws, game, seat, start) => send(ws, { start, state: game.state(seat) }))
  function client(name) {
    const ws = { readyState: 1, log: [] }
    ws.send = (op, v, extra) => lobby.input(ws, { op, v, id: ws.room?.id, ...extra })
    ws.last = key => ws.log.findLast(packet => packet[key] !== undefined)?.[key]
    ws.send(store.get(name) ? 'login' : 'register', name)
    return ws
  }
  function begin(a,b) {
    for (const ws of [a,b]) ws.send('queue','rated')
    for (const ws of [a,b]) {
      ws.send('lockCharacter',ws === a ? 'liuge' : 'ma')
      const equipment = normalizeEquipment(ws === a ? {blade:'jpen'} : {})
      ws.send('lockEquipment', null, {equipment, vs:true})
    }
    return a.room
  }
  return { store, path, lobby, client, begin }
}

test('Elo is symmetric at equal skill and underdog victories transfer more', () => {
  assert.equal(ratingGain(1500,1500),16)
  assert.equal(ratingGain(1700,1500),8)
  assert.equal(ratingGain(1500,1700),24)
  assert.equal(ratingGain(2400,900),1)
})

test('BP adds the winning margin after Elo rounding for favourites and underdogs', t => {
  for (const [rating, base] of [[1700, 8], [1300, 24], [3000, 1]]) {
    for (const margin of [1, 2, 3]) {
      const { store, path } = fixture(t, [
        { name: '甲', likes: 0, rating },
        { name: '乙', likes: 0, rating: 1500 },
      ])
      const [won, lost] = store.rate(store.get('甲'), store.get('乙'), margin)
      assert.equal(won.delta, base + margin)
      assert.equal(lost.delta, -won.delta)
      const saved = playerStore(path)
      assert.equal(saved.get('甲').rating, rating + won.delta)
      assert.equal(saved.get('乙').rating, 1500 - won.delta)
    }
  }
})

test('casual and rated queues reveal both picks together only on the final racket lock', t => {
  const pen = normalizeEquipment({ blade: 'jpen' })
  const shake = normalizeEquipment()
  const progress = (mine, rivalLocked, equipmentLocked) => ({ locked: [mine, null], rivalLocked, equipmentLocked })
  for (const mode of [undefined, 'rated']) {
    const { client, lobby } = fixture(t)
    const a = client('甲'), b = client('乙')
    a.send('queue', mode)
    b.send('queue', mode)
    a.log.length = b.log.length = 0
    b.send('lockCharacter', 'ma')
    b.send('lockEquipment', null, { equipment: shake, wheel: ['bow', 'flex', 'listen', 'dab'], vs: true })
    a.send('lockCharacter', 'liuge')
    b.send('lockCharacter', 'fan')
    b.send('lockEquipment', null, { equipment: pen, vs: true })
    lobby.tick(5, 1)
    assert.deepEqual(a.log, [
      progress(null, true, [false, false]),
      progress(null, true, [false, true]),
      progress('liuge', true, [false, true]),
    ])
    assert.deepEqual(b.log, [
      progress('ma', false, [false, false]),
      progress('ma', false, [true, false]),
      progress('ma', true, [true, false]),
    ])

    a.send('lockEquipment', null, { equipment: pen, vs: true })
    assert.deepEqual(a.log[3], progress('liuge', true, [true, true]))
    assert.deepEqual(b.log[3], progress('ma', true, [true, true]))
    const players = [
      { name: '甲', rating: 1500, athleteId: 'liuge', equipment: pen },
      { name: '乙', rating: 1500, athleteId: 'ma', equipment: shake },
    ]
    for (const [seat, ws] of [a, b].entries()) {
      assert.deepEqual(ws.log.slice(4), [{ showdown: { players, seat, duration: 4600 } }])
    }
    a.send('lock', 'fan', { equipment: shake })
    lobby.tick(4.6, 2)
    assert.equal(a.last('state').rivalId, 'ma')
    assert.equal(b.last('state').rivalId, 'liuge')
    assert.deepEqual(b.last('state').rivalEquipment, pen)
  }
})

test('a rated queue stays separate, and neither selection nor the VS sequence awards points', t => {
  const {store, client, begin, lobby} = fixture(t,[{name:'甲', likes:4}])
  const a=client('甲'), b=client('乙'), c=client('丙')
  assert.equal(a.last('profile').rating,1500)
  c.send('queue')
  const room=begin(a,b)
  assert.equal(room.rated,true)
  assert.equal(a.last('paired').rated,true)
  assert.equal(c.room,undefined)
  assert.equal(a.last('showdown').duration,4600)
  assert.equal(a.last('showdown').seat,0)
  assert.equal(b.last('showdown').seat,1)
  assert.deepEqual(a.last('showdown').players, b.last('showdown').players)
  assert.equal(a.last('showdown').players[0].equipment.blade, 'jpen')
  assert.equal(a.last('showdown').players[0].athleteId, 'liuge')
  lobby.tick(4.59, 1)
  a.send('charge')
  assert.equal(room.game,null)
  lobby.disconnect(b)
  lobby.tick(1, 2)
  assert.equal(a.last('left'),true)
  assert.equal(a.last('rating'),undefined)
  assert.equal(store.standings().total,0)
  a.send('queue')
  assert.equal(a.room,c.room)
  assert.equal(a.room.rated,false)
})

test('ranked game results are server-only, issued once and persisted alongside likes', t => {
  const {store, path, client, begin, lobby}=fixture(t,[{name:'甲',likes:6}])
  const a=client('甲'), b=client('乙')
  const room=begin(a,b)
  lobby.tick(4.6,1)
  assert.equal(a.last('start'),true)
  assert.equal(a.last('state').serveTime,45)
  b.send('rate', {winner:1,delta:1000})
  b.send('rank-submit', {name:'乙',mine:11,cpu:0})
  assert.equal(store.standings().total,0)
  const g=room.game
  g.score=[10,8]
  g.current.point(g.active?-1:1,'test')
  g.settle()
  lobby.tick(0.05,2)
  assert.deepEqual(a.last('rating'),{before:1500,after:1516,delta:16})
  assert.deepEqual(b.last('rating'),{before:1500,after:1484,delta:-16})
  a.send('rematch')
  b.send('rematch')
  assert.equal(g.current.phase,'over')
  b.send('like')
  lobby.tick(0.05,3)
  lobby.disconnect(a)
  lobby.disconnect(b)
  const saved = playerStore(path)
  assert.equal(saved.get('甲').likes,7)
  assert.deepEqual(saved.standings(1,'乙'),{page:1,pages:1,total:2,mine:2,rows:[
    {rank:1,name:'甲',rating:1516,wins:1,losses:0},
    {rank:2,name:'乙',rating:1484,wins:0,losses:1},
  ]})
  assert.equal(a.log.filter(packet=>packet.rating).length,1)
})

test('disconnect, leaving and serve timeout count as forfeits, administrative closure never does', t => {
  const {client,lobby,begin,store}=fixture(t)
  const a=client('甲'), b=client('乙')
  let room=begin(a,b)
  lobby.tick(5,1)
  lobby.manage({op:'close', id:room.id, code:room.code, status:'对战中'})
  assert.equal(store.standings().total,0)
  room=begin(a,b)
  lobby.tick(5,2)
  room.game.timeout = { remaining: 6, seat: 0, gains: [0,0] }
  lobby.tick(6,3)
  lobby.tick(44,4)
  assert.equal(a.last('state').phase,'ready')
  const server=room.players[room.game.active]
  server.send('charge')
  lobby.tick(1.01,5)
  assert.equal(server.last('state').cause,'发球超时')
  assert.equal(server.last('rating').delta,-16)
  a.send('leave')
  begin(a,b)
  lobby.tick(5,6)
  a.send('leave')
  assert.equal(b.last('state').phase,'over')
  assert.equal(b.last('state').winner,1)
  assert.equal(b.last('left'),true)
  assert.ok(b.last('rating').delta>0)
  begin(a,b)
  lobby.tick(5,7)
  lobby.disconnect(b)
  lobby.disconnect(a)
  assert.equal(a.last('state').winner,1)
  for (const p of store.standings().rows) assert.equal(p.wins+p.losses,3)
  assert.equal(ratingOf(a.profile)+ratingOf(b.profile),3000)
})

test('failed saves leave both players unchanged and report an unrated result', t => {
  const {client,begin,store,lobby,path}=fixture(t)
  const a=client('甲'), b=client('乙')
  begin(a,b)
  lobby.tick(5,1)
  mkdirSync(path+'.tmp')
  lobby.disconnect(b)
  assert.equal(a.last('rating').error,true)
  assert.equal(store.standings().total,0)
  assert.deepEqual(a.profile,{name:'甲',likes:0})
  assert.deepEqual(b.profile,{name:'乙',likes:0})
  assert.equal(playerStore(path).standings().total,0)
})

test('ranked matching respects skill gaps, broadens after waiting, paginates all participants', t => {
  const existing=Array.from({length:26},(_,i)=>({name:'P'+i,likes:0,rating:1800-25*i,wins:3,losses:2}))
  const {client,lobby,store}=fixture(t,existing)
  const a=client('P0'), b=client('P25'), c=client('P24')
  let now = 5000
  t.mock.method(Date,'now',()=>now)
  a.send('queue','rated')
  b.send('queue','rated')
  assert.equal(lobby.inspect().queued,2)
  c.send('queue','rated')
  assert.equal(c.room,b.room)
  c.send('leave')
  b.send('queue','rated')
  now+=25000
  lobby.tick(.01,40)
  assert.equal(a.room,b.room)
  assert.ok(a.room.rated)
  const board=store.standings('me','P25')
  assert.equal(board.page,2)
  assert.equal(board.rows.length,6)
  assert.equal(board.mine,26)
  assert.equal(board.rows[5].name,'P25')
  assert.equal(store.standings(-1).page,1)
})
