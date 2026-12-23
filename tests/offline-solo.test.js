import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localSoloBoard } from '../src/solo-board.js'

test('opening another file game reuses local best scores and keeps difficulties separate', () => {
  const data = new Map()
  const storage = {
    getItem: key => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  }
  const read = () => localSoloBoard(storage)
  assert.equal(read().record(1, '甲', 11, 0), false)
  assert.equal(read().record(2, 'Ａ球员', 11, 6), true)
  assert.equal(read().record(3, '甲', 8, 11), true)
  assert.equal(read().record(2, 'a球员', 11, 9), true)
  assert.equal(read().record(2, '乙', 11, 4), true)
  assert.deepEqual(read().list(2).map(row => [row.name, row.diff]), [['乙', 7], ['A球员', 5]])
  assert.deepEqual(read().list(3).map(row => [row.name, row.diff]), [['甲', -3]])
  assert.equal(data.size, 1)
  storage.setItem = () => { throw Error('quota') }
  assert.throws(() => read().record(3, '甲', 11, 2), /quota/)
  assert.equal(read().list(3)[0].diff, -3)
})
