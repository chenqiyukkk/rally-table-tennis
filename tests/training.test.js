import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { practiceFrame, stanceWidth, strokePose } from '../src/capture.js'
import { trainingBall, spinBall, contactEffect, ballTrail } from '../src/feedback.js'

test('each track has its own stance, forehand, backhand and service aligned at contact', () => {
  assert.notEqual(stanceWidth(1), stanceWidth(-1))
  for (const stroke of ['fore', 'back', 'serve']) {
    const blue = practiceFrame(1, stroke, -0.13)
    const black = practiceFrame(-1, stroke, -0.13)
    assert.ok(blue.wrist.distanceTo(black.wrist) > 0.02)
    for (const track of [-1, 1]) {
      assert.equal(practiceFrame(track, stroke, 0).wrist.length(), 0)
      for (let i = -30; i <= 36; i++) {
        const frame = practiceFrame(track, stroke, i / 100)
        assert.ok(
          Number.isFinite(frame.leftKnee + frame.rightKnee + frame.shoulders + frame.hips + frame.lean),
        )
        assert.ok(frame.visibility >= 0 && frame.visibility <= 1)
      }
      for (const side of [-1, 1]) {
        const p = {
          x: 0,
          z: side * 2,
          swing: { x: side * 0.42, y: 1, z: side * 1.56, hand: 1, time: 1, power: 0.9, label: '正手弧圈' },
        }
        const hit = strokePose(p, side, 1, null, track)
        assert.ok(hit.target.distanceTo(new T.Vector3(0.42, 1, -0.44)) < 1e-9)
      }
    }
  }
})

test('the two filmed guards and recovery paths differ even for an identical ball', () => {
  const frame = (track, hand, age) => {
    const hit = {
      x: hand === 1 ? 0.43 : -0.17,
      y: 1.04,
      z: 1.55,
      hand,
      label: hand === 1 ? '正手弧圈' : '反手快拨',
      time: 1,
      power: 0.78,
    }
    return strokePose({ x: 0, z: 2, swing: hit }, 1, 1 + age, age < 0 ? { ...hit, age } : null, track)
  }
  for (const track of [1, -1]) {
    const load = frame(track, 1, -0.16)
    assert.ok(load.target.x - load.shift.x > 0.46)
    assert.ok(Math.abs(frame(track, 1, 0).target.x - 0.43) < 1e-6)
  }
  const a = frame(1, -1, 0),
    b = frame(-1, -1, 0)
  assert.ok(a.roll < b.roll - 0.05)
  assert.ok(a.balance.distanceTo(b.balance) > 0.08)
  assert.ok(frame(1, 1, 0.16).target.x > frame(-1, 1, 0.16).target.x + 0.1)
})

test('the two equal hemispheres turn with topspin, underspin and sidespin without changing the flight', () => {
  const ball = trainingBall()
  const colors = ball.geometry.getAttribute('color')
  let white = 0
  for (let i = 0; i < colors.count; i++) if (colors.getZ(i) === 1) white++
  assert.equal(2 * white, colors.count)
  const positions = ball.geometry.getAttribute('position')
  const faces = ball.geometry.index
  assert.equal(faces.count, 40*46*3)
  assert.ok(positions.count < 1200, 'only duplicate vertices at the seam')
  for (let i = 0; i < faces.count; i += 3) {
    const vertices = [faces.getX(i),faces.getX(i+1),faces.getX(i+2)]
    const front = vertices.reduce((sum,j) => sum+positions.getZ(j),0) > 0
    for (const j of vertices) assert.equal(colors.getZ(j) === 0, front, 'positive Z is the yellow side used by the spin lens')
  }
  for (const vz of [-5, 5])
    for (const top of [-100, 100])
      for (const side of [-50, 50]) {
        const b = { vx: 0, vz, top, side }
        ball.quaternion.identity()
        for (let i = 0; i < 12; i++) spinBall(ball, b, 1 / 240)
        assert.equal(Math.sign(ball.quaternion.x), Math.sign(top * vz))
        assert.equal(Math.sign(ball.quaternion.y), Math.sign(side))
        assert.deepEqual(b, { vx: 0, vz, top, side })
        assert.ok(Math.abs(ball.quaternion.length() - 1) < 1e-8)
      }
})

test('the spin aid keeps fast rotation readable without changing the physical spin', () => {
  const ball = trainingBall()
  const b = { vx: 0, vz: 5, top: 120, side: -90 }
  const initial = ball.quaternion.clone()
  spinBall(ball, b, 0.01)
  const angle = initial.angleTo(ball.quaternion)
  assert.ok(angle > 0 && angle < 0.26)
  assert.equal(Math.hypot(b.top, b.side), 150)
})

test('contact feedback originates at the hit, scales with power and fades without moving the camera', () => {
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera()
  const fx = contactEffect(scene),
    point = new T.Vector3(0.3, 1, 1.5)
  const burst = scene.children[0]
  const diameter = (power) => {
    fx.hit(point, power, 5)
    fx.draw(camera, 0.05)
    fx.draw(camera, 0.05)
    assert.ok(burst.visible && burst.position.equals(point))
    return burst.children.at(-1).scale.x
  }
  assert.ok(diameter(1) > diameter(0.05))
  fx.draw(camera, 0.3)
  fx.draw(camera, 0.01)
  assert.equal(burst.visible, false)
  assert.equal(camera.position.length(), 0)
  assert.equal(camera.quaternion.w, 1)
})

test('ink impact keeps the contact ring, replaces all ten flecks and restores them on switch', () => {
  const scene = new T.Scene(), camera = new T.PerspectiveCamera()
  const fx = contactEffect(scene)
  const burst = scene.children[0]
  const visible = () => burst.children.filter(part => part.visible)
  const classic = visible()
  fx.setCel(true)
  fx.hit(new T.Vector3(0, 1, 1), 1, 8)
  fx.draw(camera, .05)
  const [strokes, ring] = visible()
  assert.equal(visible().length, 2)
  assert.equal(ring, classic.at(-1))
  assert.equal(strokes.geometry.attributes.color.count, 72)
  const initial = strokes.scale.x
  fx.draw(camera, .05)
  assert.ok(strokes.scale.x > initial && strokes.material.opacity < 1)
  fx.setCel(false)
  assert.deepEqual(visible(), classic)
})

test('the normal ball trail uses one tapered batch and clears its previous path on reset', () => {
  const scene = new T.Scene()
  const trail = ballTrail(scene)
  const dots = scene.children[0]
  assert.ok(dots.isInstancedMesh && !dots.visible)
  for (let i = 0; i < 22; i++) trail.sample({ x: i, y: -i, z: i / 2 })
  assert.equal(scene.children.length, 1)
  assert.equal(dots.count, 13)
  const matrix = new T.Matrix4()
  const alpha = dots.geometry.attributes.color
  assert.ok(alpha.isInstancedBufferAttribute)
  for (let i = 0; i < dots.count; i++) {
    dots.getMatrixAt(i, matrix)
    const x = 21 - i
    assert.deepEqual(new T.Vector3().setFromMatrixPosition(matrix).toArray(), [x, -x, x / 2])
    assert.ok(Math.abs(matrix.elements[0] - (1 - i / 14)) < 1e-6)
    assert.ok(Math.abs(alpha.getW(i) - .33 * (1 - i / 13)) < 1e-6)
  }
  trail.clear()
  assert.equal(dots.visible, false)
  trail.sample({ x: 0, y: 1, z: 2 })
  assert.ok(dots.visible && dots.count === 1)
})
