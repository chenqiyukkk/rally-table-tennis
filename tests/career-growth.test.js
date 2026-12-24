import assert from 'node:assert/strict'
import test from 'node:test'
import { Game } from '../src/game.js'
import { form, freshCondition, returnForm, settlePoint } from '../src/condition.js'
import {
  advanceSeason,
  currentMatch,
  decodeSeason,
  encodeSeason,
  matchId,
  newSeason,
  other,
  recordGame,
} from '../src/career.js'
import {
  assignRatings,
  autoAssign,
  careerProfile,
  ceiling,
  grow,
  initialBuild,
  maxTotal,
  presets,
  rivalRatings,
  seasonTotals,
  total,
} from '../src/career-growth.js'

const win = [
  [11, 7],
  [11, 8],
]
const loss = [
  [6, 11],
  [11, 7],
  [11, 13],
]
const pick = { athleteId: 'ma', career: { athleteId: 'gibbon' }, equipment: {} }
const cpu = (s) => rivalRatings(s, s.players[other(currentMatch(s), s.me)])
const reload = (s) => decodeSeason(encodeSeason(s))

test('initial presets spend 60 points and reserve the same opponent regardless of build', () => {
  const s = newSeason(null, 132)
  const rival = cpu(s)
  for (const [, values] of presets) {
    assert(assignRatings(s, values))
    assert.equal(total(values), 420)
    assert.deepEqual(cpu(s), rival)
    assert.deepEqual(reload(s), s)
  }
  for (const bad of [
    [85, 75, 75, 65, 60, 60],
    [59, 81, 70, 70, 70, 70],
    [70.5, 69.5, 70, 70, 70, 70],
    [70, 70, 70, 70, 69, 70],
    [84, 84, 84, 84, 84],
  ]) {
    assert.equal(assignRatings(s, bad), false)
  }
  const custom = [84, 76, 80, 60, 60, 60]
  assert(assignRatings(s, custom))
  const token = matchId(s)
  assert(recordGame(s, token, win.slice(0, 1), pick))
  assert.equal(s.checkpoint.athleteId, 'gibbon')
  assert(!assignRatings(s, presets[0][1]))
  assert.deepEqual(reload(s).build.ratings, custom)
  assert(recordGame(s, token, win, pick))
  assert.equal(total(s.build.ratings), 423)
  assert(!recordGame(s, token, win, pick))
  assert(!assignRatings(s, [83, 76, 80, 60, 64, 60]))
  assert(assignRatings(s, [84, 76, 80, 60, 63, 60]))
  assert.deepEqual(reload(s), s)
  advanceSeason(s, loss)
  assert.equal(ceiling(total(s.build.ratings)), 85)
  assert(assignRatings(s, [85, 77, 80, 60, 63, 60]))
  assert.deepEqual(reload(s), s)
})

test('the advanced game clock, movement and six attributes apply to both seats without character modifiers', () => {
  const normal = new Game()
  normal.level = 2
  const makeGame = (values) => {
    const g = new Game()
    g.career = { profiles: [careerProfile(values), careerProfile(values)] }
    g.level = 0
    g.reset(3)
    assert.equal(g.level, 2)
    assert.equal(g.baseRate, normal.baseRate)
    assert.equal(g.pace, normal.pace)
    assert.equal(g.skill, undefined)
    assert.deepEqual(g.conditions[0], g.conditions[1])
    g.keys.add('KeyD')
    g.elapsed = 0.5
    g.plan = { delay: 0, x: g.ai.x + 1, z: g.ai.z }
    g.move(1 / 60, 'play')
    return g
  }
  const weak = makeGame([70, 70, 70, 70, 70, 70])
  const strong = makeGame([83, 83, 83, 83, 84, 84])
  assert(strong.human.vx > weak.human.vx)
  assert(strong.ai.vx > weak.ai.vx)
  for (const seat of [0, 1]) {
    const a = weak.conditions[seat],
      b = strong.conditions[seat]
    assert(b.stamina > a.stamina)
    assert(form(b).response > form(a).response)
    for (const hand of [1, -1]) {
      const low = returnForm(a, hand, 1, '弧圈')
      const high = returnForm(b, hand, 1, '弧圈')
      assert(
        high.strength > low.strength &&
          high.spin > low.spin &&
          high.quality > low.quality &&
          high.spread < low.spread,
      )
    }
  }
  const pair = () => [0, 1].map(() => freshCondition(careerProfile(presets[0][1])))
  const first = pair(),
    second = pair()
  settlePoint(first, 0, 6, false, [1, 0])
  settlePoint(second, 1, 6, false, [0, 1])
  assert.deepEqual(first, second.reverse())
})

