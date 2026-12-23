import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { diveTiming } from '../src/motion.js'
import { blank, drive, predict } from '../src/physics.js'
import { Playback } from '../src/playback.js'

function rallyState({ time, clock, elapsed, phase, rally, ball, human, ai }) {
  return { time, clock, elapsed, phase, rally, ball: { ...ball }, positions: [human.x, human.z, ai.x, ai.z] }
}

test('a late backhand floats long against a diving drive but an early counter can still land', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const [dive, delay] of [[false, 0.12], [true, 0.12], [true, 0]]) {
    const match = new Match(['ma', 'ma'])
    const g = match.current
    const ball = { ...blank(0, 1.1, 1.68), vz: 5 }
    if (dive) {
      match.input(0, { op: 'down', v: 'KeyA' })
      match.input(0, { op: 'up', v: 'KeyA' })
      match.input(0, { op: 'down', v: 'KeyA' })
      match.update(0.08)
      match.update(0.06)
    }
    Object.assign(g, { phase: 'play', remaining: 0, receiver: 1, rally: 2, elapsed: 0, ball, samples: [ball] })
    Object.assign(g.human, { x: -0.41, vx: -2.5 })
    match.games[1].human.x = 0.156
    match.input(0, { op: 'press', v: 1 })
    g.held.start -= 0.4
    match.input(0, { op: 'release', v: 1 })
    const incoming = match.current
    assert.equal(incoming.last, dive ? '倒地爆冲' : '正手弧圈')
    assert.ok(incoming.landing)
    if (dive) {
      assert.ok(Math.abs(incoming.ball.vz) > 18 && incoming.ball.top > 240)
      assert.ok(incoming.landing.top > 200)
    }
    // Start the reaction timer only after the shared close-up has ended.
    for (let i = 0; i < 120 && incoming.diveCut != null; i++) match.update(0.01)
    assert.equal(incoming.diveCut, null)
    for (let i = 0; i < delay * 100; i++) match.update(0.01)
    match.input(1, { op: 'press', v: -1 })
    for (let i = 0; i < 250 && match.current.phase === 'play'; i++) match.update(0.01)
    assert.equal(match.current.rally, 4)
    assert.deepEqual(match.score, dive && delay ? [1, 0] : [0, 1])
    if (dive && delay) assert.match(match.current.cause, /上旋未压住/)
  }
})

test('both seats watch the same diving forehand before the receiving clock resumes', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const seat of [0, 1]) for (const chant of [false, true]) {
    const receiver = 1 - seat
    const match = new Match(seat ? ['dazuo', 'dazuo'] : ['ma', 'dazuo'], seat)
    const g = match.current
    // Start with a live drive to the forehand half, outside the old pivot zone.
    const x = seat ? -0.21 : 0.21
    const ball = drive(blank(x, 1.15, -1.6), x, 1, 0.38, 65)
    g.human.x = 0
    Object.assign(g, { phase: 'play', receiver: 1, rally: 2, elapsed: 0, remaining: 1, ball })
    g.samples = predict(ball, 1, 1).samples
    match.input(seat, { op: 'press', v: 1 })
    for (let i = 0; i < 40 && g.remaining; i++) match.update(0.025)
    assert.equal(g.remaining, 0)

    const clients = [new Playback(), new Playback()]
    const progress = [0, 0]
    const sockets = [{}, {}]
    const packet = (i) => JSON.parse(encodeSnapshot(sockets[i], match, i))
    clients.forEach((client, i) => client.accept(packet(i), 0))
    const key = seat ? 'KeyD' : 'KeyA'
    match.input(seat, { op: 'down', v: key })
    match.input(seat, { op: 'up', v: key })
    match.input(seat, { op: 'down', v: key })
    match.update(0.08)
    match.update(0.055)
    match.input(seat, { op: 'release', v: 1, m: { up: 0.42, speed: 0.52 } })
    for (let i = 0; i < 30 && match.active === seat; i++) match.update(0.01)
    assert.equal(match.active, receiver)
    assert.equal(match.current.last, '倒地爆冲')
    // Mirrored coordinates may contain -0, which the wire format serializes as 0.
    const frozen = clients.map((_, i) => JSON.parse(JSON.stringify(rallyState(match.state(i)))))
    assert.equal(frozen[seat].ball.vz, -frozen[receiver].ball.vz)
    const times = match.games.map((game) => game.time)
    let previous = -1
    for (let frame = 0; frame < 60; frame++) {
      const cut = match.state(seat).diveCut
      const now = 200 + frame * 50
      for (const [i, client] of clients.entries()) {
        const { patch } = packet(i)
        assert.ok(Object.hasOwn(patch, 'diveCut'))
        assert.equal(patch.diveCut, cut)
        const s = client.accept({ patch }, now)
        const swing = (i === seat ? s.human : s.ai).swing
        assert.equal(swing.label, '倒地爆冲')
        assert.equal(swing.time, times[seat])
        const view = { ...s }
        // Alternate early and late frames so projected progress can get
        // ahead of the next packet while the underlying ball stays frozen.
        client.render(view, now + (frame % 2 ? 5 : 85), 0.03)
        if (cut === null) {
          assert.ok(view.time > times[i])
          assert.notEqual(view.ball.z, frozen[i].ball.z)
        } else {
          assert.deepEqual(rallyState(s), frozen[i])
          assert.deepEqual(rallyState(view), frozen[i])
          assert.equal(s.diveCut, cut)
          assert.ok(view.diveCut > cut && view.diveCut <= diveTiming.cut)
          assert.ok(view.diveCut >= progress[i])
          progress[i] = view.diveCut
        }
      }
      if (cut === null) break
      assert.ok(cut > previous)
      previous = cut
      assert.deepEqual(match.games.map((game) => game.time), times)
      if (!frame) {
        match.input(seat, { op: 'up', v: key })
        assert.ok(!g.keys.has(key))
        match.input(receiver, { op: 'down', v: 'KeyW' })
        match.input(receiver, { op: 'press', v: 1 })
        match.input(receiver, { op: 'jump' })
        // A chant can start during the cut but does not unfreeze the ball.
        if (chant) match.input(receiver, { op: 'skill' })
        assert.ok(!match.current.keys.has('KeyW'))
        assert.equal(match.current.held, null)
        assert.ok(match.current.human.jumpAt == null)
        assert.equal(match.current.shouting, chant)
      }
      match.events.length = 0
      match.update(0.05)
    }
    assert.ok(previous > diveTiming.cut - 0.1)
    assert.equal(match.state(receiver).diveCut, null)
    match.update(0.05)
    assert.ok(match.current.time > times[receiver])
    assert.ok(match.current.ball.z > frozen[receiver].ball.z)
    assert.equal(match.current.rally, 3)
    assert.ok(g.recovering)
    match.input(receiver, { op: 'press', v: -1 })
    if (chant) assert.equal(match.current.held, null)
    else assert.equal(match.current.held.hand, -1)
  }
})
