import test from 'node:test'
import assert from 'node:assert/strict'
import { localContact, pulse, createHaptics } from '../src/haptics.js'

test('only a confirmed contact from the player holding this device can vibrate', () => {
  assert.equal(localContact({}, { z: 1 }), true)
  for (const g of [{ spectating: true }, { review: {} }, { timeout: {} }])
    assert.equal(localContact(g, { z: 1 }), false)
  assert.equal(localContact({}, null), false)
  assert.equal(localContact({}, { z: -1 }), false)
  for (let i = 0; i < 4; i++)
    for (let seat = 0; seat < 4; seat++) {
      const g = { doubles: { seat: i } }
      assert.equal(localContact(g, { seat, z: 1 }), seat === i)
      assert.equal(localContact(g, { z: 1 }), false)
    }
})
test('the paddle response is short, increases with load and is silent by default', () => {
  const soft = pulse(1, 3, { power: 0.08 })
  const firm = pulse(1, 13, { power: 0.97 })
  const hard = pulse(2, 13, { power: 0.97 })
  const peak = pulse(2, 24, { power: 1, critical: true })
  assert.equal(pulse(0, 15, { power: 1 }), null)
  assert.ok(soft.duration < firm.duration && firm.duration <= hard.duration)
  assert.ok(soft.strongMagnitude < firm.strongMagnitude && firm.strongMagnitude < hard.strongMagnitude)
  assert.ok(peak.duration <= 45 && peak.strongMagnitude > hard.strongMagnitude && peak.strongMagnitude <= 1)
  for (const f of [soft, firm, hard, peak, pulse(1, NaN, { power: Infinity })])
    for (const k of ['duration', 'strongMagnitude', 'weakMagnitude']) assert.ok(Number.isFinite(f[k]))
})
test('device handoff, cooldown, missing actuator, rejected promises and unavailable storage are safe', async () => {
  const frames = [],
    phone = [],
    storage = new Map()
  const pad = {
    active: true,
    controller: {
      vibrationActuator: {
        playEffect(kind, value) {
          frames.push([kind, value])
          return Promise.reject(new Error('unsupported'))
        },
      },
    },
  }
  const stored = { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) }
  const h = createHaptics({ pad, phone: (n) => phone.push(n), storage: stored })
  assert.equal(h.level, 0)
  assert.equal(h.available(), true)
  const hit = (t) => h.hit({}, 12, { power: 0.64, z: 1 }, t)
  hit(0)
  assert.deepEqual(frames, [])
  h.change(1)
  hit(1000)
  hit(1010)
  assert.equal(frames.length, 1)
  assert.equal(frames[0][0], 'dual-rumble')
  await new Promise((resolve) => setImmediate(resolve))
  pad.controller = null
  hit(2000)
  assert.deepEqual(phone, [])
  pad.active = false
  hit(2300)
  assert.equal(phone.length, 1)
  assert.equal(createHaptics({ pad, storage: stored }).level, 1)
  h.change(0)
  hit(2500)
  assert.equal(phone.length, 1)
  const denied = () => {
    throw new Error('unavailable')
  }
  const other = createHaptics({ pad, phone: denied, storage: { getItem: denied, setItem: denied } })
  other.change(2)
  other.hit({}, 12, { power: 0.3, z: 1 }, 500)
  pad.active = true
  pad.controller = { vibrationActuator: { playEffect: denied } }
  other.hit({}, 9, { power: 0.5, z: 1 }, 750)
})
