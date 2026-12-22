import { Vector3 } from 'three'
import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareStroke, sampleStroke, strokePose } from '../src/capture.js'

test('both sides of the racket reach contact at key 16 and recover with finite rotations', () => {
  for (const hand of [1, -1])
    for (const power of [0, 0.42, 1])
      for (const depth of [0.32, 0.43, 0.56]) {
        const contact = sampleStroke(hand, 0, power, depth)
        assert.equal(contact.path.length(), 0)
        assert.equal(contact.weight, 1)
        assert.ok(new Vector3(0, 0, hand).applyQuaternion(contact.orientation).z > 0.8)
        assert.ok(sampleStroke(hand, -0.16, power, depth).path.y < 0)
        assert.ok(sampleStroke(hand, 0.12, power, depth).path.y > 0)
        let prev
        for (let j = -31; j <= 46; j++) {
          const pose = sampleStroke(hand, j * 0.01, power, depth)
          if (!pose) continue
          assert.ok(Math.abs(pose.orientation.length() - 1) < 1e-6)
          if (prev) assert.ok(prev.angleTo(pose.orientation) < 0.32)
          prev = pose.orientation
        }
        assert.equal(sampleStroke(hand, 0.5, power, depth), null)
      }
})
test('readiness tracks the incoming bounce without committing a return or ignoring the AI reaction time', () => {
  const g = {
    phase: 'play',
    elapsed: 0.19,
    receiver: 1,
    human: { x: 0, z: 2 },
    power: 0.6,
    samples: [
      { x: 0.42, z: 1.55, y: 1, t: 0.24 },
      { x: 0.4, z: 1.64, y: 1.1, t: 0.27 },
    ],
  }
  const reading = prepareStroke(g)
  assert.equal(reading.tracking, true)
  assert.ok(reading.age <= -0.16)
  assert.equal(g.human.swing, undefined)
  g.held = { hand: 1 }
  assert.equal(prepareStroke(g).t, 0.27)
  g.receiver = -1
  g.plan = { hand: -1, delay: 0.25 }
  g.ai = { x: 0, z: -2 }
  assert.equal(prepareStroke(g), null)
})
test('service has its own stroke, and the stance follows moving footwork after impact', () => {
  const p = {
    x: 0,
    z: 2,
    swing: { originX: 0, originZ: 2, hand: 1, x: 0.4, y: 1, z: 1.56, time: 0, power: 0.85 },
  }
  const pose = strokePose(p, 1, 0.145)
  p.x = 0.62
  p.z = 1.72
  assert.deepEqual(strokePose(p, 1, 0.145).target, pose.target)
  p.swing.kind = 0
  assert.equal(strokePose(p, 1, 0.145), null)
})
