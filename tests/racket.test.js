import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { createGrip, wristOffset } from '../src/details.js'
import { normalizeEquipment } from '../src/equipment.js'
import { R } from '../src/physics.js'

const pen = normalizeEquipment({ blade: 'jpen', forehand: { color: '#22252b', type: 'long' } })
const standard = normalizeEquipment()
const vector = (...xyz) => new T.Vector3(...xyz)

test('both grips place the rendered rubber at contact, including mirrored and opposite players', () => {
  const bat = new T.Group()
  const grip = createGrip(bat, new T.MeshStandardMaterial())
  for (const equipment of [standard, pen]) {
    const { bladeCenter, contactRadius } = grip.equip(equipment)
    const single = equipment === pen
    assert.equal(bat.getObjectByName('BackhandRubber') === undefined, single)
    assert.equal(grip.wristOffset.equals(wristOffset), !single)
    for (const s of [1, -1]) for (const mirror of [1, -1]) {
      bat.scale.x = mirror
      bat.rotation.set(0.23, s > 0 ? -0.11 : Math.PI - 0.11, s * 1.24)
      bat.position.set(0.46, 1.12, s * 1.65)
      bat.updateMatrixWorld()
      for (const hand of [-1, 1]) {
        const face = single ? 1 : hand
        const ball = bat.localToWorld(vector(0, bladeCenter, -face * contactRadius))
        const direction = vector(0, 0, face).applyQuaternion(bat.quaternion)
        const hit = new T.Raycaster(ball, direction).intersectObject(bat)[0]
        assert.equal(hit.object.name, face === 1 ? 'ForehandRubber' : 'BackhandRubber')
        assert.ok(Math.abs(hit.distance - R) < 1e-6)
      }
    }
  }
})

test('Japanese square blade has a raised cork handle, a thin rear seal and an articulated penhold', () => {
  const bat = new T.Group()
  const grip = createGrip(bat, new T.MeshStandardMaterial()).equip(pen)
  const core = new T.Box3().setFromObject(bat.getObjectByName('Hinoki')).getSize(vector())
  assert.ok(Math.abs(core.x - 0.135) < 0.0001 && Math.abs(core.z - 0.01) < 0.0001)
  assert.ok(new T.Box3().setFromObject(bat.getObjectByName('Cork')).min.z < -0.024)
  assert.ok(new T.Box3().setFromObject(bat.getObjectByName('BackSeal')).max.z < 0.0052)
  const hand = bat.getObjectByName('Grip')
  for (const amount of [0, 0.5, 1]) {
    grip.pinch(amount)
    assert.equal(hand.morphTargetInfluences[0], amount)
    // At 90 mm up the blade the three rear fingers should be extended.
    // The thumb and index must stay below this band on the playing side.
    const fingers = new Set()
    for (let i = 0; i < hand.geometry.attributes.position.count; i++) {
      const { x, y, z } = hand.getVertexPosition(i, vector())
      if (y > 0.08) assert.ok(z > 0.005)
      if (y > 0.086 && y < 0.096) fingers.add(x < 0 ? 0 : x < 0.019 ? 1 : 2)
    }
    assert.equal(fingers.size, 3)
  }
})

test('equipment changes reuse geometry and keep independent materials and relief for each player', () => {
  const bat = new T.Group(), other = new T.Group()
  const grip = createGrip(bat, null)
  createGrip(other, null)
  const front = bat.getObjectByName('ForehandRubber')
  const back = bat.getObjectByName('BackhandRubber')
  const relief = new Set()
  for (const type of ['short', 'medium', 'long', 'inverted']) {
    grip.equip(pen)
    grip.equip(normalizeEquipment({ forehand: { type, color: '#28a8c4' } }))
    assert.equal(bat.children.length, 1)
    assert.equal(bat.getObjectByName('Grip'), undefined)
    assert.equal(bat.getObjectByName('ForehandRubber'), front)
    assert.equal(front.material.color.getHexString(), '28a8c4')
    assert.equal(back.material.color.getHexString(), standard.backhand.color.slice(1))
    assert.equal(front.material.normalMap === null, type === 'inverted')
    relief.add(front.material.normalMap)
  }
  assert.equal(relief.size, 4)
  assert.equal(other.getObjectByName('ForehandRubber').material.color.getHexString(), standard.forehand.color.slice(1))
})
