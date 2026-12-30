// Repeatable, headless full matches with keyboard, brush and skill inputs.
// node tests/match-soak.mjs [number of matches] [first seed]
import assert from 'node:assert/strict'
import { athletes } from '../src/characters.js'
import { criticalSwing } from '../src/manong-view.js'
import { Game } from '../src/game.js'
import { Playback, applySnapshot } from '../src/playback.js'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'

const count = Number(process.argv[2] || 16)
const start = Number(process.argv[3] || 1)
const ids = Object.values(athletes)
  .filter((a) => !a.cpuOnly)
  .map((a) => a.id)
const pick = (list) => list[Math.floor(Math.random() * list.length)]
const realRandom = Math.random
const tally = {
  singles: 0,
  doubles: 0,
  points: 0,
  hits: 0,
  reviews: 0,
  casts: 0,
  frames: 0,
  net: 0,
  clipnet: 0,
  lets: 0,
}
function checkPose(p) {
  for (const key of ['x', 'z', 'vx', 'vz']) assert.ok(Number.isFinite(p[key]), key)
}
function run(seed) {
  let random = seed
  Math.random = () => (random = (Math.imul(random, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const size = seed % 3 ? 4 : 2
  const lineup = Array.from({ length: size }, () => pick(ids))
  const first = Math.floor(Math.random() * size)
  if (seed % 2) lineup[first] = 'sukuna'
  if (seed % 5 === 0) lineup[(first + 1) % size] = 'gojo'
  const m = new Match(
    lineup,
    first,
    lineup.map(() => ({ blade: pick(['shake', 'pen', 'jpen']) })),
  )
  const peers = lineup.map(() => ({ ws: { compact: true }, playback: new Playback(), view: new Game() }))
  for (const { view } of peers) view.online = true
  let time = 0,
    idle = 0,
    previous = -1,
    points = 0
  const code = ['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ShiftLeft']
  function send(seat, op, v, motion) {
    m.input(seat, { op, v, m: motion })
  }
  try {
    for (let frame = 0; frame < 15000; frame++) {
      const dt = 0.025 + 0.04 * Math.random()
      const g = m.current,
        seat = m.active
      if (g.phase === 'ready' && !m.timeout) {
        if (points && Math.random() < 0.035) send(pick([0, 1]), 'timeout')
        if (Math.random() < 0.4) send(seat, 'skill')
        for (let n = Math.floor(Math.random() * 4); n; n--) send(seat, 'cycle', 1)
        if (Math.random() < 0.45) send(seat, 'armShot', 'fire')
        if (g.kind === 2) send(seat, 'conceal', Math.random() < 0.5)
        send(seat, 'charge')
        send(seat, 'toss')
        send(seat, 'press', Math.random() < 0.9 ? 1 : -1)
        if (g.kind === 2 && Math.random() < 0.4) send(m.next(seat), 'challenge')
        if (Math.random() < 0.4) send(m.next(seat), 'press', 1)
      }
      if (g.review?.stage === 'call' && Math.random() < 0.15) send(m.server, 'challenge')
      if (g.phase === 'play' && !g.review) {
        if (!g.held && !g.queue && Math.random() < 0.6) {
          const hand = Math.random() < 0.8 ? 1 : -1
          send(seat, 'press', hand, { aim: Math.random() - 0.5, up: Math.random() - 0.4 })
        } else if (g.held && Math.random() < 0.08) send(seat, 'release', g.held.hand)
        if (Math.random() < 0.1) {
          const who = Math.floor(Math.random() * size)
          send(who, 'armShot', pick(['slice', 'drive', 'fire']))
          send(who, 'gojo', pick(['blue', 'red', 'purple']))
          send(who, 'skill')
        }
        if (Math.random() < 0.035) send(seat, 'jump')
        if (Math.random() < 0.14) send(seat, 'down', pick(code))
        if (Math.random() < 0.19) send(seat, 'up', pick(code))
      }
      m.update(dt)
      time += dt * 1000
      const current = m.current
      const total = m.score[0] + m.score[1]
      assert.ok(total === points || total === points + 1)
      points = total
      for (const [event, , , contact] of m.events) {
        if (event === 'bat') tally.hits++
        if (event === 'skillCast' || event === 'gojo') tally.casts++
        if (event === 'bounce' && ['net', 'clipnet'].includes(contact.surface)) {
          assert.ok(contact.z === 0 && Number.isFinite(contact.vz))
          tally[contact.surface]++
        }
      }
      if (current.review && !previous?.review) tally.reviews++
      idle = previous?.phase === current.phase && previous?.rally === current.rally ? idle + dt : 0
      assert.ok(idle < 30, 'no phase or stroke change for 30 seconds')
      const changed = previous?.phase !== current.phase || previous?.rally !== current.rally
      if (changed && current.phase === 'point' && current.warning && current.letServe) tally.lets++
      previous = { phase: current.phase, rally: current.rally, review: !!current.review }
      checkPose(current.ball)
      assert.ok(Number.isFinite(current.ball.y) && Number.isFinite(current.ball.vy))
      for (const player of m.games) {
        checkPose(player.human)
        const c = player.conditions[0]
        assert.ok(c.stamina >= 0 && Number.isFinite(c.stamina))
        assert.ok(c.morale >= 0 && c.morale <= 100)
      }
      if (changed || m.events.length || frame % 13 === 0) {
        for (const [i, { ws, playback, view }] of peers.entries()) {
          const packet = JSON.parse(encodeSnapshot(ws, m, i, frame === 0))
          const snap = playback.accept(packet, time)
          applySnapshot(view, packet, snap)
          playback.render(view, time + 11, dt)
          assert.equal(view.score[0], m.score[i % 2])
          assert.equal(view.athleteId, lineup[i])
          assert.equal(view.phase, current.phase)
          checkPose(view.ball)
          if (current.phase === 'play' && current.ball.critical)
            assert.ok(criticalSwing(view)?.critical, 'missing critical stroke for seat ' + i)
          if (frame % 91 === 0) assert.deepEqual(snap, JSON.parse(encodeSnapshot({}, m, i, true)).state)
          tally.frames++
        }
      }
      m.events.length = 0
      if (current.phase === 'over') {
        assert.ok(m.score[m.winner] >= 11 && Math.abs(m.score[0] - m.score[1]) >= 2)
        tally.points += points
        tally[size === 4 ? 'doubles' : 'singles']++
        return
      }
    }
    assert.fail('match did not finish')
  } catch (error) {
    console.error({
      seed,
      lineup,
      first,
      time,
      active: m.active,
      phase: m.current.phase,
      points,
      score: m.score,
    })
    throw error
  }
}
try {
  for (let seed = start; seed < start + count; seed++) run(seed)
  console.log('Completed seeds', start, 'through', start + count - 1, tally)
} finally {
  Math.random = realRandom
}
