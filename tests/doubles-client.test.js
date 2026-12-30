import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { actorKey, castKey, firstReceiver, incomingStriker, myReturn, myServe, serverKey } from '../src/doubles.js'
import { receivingServe } from '../src/receive-view.js'
import { Playback, applySnapshot } from '../src/playback.js'
import { Game } from '../src/game.js'
import { MatchTape } from '../src/replay.js'
import { pointIndex } from '../src/recap.js'
import { pointReaction } from '../src/celebration.js'
import { skillBurst } from '../src/skill-burst.js'
import { criticalFlight, criticalSwing } from '../src/manong-view.js'
import { Scene } from 'three'

const ids = ['ma', 'fan', 'liuge', 'waixie']
const seats = [0, 1, 2, 3]

test('critical shots use the actual racket even when another seat has no pose', t => {
  t.mock.method(Math, 'random', () => .5)
  for (const server of seats) {
    const match = new Match(seats.map(i => i === server ? 'sukuna' : 'ma'), server)
    match.input(server, { op: 'armShot', v: 'fire' })
    for (const op of ['charge', 'toss', 'press']) match.input(server, { op, v: 1 })
    for (let i = 0; i < 100 && match.current.phase === 'toss'; i++) match.update(.02)
    assert.equal(match.current.ball.critical, true)
    for (const seat of seats) {
      const g = match.state(seat)
      assert.equal(criticalFlight(g), true)
      const key = actorKey(g.doubles, server)
      assert.equal(criticalSwing(g), g[key].swing)
      g[key] = null
      assert.equal(criticalFlight(g), false)
    }
  }
})

test('each receiver sees only the incoming curse, even as the active opponents swap', () => {
  for (const first of seats) {
    const match = new Match(seats.map(() => 'sukuna'), first)
    for (const seat of seats) {
      const view = match.state(seat)
      assert.equal(incomingStriker(view), match.games[(seat + 3) % 4].striker)
      for (const caster of seats) {
        const key = castKey(view, {seat:caster, mine:(caster & 1) === (seat & 1)})
        assert.equal(view[key].x, (caster & 1) === (seat & 1) ? match.games[caster].human.x : -match.games[caster].human.x)
      }
    }
  }
})

test('simultaneous cast effects track the same four players through a handoff', () => {
  const scene = new Scene(), burst = skillBurst(scene)
  const x = [.1, -.2, .3, -.4]
  for (const slot of seats) burst.start(!(slot & 1), '#ffffff', slot)
  for (const rival of [1, 3]) {
    const g = { doubles: {seat:0, rival} }
    for (const i of seats) g[actorKey(g.doubles, i)] = {x:x[i], z:1}
    burst.draw(g, .1, false, false)
    assert.deepEqual(scene.children.map(node => node.position.x), x)
    burst.draw(g, .1, true, false)
    assert.deepEqual(scene.children.map(node => node.visible), [false, true, true, true])
  }
  burst.clear()
  assert.ok(scene.children.every(node => !node.visible))
})

test('compact partner fields interpolate without mutating the server snapshot', () => {
  const match = new Match(seats.map(() => 'gojo'))
  const ws = {compact:true}, playback = new Playback(), g = new Game()
  g.online = true
  for (const p of match.games) p.gojo.field = {kind:'red', age:.3, duration:1}
  const packet = JSON.parse(encodeSnapshot(ws, match, 2, true))
  const state = playback.accept(packet, 0)
  applySnapshot(g, packet, state)
  playback.render(g, 40, .04)
  for (const key of ['gojo','partnerGojo','rivalGojo','rivalPartnerGojo']) {
    assert.ok(g[key].field.age > .3)
    assert.equal(state[key].field.age, .3)
  }
  const unchanged = JSON.parse(encodeSnapshot(ws, match, 2))
  applySnapshot(g, unchanged, playback.accept(unchanged, 45))
  assert.equal(g.partnerGojo.field.age, .3)
  assert.equal(g.rivalPartnerGojo.field.age, .3)
})

test('all four cameras show the scorer’s celebration after an unanswered shot', () => {
  const match = new Match(['ma', 'fan', 'gojo', 'sukuna'], 3)
  Object.assign(match.current, { phase:'over', rally:4 })
  match.winner = 0
  for (const seat of seats) {
    const g = match.state(seat)
    const reaction = pointReaction(g)
    assert.equal(reaction.athleteId, 'gojo')
    assert.equal(reaction.actor, actorKey(g.doubles, 2))
  }
})

test('only the designated players get serve controls, forced receive camera and return hints', () => {
  for (const server of seats) {
    const game = new Match(ids, server)
    const views = seats.map(i => game.state(i))
    const receiver = (server + 1) % 4
    assert.equal(views.filter(myServe).length, 1)
    assert.ok(myServe(views[server]))
    assert.equal(views.filter(receivingServe).length, 1)
    assert.ok(firstReceiver(views[receiver]))
    assert.equal(serverKey(views[server ^ 2]), 'partner')
    game.input(server, {op:'charge'})
    game.input(server, {op:'toss'})
    game.input(server, {op:'press', v:1})
    for (let n = 0; n < 80 && game.current.phase === 'toss'; n++) game.update(0.02)
    const live = seats.map(i => game.state(i))
    assert.equal(live.filter(myReturn).length, 1)
    assert.ok(myReturn(live[receiver]))
    assert.equal(live.filter(receivingServe).length, 0)
  }
})

