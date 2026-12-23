import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { playerStore } from '../server/players.js'
import { createLobby } from '../server/lobby.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { Playback } from '../src/playback.js'
import { Match } from '../server/match.js'

function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'rally-players-'))
  const path=join(dir,'players.json')
  t.after(()=>{rmSync(path,{force:true});rmdirSync(dir)})
  const store=playerStore(path)
  const send=(ws,v)=>ws.last=structuredClone(v)
  const lobby=createLobby(store,send,(ws,g,i,s)=>send(ws,JSON.parse(encodeSnapshot(ws,g,i,s))))
  function client(){
    const ws={readyState:1}
    ws.send=(op,v,id=ws.room?.id)=>lobby.input(ws,{op,v,id})
    return ws
  }
  return {path,lobby,client}
}
test('unique normalized usernames, exclusive login, persistence and cleanup',t=>{
  const {lobby,client,path}=fixture(t)
  const a=client(),b=client()
  a.send('register','  Ａ队长 ')
  assert.equal(a.profile.name,'A队长')
  b.send('register','a队长')
  assert.match(b.last.notice,/已注册/)
  b.send('login','A队长')
  assert.match(b.last.notice,/在线/)
  b.send('register','<a>')
  assert.ok(!b.profile)
  a.send('queue')
  lobby.disconnect(a)
  b.send('login','a队长')
  assert.equal(b.profile.name,'A队长')
  b.send('queue')
  assert.ok(b.last.queued)
  b.send('leave')
  assert.deepEqual(playerStore(path).get('a队长'),{name:'A队长',likes:0})
})
test('only two locked players start, votes and likes are scoped to one finished game',t=>{
  const {lobby,client,path}=fixture(t)
  const a=client(),b=client(),c=client()
  a.send('register','a');b.send('register','b');c.send('register','c')
  a.send('queue');b.send('queue')
  const room=a.room, id=room.id
  c.send('join',room.code)
  assert.ok(!c.room)
  a.send('lock','heart');a.send('lock','fan')
  b.send('lock','__proto__')
  assert.equal(room.game,null)
  for (const op of ['lockCharacter', 'lock']) {
    b.send(op, 'manong')
    assert.match(b.last.notice, /角色无效/)
    assert.equal(room.locked[room.players.indexOf(b)], null)
    assert.equal(room.game, null)
  }
  b.send('lock','captain')
  assert.ok(a.last.start&&b.last.start)
  assert.equal(a.last.state.athleteId,'heart')
  a.send('like')
  assert.equal(b.profile.likes,0)
  const finish=()=>{
    const g=room.game;g.score=[10,4]
    g.current.point(g.active?-1:1,'测试');g.settle()
    lobby.tick(.01,1)
    assert.equal(g.current.phase,'over')
  }
  finish()
  a.send('like');a.send('like')
  assert.equal(b.profile.likes,1)
  a.send('rematch')
  assert.deepEqual(b.last.votes,[false,true])
  const first=room.first
  b.send('rematch')
  assert.equal(room.first,first^1)
  assert.notEqual(room.id,id)
  assert.equal(room.game,null)
  a.send('lock','ma');b.send('lock','fan');finish()
  a.send('like',null,id)
  assert.equal(b.profile.likes,1)
  lobby.disconnect(b)
  a.send('like',null,room.id)
  assert.equal(playerStore(path).get('b').likes,2)
  a.send('create');c.send('join',a.last.room)
  assert.equal(c.room,a.room)
  c.send('leave')
  assert.ok(!a.room&&a.last.left)
})
test('a receiver prepares either grip during the toss without earning charge before contact', () => {
  for (const seat of [0, 1]) for (const hand of [-1, 1]) {
    const m = new Match(undefined, seat)
    const rival = 1 - seat
    m.input(seat, { op: 'charge' })
    m.input(seat, { op: 'toss' })
    m.input(seat, { op: 'press', v: 1 })
    m.input(rival, { op: 'press', v: hand })
    m.update(0.1)
    assert.equal(m.state(rival).receiveHand, hand)
    assert.equal(m.state(seat).receiveHand, null)
    assert.equal(m.games[rival].power, 0)
    for (let i = 0; i < 60 && m.active === seat; i++) m.update(0.01)
    assert.equal(m.active, rival)
    assert.equal(m.state(rival).receiveHand, null)
    assert.equal(m.current.held.hand, hand)
    assert.equal(m.current.held.start, m.games[seat].human.swing.time)
    assert.ok(m.current.power < 0.02)
  }
})

