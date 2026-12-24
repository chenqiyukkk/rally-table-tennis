import { test } from 'node:test'
import assert from 'node:assert/strict'
import { NetworkStats } from '../src/network-stats.js'
import { Playback } from '../src/playback.js'
import { Match } from '../server/match.js'
import { encodeSnapshot, sendSnapshot } from '../server/snapshots.js'
import { blank } from '../src/physics.js'

test('separate clock domains, raw frame stalls and 300 ms network spikes remain visible for diagnosis', () => {
  const stats = new NetworkStats()
  stats.record('rtt', 307, 100)
  stats.record('rtt', 14, 1200)
  stats.frame(0)
  stats.frame(172)
  stats.frame(189)
  const active = { phase: 'play' }
  stats.snapshot({ phase: 'ready' }, 700000, 0)
  stats.snapshot(active, 700120, 120)
  stats.snapshot(active, 700156, 423)
  stats.snapshot(active, 700192, 425)
  stats.snapshot({ ...active, review: {} }, 701000, 1270)
  stats.snapshot(active, 705000, 5270)
  stats.interrupt()
  stats.frame(7000)
  stats.snapshot(active, 707000, 7100)
  assert.deepEqual(stats.peaks(7100), { rtt: 307, frame: 172, send: 36, receive: 303 })
  assert.deepEqual(stats.peaks(15001), { rtt: 14 })
  assert.deepEqual(stats.peaks(17000), {})
  stats.snapshot(active, undefined, 18000)
  stats.snapshot(active, undefined, 18040)
  assert.equal(stats.peaks(18040).send, undefined)
})

test('congested clients skip ordinary frames, catch up, and receive phase changes and one-shot events', () => {
  const game = new Match()
  const playback = new Playback()
  const packets = []
  const ws = {
    readyState: 1, compact: true, bufferedAmount: 0,
    send: data => packets.push(JSON.parse(data)),
    terminate() { this.readyState = 3 },
  }
  sendSnapshot(ws, game, 0, true)
  assert.ok(Number.isFinite(packets[0].sent))
  playback.accept(packets[0], 0)
  const baseline = ws.baseline
  ws.bufferedAmount = 5000
  game.games[0].human.x += 0.1
  sendSnapshot(ws, game, 0)
  assert.equal(packets.length, 1)
  assert.equal(ws.baseline, baseline)
  game.events.push(['bounce', 1, 0])
  sendSnapshot(ws, game, 0)
  const updated = playback.accept(packets[1], 72)
  assert.equal(updated.human.x, game.games[0].human.x)
  assert.deepEqual(updated.events, [['bounce', 1]])
  game.events.length = 0
  game.current.phase = 'point'
  sendSnapshot(ws, game, 0)
  assert.equal(packets[2].state.phase, 'point')
  assert.deepEqual(playback.accept(packets[2], 108).events, [])
  ws.bufferedAmount = 257000
  sendSnapshot(ws, game, 0)
  assert.equal(ws.readyState, 3)
})

test('short gaps extend only free flight, with no speculative strike, score or extra movement', () => {
  for (const remaining of [1, 0]) {
    const match = new Match(), playback = new Playback()
    Object.assign(match.current, {
      phase: 'play', receiver: 1, time: 1, elapsed: 0, rally: 2, remaining,
      ball: { ...blank(0, 1.3, -1.2), vz: 5 },
    })
    match.current.human.vx = 2
    const packet = JSON.parse(encodeSnapshot({ compact: true }, match, 0, true))
    const view = { ...playback.accept(packet, 0) }
    playback.render(view, 90, 0.09)
    const first = view.ball.z, x = view.human.x
    playback.render(view, 150, 0.06)
    if (remaining) assert.ok(view.ball.z > first + 0.1)
    else assert.equal(view.ball.z, first)
    assert.equal(view.human.x, x)
    playback.render(view, 300, 0.15)
    const cap = remaining ? 0.16 : 0.09
    assert.ok(Math.abs(view.time - 1 - cap * packet.state.simRate) < 1e-8)
    assert.deepEqual(view.score, [0, 0])
    assert.deepEqual(view.events, [])
    assert.equal(playback.snapshot.ball.z, -1.2)
    Object.assign(view, playback.accept({ patch: { rally: 3, receiver: -1, time: 1.2 } }, 310))
    playback.render(view, 310, 0.01)
    assert.equal(view.time, 1.2)
  }
})
