import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Vector3 } from 'three'
import { emotes, shoutDuration, shoutInterval } from '../src/emotes.js'
import { emoteAccent, emotePose } from '../src/emote-pose.js'
import { shoutPose } from '../src/shout-pose.js'

test('each wheel action has its own finite pose, with a clean exit and no lingering accents', () => {
  const root = new Group()
  const draw = emoteAccent(root)
  const head = new Vector3(0, 1.5, 0)
  const signatures = new Set()
  for (const { id, duration } of Object.values(emotes)) {
    const sample = (age) => emotePose({ id, age })
    assert.equal(sample(-0.1), null)
    assert.equal(sample(duration), null)
    assert.equal(sample(0).weight, 0)
    for (let age = 0; age < duration; age += 1 / 60) {
      const pose = sample(age)
      for (const joint of ['grip', 'free', 'blade', 'palm', 'head']) {
        assert.ok(pose[joint].every(Number.isFinite), id + ' ' + joint)
      }
      draw(pose, head)
      if (id === 'spin' && age > duration * 0.81) assert.equal(pose.spin, 2 * Math.PI)
    }
    const peak = sample(duration * 0.5)
    assert.equal(peak.weight, 1)
    signatures.add([...peak.free, ...peak.grip].join(','))
    draw(peak, head)
    assert.equal(root.children[0].visible, ['crown', 'spin', 'heart'].includes(id))
    draw(emotePose(null))
    assert.equal(root.children[0].visible, false)
  }
  assert.equal(signatures.size, 10)
  assert.equal(root.children.length, 1)
})

test('大左 raises his free fist and opens his mouth once per call', () => {
  for (let i = 0; i < 3; i++) {
    const start = i * shoutInterval
    const load = shoutPose(start + 0.08)
    const peak = shoutPose(start + 0.33)
    assert.ok(peak.free[1] - load.free[1] > 0.45)
    assert.ok(peak.fist && peak.mouth > 0.9 && peak.weight === 1)
    assert.equal(shoutPose(start + 0.61).mouth, 0)
  }
  assert.equal(shoutPose(shoutDuration), null)
})
