import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { Game } from '../src/game.js'
import { dt } from '../src/physics.js'
import { athletes, handedness } from '../src/characters.js'
import { hookOffset, recordServeView } from '../src/serve-visibility.js'
import { careerProfile } from '../src/career-growth.js'

test('career hook placement and review use the visible server on either side, not the neutral template', t => {
  t.mock.method(Math, 'random', () => 0.9)
  for (const server of [-1, 1]) {
    const g = new Game()
    const profile = careerProfile([70, 70, 70, 70, 70, 70])
    g.career = {
      athleteId: server === 1 ? 'liuge' : 'ma',
      rivalId: server === -1 ? 'liuge' : 'fan',
      profiles: [profile, profile],
    }
    g.rivalId = 'fan'
    g.reset(3)
    g.server = server
    g.kind = 2
    g.ready()
    g.cpuStyle = 2
    g.start()
    assert.equal(g.skill, undefined)
    assert.ok(g.conditions.every(c => c.id === 'career'))
    assert.deepEqual(g.launch.hook, hookOffset(g.ball, server, 'liuge', false, () => 0.9))

    // At this contact, the ball clears the template but clips the visible hairline.
    Object.assign(server === -1 ? g.human : g.ai, { x: -0.4 * server, z: -2.04 * server })
    Object.assign(g.ball, { x: -0.305 * server, y: 1.135, z: 1.48 * server })
    g.launch.hook = { x: -0.129096, y: 0.020112, z: -0.1472 }
    const template = { hook: g.launch.hook }
    recordServeView({ ...g, launch: template }, server === -1 ? 'fan' : 'ma')
    assert.equal(template.coverage, 0)
    g.launchServe(0.6)
    assert.ok(Math.abs(g.launch.coverage - 0.1624) < 0.0001, String(g.launch.coverage))
    assert.equal(g.challenge(-server), true)
    g.tick(4)
    assert.deepEqual(g.credits, [2, 2])
    assert.deepEqual(g.score, server === -1 ? [1, 0] : [0, 1])
  }
})

test('standard hooks vary continuously, including full, half and edge cover for every model without skills', () => {
  for (const id of Object.keys(athletes)) {
    const ball = { x: -0.305 * handedness(id), y: 1.135, z: 1.58 }
    for (const conceal of [true, false]) {
      const offsets = []
      for (const u of [0, 0.25, 0.5, 0.65, 0.8, 0.99]) {
        const hook = hookOffset(ball, 1, id, conceal, () => u, false)
        offsets.push(hook)
        const launch = { hook }
        recordServeView({ launch, ball, server: 1, ai: { x: 0, z: -2.04 }, time: 0 }, id)
        assert.equal(launch.hidden, conceal)
        if (!conceal) assert.equal(launch.coverage, 0)
        else if (u === 0) assert.equal(launch.coverage, 1)
        else if (u === 0.65) assert.ok(Math.abs(launch.coverage - 0.5) < 0.05)
        else if (u === 0.99) assert.ok(launch.coverage > 0 && launch.coverage < 0.2)
      }
      for (const axis of ['x', 'y', 'z']) {
        assert.equal(new Set(offsets.map(offset => offset[axis])).size, offsets.length)
      }
    }
  }
})

test('captain shares the wind-up, parallax determines actual cover and only hidden hooks roll once', t => {
  const rng = t.mock.method(Math, 'random', () => 0.5)
  let original
  for (const [x, hidden] of [[-1, true], [0, true], [0.18, true], [0.5, false]]) {
    const m = new Match(['captain', 'ma'])
    const send = (op, v) => m.input(0, { op, v })
    send('cycle', 1)
    send('cycle', 1)
    send('conceal', true)
    send('charge')
    send('toss')
    const { hook } = m.current.launch
    original ??= hook
    assert.deepEqual(hook, original)
    const open = hookOffset(m.current.ball, 1, 'captain', false)
    assert.equal(open.approachX, hook.approachX)
    assert.equal(open.y, hook.y)
    assert.equal(open.z, hook.z)
    assert.ok(Math.abs(open.x - hook.x) < 0.025)
    m.games[1].human.x = x
    send('press', 1)
    send('release', 1)
    for (let i = 0; i < 240 && m.current.phase === 'toss'; i++) m.update(dt)
    const g = m.current
    assert.equal(g.launch.hidden, hidden)
    assert.equal(g.review, null)
    const before = rng.mock.callCount()
    m.input(1, { op: 'challenge' })
    m.input(1, { op: 'challenge' })
    assert.equal(rng.mock.callCount(), before + Number(hidden))
    assert.equal(g.review.hidden, hidden) // Exactly 0.5 is on the fault side of the boundary.
    assert.equal(g.launch.hidden, hidden)
    assert.deepEqual(m.state(0).review, m.state(1).review)
  }
})

