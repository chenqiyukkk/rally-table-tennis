import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/game.js'
import { scoreSituation, receiveCue, pointAdvice } from '../src/match-cues.js'

test('a single correction follows the losing stroke without guessing at hidden spin or blaming the bench', () => {
  const g = receiving()
  const read = (cause, state = {}) =>
    pointAdvice({
      phase: 'point',
      assist: true,
      winner: -1,
      cause,
      rally: 4,
      receiver: -1,
      last: '正手攻球',
      ...state,
    })
  assert.match(read('下旋未托起 · 下网'), /上刷/)
  assert.match(read('上旋未压住 · 出界'), /压/)
  assert.match(read('长球强拧冒高 · S 退台防扣杀'), /退/)
  assert.match(read('未能接到来球', { receiver: 1, last: '大力扣杀' }), /退/)
  assert.match(read('二跳未接', { receiver: 1 }), /上步/)
  assert.match(read('回球出界'), /蓄力/)
  for (const state of [
    g,
    { winner: 1 },
    { assist: false },
    { training: true },
    { spectating: true },
    { warning: true },
  ])
    assert.equal(read('回球出界', state), '')
  assert.equal(read('未知原因'), '')
  assert.equal(read('遮挡发球 · 触拍弹飞 · 下旋未托起 · 下网').includes('上刷'), false)
  for (let seat = 0; seat < 4; seat++) {
    const doubles = { seat, active: 0, server: 2 }
    assert.equal(!!read('回球出界', { doubles }), seat === 3)
    assert.equal(!!read('二跳未接', { doubles, receiver: 1 }), seat === 0)
    assert.equal(!!read('错过击球时机', { doubles, rally: 0 }), seat === 2)
  }
})

test('game point, match point and deuce use the correct team, even in a seven-game series', () => {
  const g = new Game()
  const at = (a, b) => {
    g.score = [a, b]
    return scoreSituation(g)
  }
  assert.equal(at(0, 0), '')
  assert.equal(at(9, 9), '')
  assert.equal(at(10, 9), '我方赛点')
  assert.equal(at(6, 10), '对方赛点')
  assert.equal(at(10, 10), '平分 · 每球换发')
  assert.equal(at(18, 18), '平分 · 每球换发')
  assert.equal(at(18, 19), '对方赛点')
  assert.equal(at(18, 20), '')
  g.reset(7)
  g.series.wins = [2, 3]
  assert.equal(at(10, 2), '我方局点')
  assert.equal(at(20, 19), '我方局点')
  assert.equal(at(19, 20), '对方赛点')
  assert.equal(at(4, 10), '对方赛点')
  g.phase = 'over'
  assert.equal(at(9, 10), '')
  g.phase = 'ready'
  g.training = true
  assert.equal(at(9, 10), '')
})

function receiving() {
  const g = new Game()
  g.phase = 'play'
  g.receiver = 1
  g.rally = 2
  g.assist = true
  g.time = 3
  g.elapsed = 0.2
  g.remaining = 1
  g.human.x = 0
  g.human.z = 2
  g.ball = { x: 0.31, y: 1.05, z: 1.62, vz: 5, vy: 1 }
  g.samples = [{ ...g.ball, t: 0.42 }]
  return g
}
test('the timing bar cannot promise an early volley or a return after the ball has passed', () => {
  const g = receiving()
  const cue = () => receiveCue(g, g.samples[0], 1)
  assert.notEqual(cue().state, 'hit')
  g.remaining = 0
  assert.equal(cue().state, 'hit')
  assert.equal(cue().fill, 1)
  g.ball.z = 2.15
  g.elapsed = 0.54
  assert.equal(cue().state, 'late')
  g.ball.z = 1.5
  g.ball.x = -0.9
  g.samples[0].x = -0.9
  g.elapsed = 0.35
  assert.equal(cue().state, 'move')
  assert.match(cue().label, /左移/)
  g.samples[0].x = 0.9
  assert.match(cue().label, /右移/)
  g.samples[0].z = 0.75
  assert.match(cue().label, /上步/)
})

test('no private serve information, stale countdown, or prompts for a partner or spectator', () => {
  const g = receiving()
  const cue = () => receiveCue(g, g.samples[0], 1)
  assert.ok(cue().fill > 0 && cue().fill < 1)
  for (const [name, value] of Object.entries({
    spectating: true,
    assist: false,
    timeout: {},
    review: {},
    phase: 'point',
    receiver: -1,
  })) {
    const saved = g[name]
    g[name] = value
    assert.equal(cue(), null, name)
    g[name] = saved
  }
  g.server = -1
  g.rally = 1
  g.launch = { kind: 2 }
  assert.equal(cue(), null)
  g.launch.kind = 1
  g.doubles = { seat: 2, active: 0 }
  assert.equal(cue(), null)
  g.doubles.active = 2
  assert.ok(cue())
  assert.equal(receiveCue(g, null, 1), null)
})

test('a slowed incoming stroke leaves more time on the gauge than the same normal flight', () => {
  const g = receiving()
  const normal = receiveCue(g, g.samples[0], 1)
  g.athleteId = 'gojo'
  assert.ok(receiveCue(g, g.samples[0], 1).fill < normal.fill)
})

test('low balls and a crouch that prevents a high return get vertical movement guidance', () => {
  const g = receiving()
  const future = g.samples[0]
  future.y = 0.3
  assert.equal(receiveCue(g, future, 1).label, '下蹲')
  g.human.crouch = 1
  assert.equal(receiveCue(g, future, 1).state, 'ready')
  future.y = 1.78
  assert.equal(receiveCue(g, future, 1).label, '起身')
  g.human.crouch = 0
  g.samples = []
  assert.equal(receiveCue(g, future, 1), null)
})

test('the live green cue agrees with actual held and queued strokes for both hands', () => {
  let triggered = 0
  for (const id of ['ma', 'captain', 'gojo', 'waixie', 'gibbon']) {
    for (const hand of [1, -1])
      for (const release of [true, false]) {
        for (let i = 0; i < 108; ++i) {
          const g = receiving()
          g.athleteId = id
          g.human.crouch = i % 4 === 1 ? 1 : 0
          g.remaining = i % 9 === 2 ? 1 : 0
          const b = g.ball
          Object.assign(b, {
            x: (((i * 7) % 17) / 10 - 0.7) * g.direction,
            y: [0.32, 0.6, 1.05, 1.8, 1.34, 1][i % 6],
            z: 2.06 - ((i * 13) % 21) / 23,
            vy: i % 5 ? 0.6 : -1.2,
            top: 0,
            side: 0,
            vx: 0,
          })
          g.samples[0] = { ...b, t: 0.27, z: i % 7 === 0 ? 1.3 : b.z + 0.12 }
          if (i % 3 === 0) g.chain = { x: g.direction, z: 0, until: g.time + 0.2 }
          g[release ? 'queue' : 'held'] = { hand, start: g.time - 0.08, power: 0.35, until: g.time + 0.2 }
          const green = receiveCue(g, g.samples[0], hand)?.state === 'hit'
          let struck = false
          g.strike = () => {
            struck = true
          }
          g.tryReturn()
          if (struck) triggered++
          assert.equal(green, struck, [id, hand, release, i].join('/'))
        }
      }
  }
  assert.ok(triggered > 100)
})
