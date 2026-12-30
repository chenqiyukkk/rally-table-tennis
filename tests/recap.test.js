import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { MatchTape } from '../src/replay.js'
import { pointIndex, chapterAt, playbackRange } from '../src/recap.js'

function record(score = [0, 0], level = 1) {
  const tape = new MatchTape(),
    g = new Game()
  g.level = level
  const capture = () => tape.capture(g, 0.1)
  g.score = [...score]
  capture()
  function play(server, winner, count, speed = 10) {
    g.server = server
    g.ready()
    capture()
    g.start()
    capture()
    for (let i = 1; i <= count; i++) {
      g.phase = 'play'
      g.rally = i
      g.receiver = i % 2 ? -server : server
      Object.assign(g.ball, { vx: 0, vy: 0, vz: speed * g.receiver })
      capture()
    }
    if (winner) g.point(winner, 'test')
    else g.phase = 'point'
    // Advance through the CPU's automatic break before the next serve.
    if (g.timeout) g.tick(g.timeout.remaining + 0.1)
    capture()
    capture()
  }
  return { tape, g, play, capture }
}

test('turns, points, streaks and fastest recorded speed stay local-team relative and survive a .rally round trip', async () => {
  const { tape, g, play } = record()
  for (let i = 0; i < 11; i++) play(g.server, 1, i === 4 ? 9 : 2, i === 5 ? 20 : 9)
  tape.finish(g)
  const r = pointIndex(tape)
  assert.equal(r.complete, true)
  assert.equal(r.points.length, 11)
  assert.equal(r.points[1].server, 1, 'the game changed opener already on the score frame')
  assert.equal(r.points[2].server, -1)
  assert.deepEqual(r.serve, { won: 6, total: 6 })
  assert.deepEqual(r.receive, { won: 5, total: 5 })
  assert.equal(r.streak, 11)
  assert.equal(r.longest, 4)
  assert.equal(r.points[4].hits, 9)
  assert.equal(r.fastest, 5)
  assert.equal(r.points[5].kmh, 72)
  assert.equal(r.points[10].gamePoint, 1)
  assert.equal(r.points[9].gamePoint, 0)
  for (const [i, p] of r.points.entries()) {
    assert.ok(p.from < p.scored && p.to > p.scored && p.to <= tape.duration)
    assert.deepEqual(tape.sample(p.to).score, p.score)
    assert.equal(chapterAt(r, p.from), i)
    assert.equal(chapterAt(r, p.scored), i)
    if (i) assert.ok(r.points[i - 1].to <= p.from)
    assert.deepEqual(playbackRange(tape, r, i), { from: p.from, to: p.to })
  }
  assert.deepEqual(playbackRange(tape, r, -1), { from: 0, to: tape.duration })
  assert.deepEqual(playbackRange(tape, r, 99), { from: 0, to: tape.duration })
  assert.deepEqual(pointIndex(await MatchTape.open(tape.file())), r)
})

test('deuce, saved game point, re-serves and serve faults do not create phantom rallies', () => {
  const { tape, g, play } = record([9, 10])
  play(-1, 0, 15, 30)
  play(-1, 1, 2)
  play(1, -1, 0)
  play(-1, -1, 1)
  tape.finish(g)
  const r = pointIndex(tape)
  assert.equal(r.complete, false)
  assert.equal(r.streak, 1)
  assert.deepEqual(
    r.points.map((p) => p.gamePoint),
    [-1, 0, -1],
  )
  assert.deepEqual(
    r.points.map((p) => p.number),
    [20, 21, 22],
  )
  assert.deepEqual(
    r.points.map((p) => p.hits),
    [2, 0, 1],
  )
  assert.equal(r.points[0].kmh, 36)
  assert.deepEqual(r.serve, { won: 0, total: 1 })
  assert.deepEqual(r.receive, { won: 1, total: 2 })
  assert.deepEqual(r.points.at(-1).score, [10, 12])
})

test('a scoreboard jump, missing footage or an unfinished point is never counted as a win', () => {
  const { tape, g, play, capture } = record()
  play(1, 1, 3)
  g.score = [7, 5]
  g.ready()
  capture()
  play(1, 1, 4)
  g.ready()
  g.start()
  capture()
  g.phase = 'play'
  g.rally = 12
  capture()
  tape.full = true
  tape.finish()
  const r = pointIndex(tape)
  assert.equal(r.complete, false)
  assert.deepEqual(
    r.points.map((p) => p.number),
    [1, 13],
  )
  assert.equal(r.streak, 1)
  assert.equal(r.longest, 1)
  assert.equal(chapterAt(r, -4), -1)
  assert.equal(chapterAt(r, tape.duration), -1)
})