test('a full series earns once, qualification counts, a bye pays nothing and the caps persist across seasons', () => {
  let fixtures = 0,
    qualifiers = 0,
    byes = 0
  const tiers = new Set()
  for (let n = 0; n < 36; n++) {
    let s = newSeason(null, n + 1)
    assert(assignRatings(s, presets[n % 4][1]))
    for (let season = 0; season < 7; season++) {
      while (!s.rank) {
        tiers.add(s.tier)
        const before = total(s.build.ratings)
        assert.equal(s.level, 2)
        if (!currentMatch(s)) {
          byes++
          assert(advanceSeason(s))
          assert.equal(total(s.build.ratings), before)
          continue
        }
        fixtures++
        if (!s.week) qualifiers++
        const rival = cpu(s)
        assert(Math.abs(total(rival) - before) <= 12 && total(rival) <= 500)
        for (const side of [s.build.ratings, rival])
          assert(side.every((v) => Number.isInteger(v) && v >= 60 && v <= ceiling(before)))
        assert.deepEqual(cpu(s), rival)
        const won = n % 3 === 0 || (n % 3 === 1 && (s.week + season + n) % 3 !== 0)
        assert(advanceSeason(s, won ? win : loss))
        assert.equal(total(s.build.ratings), Math.min(500, before + (won ? 3 : 2)))
      }
      assert.deepEqual(reload(s), s)
      const last = s.build
      s = newSeason(s, 1000 * n + season + 20)
      assert.deepEqual(s.build, last)
      assert.equal(Math.min(500, seasonTotals(s.history).at(-1)), total(last.ratings))
      assert.deepEqual(reload(s), s)
    }
    assert.equal(total(s.build.ratings), maxTotal)
  }
  assert(fixtures > 1700 && qualifiers > 0 && byes > 0)
  assert.equal(tiers.size, 6)
})

test('partial growth at the cap cannot produce extra points or erase the build', () => {
  const b = initialBuild()
  b.ratings = autoAssign(b.ratings, 499)
  assert.equal(grow(b, true), 1)
  assert.equal(total(b.ratings), 500)
  const capped = [...b.ratings]
  assert.equal(grow(b, false), 0)
  assert.deepEqual(b.ratings, capped)
})

test('old difficulty saves migrate with their fixtures and game checkpoints; forged point budgets are rejected', () => {
  let s = newSeason(null, 44)
  while (!s.rank) advanceSeason(s, currentMatch(s) ? win : null)
  s = newSeason(s, 703)
  advanceSeason(s, loss)
  recordGame(s, matchId(s), win.slice(0, 1), pick)
  const data = JSON.parse(encodeSeason(s))
  delete data.build
  delete data.history[0].qualifiers
  for (const level of [0, 1, 2]) {
    const migrated = decodeSeason(JSON.stringify({ ...data, schema: 1, level }))
    assert.equal(migrated.level, 2)
    assert.equal(total(migrated.build.ratings), 443)
    assert.deepEqual(migrated.matches, s.matches)
    assert.deepEqual(migrated.checkpoint, s.checkpoint)
    assert.deepEqual(reload(migrated), migrated)
  }
  for (const key of ['ratings', 'floor']) {
    const invalid = JSON.parse(encodeSeason(s))
    invalid.build[key][0]++
    assert.throws(() => decodeSeason(JSON.stringify(invalid)))
  }
})
