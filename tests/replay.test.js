import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { dt } from '../src/physics.js'
import { prepareStroke } from '../src/capture.js'
import { normalizeEquipment } from '../src/equipment.js'
import { MatchTape } from '../src/replay.js'

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, a + ' ≈ ' + b)

test('the recording clock skips blocked play and long idle waits, but retains a charge starting at zero', () => {
  const idle = new MatchTape(),
    active = new MatchTape(),
    g = new Game()
  for (const key of ['waiting', 'review', 'timeout', 'training', 'spectating']) {
    g[key] = true
    idle.capture(g, 0.1)
    g[key] = false
  }
  assert.equal(idle.count, 0)
  for (let i = 0; i < 180; i++) idle.capture(g, 1 / 60)
  assert.ok(idle.clock > 1.4 && idle.clock <= 1.5)
  g.beginToss()
  assert.equal(g.charging, 0)
  for (let i = 0; i < 180; i++) {
    g.tick(1 / 60)
    active.capture(g, 1 / 60)
  }
  close(active.clock, 179 / 60)
  assert.ok(active.count >= 71 && active.count <= 73)
  assert.equal(active.sample(active.duration).charge, 1)
})

test('interpolation follows the two pose clocks, footwork and ball, while grip remains discrete', () => {
  const g = new Game(),
    tape = new MatchTape()
  g.start(0.5)
  g.human.grip = -1
  tape.capture(g, 0, 1, 2)
  const first = tape.sample(0)
  g.keyDown('KeyD', 0)
  for (let i = 0; i < 15; i++) g.tick(dt)
  g.human.grip = 1
  tape.capture(g, 1 / 16, 1.25, 2.5, 0.8)
  const middle = tape.sample(1 / 32)
  close(middle.human.x, (first.human.x + g.human.x) / 2)
  close(middle.ball.y, (first.ball.y + g.ball.y) / 2)
  close(middle.human.time, 1.125)
  close(middle.ai.time, 2.25)
  close(middle.toss, 0.4)
  assert.equal(middle.human.grip, -1)
  assert.equal(tape.sample(1 / 16).human.grip, 1)
  assert.deepEqual(tape.sample(-1), first)
})

test('a real service contact and first bounce get their own samples between regular frames', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const g = new Game(),
    tape = new MatchTape()
  g.start(0.3)
  for (let i = 0; i < 360 && !g.canServe; i++) g.tick(dt)
  assert.ok(g.canServe)
  tape.capture(g, 0)
  g.press(1)
  g.motion = { aim: 0, pitch: 0, up: 0.5, across: -0.2, speed: 0.6 }
  g.release(1)
  tape.capture(g, dt)
  assert.equal(tape.count, 2)
  assert.equal(tape.sample(dt / 2).phase, 'toss')
  const shot = tape.sample(tape.duration)
  assert.equal(shot.phase, 'play')
  assert.equal(shot.last, '侧身发球')
  assert.equal(shot.human.swing.hand, 1)
  assert.deepEqual(shot.human.swing.brush, { x: -0.2, y: 0.5 })
  close(shot.plan.top, g.launch.stroke.top)
  for (let i = 0; i < 240 && g.remaining === 2; i++) {
    g.tick(dt)
    tape.capture(g, dt)
  }
  assert.equal(g.remaining, 1)
  assert.ok(g.ball.vy > 0)
  close(tape.sample(tape.duration).ball.vy, g.ball.vy)
  assert.equal(tape.strokes.length, 2, 'the same swing is stored once')
})

test('finish includes the winning score, holds the last picture, and ignores later rematches', () => {
  const g = new Game(),
    tape = new MatchTape()
  assert.equal(new MatchTape().finish(g), false)
  g.score = [10, 8]
  g.start(0.2)
  tape.capture(g, 0)
  g.point(1, '发球得分')
  assert.equal(g.phase, 'over')
  assert.ok(tape.finish(g))
  const end = tape.sample(tape.duration)
  assert.equal(end.phase, 'over')
  assert.deepEqual(end.score, [11, 8])
  close(tape.duration, tape.clock + 1)
  const rows = tape.count
  g.reset()
  tape.capture(g, 0.1)
  tape.finish(g)
  assert.equal(tape.count, rows)
  assert.deepEqual(tape.sample(1e6), end)
})