test('a preselected receive clears on release, focus loss or settings and cannot carry to another point', () => {
  for (const msg of [{ op: 'release', v: -1 }, { op: 'cancel' }, { op: 'pause', v: true }]) {
    const m = new Match()
    m.input(0, { op: 'charge' })
    m.input(0, { op: 'toss' })
    m.input(0, { op: 'press', v: 1 })
    m.input(1, { op: 'press', v: -1 })
    m.input(1, msg)
    assert.equal(m.state(1).receiveHand, null)
    for (let i = 0; i < 60 && m.active === 0; i++) m.update(0.01)
    assert.equal(m.active, 1)
    assert.equal(m.current.held, null)
    assert.equal(m.current.queue, null)
  }
})

test('server clock changes within the step across the toss and first strike', () => {
  for (const interval of [0.1, 0.025, 0.01]) {
    const m = new Match()
    m.input(0, { op: 'charge' })
    m.input(0, { op: 'toss' })
    m.input(0, { op: 'press', v: 1 })
    for (let i = 0; i < Math.round(0.6 / interval); i++) m.update(interval)
    const impact = m.games[0].human.swing.time
    assert.equal(m.current.rally, 1)
    assert.ok(Math.abs(m.current.elapsed - (0.6 - impact) * 0.55) < 1 / 240)
  }
})

test('playback does not add the previous frame time to a new shot', () => {
  const m = new Match(), player = new Playback(), view = {}
  m.input(0, { op: 'charge' })
  m.input(0, { op: 'toss' })
  m.input(0, { op: 'press', v: 1 })
  for (const [received, pace] of [[0, 1], [500, 0.55]]) {
    const s = player.accept(JSON.parse(encodeSnapshot({}, m, 1)), received)
    player.render(view, received + 2, 0.066)
    assert.ok(Math.abs(view.time - s.time - 0.002 * pace) < 1e-8)
    for (let i = 0; i < 5; i++) m.update(0.1)
  }
})

test('delta playback matches full snapshots with no drift, stale scores or repeated events',()=>{
  const m=new Match(), client={}, player=new Playback(), view={}
  let full=0,delta=0,playing=0
  for(let frame=0;frame<400;frame++){
    if(frame===40) m.input(0,{op:'charge'})
    if(frame===60) m.input(0,{op:'toss'})
    if(frame===64) m.input(0,{op:'press',v:1})
    if(frame===65) m.input(0,{op:'release',v:1})
    if(frame===100)m.input(1,{op:'down',v:'KeyA'})
    if(frame===120)m.input(1,{op:'up',v:'KeyA'})
    m.update(.012)
    if(frame%3&&!m.events.length)continue
    const state=m.state(1)
    full+=Buffer.byteLength(JSON.stringify({state}))
    const packet=encodeSnapshot(client,m,1,frame===0)
    delta+=Buffer.byteLength(packet)
    const received=frame*12
    const snapshot=player.accept(JSON.parse(packet),received)
    const expected=JSON.parse(JSON.stringify({...state,simRate:m.current.rate}))
    for(const key of Object.keys(state)) if(state[key]===undefined) expected[key]=null
    assert.deepEqual(snapshot,expected)
    if(state.phase==='play')playing++
    player.render(view,received+16,.016)
    player.render(view,received+33,.017)
    assert.deepEqual(snapshot,expected)
    m.events.length=0
  }
  console.log('Snapshot JSON bytes',full,'->',delta,'reduction',Math.round(100*(1-delta/full))+'%')
  assert.ok(playing>5)
  assert.ok(delta<full*.7)
})

test('a slow file host sends active poses by elapsed time, with a quieter idle court', t => {
  const {lobby, client} = fixture(t)
  const a = client(), b = client()
  a.send('register', 'slow1')
  b.send('register', 'slow2')
  a.send('create')
  b.send('join', a.room.code)
  a.send('lock', 'ma')
  b.send('lock', 'fan')
  a.send('emote', 'spin')
  const packets = []
  for (let frame = 1; frame <= 90; frame++) {
    const last = a.last
    lobby.tick(1 / 30, frame)
    if (last !== a.last) packets.push(frame)
  }
  const active = packets.filter(frame => frame <= 46)
  assert.ok(active.length >= 40 && active.length <= 46)
  assert.ok(active.every((frame,i) => !i || frame - active[i-1] <= 2))
  const idle = packets.filter(frame => frame > 60)
  assert.ok(idle.length >= 7 && idle.length <= 9)
})
