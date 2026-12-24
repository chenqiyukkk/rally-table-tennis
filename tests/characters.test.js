import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'
import { normalizeEquipment } from '../src/equipment.js'
import { Camp } from '../src/camp.js'
import { Tutorial } from '../src/tutorial.js'
import { dt } from '../src/physics.js'

function captain() {
  const g = new Game()
  g.athleteId = 'captain'
  return g
}

function hook(g, hidden = true) {
  g.kind = 2
  g.setConcealment(hidden)
  g.start()
  g.press(1)
  g.release(1)
  for (let n = 0; n < 240 && g.phase === 'toss'; n++) g.tick(dt)
  assert.equal(g.rally, 1)
}

test('only the captain may arm a skill, and only before a match serve', () => {
  for (const id of ['ma', 'fan', 'unknown', 'constructor']) {
    const g = new Game()
    g.athleteId = id
    assert.equal(g.useSkill(), false)
  }
  for (const g of [new Tutorial(), new Camp({ mode: 'serve', kind: 2, count: 4, zone: -1 })]) {
    g.athleteId = 'captain'
    g.kind = 2
    g.setConcealment(true)
    assert.equal(g.hideServe, false)
    assert.equal(g.useSkill(), false)
  }
  const g = captain()
  g.server = -1
  assert.equal(g.useSkill(), false)
  g.server = 1
  g.beginToss()
  assert.equal(g.useSkill(), true)
  assert.equal(g.useSkill(), false)
  g.releaseToss()
  assert.equal(g.launch.captainServe, true)
  assert.equal(g.launch.challengeFactor, undefined)
  g.point(-1, 'missed')
  g.ready()
  assert.equal(g.skillCooldown, 2)
  assert.equal(g.skillActive, false)
  g.start()
  assert.equal(g.useSkill(), false)
})

test('藏锋 redirects all four CPU receives on all difficulties, except on the long-pips face', t => {
  t.mock.method(Math, 'random', () => 0.66)
  for (const level of [0, 1, 2, 3]) for (const kind of [0, 1, 2, 3]) for (const long of [false, true]) {
    const g = captain()
    g.level = level
    g.kind = kind
    if (long) g.rivalEquipment = normalizeEquipment({ blade: 'jpen', forehand: { type: 'long' } })
    g.ready()
    assert.equal(g.useSkill(), true)
    g.start()
    g.press(1)
    g.release(1)
    for (let i = 0; i < 240 && g.phase === 'toss'; i++) g.tick(dt)
    assert.equal(g.rally, 1)
    assert.equal(g.launch.captainServe, true)
    assert.ok(!g.launch.hidden && !g.launch.deflected)
    assert.equal(!!g.plan.misread, !long)
    for (let i = 0; i < 600 && g.phase === 'play' && g.rally === 1; i++) g.tick(dt)
    assert.equal(g.rally, 2)
    assert.equal(!!g.launch.deflected, !long)
    assert.equal(!!g.launch.neutralized, long)
    g.point(1, 'out')
    assert.equal(g.skillCooldown, 2)
  }
})

test('ranked solo applies 藏锋 on a normal serve and sends the CPU five reviews', t => {
  t.mock.method(Math, 'random', () => 0.66)
  const rank = new RankedGame(2, 'Player', {}, 'captain')
  assert.deepEqual(rank.state().credits, [2, 5])
  for (const op of ['skill', 'charge', 'toss', 'press', 'release']) rank.input({ op, v: 1 })
  for (let i = 0; i < 100 && rank.g.rally < 2; i++) rank.update(0.02)
  assert.equal(rank.state().launch.deflected, true)
})

test('captain bypasses the official but the CPU can challenge, less often with 藏锋', (t) => {
  t.mock.method(Math, 'random', () => 0.12)
  const normal = captain(), guarded = captain()
  hook(normal)
  guarded.useSkill()
  hook(guarded)
  assert.equal(normal.review.stage, 'replay')
  assert.equal(normal.review.appeal, false)
  assert.equal(normal.launch.hidden, true)
  assert.equal(normal.review.hidden, false)
  assert.equal(guarded.review, null)
  assert.equal(guarded.launch.challengeFactor, 0.2)
  assert.deepEqual(normal.ball, guarded.ball)
  assert.equal(normal.launch.headGap, guarded.launch.headGap)
  normal.tick(4)
  assert.equal(normal.review.stage, 'resume')
  assert.deepEqual(normal.score, [0, 0])
  assert.deepEqual(normal.credits, [2, 4])
  assert.equal(normal.launch.hidden, true)
  for (let i = 0; i < 700 && normal.rally === 1; i++) normal.tick(dt)
  assert.equal(normal.launch.deflected, true)

  const ordinary = new Game()
  hook(ordinary)
  assert.equal(ordinary.review.stage, 'call')
  ordinary.tick(3.1)
  assert.deepEqual(ordinary.score, [0, 1])
  assert.deepEqual(ordinary.credits, [2, 2])
})

