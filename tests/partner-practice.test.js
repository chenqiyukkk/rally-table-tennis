import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PracticeTable, SeatBot, practiceSettings } from '../src/partner-practice.js'
import { Match } from '../server/match.js'
import { criticalSwing } from '../src/manong-view.js'
import { neutral } from '../src/motion.js'

const squad = ['ma', 'fan', 'sukuna', 'captain']
const setup = { lineup: squad, first: 2, level: 1 }

function seed(t, n = 4773) {
  t.mock.method(Math, 'random', () => (n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 2 ** 32)
}

test('invalid stored doubles lineups never replace the player, admit CPU-only characters or mutate defaults', () => {
  const bad = { lineup: ['fan', 'constructor', 'manong', 'missing'], first: 99, level: 4 }
  const a = practiceSettings(bad, 'waixie')
  assert.equal(a.lineup[0], 'waixie')
  assert.equal(a.lineup.length, 4)
  assert.ok(a.lineup.every((id) => !bad.lineup.slice(1).includes(id)))
  assert.equal(a.level, 1)
  assert.equal(a.first, 2)
  assert.deepEqual(practiceSettings(setup, 'ma'), setup)
  assert.deepEqual(practiceSettings(null, 'ma'), practiceSettings({ lineup: 3 }, 'ma'))
  const b = practiceSettings(setup, 'gojo')
  b.lineup[1] = 'heart'
  assert.equal(squad[1], 'fan')
})

test('a real four-seat match opens with the partner critical serve and cannot change through a view', (t) => {
  seed(t)
  const table = new PracticeTable(setup)
  assert.ok(table.match instanceof Match)
  const start = table.read()
  assert.deepEqual(start.doubles.athleteIds, squad)
  assert.equal(start.doubles.server, 2)
  start.human.x = 90
  start.ball.z = Infinity
  start.conditions[0].morale = 200
  assert.notEqual(table.match.games[0].human.x, 90)
  assert.ok(Number.isFinite(table.match.current.ball.z))
  assert.notEqual(table.match.games[0].conditions[0].morale, 200)
  for (let i = 0; i < 240; i++) {
    table.advance(1 / 60)
    if (table.match.current.phase === 'play') break
  }
  const s = table.read()
  assert.equal(s.phase, 'play')
  assert.equal(s.doubles.active, 3)
  assert.equal(s.rally, 1)
  assert.equal(s.human.swing, null)
  assert.equal(s.ball.critical, true)
  assert.equal(criticalSwing(s), s.partner.swing)
  assert.equal(s.events.filter((e) => e[0] === 'bat').length, 1)
  assert.deepEqual(table.read().events, [])
})

test('the three automatic seats leave my service to me, pause safely, and only tag the next receiver', (t) => {
  seed(t)
  const table = new PracticeTable({ ...setup, first: 0, equipment: { blade: 'jpen' } })
  const game = table.match.games[0]
  assert.equal(game.equipment.blade, 'jpen')
  for (let i = 0; i < 240; i++) table.advance(0.05)
  assert.equal(game.phase, 'ready')
  assert.equal(game.charging, null)
  table.input('charge')
  table.advance(0.05)
  assert.notEqual(game.charging, null)
  table.input('pause', true)
  const at = table.read()
  assert.equal(game.charging, null)
  table.advance(0.5)
  table.input('charge')
  assert.deepEqual(table.read(), { ...at, events: [] })
  table.input('pause', false)
  table.input('charge')
  table.input('toss')
  table.input('press', 1, neutral)
  for (let i = 0; i < 100 && game.phase === 'toss'; i++) table.advance(0.02)
  assert.equal(table.match.active, 1)
  table.input('press', 1, neutral)
  assert.equal(game.held, null)
  assert.equal(table.match.games[1].held, null)
})

test('all seats serve and legally exchange real strokes, finish at 11 by two, then rotate a rematch', (t) => {
  seed(t, 1129)
  let best = 0
  const turns = new Set()
  for (const level of [0, 1, 2]) {
    const table = new PracticeTable({ ...setup, level })
    const m = table.match
    const driver = new SeatBot(m, 0, 1)
    const hits = [0, 0, 0, 0]
    let lastHit = -1
    for (let i = 0; i < 24000 && m.current.phase !== 'over'; i++) {
      if (m.current.phase === 'ready') {
        lastHit = -1
        turns.add(m.server)
      }
      driver.think()
      table.advance(1 / 45)
      for (const [name, , seat] of m.events)
        if (name === 'bat') {
          if (lastHit >= 0) assert.equal(seat, m.next(lastHit))
          lastHit = seat
          hits[seat]++
        }
      m.events.length = 0
      best = Math.max(best, m.current.rally)
    }
    assert.equal(m.current.phase, 'over')
    assert.ok(m.score[m.winner] >= 11 && m.score[m.winner] - m.score[1 - m.winner] >= 2)
    assert.ok(
      hits.every((x) => x >= 3),
      'hits: ' + hits,
    )
    table.rematch()
    assert.deepEqual(m.score, [0, 0])
    assert.equal(m.server, 3)
    assert.equal(m.current.phase, 'ready')
    assert.deepEqual(m.votes, [false, false, false, false])
  }
  assert.equal(turns.size, 4)
  assert.ok(best >= 6, 'best rally ' + best)
})

test('either starting partner can request a tactical break and normal pause freezes its clock', (t) => {
  seed(t)
  for (const first of [1, 2, 3]) {
    const table = new PracticeTable({ ...setup, first })
    const m = table.match
    table.input('timeout')
    assert.equal(m.timeout, null)
    for (let i = 0; i < 800 && !m.score.some(Boolean); i++) table.advance(0.04)
    assert.equal(m.current.phase, 'point')
    table.input('timeout')
    assert.equal(m.timeout.seat, 0)
    assert.equal(m.games[2].conditions[0].timeoutUsed, true)
    const duration = m.timeout.remaining
    table.input('pause', true)
    table.input('toss')
    table.advance(0.05)
    assert.equal(m.timeout.remaining, duration)
    table.input('pause', false)
    for (let i = 0; i < 400 && m.timeout; i++) table.advance(0.08)
    assert.equal(m.timeout, null)
    table.input('timeout')
    assert.equal(m.timeout, null)
    for (let i = 0; i < 300 && m.current.phase !== 'play'; i++) table.advance(0.05)
    assert.equal(m.current.phase, 'play')
  }
})

test('a bench caster can void the exchange, resume and repeat a serve without inheriting old inputs', (t) => {
  seed(t)
  const table = new PracticeTable({ lineup: ['gojo', 'fan', 'sukuna', 'waixie'], first: 2 })
  const m = table.match
  for (let i = 0; i < 100 && m.current.phase !== 'play'; i++) table.advance(0.05)
  table.input('down', 'KeyA')
  table.input('gojo', 'purple')
  const voided = table.read()
  assert.equal(voided.phase, 'point')
  assert.deepEqual(voided.score, [0, 0])
  assert.equal(m.games[0].keys.size, 0)
  table.input('pause', true)
  const held = table.read()
  table.advance(0.04)
  assert.deepEqual(held, table.read())
  table.input('pause', false)
  for (let i = 0; i < 350 && m.current.phase !== 'play'; i++) table.advance(0.05)
  assert.equal(m.current.phase, 'play')
  assert.equal(m.server, 2)
  assert.equal(m.current.rally, 1)
  assert.equal(m.games[0].keys.size, 0)
  assert.equal(m.current.purpleActive, false)
})

test('pausing at toss does not lock the AI server or replay the previous release', (t) => {
  seed(t, 62)
  for (const id of ['ma', 'gojo', 'sukuna', 'dazuo', 'captain']) {
    const table = new PracticeTable({ lineup: ['ma', 'fan', id, 'gibbon'], first: 2 })
    const m = table.match
    for (let i = 0; i < 100 && m.current.phase !== 'toss'; i++) table.advance(0.025)
    assert.equal(m.current.phase, 'toss')
    table.input('pause', true)
    const at = m.current.time
    table.advance(0.1)
    table.input('release', 1)
    assert.equal(m.current.time, at)
    table.input('pause', false)
    for (let i = 0; i < 100 && m.current.phase === 'toss'; i++) table.advance(0.025)
    assert.equal(m.current.phase, 'play')
    assert.equal(m.active, 3)
    assert.equal(m.current.held, null)
  }
})
