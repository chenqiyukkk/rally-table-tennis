import { frameCourt, watchCamera } from './stands.js'

const { sin, cos, abs, min, max, PI } = Math
const center = 0.71
const radius = Math.hypot(4.85, 3.85, 5.35 - center)
const ceiling = PI / 2 - 0.001
const views = {
  court: { tan: 0.422, yaw: Math.atan2(4.85, 3.85), pitch: Math.asin((5.35 - center) / radius) },
  near: { yaw: 0, pitch: 0.53 },
  far: { yaw: PI, pitch: 0.53 },
  side: { yaw: PI / 2, pitch: 0.205 },
  top: { yaw: PI / 2, pitch: ceiling },
}
export function orbitStart(key) {
  return { ...(views[key] ?? views.court) }
}
export function turnOrbit(origin, dx, dy) {
  return {
    ...origin,
    yaw: origin.yaw + dx * 2 * PI,
    pitch: max(0.155, min(ceiling, origin.pitch + dy * 1.65)),
  }
}

export function replayCamera(camera, game, pose) {
  if (!pose) watchCamera(camera, null, game)
  else {
    const { yaw, pitch } = pose
    const x = -sin(yaw) * cos(pitch),
      y = sin(pitch),
      z = cos(yaw) * cos(pitch)
    // The classic roof starts at 7.8 m. The same gate clears the stands,
    // both players, and an aerial ball in every arena.
    const distance = min(radius, 5.02 / abs(x), 6.92 / abs(z), 6.68 / y)
    camera.position.set(x * distance, center + y * distance, z * distance)
    camera.lookAt(0, center, 0)
    frameCourt(camera, game, pose.tan ?? 0.38)
  }
  camera.updateProjectionMatrix()
}

// Replay storage is event-driven (shots, points, occasional decimation).
// A nominal 24 fps step can skip a contact or land in the same sample.
export function adjacentSample(tape, t, dir, range) {
  let i = tape.indexAt(t)
  while (i >= 0 && i < tape.count) {
    const at = tape.row(i)[0]
    if ((at - t) * dir > 1e-6) return max(range.from, min(range.to, at))
    i += dir
  }
  return dir > 0 ? range.to : range.from
}
