import assert from 'node:assert/strict'
import test from 'node:test'
import { synthContact } from '../src/contacts.js'

test('original court impacts have distinct attacks, no clipping and short decays', () => {
  const attacks = new Set()
  for (let i = 0; i < 8; i++) {
    const wave = synthContact(i)
    const peak = Math.max(...wave.map(Math.abs))
    assert.ok(peak > 0.5 && peak < 1)
    assert.ok(wave.slice(-441).every((x) => Math.abs(x) < 0.001))
    attacks.add(wave.subarray(0, 64).join(','))
    assert.deepEqual(wave, synthContact(i))
  }
  assert.equal(attacks.size, 8)
})
