import { clamp } from './physics.js'
import { jumpAge, jumpLift } from './tactics.js'
import { firstReceiver } from './doubles.js'

// Practice feeds go straight into play without an opposing server.
export function receivingServe(g) {
  return !g.training && firstReceiver(g) && (g.phase === 'ready' || g.phase === 'toss')
}

// Shared by the live camera and the visibility judge. Coordinates belong to
// the current court, so rotating seats also reverses the eye's Z offset.
export function receiveEye(p, time, side = 1, out = {}) {
  const t = clamp(p.crouch ?? 0, 0, 1)
  out.x = p.x
  out.y = 1.553 + jumpLift(jumpAge(p, time)) - 0.39 * t * t * (3 - 2 * t)
  out.z = p.z + side * 0.059
  return out
}