test('compact playback follows a serving partner without modifying snapshot baselines', () => {
  const match = new Match(ids)
  const ws = {compact:true}, playback = new Playback(), g = new Game()
  g.online = true
  match.input(0, {op:'down', v:'KeyD'})
  match.input(3, {op:'down', v:'KeyA'})
  for (const time of [0, 50, 100]) {
    match.update(.05)
    const packet = JSON.parse(encodeSnapshot(ws, match, 2, time === 0))
    if (time) assert.ok(packet.changes.partner && packet.changes.rivalPartner)
    const state = playback.accept(packet, time)
    applySnapshot(g, packet, state)
    playback.render(g, time + 30, .03)
    assert.notEqual(g.partner.x, state.partner.x)
    assert.notEqual(g.rivalPartner.x, state.rivalPartner.x)
    assert.ok(Math.abs((g.ball.x - g.partner.x) - (state.ball.x - state.partner.x)) < 1e-6)
    assert.deepEqual(state, JSON.parse(encodeSnapshot({}, match, 2, true)).state)
  }
})

test('four-seat recordings keep the same models and rackets as the lead opponent changes', async t => {
  t.mock.method(Math, 'random', () => 0.5)
  const match = new Match(ids, 3)
  const tapes = seats.map(() => new MatchTape())
  match.input(3, {op:'cycle', v:1})
  const record = () => {
    for (const seat of seats) {
      const view = match.state(seat)
      view.playerNames = ['private-name']
      const tape = tapes[seat]
      tape.capture(view, .05)
      const frame = tape.sample(tape.duration)
      assert.equal(frame.serverSeat, (3 - seat + 4) % 4)
      assert.equal(frame.activeSeat, (match.active - seat + 4) % 4)
      for (const [i, pose] of [frame.human,frame.ai,frame.partner,frame.rivalPartner].entries()) {
        const player = view[actorKey(view.doubles, (i + seat) % 4)]
        assert.ok(Math.abs(pose.x - player.x) < 1e-5)
        assert.equal(pose.swing?.label, player.swing?.label)
      }
    }
  }
  record()
  for (const op of ['charge', 'toss', 'press']) match.input(3, {op, v:1})
  for (let i = 0; i < 350; i++) {
    match.update(.05)
    record()
    if (match.current.phase === 'play' && !match.current.held) match.input(match.active, {op:'press',v:1})
    if (match.current.phase === 'point') break
  }
  // With identical timing all four players can still be rallying at
  // frame 350. There is no scored chapter until the real point ends.
  if (match.current.phase === 'play') {
    for (const tape of tapes) assert.equal(pointIndex(tape).points.length, 0)
    for (let i=0; i<100 && match.current.phase === 'play'; i++) {
      match.update(.05)
      record()
    }
  }
  assert.equal(match.current.phase, 'point')
  for (const [seat, tape] of tapes.entries()) {
    const file = tape.file()
    assert.equal((await file.text()).includes('private-name'), false)
    const loaded = await MatchTape.open(file)
    const report = pointIndex(loaded)
    assert.deepEqual(report, pointIndex(tape))
    assert.equal(report.points.length, 1)
    assert.equal(report.serve.total, seat % 2)
    assert.equal(report.receive.total, 1 - seat % 2)
    assert.equal(report.points[0].won, match.winner === seat % 2)
    assert.equal(report.points[0].hits, match.current.rally)
    const expected = [0,0,0,0]
    for (let i=0;i<match.current.rally;i++) expected[(3+i-seat+4)%4]++
    assert.deepEqual(report.rackets.map(p=>p.hits), expected)
    assert.equal(report.rackets[(3-seat+4)%4].serves.total, 1)
    assert.equal(report.rackets[(3-seat+4)%4].serves.won, Number(match.winner === 1))
    assert.equal(report.rackets.reduce((s,p)=>s+p.serves.total,0),1)
    assert.equal(Math.max(...report.rackets.map(p=>p.kmh)), report.points[0].kmh)
    assert.ok(report.rackets.every(p=>p.kmh>0 && p.fastest===0))
    assert.deepEqual(loaded.players.map(p => p.id), seats.map(i => ids[(seat + i) % 4]))
    assert.equal(loaded.sample(0).kind, 1)
    for (const t of [0, 0.77, 1.9, loaded.duration]) assert.deepEqual(loaded.sample(t), tape.sample(t))
    tape.row(1)[tape.width - 1] = 4
    await assert.rejects(MatchTape.open(tape.file()), /\.rally/)
  }
})
