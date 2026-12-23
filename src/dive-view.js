import { diveTiming, divePose, divePoseTime } from './motion.js'
import { handedness } from './characters.js'
import { clamp, mix } from './physics.js'

// Work in the striker's frame. The other seat is rotated 180 degrees,
// including its camera, so both players see the same side of the action.
export function diveCamera(camera, g, profile, reduced) {
  const side = -g.receiver
  const p = side === 1 ? g.human : g.ai
  const hand = handedness(profile.id) * side
  const u = clamp(g.diveCut / diveTiming.cut, 0, 1)
  const path = reduced ? 0.5 : u * (2 - u)
  const angle = mix(-0.31, 0.64, path)
  const distance = mix(2.96, 2.6, path)
  const drop = reduced ? 0.4 : divePose(divePoseTime(p, g.time, g.diveCut) - p.swing.time).drop
  const x = p.x - hand * (0.05 + 0.19 * drop)
  const z = p.z - side * 0.09
  camera.position.set(
    x - hand * distance * Math.cos(angle),
    1.36 - 0.5 * drop,
    z + side * distance * Math.sin(angle),
  )
  camera.lookAt(x, 0.87 - 0.37 * drop, z)
  // Leave room for the racket and extended leg on portrait screens too.
  camera.fov = Math.max(46 - 7 * drop, 360 / Math.PI * Math.atan(1.08 / (distance * camera.aspect)))
  return u
}
