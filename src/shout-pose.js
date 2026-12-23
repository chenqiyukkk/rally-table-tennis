import { MathUtils } from 'three'

const smooth = MathUtils.smoothstep

// In seconds, so the two accents stay aligned with the voice at any game speed.
// Compress through the knees, drive the chest up, then snap the fist back in.
export function shoutPose(t) {
  if (t == null || t < 0 || t >= 1.25) return null
  const pulse = (start, peak, hold, end) =>
    smooth(t, start, peak) * (1 - smooth(t, hold, end))
  const load = pulse(0, 0.125, 0.14, 0.32)
  const rise = pulse(0.12, 0.345, 0.43, 0.61) + 0.72 * pulse(0.54, 0.665, 0.71, 0.94)
  const punch = pulse(0.16, 0.38, 0.43, 0.57) + 0.72 * pulse(0.555, 0.68, 0.725, 0.875)
  return {
    weight: pulse(0, 0.155, 0.86, 1.25),
    mouth: pulse(0.085, 0.22, 0.42, 0.54) + 0.84 * pulse(0.49, 0.61, 0.762, 0.935),
    lift: -0.058 * load + 0.066 * rise,
    lean: -0.115 * load + 0.42 * rise,
    twist: -0.19 * load + 0.29 * punch,
    punch,
  }
}
