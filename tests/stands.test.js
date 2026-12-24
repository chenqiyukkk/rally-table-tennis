import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { watchCamera } from '../src/stands.js'
import { H, L, W } from '../src/physics.js'

const seats = Array.from({ length: 8 }, (_, i) => i)
const game = {
  phase: 'play',
  human: { x: -0.35, z: 2.3 },
  ai: { x: 0.45, z: -2.2 },
  ball: { x: 0, y: 1.2, z: 0.4 },
}

test('seat zero and seven have distinct courtside views, leaving restores overview', () => {
  const camera = new PerspectiveCamera(40, 1.6, 0.03, 42)
  const positions = new Set()
  camera.zoom = 0.4
  camera.setViewOffset(1280, 800, -30, 0, 1280, 800)
  for (const seat of seats) {
    watchCamera(camera, seat, game)
    assert.equal(camera.zoom, 1)
    assert.equal(camera.view.enabled, false)
    const { x, y, z } = camera.position
    assert.ok(Math.abs(x) > 4.2 && Math.abs(x) < 6.15)
    assert.equal(Math.sign(x), seat < 4 ? -1 : 1)
    assert.ok(y > 1.5 && y < 2)
    positions.add([x, z].join(','))
  }
  assert.equal(positions.size, 8)
  for (const seat of [null, -1, 8, undefined]) {
    watchCamera(camera, seat, game)
    assert.ok(camera.position.y > 4)
  }
})

test('all seats and overview fit the table, both players and a lob on narrow and wide screens', () => {
  const camera = new PerspectiveCamera(40, 1, 0.03, 42)
  const p = new Vector3()
  for (const seat of [null, ...seats]) {
    for (const ratio of [0.43, 1, 16 / 9, 2.25]) {
      camera.aspect = ratio
      for (const g of [
        game,
        { ...game, human: { x: -2.85, z: 5.65 }, ai: { x: 2.85, z: -5.65 } },
        { ...game, human: { x: 2.85, z: 5.65 }, ai: { x: -2.85, z: -5.65 } },
        { ...game, ball: { x: -0.2, y: 3.5, z: -0.4 } },
      ]) {
        watchCamera(camera, seat, g)
        camera.updateProjectionMatrix()
        function visible(x, y, z) {
          p.set(x, y, z).project(camera)
          assert.ok(
            Math.abs(p.x) < 1 && Math.abs(p.y) < 1 && Math.abs(p.z) < 1,
            JSON.stringify({ seat, ratio, x, y, z, projected: p }),
          )
        }
        for (const player of [g.human, g.ai]) {
          visible(player.x, 0, player.z)
          visible(player.x, 1.77, player.z)
        }
        for (const x of [-W, W]) for (const z of [-L, L]) visible(x, H, z)
        visible(g.ball.x, g.ball.y, g.ball.z)
      }
    }
  }
})

test('a ball flying out of the playing area does not pull the camera away', () => {
  const camera = new PerspectiveCamera(40, 1.6, 0.03, 42)
  for (const seat of [null, ...seats]) {
    watchCamera(camera, seat, game)
    const fov = camera.fov
    watchCamera(camera, seat, { ...game, ball: { x: -5, y: 1.4, z: 14 } })
    assert.equal(camera.fov, fov)
  }
})
