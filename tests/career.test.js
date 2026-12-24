import test from 'node:test'
import assert from 'node:assert/strict'
import {
  newSeason,
  advanceSeason,
  currentMatch,
  myMatches,
  myScores,
  standings,
  seasonRecord,
  matchId,
  recordGame,
  decodeSeason,
  encodeSeason,
  winner,
  validScores,
  nextEntry,
  groupPosition,
  outlook,
  runIn,
  leagues,
} from '../src/career.js'

const win = [
  [11, 4],
  [10, 12],
  [13, 11],
]
const loss = [
  [3, 11],
  [9, 11],
]
const checkReload = (s) => assert.deepEqual(decodeSeason(encodeSeason(s)), s)
function startRegular(seed) {
  const s = newSeason(null, seed)
  assert(advanceSeason(s, loss))
  assert(advanceSeason(s, win))
  assert.equal(s.week, 1)
  assert.equal(s.tier, 1)
  return s
}
const advance = (s, won) => {
  const result = currentMatch(s) ? (won ? win : loss) : null
  assert.equal(advanceSeason(s, result), true)
  checkReload(s)
}
test('every regular-season slot plays the other five teams exactly once, with one seed per group', () => {
  for (const seed of [0, 1234, 123456, 12345678, 0xffffffff]) {
    const s = startRegular(seed)
    assert.equal(s.matches.length, 30)
    assert.equal(new Set(s.players.map((p) => p.name)).size, 14)
    for (const i of [0, 6]) assert.equal(s.players.slice(i, i + 6).filter((p) => p.seeded).length, 1)
    for (let week = 1; week <= 5; week++)
      assert.equal(new Set(s.matches.filter((m) => m.week === week).flatMap((m) => [m.a, m.b])).size, 12)
    const pairs = s.matches.map((m) => [m.a, m.b].sort().join('-'))
    assert.equal(new Set(pairs).size, 30)
    assert.ok(s.matches.every((m) => Math.floor(m.a / 6) === Math.floor(m.b / 6)))
    assert.equal(advanceSeason(s), false)
    assert.equal(advanceSeason(s, [[11, 0]]), false)
    checkReload(s)
  }
})
test('head-to-head, mini-league margins and original draw order break ties in that order', () => {
  const s = newSeason(null, 99)
  const add = (a, b, scores) => ({ a, b, week: 1, scores })
  const sweep = [
      [11, 0],
      [11, 0],
    ],
    tight = [
      [11, 9],
      [9, 11],
      [12, 10],
    ]
  s.matches = [add(0, 1, tight), add(1, 2, sweep), add(2, 0, sweep)]
  assert.deepEqual(
    standings(s, 0)
      .slice(0, 3)
      .map((r) => r.id),
    [1, 2, 0],
  )
  s.matches = [add(0, 1, tight), add(1, 2, sweep)]
  assert.equal(standings(s, 0)[0].id, 0)
  s.matches = [add(0, 1, sweep), add(1, 2, sweep), add(2, 0, sweep)]
  assert.deepEqual(
    standings(s, 0).map((r) => r.id),
    [0, 1, 2, 3, 4, 5],
  )
})
test('scores survive a deciding-game reload; repeated, stale or invalid completions cannot skip a fixture', () => {
  const s = startRegular(992)
  const token = matchId(s),
    pick = { athleteId: 'ma', equipment: { blade: 'shake' } }
  assert(
    !validScores(
      [
        [12, 8],
        [11, 9],
      ],
      true,
    ),
  )
  assert(!validScores([...loss, [11, 7]], true))
  assert(
    !validScores(
      [
        [11, 9],
        [11, 9],
        [10, 12],
      ],
      true,
    ),
  )
  assert(
    !validScores(
      [
        [11, 9],
        [11, 10],
      ],
      true,
    ),
  )
  assert(recordGame(s, token, win.slice(0, 1), pick))
  assert(!recordGame(s, token, win.slice(0, 1), pick))
  assert(!recordGame(s, token, loss, pick))
  assert(recordGame(s, token, win.slice(0, 2), pick))
  checkReload(s)
  const t = decodeSeason(encodeSeason(s))
  assert(recordGame(t, token, win, pick))
  assert(!recordGame(t, token, win.slice(0, 1), pick))
  assert.equal(t.week, 2)
  assert.deepEqual(myScores(t, myMatches(t)[0]), win)
  assert.equal(t.checkpoint, null)
  checkReload(t)
  const data = JSON.parse(encodeSeason(t))
  assert.throws(() => decodeSeason(JSON.stringify({ ...data, results: [null] })))
  assert.throws(() => decodeSeason(JSON.stringify({ ...data, level: 3 })))
})
test('all twelve places are reachable, crossovers and byes lead to distinct final pairs', () => {
  const seen = new Set()
  for (let n = 0; n < 256; n++) {
    const s = startRegular(n * 10003)
    for (let j = 0; j < 4; j++) assert(advanceSeason(s, (n >> j) & 1 ? win : loss))
    const [lost, won] = runIn(s)
    const result = n & 16 ? won : lost
    assert(outlook(s))
    assert(advanceSeason(s, n & 16 ? win : loss))
    const p = groupPosition(s)
    assert.ok(p >= result.best && p <= result.worst)
    assert.equal(!!currentMatch(s), p === 2 || p === 3)
    if (!currentMatch(s)) assert.equal(advanceSeason(s, win), false)
    assert.equal(advanceSeason(s, currentMatch(s) ? (n & 32 ? win : loss) : null), true)
    assert.equal(currentMatch(s).place, p === 1 || (p <= 3 && n & 32) ? 1 : p <= 4 ? 5 : 9)
    assert(advanceSeason(s, n & 64 ? win : loss))
    assert(advanceSeason(s, n & 128 ? win : loss))
    assert.equal(s.week, 9)
    const last = s.matches.filter((m) => m.week === 8)
    assert.deepEqual(
      last.map((m) => m.place),
      [1, 3, 5, 7, 9, 11],
    )
    assert.equal(new Set(last.flatMap((m) => [m.a, m.b])).size, 12)
    assert(s.matches.every((m) => validScores(m.scores, true)))
    const final = myMatches(s).at(-1)
    assert.equal(s.rank, final.place + Number(winner(final) !== s.me))
    assert.equal(advanceSeason(s), false)
    seen.add(s.rank)
    assert.equal(
      seasonRecord(s).reduce((a, b) => a + b),
      p === 2 || p === 3 ? 8 : 7,
    )
    if (n % 17 === 0) checkReload(s)
  }
  assert.equal(seen.size, 12)
})
test('promotion, qualification byes, relegation, defence of the title and season archive', () => {
  let s = newSeason(null, 77445)
  for (let n = 1; n <= 6; n++) {
    while (!s.rank) advance(s, true)
    assert.equal(s.rank, 1)
    assert.equal(s.tier, Math.min(n, leagues.length - 1))
    if (n === 6) assert.match(s.report, /卫冕/)
    s = newSeason(s, n + 55)
    assert.equal(s.history.length, n)
    assert(s.players[s.me].seeded)
    checkReload(s)
  }
  s = startRegular(145)
  while (!s.rank) advance(s, false)
  assert.equal(s.rank, 12)
  s = newSeason(s, 66)
  assert.equal(s.remaining, 2)
  advance(s, true)
  assert.equal(s.remaining, 1)
  advance(s, false)
  assert.equal(s.tier, 0)
  assert.equal(s.week, 1)
  assert.deepEqual(seasonRecord(s), [0, 0])
  assert.equal(s.qualifiers.length, 2)
  while (!s.rank) advance(s, false)
  assert.equal(nextEntry(s).tier, 0)
  for (const [rank, tier, rounds] of [
    [1, 2, 0],
    [2, 2, 0],
    [3, 2, 1],
    [4, 2, 2],
    [5, 1, 0],
    [8, 1, 0],
    [9, 1, 1],
    [11, 1, 2],
  ])
    assert.deepEqual(nextEntry({ tier: 1, rank }), { tier, rounds, seeded: [1, 5, 6].includes(rank) })
})
