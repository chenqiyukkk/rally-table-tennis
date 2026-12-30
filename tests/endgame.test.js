import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { endgames, createEndgame, completedEndgames, finishEndgame } from '../src/endgame.js'
import { scoreSituation } from '../src/match-cues.js'

const setup = (id, level = 1) =>
  createEndgame(id, {
    level,
    athleteId: 'captain',
    equipment: new Game().equipment,
    assist: false,
    easyServe: true,
  })
const storage = () => {
  const entries = new Map()
  return { getItem: (k) => entries.get(k), setItem: (k, v) => entries.set(k, v) }
}

test('all three pressure starts use the same service rotation and fresh hands as a regular game', () => {
  for (const level of [0, 1, 2, 3])
    for (const [id, score, server, caption] of [
      ['hold', [10, 8], -1, '我方赛点'],
      ['deuce', [10, 10], 1, '平分 · 每球换发'],
      ['save', [8, 10], -1, '对方赛点'],
    ]) {
      const g = setup(id, level)
      assert.equal(g.phase, 'ready')
      assert.deepEqual(g.score, score)
      assert.equal(g.server, server)
      assert.equal(g.level, level)
      assert.equal(g.hell, level === 3)
      assert.equal(g.athleteId, 'captain')
      assert.equal(g.assist, false)
      assert.equal(g.series.bestOf, 1)
      assert.equal(scoreSituation(g), caption)
      assert.ok(!g.training && !g.online && !g.ranked && !g.career && !g.localRank)
      g.held = { hand: 1 }
      g.score[0] += 1
      g.conditions[0].stamina = 2
      g.reset(7)
      assert.equal(g.held, null)
      assert.equal(g.conditions[0].stamina, 80)
      assert.equal(g.series.bestOf, 1)
      assert.deepEqual(g.score, score)
      assert.equal(g.server, server)
    }
})

test('save two match points, reach deuce, trade serves and win by two', () => {
  const g = setup('save')
  for (const [winner, server] of [
    [1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [1, -1],
  ]) {
    assert.notEqual(g.phase, 'over')
    assert.equal(g.server, server)
    g.point(winner, '试打')
    if (g.phase !== 'over') g.ready()
  }
  assert.deepEqual(g.series.scores, [[13, 11]])
  assert.equal(g.hasNextGame, false)
  assert.equal(g.winner, 1)
  assert.deepEqual(endgames.find((s) => s.id === 'save').score, [8, 10])
})

test('only victories unlock a mark at that level, no duplicate or cross-level awards', () => {
  const s = storage()
  assert.deepEqual(completedEndgames(1, s), [])
  const g = setup('hold')
  finishEndgame(g, s)
  assert.deepEqual(completedEndgames(1, s), [])
  g.point(1, '赢球')
  finishEndgame(g, s)
  finishEndgame(g, s)
  assert.deepEqual(completedEndgames(1, s), ['hold'])
  const other = setup('save')
  other.point(-1, '失分')
  finishEndgame(other, s)
  assert.deepEqual(completedEndgames(1, s), ['hold'])
  assert.deepEqual(completedEndgames(0, s), [])
  const free = new Game()
  free.score = [10, 8]
  free.point(1, '赢球')
  finishEndgame(free, s)
  assert.deepEqual(completedEndgames(1, s), ['hold'])
  const broken = {
    getItem: () => 'not-json',
    setItem() {
      throw Error('blocked')
    },
  }
  assert.deepEqual(completedEndgames(2, broken), [])
  assert.doesNotThrow(() => finishEndgame(g, broken))
  assert.deepEqual(completedEndgames(2, { getItem: () => '["bad","hold","hold",2]' }), ['hold'])
})
