import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeEquipment } from '../src/equipment.js'
import { lastRankedPick, rememberRankedPick } from '../src/rank-loadout.js'

test('ranked picks are isolated by mode and player and include both sheet colors and types', t => {
  const values = new Map()
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  } })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  const racket = normalizeEquipment({
    forehand: { type: 'short', color: '#a0b0c0' }, backhand: { type: 'long', color: '#110033' },
  })
  const first = { athleteId: 'heart', equipment: racket }
  const second = { athleteId: 'liuge', equipment: normalizeEquipment({ blade: 'jpen' }) }
  rememberRankedPick('pvp', ' Ａ球员 ', first)
  rememberRankedPick('solo', 'a球员', second)
  rememberRankedPick('pvp', '小李', second)
  assert.deepEqual(lastRankedPick('pvp', 'a球员'), first)
  assert.deepEqual(lastRankedPick('solo', 'A球员'), second)
  assert.deepEqual(lastRankedPick('pvp', '小李'), second)
  assert.equal(lastRankedPick('solo', '小李'), undefined)
  lastRankedPick('pvp', 'a球员').equipment.forehand.color = '#abcdef'
  assert.deepEqual(lastRankedPick('pvp', 'a球员'), first)
  const key = values.keys().next().value
  values.set(key, '{')
  assert.equal(lastRankedPick('pvp', 'a球员'), undefined)
  values.set(key, JSON.stringify({ ...first, athleteId: 'manong' }))
  assert.equal(lastRankedPick('pvp', 'a球员'), undefined)
  localStorage.setItem = () => { throw Error('quota') }
  rememberRankedPick('pvp', '小李', first)
  assert.deepEqual(lastRankedPick('pvp', '小李'), first)
})
