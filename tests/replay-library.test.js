import { test } from 'node:test'
import assert from 'node:assert/strict'
import { libraryCard, libraryPlan, createLibrary } from '../src/replay-library.js'

const mb = 1024 * 1024
const row = (id, size = 1, favorite = false) => ({ id, size: size * mb, date: id * 10, favorite })
const set = (count, favorite = false) => Array.from({ length: count }, (_, i) => row(i + 1, 1, favorite))

test('auto-saving is bounded by count and bytes independently of pinned games', () => {
  const cards = [...set(5), row(10, 12, true), row(11, 12, true)]
  const previous = structuredClone(cards)
  assert.deepEqual(libraryPlan(cards, row(20)), { remove: [1] })
  assert.deepEqual(libraryPlan(cards, row(20, 22)), { remove: [1, 2, 3] })
  assert.deepEqual(libraryPlan(cards, row(20, 24)), { remove: [1, 2, 3, 4, 5] })
  assert.deepEqual(libraryPlan(cards, row(20, 25)), { error: 'size' })
  assert.deepEqual(libraryPlan(cards, row(20, 1, true)), { error: 'favorite' })
  assert.deepEqual(cards, previous)
})

test('a favorite never replaces another and unpinning does not discard the chosen game', () => {
  const favorites = set(5, true)
  assert.deepEqual(libraryPlan(favorites, row(6, 2, true)), { error: 'favorite' })
  assert.deepEqual(libraryPlan(favorites, row(2, 2, true)), { remove: [] })
  assert.deepEqual(libraryPlan([...set(5), row(8, 1, true)], row(8, 2)), { remove: [1] })
  const sameTime = set(5).map((item) => ({ ...item, date: 4 }))
  assert.deepEqual(libraryPlan(sameTime.reverse(), row(10)), { remove: [1] })
})

test('a card keeps game results and highlights without names, room codes, account fields or live references', () => {
  const secret = '图书馆账号'
  const game = {
    winner: 1,
    score: [12, 10],
    isPvp: true,
    coopLevel: 0,
    doubles: { seat: 2 },
    playerNames: [secret],
    room: secret,
    career: null,
    opponent: secret,
    name: secret,
    board: { id: secret },
  }
  const tape = {
    players: ['fan', 'ma', 'waixie', 'captain'].map((id) => ({ id, name: secret })),
    duration: 23.6,
  }
  const report = {
    longest: 0,
    fastest: 1,
    points: [
      { hits: 18, kmh: 23 },
      { hits: 2, kmh: 42 },
    ],
  }
  const data = libraryCard(game, tape, report, 123)
  game.score[0] = 0
  tape.players[0].id = 'heart'
  assert.ok(!JSON.stringify(data).includes(secret))
  assert.deepEqual(data.score, [12, 10])
  assert.deepEqual(data.players, ['fan', 'ma', 'waixie', 'captain'])
  assert.equal(data.mode, '合作双打 · 轻松')
  assert.equal(data.high, 18)
  assert.equal(data.fast, 42)
  assert.equal(data.winner, 1)
  assert.equal(data.date, 123)
  assert.ok(!data.favorite)
})

test('blocked storage reports failure without crashing a match or mutating other browser data', async () => {
  const library = createLibrary(() => {
    throw new Error('Access denied')
  })
  await assert.rejects(library.list())
  await assert.rejects(library.save({}, new Blob(['demo'])))
})