test('successful server appeal replays the same point, failed appeal costs one review and one point', (t) => {
  t.mock.method(Math, 'random', () => 0.004)
  const g = new Game()
  hook(g, false)
  assert.equal(g.review.stage, 'call')
  assert.equal(g.challenge(-1), false)
  assert.equal(g.challenge(), true)
  assert.equal(g.review.appeal, true)
  g.tick(4)
  assert.equal(g.warning, true)
  assert.deepEqual(g.score, [0, 0])
  assert.deepEqual(g.credits, [2, 2])
  g.ready()
  hook(g)
  assert.equal(g.challenge(), true)
  assert.equal(g.challenge(), false)
  g.tick(4)
  assert.match(g.cause, /维持原判/)
  assert.deepEqual(g.score, [0, 1])
  assert.deepEqual(g.credits, [1, 2])
})

test('confirmed captain hook costs a point and starts the active skill cooldown', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const g = captain()
  assert.equal(g.useSkill(), true)
  hook(g)
  assert.equal(g.challenge(-1), true)
  g.tick(4)
  assert.deepEqual(g.score, [0, 1])
  assert.deepEqual(g.credits, [2, 5])
  assert.equal(g.skillActive, false)
  for (const remaining of [2, 1]) {
    g.ready()
    assert.equal(g.skillCooldown, remaining)
    assert.equal(g.useSkill(), false)
    g.point(1, 'point')
  }
  g.ready()
  assert.equal(g.skillCooldown, 0)
  assert.equal(g.useSkill(), false) // Still receiving.
  g.point(-1, 'point')
  g.ready()
  assert.equal(g.useSkill(), true)
  g.reset()
  assert.equal(g.athleteId, 'captain')
  assert.equal(g.skillActive, false)
  assert.deepEqual(g.credits, [2, 5])
  assert.equal(g.canUseSkill, true)
})

function send(match, seat, op, v) {
  match.input(seat, { op, v })
}
function advanceTo(match, phase) {
  for (let i = 0; i < 240 && match.current.phase !== phase; i++) match.update(0.05)
  assert.equal(match.current.phase, phase)
}
function serve(match, i) {
  send(match, i, 'charge')
  send(match, i, 'toss')
  send(match, i, 'press', 1)
  send(match, i, 'release', 1)
  advanceTo(match, 'play')
  assert.equal(match.active, 1 - i)
}

test('a let retains the effect and a new game clears an unfinished cooldown', () => {
  const g = captain()
  g.kind = 2
  g.useSkill()
  g.start()
  g.phase = 'play'
  g.receiver = -1
  g.rally = 1
  g.letServe = true
  g.remaining = 1
  Object.assign(g.ball, { x: 0, y: 0.781, z: -0.5, vx: 0, vy: -1, vz: -1 })
  g.tick(dt)
  assert.equal(g.warning, true)
  assert.match(g.cause, /擦网/)
  g.ready()
  g.start()
  assert.equal(g.launch.challengeFactor, 0.2)
  g.point(-1, 'missed')
  assert.equal(g.skillCooldown, 2)
  g.reset()
  assert.equal(g.canUseSkill, true)
})

