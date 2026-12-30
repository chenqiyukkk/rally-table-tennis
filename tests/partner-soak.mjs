// Serverless, seeded difficulty check. Seat zero is a separate standard
// controller for comparison. No points, power or contacts are injected.
import assert from 'node:assert/strict'
import { PracticeTable, SeatBot } from '../src/partner-practice.js'
import { athletes } from '../src/characters.js'

const singles = process.argv.includes('--singles')
const base = Number(process.argv[3] || 813)
const list = Object.values(athletes)
  .filter((a) => !a.cpuOnly)
  .map((a) => a.id)
const perLevel = singles ? list.length ** 2 : Number(process.argv[2] || 6)
const real = Math.random
const stats = []
try {
  for (let level = 0; level < 3; level++) {
    const totals = {
      level,
      games: 0,
      won: 0,
      ours: 0,
      theirs: 0,
      shots: 0,
      max: 0,
      fullTurn: 0,
      myTurns: 0,
      reviews: 0,
      skills: 0,
      lets: 0,
      long: 0,
      skillsByName: {},
      errors: {},
    }
    const seq = []
    for (let seed = base; seed < base + perLevel; seed++) {
      let n = seed
      Math.random = () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32
      const index = seed - base
      const lineup = singles
        ? [list[Math.floor(index / list.length)], list[index % list.length]]
        : Array.from({ length: 4 }, () => list[Math.floor(Math.random() * list.length)])
      const first = singles ? (seed + level) % 2 : seed % 4
      const table = new PracticeTable({ lineup, first, level, singles })
      const m = table.match
      const player = new SeatBot(m, 0, 1)
      const dt = [1 / 144, 1 / 60, 1 / 30, 0.066][(seed >> 2) % 4]
      let phase,
        ball,
        idle = 0,
        hit = null,
        score = 0
      try {
        for (let i = 0; i * dt < 1200; i++) {
          if (m.current.phase === 'over') break
          player.think()
          table.advance(dt)
          const g = m.current
          if (g.phase === 'ready') hit = null
          for (const [name, value, seat] of m.events) {
            if (name === 'bat') {
              if (hit != null) assert.equal(seat, m.next(hit))
              hit = seat
              totals.shots++
              if (!seat) totals.myTurns++
            }
            if (name === 'skillCast' || name === 'gojo') {
              totals.skills++
              const skill = value?.kind ?? name
              totals.skillsByName[skill] = (totals.skillsByName[skill] || 0) + 1
            }
          }
          m.events.length = 0
          if (m.score[0] + m.score[1] !== score) {
            score++
            assert.equal(m.score[0] + m.score[1], score)
            seq.push(g.rally)
            totals.max = Math.max(totals.max, g.rally)
            if (g.rally >= 4) totals.fullTurn++
            if (g.rally >= 30) totals.long++
            totals.errors[g.cause] = (totals.errors[g.cause] || 0) + 1
          }
          if (phase !== g.phase && g.phase === 'point' && g.warning) {
            if (g.letServe) totals.lets++
            else totals.reviews++
          }
          idle = phase === g.phase && ball === g.rally ? idle + dt : 0
          assert.ok(idle < 25, 'phase stall')
          phase = g.phase
          ball = g.rally
          assert.ok([g.ball.x, g.ball.y, g.ball.z, g.ball.vz].every(Number.isFinite))
        }
        assert.equal(m.current.phase, 'over')
        assert.ok(Math.max(...m.score) >= 11 && Math.abs(m.score[0] - m.score[1]) >= 2)
      } catch (error) {
        console.error({
          seed,
          level,
          lineup,
          first,
          score: m.score,
          phase: m.current.phase,
          rally: m.current.rally,
        })
        throw error
      }
      totals.games++
      if (m.winner === 0) totals.won++
      totals.ours += m.score[0]
      totals.theirs += m.score[1]
      table.rematch()
      assert.equal(m.current.phase, 'ready')
      assert.deepEqual(m.score, [0, 0])
      assert.equal(m.server, (first + 1) % lineup.length)
    }
    seq.sort((a, b) => a - b)
    totals.average = +(totals.shots / seq.length).toFixed(2)
    totals.median = seq[Math.floor(seq.length / 2)]
    totals.p90 = seq[Math.floor(seq.length * 0.9)]
    console.log(JSON.stringify(totals))
    stats.push(totals)
  }
} finally {
  Math.random = real
}
if (perLevel >= 30) {
  for (const s of stats) {
    assert.ok(s.average > 2.5 && s.average < 20)
    assert.ok(s.myTurns > s.games * 8)
  }
  const ratio = (s) => s.ours / (s.ours + s.theirs)
  assert.ok(ratio(stats[0]) > ratio(stats[2]))
}