test('skipped break frames preserve the last real rally while unplayed scores and empty files stay empty', () => {
  const { tape, g, play, capture } = record()
  g.score = [1, 0]
  capture()
  play(1, 1, 3)
  g.server = -1
  g.ready()
  g.start()
  capture()
  g.phase = 'play'
  g.rally = 4
  capture()
  g.point(-1, 'test')
  g.ready()
  capture()
  tape.finish()
  const r = pointIndex(tape)
  assert.deepEqual(
    r.points.map((p) => p.hits),
    [3, 4],
  )
  assert.equal(r.points.at(-1).server, -1)
  assert.equal(r.complete, false)
  const empty = pointIndex(new MatchTape())
  assert.equal(empty.points.length, 0)
  assert.equal(empty.longest, -1)
  assert.equal(empty.fastest, -1)
  assert.equal(chapterAt(empty, 0), -1)
})

test('a last contact carried only by the score frame still belongs to that point', () => {
  const { tape, g, capture } = record()
  g.start()
  capture()
  g.rally = 1
  g.phase = 'play'
  capture()
  g.rally = 2
  g.point(-1, 'test')
  capture()
  tape.finish()
  assert.equal(pointIndex(tape).points[0].hits, 2)
})

test('racket totals, serve points and speed highlights exclude replays and keep the real server', async () => {
  const { tape, g, play } = record()
  play(1, 0, 16, 50)
  play(1, 1, 3, 8)
  play(-1, -1, 4, 10)
  play(-1, 1, 0)
  play(-1, -1, 1, 17)
  tape.finish(g)
  const r = pointIndex(tape)
  assert.deepEqual(
    r.rackets.map((p) => p.hits),
    [4, 4],
  )
  assert.deepEqual(
    r.rackets.map((p) => p.serves),
    [
      { won: 1, total: 1 },
      { won: 2, total: 3 },
    ],
  )
  assert.deepEqual(
    r.rackets.map((p) => p.kmh),
    [36, 61],
  )
  assert.deepEqual(
    r.rackets.map((p) => p.fastest),
    [1, 3],
  )
  assert.deepEqual(
    r.rackets.map((p) => p.id),
    tape.players.map((p) => p.id),
  )
  assert.deepEqual(pointIndex(await MatchTape.open(tape.file())), r)
})

test('missing flight samples can count a stroke without inventing its speed', () => {
  const { tape, g, capture } = record()
  g.start()
  capture()
  g.rally = 1
  g.phase = 'play'
  Object.assign(g.ball, { vx: 0, vy: 0, vz: -9 })
  capture()
  g.rally = 2
  g.point(1, 'test')
  capture()
  tape.finish()
  const { rackets } = pointIndex(tape)
  assert.deepEqual(
    rackets.map((p) => p.hits),
    [1, 1],
  )
  assert.deepEqual(
    rackets.map((p) => p.fastest),
    [0, -1],
  )
  assert.deepEqual(
    rackets.map((p) => p.kmh),
    [32, 0],
  )
})

test('a 3-0 exchange is a real scoring rally and keeps the original team and the exchanged result', async () => {
  const { tape, g, play } = record([0, 0], 3)
  for (let i = 0; i < 3; i++) play(g.server, 1, i + 1, i === 2 ? 17 : 9)
  assert.deepEqual(g.score, [0, 3])
  for (let i = 0; i < 8; i++) play(g.server, -1, 2)
  tape.finish(g)
  const report = pointIndex(tape)
  assert.equal(report.complete, true)
  assert.equal(report.points.length, 11)
  assert.equal(report.streak, 3)
  assert.equal(report.fastest, 2)
  assert.equal(report.points[2].swapped, true)
  assert.deepEqual(report.points[2].score, [0, 3])
  assert.equal(report.points[2].won, true)
  assert.deepEqual(report.receive, { won: 1, total: 5 })
  assert.deepEqual(pointIndex(await MatchTape.open(tape.file())), report)
})

test('a tied score before an exchange must not silently award the rally to the losing side', async () => {
  const { tape, g, play } = record([9, 9], 3)
  play(-1, 1, 7)
  assert.deepEqual(g.score, [9, 10])
  play(1, 1, 3)
  tape.finish(g)
  const r = pointIndex(await MatchTape.open(tape.file()))
  assert.deepEqual(
    r.points.map((p) => p.won),
    [true, true],
  )
  assert.deepEqual(
    r.points.map((p) => p.swapped),
    [true, false],
  )
  assert.deepEqual(
    r.points.map((p) => p.score),
    [
      [9, 10],
      [10, 10],
    ],
  )
  assert.equal(r.streak, 2)
})