test('PvP measures the actual receiver at contact, then freezes the view for both seats and review', t => {
  t.mock.method(Math, 'random', () => 0.65)
  for (const first of [0, 1]) for (const id of ['ma', 'dazuo']) for (const x of [0, -1, 1]) {
    const match = new Match([id, id], first)
    const other = 1 - first
    const send = (op, v) => match.input(first, { op, v })
    send('cycle', 1)
    send('cycle', 1)
    send('conceal', true)
    send('charge')
    send('toss')
    const hook = { ...match.current.launch.hook }
    assert.equal(match.current.launch.hidden, undefined)
    send('press', 1)
    send('release', 1)
    const receiver = match.games[other].human
    receiver.x = x * handedness(id)
    if (x) match.input(other, { op: 'down', v: 'ShiftLeft' })
    for (let i = 0; i < 240 && match.current.phase === 'toss'; i++) match.update(dt)
    assert.equal(match.active, other)
    const { launch } = match.current
    assert.ok(Math.abs(launch.eye.x + receiver.x) < 1e-8)
    assert.ok(Math.abs(launch.eye.y - (x ? 1.163 : 1.553)) < 1e-8)
    assert.equal(launch.hidden, x >= 0)
    if (x === 0) assert.ok(launch.coverage > 0.4 && launch.coverage < 0.6)
    const saved = structuredClone(launch)
    receiver.x += 1
    match.input(other, { op: 'challenge' })
    for (const seat of [first, other]) {
      const state = match.state(seat)
      assert.deepEqual(state.launch, saved)
      assert.deepEqual((seat === first ? state.human : state.ai).swing.hook, hook)
      assert.equal(state.review.hidden, saved.hidden)
    }
  }
})

test('CPU serves and human serves use the same projected ball, even with only its edge covered', t => {
  const sequence = []
  t.mock.method(Math, 'random', () => sequence.shift() ?? 0.9)
  for (const server of [1, -1]) {
    const g = new Game()
    g.server = server
    g.kind = 2
    g.ready()
    g.cpuStyle = 2
    g.setConcealment(true)
    if (server === -1) sequence.push(0.5, 0.1) // toss charge, then concealment choice
    g.start()
    if (server === 1) {
      g.press(1)
      g.release(1)
    }
    for (let i = 0; i < 360 && g.phase === 'toss'; i++) g.tick(dt)
    assert.equal(g.rally, 1)
    assert.equal(g.launch.hidden, true)
    assert.ok(g.launch.coverage > 0 && g.launch.coverage < 0.3)
    assert.equal(g.launch.deflected, undefined)
    assert.equal(g.challenge(-server), true)
    assert.equal(g.review.hidden, true)
    g.tick(4)
    assert.deepEqual(g.score, server === 1 ? [0, 1] : [1, 0])
  }
})

test('career captain mirrors CPU serves but never inherits the hook exemption', t => {
  t.mock.method(Math, 'random', () => 0.61)
  const serve = rivalId => {
    const g = new Game()
    const profile = careerProfile([70, 70, 70, 70, 70, 70])
    g.career = { athleteId: 'captain', rivalId, profiles: [profile, profile] }
    g.athleteId = 'dazuo'
    g.rivalId = rivalId === 'captain' ? 'dazuo' : 'fan'
    g.reset(3)
    g.server = -1
    g.ready()
    assert.equal(g.cpuStyle, 2)
    g.start()
    const x = g.ball.x
    g.launchServe(0.6)
    assert.equal(g.launch.captainHook, undefined)
    assert.equal(g.skill, undefined)
    return x
  }
  assert.equal(serve('captain'), -serve('fan'))
})
