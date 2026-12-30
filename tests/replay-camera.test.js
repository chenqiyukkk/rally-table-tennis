import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as T from 'three'
import { watchCamera } from '../src/stands.js'
import { replayCamera, orbitStart, turnOrbit, adjacentSample } from '../src/replay-camera.js'

const cam = () => new T.PerspectiveCamera(40, 16 / 9, 0.03, 42)
const game = {
  human: { x: 1.1, z: 2.6 },
  ai: { x: -1.7, z: -3.6 },
  partner: { x: -1.4, z: 2.9 },
  rivalPartner: { x: 1.6, z: -2.5 },
  ball: { x: 2, y: 3.7, z: 3.2 },
  phase: 'play',
}

test('full replay is unchanged and orbit starts at the exact pose of the chosen camera', () => {
  const c = cam(),
    ref = cam()
  watchCamera(ref, null, game)
  ref.updateProjectionMatrix()
  replayCamera(c, game)
  assert.deepEqual(c.matrixWorld.elements, ref.matrixWorld.elements)
  assert.equal(c.fov, ref.fov)
  for (const shot of ['court', 'side', 'top', 'near', 'far']) {
    const origin = orbitStart(shot)
    replayCamera(c, game, origin)
    if (shot === 'court') {
      assert.ok(c.position.distanceTo(ref.position) < 1e-6)
      assert.ok(Math.abs(c.fov - ref.fov) < 1e-6)
    }
    const same = turnOrbit(origin, 0, 0)
    assert.deepEqual(origin, same)
    if (shot === 'near') assert.ok(c.position.z > 3)
    if (shot === 'far') assert.ok(c.position.z < -3)
    if (shot === 'side') assert.ok(c.position.x < -4 && c.position.y < 2.3)
    if (shot === 'top') assert.ok(c.position.y > 6 && Math.abs(c.position.z) < 0.2)
  }
})

test('orbit keeps both pairs and the lob inside the gate, below the trusses and in front of the stands', () => {
  const c = cam()
  const origin = orbitStart('court')
  for (let a = -36; a <= 36; a++)
    for (let b = -10; b <= 10; b++) {
      const pose = turnOrbit(origin, a / 36, b / 10)
      replayCamera(c, game, pose)
      assert.ok(c.position.y >= 1.4 && c.position.y < 7.8)
      assert.ok(Math.abs(c.position.x) < 5.1 && Math.abs(c.position.z) < 7.12)
      const players = [game.human, game.ai, game.partner, game.rivalPartner]
      for (const { x, y, z } of [...players.flatMap((p) => [0, 1.94].map((y) => ({ ...p, y }))), game.ball]) {
        const v = new T.Vector3(x, y, z).project(c)
        assert.ok(
          Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z >= -1 && v.z <= 1,
          JSON.stringify({ pose, v }),
        )
      }
    }
})

test('stepping uses source timestamps within the chapter including irregular and duplicate times', () => {
  const times = [0, 0.01, 0.07, 0.07, 0.12, 0.144, 0.171, 0.9]
  const tape = {
    count: times.length,
    row: (i) => [times[i]],
    indexAt: (t) =>
      Math.max(
        0,
        times.findLastIndex((v) => v <= t),
      ),
  }
  const step = (t, d) => adjacentSample(tape, t, d, { from: 0.024, to: 0.159 })
  assert.equal(step(0.024, -1), 0.024)
  assert.equal(step(0.07, -1), 0.024)
  assert.equal(step(0.07, 1), 0.12)
  assert.equal(step(0.09, -1), 0.07)
  assert.equal(step(0.144, -1), 0.12)
  assert.equal(step(0.144, 1), 0.159)
  assert.equal(step(0.159, 1), 0.159)
  assert.equal(step(0.024, 1), 0.07)
})
