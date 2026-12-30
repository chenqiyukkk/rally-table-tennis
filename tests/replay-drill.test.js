import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { Game } from '../src/game.js'
import { Camp } from '../src/camp.js'
import { MatchTape } from '../src/replay.js'
import { replayDrill, lostReturns } from '../src/replay-drill.js'
import { pointIndex } from '../src/recap.js'
import { blank, drive, predict, dt } from '../src/physics.js'

const feed = (x = 0.35) => drive(blank(-0.08, 1.03, -1.61), x, 1.0, 0.46, 45, 10)
const record = (shots) => {
  const tape = new MatchTape()
  const g = new Game()
  const add = () => tape.capture(g, 0.05)
  add()
  g.phase = 'toss'
  add()
  g.phase = 'play'
  for (const [index, b] of shots.entries()) {
    g.rally = 1 + index
    g.receiver = index % 2 ? 1 : -1
    g.ball = { ...b }
    g.last = index === 0 ? '发球' : '前冲弧圈'
    g.human.x = 0.13
    g.human.z = 1.94
    add()
    g.ball.z += 0.08 * g.receiver
    add()
  }
  g.point(-1, '二跳未接')
  add()
  tape.finish(g)
  return tape
}

test('only the latest playable incoming ball within the selected point can be drilled', async () => {
  const tape = record([feed(), feed(-0.36), feed(), feed(0.36)])
  const before = new Uint8Array(await tape.file().arrayBuffer())
  for (const source of [tape, await MatchTape.open(tape.file())]) {
    const [point] = pointIndex(source).points
    const drill = replayDrill(source, point)
    assert.equal(drill.number, 1)
    assert.equal(drill.rally, 4)
    assert.equal(drill.remaining, 1)
    assert.equal(drill.last, '前冲弧圈')
    assert.ok(drill.ball.vx > 0)
    assert.ok(Math.abs(drill.stance.x - 0.13) < 1e-6)
    assert.ok(Math.abs(drill.landing.x - 0.36) < 0.002)
    assert.equal(replayDrill(source, { ...point, from: point.scored }), null)
    assert.equal(replayDrill(source, null), null)
    const camp = new Camp({ mode: 'replay', drill, count: 5, interval: 0 })
    assert.ok(camp.training && camp.machine && camp.drill)
    for (let i = 0; i < 5; i++) {
      camp.beginToss()
      assert.ok(Math.abs(camp.human.x - 0.13) < 1e-6)
      assert.deepEqual(camp.ball, drill.ball)
      assert.notEqual(camp.ball, drill.ball)
      assert.equal(camp.rally, 4)
      assert.deepEqual(camp.landing, drill.landing)
      for (let f = 0; f < 1000 && camp.phase === 'play'; f++) {
        if (camp.receiver === 1 && camp.remaining === 0 && !camp.held) camp.press(1)
        camp.tick(dt)
      }
      assert.equal(camp.phase, 'point')
      assert.equal(camp.attempts, i + 1)
      camp.human.x = -0.61
    }
    assert.equal(camp.valid, 5)
    assert.equal(camp.shots.length, 5)
    for (let i = 0; i < 500; i++) camp.tick(dt)
    assert.equal(camp.phase, 'over')
  }
  assert.deepEqual(new Uint8Array(await tape.file().arrayBuffer()), before)
})

test('outgoing winners, net balls, impossible flight, or a missing near bounce offer no drill', () => {
  const balls = [
    blank(0, 0.89, -1),
    { ...feed(), vz: -3 },
    { ...feed(), top: 50000 },
    { ...feed(), vy: 540 },
    { ...feed(), z: 0.35 },
    drive(blank(0, 1, -1.4), 0.1, 2.35, 0.4, 39, 2),
  ]
  for (const shots of [[feed()], ...balls.map((b) => [feed(), b])]) {
    const tape = record(shots)
    assert.equal(replayDrill(tape, pointIndex(tape).points[0]), null)
  }
})

test('a legal service keeps both bounces, including across a mirrored doubles recording', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const server of [0, 1, 2, 3]) {
    const m = new Match(['ma', 'fan', 'ma', 'dazuo'], server)
    const tapes = Array.from({ length: 4 }, () => new MatchTape())
    const capture = () => tapes.forEach((tape, i) => tape.capture(m.state(i), 0.02))
    capture()
    for (const op of ['charge', 'toss', 'press']) m.input(server, { op, v: 1 })
    for (let i = 0; i < 300 && m.current.phase !== 'point'; i++) {
      m.update(0.02)
      capture()
    }
    assert.equal(m.current.phase, 'point')
    for (const [seat, tape] of tapes.entries()) {
      tape.finish()
      const [point] = pointIndex(tape).points
      const drill = replayDrill(tape, point)
      assert.equal(lostReturns(tape, { points: [point] }).length, Number(seat === (server + 1) % 4))
      if (seat !== (server + 1) % 4) assert.equal(drill, null)
      else {
        assert.ok(drill, 'seat ' + seat + ' missed the receiving drill')
        assert.equal(drill.remaining, 2)
        assert.equal(drill.rally, 1)
        const g = new Camp({ mode: 'replay', drill, count: 1, interval: 0 })
        g.beginToss()
        assert.equal(g.remaining, 2)
        assert.deepEqual(g.landing, predict(g.ball, 1, 2).landing)
        assert.ok(g.landing.z > 0 && g.landing.x >= -0.0015)
        while (g.remaining && g.phase === 'play') g.tick(dt)
        assert.equal(g.phase, 'play')
      }
    }
  }
})

test('only terminal missed or mishit returns from lost points are included, up to the latest five', () => {
  const tape = record([feed(), feed(0.29), feed(), feed(-0.34)])
  const [p] = pointIndex(tape).points
  const set = (points) => lostReturns(tape, { points })
  assert.equal(set([{ ...p, won: true }]).length, 0)
  assert.equal(set([{ ...p, hits: p.hits + 2 }]).length, 0)
  assert.equal(set([{ ...p, hits: p.hits + 1 }]).length, 1)
  const sequence = set(Array.from({ length: 9 }, (_, i) => ({ ...p, number: i + 1 })))
  assert.deepEqual(
    sequence.map((d) => d.number),
    [5, 6, 7, 8, 9],
  )
  assert.ok(sequence.every((d) => d.rally === 4))
  const invalid = record([feed(), feed(), feed(), { ...feed(), z: 2.2 }])
  assert.deepEqual(lostReturns(invalid, pointIndex(invalid)), [])
  assert.deepEqual(lostReturns(null, null), [])
})

test('short sets alternate actual receives and start each attempt at the correct stance', () => {
  const sequence = [-0.43, 0.33].map((x, i) => {
    const t = record([feed(), feed(x)])
    const [d] = lostReturns(t, pointIndex(t))
    d.stance.x = x
    d.number = i + 1
    return d
  })
  const g = new Camp({ mode: 'replay', drill: sequence[0], sequence, count: 5, interval: 0 })
  for (let i = 0; i < 5; i++) {
    if (i) g.arm()
    const expected = sequence[i % 2]
    assert.equal(g.drill.number, expected.number)
    assert.equal(g.human.x, expected.stance.x)
    assert.equal(g.feedZone, expected.zone)
    g.beginToss()
    assert.deepEqual(g.ball, expected.ball)
    for (let f = 0; f < 1200 && g.phase === 'play'; f++) g.tick(dt)
    assert.equal(g.attempts, i + 1)
  }
  assert.ok(g.done)
})
