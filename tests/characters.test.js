import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Match } from '../server/match.js'
import { Camp } from '../src/camp.js'
import { Tutorial } from '../src/tutorial.js'
import { dt } from '../src/physics.js'
import { captainSkill } from '../src/characters.js'
import { spinName } from '../src/motion.js'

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
  assert.equal(g.launch.penaltyFactor, undefined)
  g.point(-1, 'missed')
  g.ready()
  assert.equal(g.skillCooldown, 0)
  assert.equal(g.skillActive, false)
  g.start()
  assert.equal(g.useSkill(), false)
})

test('captain affects only the initial call, an unappealed fault scores without replay', (t) => {
  t.mock.method(Math, 'random', () => 0.12)
  const normal = captain(), guarded = captain()
  hook(normal)
  guarded.useSkill()
  hook(guarded)
  assert.equal(normal.review.stage, 'call')
  assert.equal(normal.challenged, false)
  assert.equal(guarded.review, null)
  assert.equal(guarded.launch.penaltyFactor, 0.2)
  assert.deepEqual(normal.ball, guarded.ball)
  assert.equal(normal.launch.headGap, guarded.launch.headGap)
  normal.tick(3.1)
  assert.deepEqual(normal.score, [0, 1])
  assert.deepEqual(normal.credits, [2, 2])
  assert.equal(normal.challenged, false)
  assert.equal(guarded.challenge(-1), true)
  guarded.tick(4)
  assert.deepEqual(guarded.score, [0, 1])
  assert.deepEqual(guarded.credits, [2, 2])
})

test('successful server appeal replays the same point, failed appeal costs one review and one point', (t) => {
  t.mock.method(Math, 'random', () => 0.004)
  const g = captain()
  g.useSkill()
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
  assert.equal(g.skillActive, true)
  assert.equal(g.skillCooldown, 0)
  hook(g)
  assert.equal(g.challenge(), true)
  assert.equal(g.challenge(), false)
  g.tick(4)
  assert.match(g.cause, /维持原判/)
  assert.deepEqual(g.score, [0, 1])
  assert.deepEqual(g.credits, [1, 2])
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
  assert.deepEqual(g.credits, [2, 2])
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
  assert.equal(g.launch.penaltyFactor, 0.2)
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

test('only a valid first receive changes spin, on either seat for all serves and hidden hooks', t => {
  let draw
  t.mock.method(Math, 'random', () => {
    const value = draw
    draw = 0.5
    return value
  })
  for (const seat of [0, 1]) for (const kind of [0, 1, 2, 3]) {
    const variants = kind === 2 ? [[false,true],[true,false],[true,true]] : [[false,true]]
    for (const [hidden, armed] of variants) {
      let original
      for (const [index, expected] of captainSkill.spins.entries()) {
        draw = 0.5
        const m = new Match(armed ? ['captain','captain'] : ['ma','ma'], seat)
        if (armed) send(m, seat, 'skill')
        for (let k = 0; k < kind; k++) send(m, seat, 'cycle', 1)
        if (hidden) send(m, seat, 'conceal', true)
        serve(m, seat)
        const a = m.state(seat), b = m.state(1 - seat)
        assert.equal(a.launch.kind, kind)
        assert.equal(!!a.launch.randomSpin, armed)
        assert.equal(m.current.hideServeSpin, true)
        assert.equal(m.games[seat].hideServeSpin, false)
        assert.equal(a.launch.receiveSpin, undefined)
        assert.equal(a.spin, b.spin)
        assert.equal(a.ball.top, b.ball.top)
        assert.equal(a.ball.side, b.ball.side)
        assert.equal(a.ball.vx, -b.ball.vx)
        assert.equal(a.ball.vz, -b.ball.vz)
        original ??= {...a.launch.stroke}
        assert.deepEqual(a.launch.stroke, original)
        Object.assign(m.current.human, { x: b.landing.x + 0.156, z: 1.525 })
        send(m, 1 - seat, 'press', -1)
        m.update(0.05)
        assert.equal(m.current.launch.receiveSpin, undefined)
        draw = (index + 0.5) / captainSkill.spins.length
        for (let i = 0; i < 200 && m.current.rally === 1; i++) m.update(0.01)
        assert.equal(m.current.rally, 2)
        for (const side of [0, 1]) {
          assert.equal(m.state(side).launch.receiveSpin, spinName(...expected))
          assert.deepEqual(m.state(side).launch.stroke, original)
        }
      }
    }
  }
})

test('late spin can force net, long and lateral returns, brushing and counter-aim still work', t => {
  let draw = 0.5
  t.mock.method(Math, 'random', () => {
    const value = draw
    draw = 0.5
    return value
  })
  function receive(name, up, aim = 0) {
    const index = captainSkill.spins.findIndex(([top, side]) => spinName(top, side) === name)
    assert.ok(index >= 0)
    const m = new Match(['captain', 'ma'])
    send(m, 0, 'skill')
    serve(m, 0)
    Object.assign(m.current.human, { x: m.current.landing.x + 0.156, z: 1.525 })
    draw = (index + 0.5) / captainSkill.spins.length
    m.input(1, { op: 'press', v: -1, m: { up, aim } })
    for (let i = 0; i < 200 && m.current.rally === 1; i++) m.update(0.01)
    assert.equal(m.current.rally, 2)
    assert.equal(m.games[1].hideServeSpin, false)
    assert.equal(m.active, 0)
    for (let i = 0; i < 200 && m.current.phase === 'play' && m.current.remaining; i++) m.update(0.01)
    return m.state(1)
  }
  assert.match(receive('下旋', 0).cause, /下网/)
  assert.match(receive('上旋', 0).cause, /出界/)
  for (const view of [receive('下旋', 0.75), receive('上旋', -0.75)]) {
    assert.equal(view.phase, 'play')
    assert.equal(view.remaining, 0)
    assert.deepEqual(view.score, [0, 0])
  }
  assert.ok(receive('左侧旋', 0).landing.x < -0.2)
  assert.ok(receive('右侧旋', 0).landing.x > 0.2)
  assert.ok(Math.abs(receive('左侧旋', 0, 0.5).landing.x) < 0.12)
})

test('a previously penalized hidden hook can now pass the umpire but still lose on review', t => {
  t.mock.method(Math, 'random', () => 0.25)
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
  assert.equal(m.current.launch.randomSpin, true)
  assert.equal(m.current.launch.penaltyFactor, undefined)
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
  assert.equal(m.current.launch.randomSpin, undefined)
  assert.equal(m.current.launch.penaltyFactor, undefined)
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
  assert.equal(m.current.launch.randomSpin, true)
  advanceTo(m, 'point')
  assert.equal(m.state(1).skillCooldown, 2)
  assert.equal(m.state(0).skillCooldown, 0)
  m.score = [10, 0]
  m.current.phase = 'over'
  for (const i of [0, 1]) send(m, i, 'charge')
  for (const i of [0, 1]) {
    assert.deepEqual(m.state(i).credits, [2, 2])
    assert.equal(m.state(i).skillCooldown, 0)
    assert.equal(m.state(i).hideServe, false)
    assert.equal(m.state(i).athleteId, 'captain')
  }
})
