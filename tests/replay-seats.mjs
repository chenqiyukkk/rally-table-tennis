// Verify the full chain from a real server rally to every player's own
// compact replay, placement chart and recommended practice sequence.
import assert from 'node:assert/strict'
import { athletes } from '../src/characters.js'
import { PracticeTable, SeatBot } from '../src/partner-practice.js'
import { MatchTape } from '../src/replay.js'
import { pointIndex } from '../src/recap.js'
import { landingIndex } from '../src/landing-map.js'
import { lostReturns } from '../src/replay-drill.js'
import { Camp } from '../src/camp.js'
import { dt } from '../src/physics.js'

const list = Object.values(athletes)
  .filter((p) => !p.cpuOnly)
  .map((p) => p.id)
const total = Number(process.argv[2] || 8),
  base = Number(process.argv[3] || 154)
const stats = {
  games: 0,
  doubles: 0,
  points: 0,
  shots: 0,
  tapes: 0,
  roundTrips: 0,
  placements: 0,
  receives: 0,
}
const random = Math.random
async function run(seed) {
  let n = seed
  Math.random = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const count = seed % 3 ? 4 : 2
  const lineup = Array.from({ length: count }, () => list[Math.floor(Math.random() * list.length)])
  const first = Math.floor(Math.random() * count)
  const table = new PracticeTable({ singles: count === 2, lineup, first, level: (seed % 2) + 1 })
  const m = table.match
  const me = new SeatBot(m, 0, 1)
  const views = lineup.map(() => new MatchTape())
  const relative = (seat, observer) => (seat + count - observer) % count
  const points = []
  const pace = [1 / 60, 1 / 30, 0.05, 0.065][seed % 4]
  let contacts = []
  function capture(seconds) {
    for (const [seat, tape] of views.entries()) {
      const g = m.state(seat)
      for (const [name, , contact] of g.events) {
        if (contact?.landingShot) tape.place(contact)
        if (name === 'bounce' && ['net', 'clipnet'].includes(contact?.surface)) tape.hitNet(contact)
      }
      tape.capture(g, seconds)
    }
    m.events.length = 0
  }
  try {
    capture(0)
    for (let i = 0; i * pace < 1200 && m.current.phase !== 'over'; i++) {
      if (m.current.phase === 'ready') contacts = []
      me.think()
      table.advance(pace)
      for (const [name, , seat] of m.events) if (name === 'bat') contacts.push(seat)
      if (m.score[0] + m.score[1] > points.length) {
        points.push({ contacts, winner: m.winner, server: m.server })
        stats.points++
        stats.shots += contacts.length
      }
      capture(pace)
    }
    assert.equal(m.current.phase, 'over')
    let ref
    for (const [seat, tape] of views.entries()) {
      tape.finish()
      const report = pointIndex(tape)
      assert.ok(report.complete)
      stats.tapes++
      assert.equal(report.points.length, points.length)
      for (const [i, point] of report.points.entries()) {
        const signal = points[i]
        assert.deepEqual(
          [point.hits, point.won, point.first],
          [signal.contacts.length, signal.winner === seat % 2, relative(signal.server, seat)],
          'point ' + i,
        )
      }
      const marks = landingIndex(tape, report)
      const normalized = marks.map((k) => {
        const source = points[k.point].contacts[k.shot - 1]
        assert.equal(k.seat, relative(source, seat))
        return [k.shot, k.point, k.kind, k.zone, Math.round(k.x * 10000) || 0, Math.round(k.z * 10000) || 0]
      })
      if (!seat) ref = normalized
      else assert.deepEqual(normalized, ref, 'same physical locations from both ends')
      stats.placements += marks.length
      const series = lostReturns(tape, report)
      for (const drill of series) {
        const { winner, contacts } = points[drill.number - 1]
        assert.notEqual(winner, seat % 2)
        assert.ok(drill.rally === contacts.length || drill.rally + 1 === contacts.length)
        assert.equal(m.next(contacts[drill.rally - 1]), seat, 'must be the receiving seat')
        const g = new Camp({ mode: 'replay', drill, count: 1, interval: 0 })
        g.beginToss()
        for (let i = 0; i < 1500 && g.phase === 'play'; i++) g.tick(dt)
        assert.equal(g.attempts, 1)
        stats.receives++
      }
      if (seed % 5 === 0 || (seat === 0 && seed % 4 === 1)) {
        const saved = await MatchTape.open(tape.file())
        const summary = pointIndex(saved)
        assert.deepEqual(summary, report)
        assert.deepEqual(
          lostReturns(saved, summary).map((d) => [d.number, d.rally, d.zone]),
          series.map((d) => [d.number, d.rally, d.zone]),
        )
        stats.roundTrips++
      }
    }
  } catch (error) {
    console.error({ seed, first, lineup, score: m.score, point: points.at(-1) })
    throw error
  }
  stats.games++
  if (count === 4) stats.doubles++
}
try {
  for (let i = base; i < base + total; i++) await run(i)
  console.log('Server to replay checks passed', stats)
} finally {
  Math.random = random
}
