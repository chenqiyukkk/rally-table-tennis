import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLobby } from '../server/lobby.js'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { createProfiles } from '../src/player-profiles.js'
import { Playback } from '../src/playback.js'

function expectedState(game, seat) {
  const state = { ...game.state(seat), simRate: game.current.rate }
  for (const key of Object.keys(state)) state[key] ??= null
  return JSON.parse(JSON.stringify(state))
}

function stream(compact) {
  const ws = compact ? { compact: true } : {}
  const playback = new Playback()
  let legacy
  return (game, seat, start, frame, now, expected) => {
    const raw = encodeSnapshot(ws, game, seat, start, frame)
    const packet = JSON.parse(raw)
    if (start) assert.ok(packet.start && packet.state)
    if (!compact) {
      // An already-open tab only knows how to merge top-level patches.
      legacy = packet.state ?? { ...legacy, ...packet.patch }
      assert.deepEqual(legacy, expected)
    }
    assert.deepEqual(playback.accept(packet, now), expected)
    return Buffer.byteLength(raw)
  }
}

test('both seats decode every serve and movement update with less traffic during play', t => {
  const seats = [0, 1].map(() => ({ readyState: 1, legacy: stream(false), compact: stream(true) }))
  let now = 0, playMs = 0, packets = 0, legacyBytes = 0, compactBytes = 0
  // Key repeat detection uses wall time. Keep it on the simulated 12 ms clock.
  t.mock.method(performance, 'now', () => now)
  const lobby = createLobby(createProfiles([], () => {}), () => {}, (ws, game, seat, start) => {
    const expected = expectedState(game, seat)
    const oldSize = ws.legacy(game, seat, start, undefined, now, expected)
    const newSize = ws.compact(game, seat, start, undefined, now, expected)
    if (expected.phase !== 'play') return
    packets++
    legacyBytes += oldSize
    compactBytes += newSize
  })
  function input(ws, op, v) {
    lobby.input(ws, { op, v, id: ws.room?.id })
  }
  const [a, b] = seats
  input(a, 'register', 'A')
  input(b, 'register', 'B')
  input(a, 'create')
  input(b, 'join', a.room.code)
  input(a, 'lock', 'ma')
  input(b, 'lock', 'fan')
  for (let i = 0; i < 1200; i++) {
    const game = a.room.game
    if (game.current.phase === 'ready' && i % 20 === 0) {
      const server = seats[game.active]
      input(server, 'charge')
      input(server, 'toss')
      input(server, 'press', 1)
    }
    if (game.current.phase === 'play') {
      playMs += 12
      if (i % 30 === 0 || i % 30 === 10) {
        const op = i % 30 === 0 ? 'down' : 'up'
        input(a, op, 'KeyA')
        input(b, op, 'KeyD')
      }
    }
    now += 12
    lobby.tick(0.012, i + 1)
  }
  const kbps = bytes => (8 * bytes / playMs).toFixed(1)
  t.diagnostic(`PvP play, both seats, ${packets} packets in ${playMs} ms, JSON payload ${legacyBytes} → ${compactBytes} B (${kbps(legacyBytes)} → ${kbps(compactBytes)} kbps)`)
  assert.ok(playMs > 5000 && packets > 200)
  assert.ok(compactBytes < legacyBytes * 0.7)
})

test('mixed viewers catch up after skipped sends and remove optional windup on the same rally', () => {
  const game = new Match(['ma', 'gojo'])
  game.input(0, { op: 'charge' })
  game.input(0, { op: 'toss' })
  game.input(0, { op: 'press', v: 1 })
  for (let i = 0; i < 50 && game.active === 0; i++) game.update(0.012)
  assert.equal(game.active, 1)
  game.events.length = 0
  const player = stream(true), viewer = stream(false), slow = stream(true)
  function broadcast(index, skipSlow = false) {
    const expected = expectedState(game, 0)
    const frame = index ? {} : undefined
    const recipients = index % 2 ? [player, viewer] : [viewer, player]
    if (!skipSlow) recipients.push(slow)
    for (const receive of recipients) receive(game, 0, index === 0, frame, index * 36, expected)
    return expected
  }
  broadcast(0)
  game.input(1, { op: 'press', v: 1 })
  game.update(0.036)
  assert.equal(broadcast(1).ai.windup.hand, 1)
  game.input(1, { op: 'cancel' })
  game.update(0.036)
  const cancelled = broadcast(2, true)
  assert.ok(!('windup' in cancelled.ai))
  game.update(0.036)
  const caughtUp = broadcast(3)
  assert.equal(caughtUp.phase, 'play')
  assert.equal(caughtUp.rally, cancelled.rally)
  assert.ok(!('windup' in caughtUp.ai))
  game.update(0.036)
  broadcast(4)
})
