import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advance, blank, dt, H, L, NET, R, W } from '../src/physics.js'
import { Game } from '../src/game.js'
import { Match } from '../server/match.js'
import { MatchTape } from '../src/replay.js'
import { pointIndex } from '../src/recap.js'
import { landingIndex, placementSummary, distanceLabel } from '../src/landing-map.js'

const flight = (x, z) => ({ ...blank(x, H + R + 0.001, z), vy: -4, vz: z > 0 ? 12 : -12 })
const plant = (game, b, rally = 2, remaining = 1, receiver = 1) => {
  Object.assign(game, { phase: 'play', remaining, receiver, rally, ball: b, elapsed: 0.1 })
  game.tick(dt)
}
test('out points record the exact crossing, no synthetic bounce or stale apron contact', () => {
  const events = []
  const g = new Game((...args) => events.push(args))
  const ball = flight(0.11, L + 0.089)
  const check = {}
  assert.equal(advance({ ...ball }, dt, check), 'long')
  assert.ok(check.z > L + 0.089 && check.z < L + 0.1)
  g.ready()
  plant(g, ball)
  const contact = events.find((e) => e[0] === 'point')[2]
  assert.equal(contact.surface, 'out')
  assert.equal(contact.z, check.z)
  assert.equal(contact.landingShot, 2)
  assert.ok(!events.some((e) => e[0] === 'bounce'))
  events.length = 0
  g.ready()
  plant(g, { ...blank(0, H - 0.1, -L - 0.002), vy: 1, vz: 5 })
  assert.equal(events.find((e) => e[0] === 'point')[2], undefined)
})

test('record only an actual target landing or blocked shot, ignoring let, second bounce and wrong side', () => {
  for (const [kind, ball, remaining, letServe, marked] of [
    ['table', flight(0.04, 0.73), 1, false, true],
    ['edge', flight(W + 0.002, 0.73), 1, false, true],
    ['net', { ...blank(0.04, NET - 0.06, -0.002), vz: 12 }, 1, false, true],
    ['table', flight(0.05, -0.46), 2, false, false],
    ['table', flight(0.04, -0.6), 1, false, false],
    ['table', flight(0.05, 0.43), 1, true, false],
    ['table', flight(0.04, 0.88), 0, false, false],
  ]) {
    const events = []
    const g = new Game((...args) => events.push(args))
    g.ready()
    g.letServe = letServe
    plant(g, ball, 1, remaining)
    const contact = events.find((e) => e[0] === 'bounce')[2]
    assert.equal(contact.surface, kind)
    assert.equal(contact.landingShot, marked ? 1 : undefined)
  }
})

test('all doubles views retain real left-right placement, including diagonal faults', () => {
  for (const x of [0.37, -0.37])
    for (const first of [0, 1, 2, 3]) {
      const match = new Match(['ma', 'fan', 'dazuo', 'gibbon'], first)
      match.active = match.next(first)
      const receiver = match.active
      const g = match.current
      plant(g, flight(x, 0.54), 1)
      match.settle()
      for (let i = 0; i < 4; i++) {
        const contact = match.state(i).events.find((e) => e[0] === 'bounce')[2]
        assert.equal(contact.landingShot, x > 0 ? 1 : undefined)
        const same = (receiver + i) % 2 === 0
        assert.equal(contact.x, same ? x : -x)
        assert.equal(contact.z > 0, same)
      }
    }
})

test('landing records stay attached to their scoring rally across a file round trip, with no carry-over from a replay', async () => {
  const tape = new MatchTape()
  const g = new Game((name, value, contact) => tape.place(contact))
  const capture = () => tape.capture(g, 0.08)
  g.score = [10, 8]
  g.server = 1
  g.ready()
  capture()
  g.start()
  capture()
  g.phase = 'play'
  g.rally = 1
  tape.place({ x: 0, z: -1, surface: 'table', landingShot: 1 })
  capture()
  g.phase = 'point'
  capture() // no score change
  g.ready()
  capture()
  g.start()
  capture()
  g.phase = 'play'
  g.rally = 1
  g.receiver = -1
  tape.place({ x: -0.4, z: -0.33, surface: 'table', landingShot: 1 })
  capture()
  g.rally = 2
  g.receiver = 1
  capture()
  plant(g, flight(0.1, L + 0.121))
  capture()
  tape.finish(g)
  assert.equal(tape.placements.length, 3)
  const items = landingIndex(tape, pointIndex(tape))
  assert.equal(items.length, 2)
  assert.deepEqual(
    items.map((r) => [r.point, r.shot, r.seat, r.kind]),
    [
      [0, 1, 0, 'table'],
      [0, 2, 1, 'out'],
    ],
  )
  assert.equal(items[0].zone, 0)
  assert.equal(items[1].x, -0.1)
  assert.match(distanceLabel(items[1]), /越过端线 12\.4 cm/)
  const saved = tape.file()
  const restored = await MatchTape.open(saved)
  assert.deepEqual(landingIndex(restored, pointIndex(restored)), items)
  // Keep v1 and validate the optional extension before accepting a file.
  const data = new Uint8Array(await saved.arrayBuffer())
  const end = data.indexOf(10, 7)
  const body = data.subarray((end + 4) & ~3)
  const header = JSON.parse(new TextDecoder().decode(data.subarray(7, end)))
  const withMarks = (placements) => {
    const buf = new TextEncoder().encode('RALLY1\n' + JSON.stringify({ ...header, placements }) + '\n')
    return new Blob([buf, new Uint8Array((4 - (buf.length % 4)) % 4), body])
  }
  assert.ok(Array.isArray(header.placements))
  assert.deepEqual((await MatchTape.open(withMarks(undefined))).placements, [])
  for (const data of [
    false,
    {},
    [{}],
    [[0, 0, 1e15, 2, 'net']],
    [[9e9, 1, 3, 8, 1]],
    header.placements.slice().reverse(),
  ])
    await assert.rejects(MatchTape.open(withMarks(data)))
})

test('doubles shooters always see their own view, even from a partner recording or a reversed team', () => {
  const tape = {
    players: [{}, {}, {}, {}],
    placements: [
      [1, 0.4, -0.56, 1, 'table'],
      [2, 0.4, 1.36, 2, 'edge'],
      [3, 0.2, 0, 3, 'net'],
      [4, -0.5, 1.42, 4, 'out'],
    ],
  }
  const report = { points: [{ from: 0.2, scored: 4, first: 2, hits: 4, number: 7 }] }
  const entries = landingIndex(tape, report)
  assert.deepEqual(
    entries.map((e) => e.seat),
    [2, 3, 0, 1],
  )
  assert.deepEqual(
    entries.map((e) => e.x),
    [0.4, -0.4, 0.2, 0.5],
  )
  assert.deepEqual(
    entries.map((e) => e.point),
    [0, 0, 0, 0],
  )
  const all = placementSummary(entries, 'home', 'all')
  assert.equal(all.items.length, 2)
  assert.equal(all.on, 1)
  assert.equal(all.net, 1)
  assert.equal(placementSummary(entries, 'home', 'serve').items.length, 1)
  assert.equal(placementSummary(entries, 'away', 'rally').edge, 1)
  assert.equal(placementSummary(entries, 'away', 'rally').out, 1)
  assert.equal(placementSummary(entries, '2', 'rally').items.length, 0)
  assert.equal(placementSummary(entries, '1', 'rally').out, 1)
  assert.equal(placementSummary(entries, '3', 'all').zones[6], 1)
  assert.match(distanceLabel(entries[1]), /端线.*1\.0 cm/)
})