test('a multi-block .rally round trip preserves actual rallies and permits backwards seeking', async (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const g = new Game(),
    tape = new MatchTape()
  g.athleteId = 'liuge'
  g.rivalId = 'dazuo'
  g.equipment = normalizeEquipment({ blade: 'jpen', forehand: { type: 'short', color: '#1342ba' } })
  for (let frame = 0; frame < 840; frame++) {
    if (g.phase === 'ready') {
      g.start(0.3)
      if (g.server === 1) {
        g.press(1)
        g.release(1)
      }
    }
    if (g.phase === 'play' && g.receiver === 1 && !g.held) g.press(-1)
    for (let i = 0; i < 4; i++) g.tick(dt)
    tape.capture(g, 1 / 60, g.time, g.time, 0, prepareStroke(g))
  }
  assert.ok(tape.finish(g))
  assert.ok(tape.parts.length > 1 && tape.strokes.length > 2)
  const loaded = await MatchTape.open(tape.file())
  // Exported time ends on the last retained frame even if the player leaves
  // partway into the next sample interval.
  assert.ok(Math.abs(loaded.duration - tape.duration) <= 1 / 24)
  assert.equal(loaded.count, tape.count)
  assert.ok(loaded.finished)
  assert.deepEqual(loaded.players, [
    { id: 'liuge', equipment: g.equipment },
    { id: 'dazuo', equipment: g.rivalEquipment },
  ])
  for (const time of [tape.duration, 0.01, 1.3, 11.8, 0.8, 0, 8.5]) {
    assert.deepEqual(loaded.sample(time), tape.sample(time))
  }
})

test('only public pose, model and racket fields enter a replay, including career models', async () => {
  const g = new Game(),
    tape = new MatchTape(),
    privateText = 'private-user-identity'
  g.rivalName = g.rankMessage = g.roomCode = privateText
  g.profile = { name: privateText, token: privateText }
  g.seats = [privateText]
  g.career = { club: privateText, athleteId: 'heart', rivalId: 'liuge' }
  g.human.name = g.ai.name = g.equipment.owner = g.equipment.forehand.secret = privateText
  g.human.swing = {
    label: '正手攻球',
    hand: 1,
    time: 0,
    owner: privateText,
    brush: { x: 1, token: privateText },
  }
  tape.capture(g, 0)
  tape.capture(g, 0.05)
  tape.finish(g)
  const file = tape.file()
  assert.equal((await file.text()).includes(privateText), false)
  const loaded = await MatchTape.open(file)
  assert.deepEqual(
    loaded.players.map((p) => p.id),
    ['heart', 'liuge'],
  )
  assert.deepEqual(loaded.sample(0).human.swing.brush, { x: 1, y: 0 })
})

test('truncation, wrong versions, bad metadata, invalid row references and non-finite data are rejected', async () => {
  const invalid = (file) => assert.rejects(MatchTape.open(file), /\.rally/)
  const g = new Game(),
    tape = new MatchTape()
  tape.capture(g, 0)
  tape.capture(g, 0.05)
  const file = tape.file()
  await invalid(new Blob())
  await invalid(file.slice(0, file.size - 1))
  await invalid(new Blob(['RALLY2\n', file.slice(7)]))
  await invalid(new Blob(['RALLY1\n{broken\n']))
  await invalid(new Blob(['RALLY1\n{}\n']))
  await invalid({
    size: 100e6,
    arrayBuffer() {
      assert.fail('oversized files must not be materialized')
    },
  })
  const row = tape.row(1)
  for (const [field, corrupt] of [
    [0, -0.1],
    [0, 3],
    [1, 99],
    [10, 999],
    [15, -1],
    [20, NaN],
    [21, Infinity],
    [47, 22],
  ]) {
    const old = row[field]
    row[field] = corrupt
    await invalid(tape.file())
    row[field] = old
  }
})
