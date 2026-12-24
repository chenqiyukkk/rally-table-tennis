import test from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceSeason,
  currentMatch,
  decodeSeason,
  encodeSeason,
  matchId,
  newSeason,
  other,
  recordGame,
  seasonRecord,
  standings,
  togglePractice,
} from '../src/career.js'
import { initialBuild, rivalRatings, total } from '../src/career-growth.js'
import { seasonStory } from '../src/career-story.js'

const win = [
  [11, 5],
  [11, 6],
]
const loss = [
  [8, 11],
  [9, 11],
]
const comeback = [
  [8, 11],
  [11, 6],
  [11, 9],
]
const pick = { athleteId: 'ma', equipment: {} }
const reload = (s) => decodeSeason(encodeSeason(s))
const opponent = (s) => s.players[other(currentMatch(s), s.me)]
const strength = (s) => total(rivalRatings(s, opponent(s)))
function play(s, scores) {
  assert(advanceSeason(s, scores))
  assert.deepEqual(reload(s), s)
  assert.deepEqual(seasonStory(reload(s)), seasonStory(s))
}

test('training and selection use separate match tokens and branch to three draws without adding league wins', () => {
  for (const trained of [true, false])
    for (const selected of [true, false]) {
      const s = newSeason(null, 7756)
      assert.match(seasonStory(s)[1], /训练馆/)
      assert.equal(currentMatch(s).kind, 'training')
      assert.equal(opponent(s).name, '蓝队')
      const first = matchId(s),
        warmup = strength(s)
      play(s, trained ? comeback : loss)
      if (trained) assert.match(seasonStory(s)[2], /连扳两局/)
      assert.notEqual(matchId(s), first)
      assert(!recordGame(s, first, win.slice(0, 1), pick))
      assert.equal(currentMatch(s).kind, 'selection')
      assert.equal(opponent(s).name, '红队')
      assert(strength(s) > warmup)
      assert.equal(s.week, 0)
      play(s, selected ? win : loss)
      assert.equal(s.week, 1)
      assert.equal(s.tier, Number(selected))
      assert.equal(!!s.players[s.me].seeded, trained && selected)
      assert.equal(total(s.build.ratings), 424 + Number(trained) + Number(selected))
      assert.deepEqual(seasonRecord(s), [0, 0])
      assert.equal(s.matches.length, 30)
      assert.equal(s.qualifiers.length, 2)
      assert.equal(s.players.filter((p) => p.seeded).length, 2)
    }
})

test('a bye may be used once for training, without changing the league draw, results, or next season balance', () => {
  let s = newSeason(null, 992)
  for (let i = 0; i < 7; i++) advanceSeason(s, win)
  assert.equal(s.week, 6)
  assert(!currentMatch(s))
  const rest = reload(s)
  assert(togglePractice(s))
  assert.equal(currentMatch(s).kind, 'practice')
  assert.deepEqual(reload(s), s)
  assert(togglePractice(s))
  assert.deepEqual(s, rest)
  assert(togglePractice(s))
  const token = matchId(s)
  assert(recordGame(s, token, win.slice(0, 1), pick))
  assert(!togglePractice(s))
  s = reload(s)
  assert.match(seasonStory(s)[2], /首局拿下/)
  assert(recordGame(s, token, win, pick))
  assert(!recordGame(s, token, win, pick))
  assert(!togglePractice(s))
  play(rest, null)
  for (const scores of [win, loss]) {
    assert.deepEqual(standings(s), standings(rest))
    assert.deepEqual(currentMatch(s), currentMatch(rest))
    assert.deepEqual(seasonRecord(s), seasonRecord(rest))
    play(s, scores)
    play(rest, scores)
  }
  assert.equal(s.rank, rest.rank)
  assert.equal(s.rank, 2)
  assert.deepEqual(
    s.matches.filter((m) => m.kind !== 'practice'),
    rest.matches,
  )
  assert.equal(total(s.build.ratings) - total(rest.build.ratings), 3)
  const next = newSeason(s, 201)
  assert.equal(next.history[0].practice, true)
  assert.equal(next.week, 1)
  assert.deepEqual(reload(next), next)
})

test('playoff teams must play the elimination round; the match changes the next chapter', () => {
  let s
  for (let seed = 1; seed < 80; seed++) {
    s = newSeason(null, seed)
    for (const score of [win, win, win, win, loss, loss, win]) advanceSeason(s, score)
    if (currentMatch(s)) break
  }
  assert.equal(s.week, 6)
  assert.match(seasonStory(s)[1], /四强/)
  assert(!togglePractice(s))
  assert.throws(() => decodeSeason(JSON.stringify({ ...JSON.parse(encodeSeason(s)), practice: true })))
  const eliminated = reload(s)
  play(eliminated, loss)
  assert.equal(currentMatch(eliminated).place, 5)
  assert.match(seasonStory(eliminated)[2], /附加赛失利/)
  play(s, win)
  assert.match(seasonStory(s)[1], /半决赛/)
  const bronze = reload(s)
  play(bronze, loss)
  assert.match(seasonStory(bronze)[1], /奖牌/)
  play(s, [
    [11, 3],
    [8, 11],
    [13, 11],
  ])
  assert.match(seasonStory(s)[1], /冠军决赛/)
  assert.match(seasonStory(s)[2], /13 比 11/)
  play(s, win)
  assert.equal(s.rank, 1)
  assert.equal(seasonStory(s)[0], '终章')
})

test('old draws with a completed game or fixture resume in place, untouched saves get the prologue', () => {
  const old = {
    schema: 2,
    history: [],
    seed: 301,
    level: 2,
    build: initialBuild(),
    results: [],
    checkpoint: null,
  }
  const fresh = decodeSeason(JSON.stringify(old))
  assert.equal(currentMatch(fresh).kind, 'training')
  old.build.configured = true
  old.checkpoint = { ...pick, scores: win.slice(0, 1), credits: [1, 2] }
  const live = decodeSeason(JSON.stringify(old))
  assert.equal(live.week, 1)
  assert.equal(live.opening, false)
  assert.deepEqual(live.checkpoint, old.checkpoint)
  assert.deepEqual(reload(live), live)
  assert(recordGame(live, matchId(live), win, pick))
  assert.equal(live.week, 2)
  assert.deepEqual(
    decodeSeason(JSON.stringify({ ...old, checkpoint: null, results: [win], build: live.build })),
    live,
  )
  assert.throws(() => decodeSeason(JSON.stringify({ ...JSON.parse(encodeSeason(fresh)), practice: true })))
})
