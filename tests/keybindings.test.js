import assert from 'node:assert/strict'
import test from 'node:test'
import { actionFor, assignBinding, defaultBindings, normalizeBindings } from '../src/keybindings.js'

test('default movement, shift variants, mouse shots and F keep the original controls', () => {
  for (const [action, physical] of Object.entries(defaultBindings)) assert.equal(actionFor(physical), action)
  assert.equal(actionFor('ShiftRight'), 'ShiftRight')
  assert.equal(actionFor('Mouse0'), 'Forehand')
  assert.equal(actionFor('Mouse2'), 'Backhand')
  assert.equal(actionFor('KeyF'), 'KeyF')
  assert.equal(actionFor('Escape'), 'Escape')
  assert.equal(actionFor('AltLeft'), 'AltLeft')
})

test('swaps and side-button bindings round-trip without losing an existing action', () => {
  const swapped = assignBinding(defaultBindings, 'Forehand', 'Mouse2')
  assert.equal(swapped.Forehand, 'Mouse2')
  assert.equal(swapped.Backhand, 'Mouse0')
  const updated = assignBinding(swapped, 'KeyC', 'Mouse3')
  assert.equal(updated.KeyC, 'Mouse3')
  assert.deepEqual(normalizeBindings(JSON.parse(JSON.stringify(updated))), updated)
  assert.equal(defaultBindings.Forehand, 'Mouse0')
  assert.equal(swapped.KeyC, 'KeyC')
})

test('malformed, duplicate and reserved bindings cannot disable controls', () => {
  for (const saved of [null, 'invalid', { KeyC: 'KeyA' }, { KeyW: 'Escape' }, { Space: 'Mouse7' }, { KeyF: 'AltRight' }])
    assert.deepEqual(normalizeBindings(saved), defaultBindings)
})
