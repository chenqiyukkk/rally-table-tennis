import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Series } from '../src/series.js'
import { pointReaction, celebrationPose } from '../src/celebration.js'
import { freshCondition, exert, spendStroke, settlePoint } from '../src/condition.js'
import { athletes } from '../src/characters.js'

test('BO1/3/5/7 alternate the first server and reset per-game resources, including at deuce', () => {
  for (const best of [1, 3, 5, 7]) {
    const g = new Game()
    g.athleteId = 'captain'
    g.reset(best)
    for (let index = 0; index < best; index++) {
      const first = index % 2 ? -1 : 1
      assert.equal(g.server, first)
      assert.deepEqual(g.score, [0, 0])
      assert.equal(g.conditions[0].stamina, 80)
      assert.equal(g.conditions[0].timeoutUsed, false)
      assert.equal(g.skillCooldown, 0)
      assert.deepEqual(g.credits, [2, index ? 1 : 2])
      g.score = [10, 10]
      g.conditions[0].timeoutUsed = true
      g.conditions[1].timeoutUsed = true
      g.point(first, 'deuce')
      assert.equal(g.phase, 'point')
      assert.equal(g.server, -first)
      g.ready()
      g.point(-first, 'equal')
      assert.equal(g.server, first)
      assert.equal(g.series.scores.length, index)
      g.ready()
      g.point(first, 'advantage')
      g.ready()
      g.conditions[0].stamina = 13
      g.credits[1] = 1
      g.skillCooldown = 2
      g.point(first, 'won')
      assert.equal(g.phase, 'over')
      assert.deepEqual(g.series.scores.at(-1), first === 1 ? [13, 11] : [11, 13])
      assert.equal(g.series.finished, index === best - 1)
      assert.equal(pointReaction(g).kind, index === best - 1 ? 'match' : 'game')
      assert.equal(g.nextGame(), index < best - 1)
    }
    assert.deepEqual(g.series.wins, [(best + 1) / 2, (best - 1) / 2])
    g.reset()
    assert.deepEqual(g.credits, [2, 2])
    assert.equal(g.series.bestOf, best)
    assert.deepEqual(g.series.scores, [])
  }
})

test('straight wins end early, invalid scores and ranked formats stay out of the series', () => {
  for (const n of [3, 5, 7]) {
    const series = new Series(n)
    assert.equal(series.record([11, 10]), false)
    for (let i = 0; i < series.target; i++) assert.ok(series.record([4, 11]))
    assert.equal(series.finished, true)
    assert.equal(series.record([14, 12]), false)
    assert.equal(series.scores.length, series.target)
  }
  const g = new Game()
  g.ranked = true
  g.reset(7)
  assert.equal(g.series.bestOf, 1)
})

test('a strike, movement and rest reconcile to the stamina actually shown', () => {
  const pair = [freshCondition(athletes.ma), freshCondition(athletes.fan)]
  const c = pair[0]
  const cost = spendStroke(c, '正手弧圈', 1, 0.95)
  assert.equal(cost, c.spent)
  exert(c, 0.4, 3.1, 0.9)
  exert(c, 0.4, 0, 0.9)
  settlePoint(pair, 0, 8, false, [1, 0])
  assert.ok(c.lastPoint.spent > cost)
  const { spent, recovered, rest } = c.lastPoint
  assert.ok(Math.abs(88 - spent + recovered + rest - c.stamina) < 1e-7)
  assert.equal(c.spent, 0)
  c.stamina = 0.25
  assert.equal(spendStroke(c, '扣杀', 1, 1), 0.25)
  assert.equal(c.stamina, 0)
})

test('celebrations distinguish routine points, long rallies, game points, and exclude lets and training', () => {
  const g = new Game()
  g.point(1, 'normal')
  assert.equal(pointReaction(g).kind, 'point')
  g.rally = 7
  assert.equal(pointReaction(g).kind, 'rally')
  g.score = [9, 10]
  assert.equal(pointReaction(g).kind, 'key')
  const r = pointReaction(g)
  for (let n = 0; n < 100; n++) {
    r.age = (r.duration * n) / 100
    const pose = celebrationPose(r)
    assert.ok(Math.hypot(...pose.fist) < 0.577)
    assert.ok(Math.hypot(...pose.grip) < 0.577)
  }
  r.age = r.duration
  assert.equal(celebrationPose(r), null)
  g.warning = true
  assert.equal(pointReaction(g), null)
  g.warning = false
  g.training = true
  assert.equal(pointReaction(g), null)
})
