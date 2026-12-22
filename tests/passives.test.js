import { test } from 'node:test'
import assert from 'node:assert/strict'
import { athletes, chopSkill, heartSkill } from '../src/characters.js'
import { form, freshCondition, settlePoint, spendStroke, takeTimeout } from '../src/condition.js'
import { prepareStroke } from '../src/capture.js'
import { Game, technique } from '../src/game.js'
import { blank } from '../src/physics.js'
import { Camp } from '../src/camp.js'
import { Tutorial } from '../src/tutorial.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)

test('大心脏 reverses control over the full morale range without reversing points or timeout awards', () => {
  const c = freshCondition(athletes.heart)
  let previous
  for (let morale = 0; morale <= 100; morale++) {
    c.morale = morale
    const now = form(c)
    assert.ok(Object.values(now).every(Number.isFinite))
    if (previous) {
      assert.ok(now.response < previous.response && now.spread > previous.spread)
      assert.equal(now.cost, previous.cost)
      assert.equal(now.speed, previous.speed)
    }
    if (morale === 55) {
      assert.equal(now.response, 1)
      assert.equal(now.spread, 1)
    }
    previous = now
  }
  c.morale = 0
  near(form(c).response, 1.312)
  near(form(c).spread, 0.568)
  const pair = [c, freshCondition(athletes.fan)]
  settlePoint(pair, 0, 6, false, [9, 8])
  assert.ok(c.moraleDelta > 0 && c.lastPoint.catchUp > 0)
  const before = form(c)
  takeTimeout(pair, 0)
  assert.ok(form(c).response < before.response && form(c).spread > before.spread)
  settlePoint(pair, 1, 3, false, [9, 9])
  assert.ok(c.moraleDelta < 0)
})

test('大心脏 extends the actual pre-input window at low morale in ranked games', () => {
  const g = new RankedGame(1, 'test', null, 'heart').g
  assert.equal(g.skill, heartSkill)
  assert.equal(g.useSkill(), false)
  const windows = [0, 55, 100].map((morale) => {
    g.ready()
    g.phase = 'play'
    g.receiver = g.remaining = 1
    g.conditions[0].morale = morale
    g.press(1)
    g.release(1)
    return g.queue.until - g.time
  })
  near(windows[1], 0.34)
  assert.ok(windows[0] > windows[1] && windows[1] > windows[2])
})

test('削球手 expands cuts on both wings while preserving short touches, lobs, loops and smashes', () => {
  for (const hand of [1, -1]) {
    const cut = (power, over = false) => technique(2.1, over, hand, power, false, 0, -0.4, chopSkill)
    assert.equal(cut(0.349), '搓球')
    assert.equal(cut(0.35), '削球')
    assert.equal(cut(1, true), '搓球')
    assert.equal(technique(2.1, false, hand, 0.65, false, 0, -0.4, heartSkill), '搓球')
    const far = (power, up = 0, high = false) => technique(2.8, false, hand, power, high, 0, up, chopSkill)
    assert.equal(far(0.279), '放高球')
    assert.equal(far(0.28), '削球')
    assert.equal(far(0.699), '削球')
    assert.equal(far(0.70), '远台反拉')
    assert.equal(far(0.42, 0.4), '远台反拉')
    assert.equal(far(0.62, 0, true), '扣杀')
  }
})

function feed(g, hand, depth, power, up) {
  g.phase = 'play'
  g.receiver = 1
  g.rally = 2
  g.remaining = g.elapsed = 0
  g.human.x = 0
  g.human.z = depth
  g.ball = { ...blank(hand === 1 ? 0.404 : -0.156, 1.11, depth - 0.4), vz: 4 }
  g.samples = [{ ...g.ball, t: 0.06 }]
  g.queue = { hand, power, until: g.time + 0.2 }
  g.motion.up = up
}

test('削站 puts extra backspin on the actual ball and saves stamina only on chops', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const hand of [-1, 1]) {
    for (const [depth, power, up] of [[2.04, 0.8, -0.85], [2.8, 0.45, 0]]) {
      const play = (profile) => {
        const g = new Game()
        g.athleteId = profile.id
        feed(g, hand, depth, power, up)
        assert.equal(prepareStroke(g).label, '削球')
        g.tryReturn()
        assert.equal(g.last, '削球')
        assert.ok(g.landing && g.samples.length)
        near(g.conditions[0].spent, g.human.swing.cost)
        const rating = hand === 1 ? profile.forehand : profile.backhand
        return {
          spin: g.ball.top / (1 + 0.003 * (rating - 85)),
          bounced: g.samples[0].top,
          cost: g.human.swing.cost / profile.cost,
        }
      }
      const ordinary = play(athletes.ma)
      const enhanced = play(athletes.xiaozhan)
      near(enhanced.spin, ordinary.spin * 1.4)
      near(enhanced.cost, ordinary.cost * 0.3)
      assert.ok(enhanced.bounced < ordinary.bounced && ordinary.bounced < 0)
    }
  }
  for (const label of ['搓球', '劈长', '放高球', '正手攻球']) {
    const cost = (a) => spendStroke(freshCondition(a), label, 0.5, 1) / a.cost
    near(cost(athletes.xiaozhan), cost(athletes.ma))
  }
})

test('machine practice allows specialist cuts with no fatigue, and tutorials keep standard strokes', () => {
  const g = new Camp({ mode: 'machine', zone: 7, spin: 0, speed: 0, count: 1, kind: 0 })
  g.athleteId = 'xiaozhan'
  feed(g, 1, 2.1, 0.4, -0.55)
  assert.equal(prepareStroke(g).label, '削球')
  g.tryReturn()
  assert.equal(g.last, '削球')
  near(g.ball.top, -(31 + 0.4 * 56 + 0.55 * (49 + 0.4 * 36)) * 1.4)
  assert.equal(g.human.swing.cost, 0)
  const tutorial = new Tutorial()
  for (const id of ['heart', 'xiaozhan']) {
    tutorial.athleteId = id
    assert.equal(tutorial.skill, undefined)
  }
})

test('both PvP seats retain their own passives and share the same chop after the court turns', () => {
  for (const seat of [0, 1]) {
    const m = new Match(seat ? ['heart', 'xiaozhan'] : ['xiaozhan', 'heart'])
    m.first = seat
    m.ready()
    const g = m.current
    assert.equal(g.skill, chopSkill)
    assert.equal(g.useSkill(), false)
    feed(g, -1, 2.1, 0.42, -0.6)
    g.tryReturn()
    m.settle()
    assert.equal(m.active, 1 - seat)
    assert.equal(m.current.skill, heartSkill)
    const other = m.state(1 - seat)
    assert.equal(other.rivalId, 'xiaozhan')
    assert.equal(other.ai.swing.label, '削球')
    assert.equal(other.ball.top, g.ball.top)
    assert.equal(other.conditions[0].spent, 0)
    near(other.conditions[1].spent, (2.4 + 1.8 * 0.42) * 0.6 * 0.96 * 0.3)
    m.current.conditions[0].morale = 20
    assert.ok(form(m.state(seat).conditions[1]).response > 1)
    feed(m.current, -1, 2.1, 0.42, -0.6)
    m.current.tryReturn()
    assert.equal(m.current.last, '搓球')
  }
})
