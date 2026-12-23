import { MathUtils } from 'three'
import { shoutDuration, shoutInterval } from './emotes.js'

const smooth = MathUtils.smoothstep

// Three distinct knee loads and arm drives, with a longer final follow-through.
// The rig is reflected after IK, so the free arm becomes 大左's right.
export function shoutPose(t) {
  if (t == null || t < 0 || t >= shoutDuration) return null
  const beat = Math.min(2, Math.floor(t / shoutInterval))
  const age = t - beat * shoutInterval
  const pulse = (start, peak, hold, end) =>
    smooth(age, start, peak) * (1 - smooth(age, hold, end))
  const load = pulse(0, 0.09, 0.11, 0.24)
  const rise = pulse(0.08, 0.28, 0.38, 0.61)
  const punch = (0.81 + 0.095 * beat) * pulse(0.11, 0.31, beat === 2 ? 0.51 : 0.38, beat === 2 ? 0.77 : 0.6)
  return {
    weight: smooth(t, 0, 0.15) * (1 - smooth(t, shoutDuration - 0.24, shoutDuration)),
    mouth: pulse(0.035, 0.16, 0.38, 0.55),
    lift: -0.071 * load + 0.08 * rise,
    lean: -0.32 - 0.14 * load + 0.39 * rise,
    twist: -0.2 * load + 0.31 * punch,
    tilt: -0.105 * punch,
    shift: 0.032 * punch,
    head: [0.2 - 0.03 * punch, -0.15 * punch, 0],
    free: [-0.065 - 0.15 * punch, -0.13 + 0.59 * punch, -0.36 + 0.24 * punch],
    grip: [0.2, -0.15 - 0.13 * punch, -0.29 + 0.19 * punch],
    palm: [0.54 + 0.7 * punch, -0.32, -0.6],
    blade: [-0.33, 0.4, -1.34 - 0.47 * punch],
    freePole: [-0.86, -0.65, 0.24],
    gripPole: [0.76, -0.51, 0.31],
    fist: true,
  }
}