test('both seats share review and credits across handoffs and service rotation', (t) => {
  t.mock.method(Math, 'random', () => 0.8)
  const m = new Match(['ma', 'fan'])
  for (const server of [0, 1]) {
    const receiver = 1 - server
    const play = (...args) => send(m, server, ...args)
    const challenge = () => send(m, receiver, 'challenge')
    assert.equal(m.active, server)
    play('cycle', 1)
    play('cycle', 1)
    play('conceal', true)
    play('charge')
    play('toss')
    play('challenge')
    assert.equal(m.current.reviewQueued, false)
    challenge()
    play('press', 1)
    play('release', 1)
    advanceTo(m, 'play')
    assert.equal(m.active, receiver)
    assert.equal(m.state(server).review.stage, 'replay')
    assert.deepEqual(m.state(server).review, m.state(receiver).review)
    challenge()
    const ball = {...m.current.ball}
    m.update(0.08)
    assert.deepEqual(m.current.ball, ball)
    advanceTo(m, 'point')
    assert.equal(m.state(server).winner, -1)
    assert.equal(m.state(receiver).winner, 1)
    assert.equal(m.state(receiver).credits[0], 2)
    advanceTo(m, 'ready')
    play('conceal', false)
    serve(m, server)
    challenge()
    challenge()
    advanceTo(m, 'point')
    assert.equal(m.state(receiver).credits[0], 1)
    assert.equal(m.state(server).credits[1], 1)
    advanceTo(m, 'ready')
  }
  assert.equal(m.score[0] + m.score[1], 4)
  assert.deepEqual(m.state(0).credits, [1, 1])
})

test('only the penalized server can appeal from the inactive seat, including at match point', (t) => {
  t.mock.method(Math, 'random', () => 0.1)
  const m = new Match(['dazuo','ma'], 1)
  m.score = [0, 10]
  m.ready()
  send(m, 0, 'cycle', 1)
  send(m, 0, 'cycle', 1)
  send(m, 0, 'conceal', true)
  serve(m, 0)
  assert.equal(m.current.review.stage, 'call')
  send(m, 1, 'challenge')
  assert.equal(m.current.review.stage, 'call')
  send(m, 0, 'challenge')
  assert.equal(m.current.review.appeal, true)
  send(m, 0, 'skill')
  assert.equal(m.games[0].shouting, true)
  assert.equal(m.current.review.appeal, true)
  advanceTo(m, 'over')
  assert.deepEqual(m.score, [0, 11])
  assert.deepEqual(m.state(0).credits, [1, 2])
  assert.deepEqual(m.state(1).credits, [2, 1])
})

function receiveServe(m, seat, hand = -1, motion = {}) {
  const receiver = 1 - seat
  Object.assign(m.current.human, { x: m.current.landing.x + m.current.direction * (hand < 0 ? 0.156 : -0.404), z: 1.525 })
  m.input(receiver, { op: 'press', v: hand, m: motion })
  m.update(0.05)
  assert.equal(m.current.launch.deflected, undefined)
  for (let i = 0; i < 600 && m.current.rally === 1; i++) m.update(dt)
  assert.equal(m.current.rally, 2)
  assert.equal(m.active, seat)
  assert.equal(m.games[receiver].hideServeSpin, false)
  return m.state(receiver)
}

test('five failed challenges against captain exhaust only the receiver across service changes', t => {
  t.mock.method(Math, 'random', () => 0.65)
  for (const captainSeat of [0, 1]) {
    const other = 1 - captainSeat
    const m = new Match(captainSeat ? ['ma', 'captain'] : ['captain', 'ma'], captainSeat)
    for (let left = 5; left >= 0; left--) {
      while (m.active === other) {
        serve(m, other)
        advanceTo(m, 'ready')
      }
      assert.deepEqual(m.state(other).credits, [left, 2])
      assert.deepEqual(m.state(captainSeat).credits, [2, left])
      serve(m, captainSeat)
      send(m, other, 'challenge')
      if (left === 0) {
        assert.equal(m.current.review, null)
        assert.equal(m.current.canChallengeServe, false)
      } else {
        assert.equal(m.current.review.stage, 'replay')
        advanceTo(m, 'ready')
      }
    }
    m.current.phase = 'over'
    for (const seat of [0, 1]) send(m, seat, 'charge')
    assert.deepEqual(m.state(other).credits, [5, 2])
    assert.deepEqual(m.state(captainSeat).credits, [2, 5])
  }
})

test('真假难辨 protects only the serving captain, including a close but visible hook', t => {
  t.mock.method(Math, 'random', () => 0)
  for (const concealed of [true, false]) for (const server of [0, 1]) {
    const m = new Match(['captain', 'ma'], server)
    send(m, server, 'cycle', 1)
    send(m, server, 'cycle', 1)
    send(m, server, 'conceal', concealed)
    serve(m, server)
    assert.equal(m.current.launch.hidden, concealed)
    if (server === 1) {
      assert.equal(m.current.review.stage, 'call')
      continue
    }
    assert.equal(m.current.review, null)
    send(m, 1, 'challenge')
    assert.equal(m.current.review.hidden, false)
  }
})

