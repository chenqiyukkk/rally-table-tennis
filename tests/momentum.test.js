import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'
import { freshCondition, form, landedReturn, settlePoint, spendStroke } from '../src/condition.js'
import { athletes } from '../src/characters.js'
import { blank, drive, dt } from '../src/physics.js'

function pair(a, b) {
  return [a, b].map((morale) => ({ ...freshCondition(athletes.fan), morale }))
}

test('the pre-award morale deficit scales a key point, independently of the score deficit', () => {
  for (const gap of [0, 10, 25, 50, 75, 100]) {
    const sides = pair(0, gap)
    settlePoint(sides, 0, 3, false, [9, 8])
    const bonus = Math.round(gap * 0.32)
    assert.equal(sides[0].lastPoint.catchUp, bonus)
    assert.equal(sides[0].moraleDelta, 7 + bonus)
    assert.equal(sides[1].morale, Math.max(0, gap - 4))
    const reversed = pair(gap, 0)
    settlePoint(reversed, 1, 3, false, [8, 9])
    assert.deepEqual(reversed.reverse(), sides)
  }
  const capped = pair(91, 100)
  settlePoint(capped, 0, 3, false, [9, 8])
  assert.equal(capped[0].morale, 100)
  assert.equal(capped[0].lastPoint.catchUp, 2)
  const leading = pair(80, 20)
  settlePoint(leading, 0, 3, false, [8, 10])
  assert.equal(leading[0].lastPoint.catchUp, 0)
  assert.ok(leading[1].moraleDelta > -4 && leading[1].moraleDelta < 0)
  assert.ok(form({ ...leading[0], morale: 0 }).response > 0.8)
})

test('ordinary points, rallies, streak breaks, key points and saved game points use the strongest context once', () => {
  for (const [score, shots, streak, bonus, gain] of [
    [[3, 4], 3, 2, 4, 8],
    [[3, 4], 6, 2, 8, 21],
    [[3, 4], 6, 3, 11, 27],
    [[8, 8], 3, 3, 16, 23],
    [[10, 8], 3, 3, 16, 23],
    [[9, 10], 3, 3, 20, 28],
    [[10, 10], 3, 3, 20, 28],
    [[12, 11], 3, 0, 16, 23],
    [[12, 12], 3, 0, 20, 28],
  ]) {
    const sides = pair(25, 75)
    sides[1].streak = streak
    settlePoint(sides, 0, shots, false, score)
    assert.equal(sides[0].lastPoint.catchUp, bonus)
    assert.equal(sides[0].moraleDelta, gain)
    assert.deepEqual(
      sides.map((c) => c.streak),
      [1, 0],
    )
  }
})

test('a replay preserves a scoring run, breaking it pays once, and a new game clears it', () => {
  const g = new Game()
  for (let n = 0; n < 3; n++) {
    g.point(-1, '二跳未接')
    g.ready()
  }
  g.phase = 'play'
  g.server = -1
  g.rally = 1
  g.launch = { kind: 2, hidden: true }
  assert.ok(g.challenge())
  assert.equal(g.conditions[1].streak, 3)
  g.ready()
  g.point(1, '得分')
  assert.match(g.conditions[0].lastPoint.reason, /连得3分/)
  g.ready()
  g.point(1, '得分')
  assert.equal(g.conditions[0].lastPoint.reason, '')
  g.reset()
  assert.deepEqual(
    g.conditions.map((c) => c.streak),
    [0, 0],
  )
})

test('saved smashes change morale in play, stop on variation, and have a per-point limit', () => {
  const sides = pair(50, 50)
  const [a, b] = sides
  const defend = (shot = '扣杀') => {
    landedReturn(a, b, shot)
    landedReturn(b, a, '放高球')
    return sides.map((c) => c.morale)
  }
  assert.deepEqual(defend(), [50, 50])
  assert.deepEqual(defend(), [47, 52])
  assert.deepEqual(defend('摆短'), [47, 52])
  assert.deepEqual(defend(), [47, 52])
  assert.deepEqual(defend(), [43, 55])
  assert.deepEqual(defend(), [38, 59])
  assert.deepEqual(defend(), [38, 59])
  settlePoint(sides, 1, 15, false, [0, 1])
  assert.deepEqual(
    sides.map((c) => c.lastPoint.rallyMorale),
    [-12, 9],
  )
  assert.ok(sides.every((c) => !c.smashes && !c.stalled && !c.rallyMorale))
  const [low, high] = pair(1, 99)
  for (let n = 0; n < 4; n++) {
    landedReturn(low, high, '扣杀')
    landedReturn(high, low, '反手挡球')
  }
  assert.deepEqual([low.morale, high.morale, low.rallyMorale, high.rallyMorale], [0, 100, -1, 1])
})

test('a failed save never penalises a smash winner, including on the last shot', () => {
  for (const x of [0, 1.3]) {
    const g = new Game()
    g.phase = 'play'
    g.rally = 5
    g.conditions[0].smashes = 2
    g.ball = x ? { ...blank(x, 0.782, 1), vy: -2, vz: 3 } : { ...blank(0, 0.88, -0.01), vz: 4 }
    g.strike(g.ai, -1, 1, '放高球')
    g.tick(dt)
    assert.deepEqual(g.score, [1, 0])
    assert.deepEqual(
      g.conditions.map((c) => c.lastPoint.rallyMorale),
      [0, 0],
    )
  }
})

test('actual table bounces follow the correct player across PvP handoffs', () => {
  const m = new Match(['fan', 'fan'])
  m.score = [8, 10]
  m.ready()
  m.current.phase = 'play'
  m.current.rally = 1
  const attacker = m.active
  assert.equal(attacker, 1)
  const [a, b] = m.state(attacker).conditions
  a.morale = 80
  b.morale = 20
  for (const label of ['扣杀', '放高球', '扣杀', '放高球']) {
    const g = m.current
    const smash = label === '扣杀'
    g.ball = drive(blank(0, smash ? 1.55 : 1.05, 1.6), 0, -1.1, smash ? 0.3 : 1.19)
    g.strike(g.human, 1, 1, label)
    m.settle()
    assert.equal(a.stalled, 0)
    for (let n = 0; n < 400 && m.current.remaining; n++) m.update(1 / 120)
    assert.equal(m.current.remaining, 0)
    assert.equal(m.current.phase, 'play')
  }
  assert.equal(a.stalled, 1)
  assert.deepEqual([a.rallyMorale, b.rallyMorale], [-3, 2])
  m.current.point(-1, '二跳未接')
  m.settle()
  assert.deepEqual(m.score, [9, 10])
  assert.equal(b.lastPoint.reason, '挽救局点')
  assert.equal(b.lastPoint.catchUp, 22)
  assert.deepEqual(m.state(1 - attacker).conditions, [b, a])
})

test('ranked play shares game-point recovery and full-power rallies still drain stamina', () => {
  const r = new RankedGame(2, 'name', null)
  r.g.score = [8, 10]
  r.g.conditions = pair(20, 80)
  r.g.rally = 3
  r.g.point(1, '二跳未接')
  assert.deepEqual(
    r.state().conditions.map((c) => c.morale),
    [52, 76],
  )
  const c = r.g.conditions[0]
  for (let i = 0; i < 4; i++) spendStroke(c, '前冲弧圈', 1, 1)
  assert.ok(c.stamina > 34 && c.stamina < 35)
  const remaining = c.stamina
  r.g.ready()
  r.g.point(1, '二跳未接')
  assert.equal(r.g.phase, 'point')
  assert.ok(c.stamina > remaining + 7 && c.stamina < remaining + 8)
})