test('a passed hidden hook resumes from the saved eye and deflects after either seat challenges', t => {
  t.mock.method(Math, 'random', () => 0.49999)
  for (const server of [0, 1]) for (const queued of [true, false]) {
    const receiver = 1 - server
    const m = new Match(server ? ['ma', 'captain'] : ['captain', 'ma'], server)
    const x = queued ? -1 : 0.18
    m.games[receiver].human.x = x
    send(m, server, 'cycle', 1)
    send(m, server, 'cycle', 1)
    send(m, server, 'conceal', true)
    send(m, server, 'charge')
    send(m, server, 'toss')
    if (queued) send(m, receiver, 'challenge')
    send(m, server, 'press', 1)
    send(m, server, 'release', 1)
    advanceTo(m, 'play')
    // Moving after contact must not change the verdict.
    m.current.human.x = -0.3
    if (!queued) send(m, receiver, 'challenge')
    const g = m.current
    const frozen = { ...g.ball }
    assert.equal(g.launch.hidden, true)
    assert.ok(queued ? g.launch.coverage === 1 : g.launch.coverage > 0 && g.launch.coverage < 0.12)
    assert.equal(g.launch.eye.x, -x)
    assert.equal(g.launch.captainServe, undefined)
    assert.equal(g.review.hidden, false)
    send(m, receiver, 'challenge')
    assert.deepEqual(m.state(server).review, m.state(receiver).review)
    for (let i = 0; i < 1200 && g.review; i++) m.update(dt)
    assert.equal(g.review, null)
    assert.deepEqual(m.score, [0, 0])
    assert.deepEqual(g.credits, [4, 2])
    assert.deepEqual(m.state(server).credits, [2, 4])
    assert.deepEqual(g.ball, frozen)
    assert.equal(g.launch.deflected, undefined)
    const { launch } = receiveServe(m, server)
    assert.equal(launch.hidden, true)
    assert.equal(launch.deflected, true)
  }
})

test('only a valid first receive redirects a captain serve or hidden hook once, on either seat', t => {
  const random = t.mock.method(Math, 'random', () => 0.5)
  const speed = b => Math.hypot(b.vx, b.vy, b.vz)
  for (const seat of [0, 1]) for (const kind of [0, 1, 2, 3]) {
    function setup(hidden, armed) {
      const m = new Match(['captain', 'captain'], seat)
      if (armed) send(m, seat, 'skill')
      for (let k = 0; k < kind; k++) send(m, seat, 'cycle', 1)
      if (hidden) send(m, seat, 'conceal', true)
      serve(m, seat)
      return m
    }
    const control = setup(false, false)
    const incoming = { ...control.current.ball }
    const start = random.mock.callCount()
    const normal = receiveServe(control, seat)
    const ordinaryDraws = random.mock.callCount() - start
    assert.equal(normal.launch.deflected, undefined)
    const variants = kind === 2 ? [[false, true], [true, false], [true, true]] : [[false, true]]
    for (const [hidden, armed] of variants) {
      const m = setup(hidden, armed)
      assert.equal(m.current.launch.kind, kind)
      assert.equal(!!m.current.launch.captainServe, armed)
      assert.equal(m.current.hideServeSpin, true)
      assert.equal(m.games[seat].hideServeSpin, false)
      assert.deepEqual(m.current.ball, incoming)
      const before = random.mock.callCount()
      const received = receiveServe(m, seat)
      assert.equal(random.mock.callCount() - before, ordinaryDraws + 2, 'one yaw and pitch, even when stacked')
      assert.deepEqual(received.launch.stroke, normal.launch.stroke)
      assert.equal(received.launch.deflected, true)
      assert.equal(received.ball.top, normal.ball.top)
      assert.equal(received.ball.side, normal.ball.side)
      assert.ok(Math.abs(speed(received.ball) - speed(normal.ball)) < 1e-8)
      const server = m.state(seat)
      assert.equal(server.launch.deflected, true)
      assert.equal(server.ball.vx, -received.ball.vx)
      assert.equal(server.ball.vy, received.ball.vy)
      assert.equal(server.ball.vz, -received.ball.vz)
    }
  }
})

test('deflection can skid, pop high or land legally even after a failed challenge', t => {
  let draw = 0.5
  t.mock.method(Math, 'random', () => draw)
  for (const [value, aim, legal] of [[0.01, 1, false], [0.38, -1, true], [0.99, -1, false]]) {
    draw = 0.5
    const m = new Match(['captain', 'ma'], 0, [null, { blade: 'jpen', forehand: { type: 'medium' } }])
    send(m, 0, 'skill')
    serve(m, 0)
    send(m, 1, 'challenge')
    const incoming = { ...m.current.ball }
    for (let i = 0; i < 1200 && m.current.review; i++) m.update(dt)
    assert.equal(m.current.review, null)
    assert.equal(m.current.launch.deflected, undefined)
    assert.equal(m.current.hideServeSpin, true)
    assert.deepEqual(m.current.credits, [4, 2])
    assert.equal(m.current.rally, 1)
    assert.deepEqual(m.current.ball, incoming)
    draw = value
    const { ball, launch } = receiveServe(m, 0, 1, { up: 1, aim })
    assert.equal(launch.deflected, true)
    if (!legal) assert.ok(ball.vx * aim < 0 && ball.vy * aim < 0)
    for (let i = 0; i < 400 && m.current.phase === 'play' && m.current.remaining; i++) m.update(0.01)
    if (legal) {
      assert.equal(m.current.phase, 'play')
      assert.equal(m.current.remaining, 0)
      assert.deepEqual(m.score, [0, 0])
    } else {
      assert.match(m.current.cause, /^藏锋 · 触拍弹飞/)
      assert.deepEqual(m.score, [1, 0])
    }
  }
})

test('captain can still lose a challenged hook without 藏锋', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const g = captain()
  hook(g)
  assert.equal(g.review, null)
  assert.equal(g.challenge(-1), true)
  g.tick(4)
  assert.deepEqual(g.score, [0,1])
})

test('PvP skills follow the server through ball handoff and cannot be retried or borrowed', (t) => {
  t.mock.method(Math, 'random', () => 0.8)
  const m = new Match(['captain', 'captain'])
  assert.equal(m.state(1).rivalId, 'captain')
  send(m, 1, 'skill')
  send(m, 1, 'conceal', true)
  assert.equal(m.state(1).skillActive, false)
  assert.equal(m.state(1).hideServe, false)
  send(m, 0, 'cycle', 1)
  send(m, 0, 'cycle', 1)
  send(m, 0, 'skill')
  serve(m, 0)
  assert.equal(m.current.launch.captainServe, true)
  assert.equal(m.current.launch.challengeFactor, undefined)
  send(m, 1, 'challenge')
  assert.equal(m.current.phase, 'play')
  send(m, 1, 'challenge')
  assert.equal(m.current.review.stage, 'replay')
  advanceTo(m, 'ready')
  assert.equal(m.state(0).skillCooldown, 2)
  assert.equal(m.state(1).skillCooldown, 0)
  send(m, 0, 'conceal', true)
  send(m, 0, 'skill')
  serve(m, 0)
  assert.equal(m.current.launch.captainServe, undefined)
  assert.equal(m.current.launch.challengeFactor, undefined)
  send(m, 1, 'challenge')
  assert.equal(m.current.review.stage, 'replay')
  advanceTo(m, 'ready')
  assert.equal(m.state(0).skillCooldown, 1)
  assert.equal(m.active, 1)
  send(m, 1, 'cycle', 1)
  send(m, 1, 'cycle', 1)
  send(m, 1, 'conceal', true)
  send(m, 1, 'skill')
  serve(m, 1)
  send(m, 0, 'challenge')
  assert.equal(m.current.review.stage, 'replay')
  assert.equal(m.state(1).skillActive, true)
  assert.equal(m.current.launch.captainServe, true)
  advanceTo(m, 'point')
  assert.equal(m.state(1).skillCooldown, 2)
  assert.equal(m.state(0).skillCooldown, 0)
  m.score = [10, 0]
  m.current.phase = 'over'
  for (const i of [0, 1]) send(m, i, 'charge')
  for (const i of [0, 1]) {
    assert.deepEqual(m.state(i).credits, [5, 5])
    assert.equal(m.state(i).skillCooldown, 0)
    assert.equal(m.state(i).hideServe, false)
    assert.equal(m.state(i).athleteId, 'captain')
  }
})
