import * as T from 'three'
import cycles from '../assets/cycles.json' with { type: 'json' }
import { clamp, mix } from './physics.js'
import { racket } from './strokes.js'

const v = (x, y, z) => new T.Vector3(x, y, z)
const smooth = T.MathUtils.smoothstep
// Monotone cubic interpolation. Preserve reversals at the bottom of the
// backswing and avoid overshooting the measured wrist at the finish.
const slope = (a, b) => (a * b > 0 ? (2 * a * b) / (a + b) : 0)
function sample(clip, age) {
  const { frames, key } = clip
  const last = frames.length - 1
  const u = clamp(key + age * 30, 0, last)
  const i = Math.min(Math.floor(u), last - 1)
  const t = u - i
  const a = frames[Math.max(0, i - 1)],
    b = frames[i],
    c = frames[i + 1],
    d = frames[Math.min(last, i + 2)]
  const read = (k) => {
    const delta = c[k] - b[k]
    const left = slope(b[k] - a[k], delta),
      right = slope(delta, d[k] - c[k])
    return 0.001 * (b[k] + t * (left + t * (3 * delta - 2 * left - right + t * (left + right - 2 * delta))))
  }
  const xyz = (k) => v(read(k), read(k + 1), read(k + 2))
  return {
    shoulders: read(0),
    hips: read(1),
    pitch: read(2),
    lateral: read(3),
    height: read(4),
    hand: xyz(5).sub(new T.Vector3().fromArray(frames[key], 5).multiplyScalar(0.001)),
    balance: xyz(8),
    elbow: xyz(11),
    fingers: xyz(14),
    neck: xyz(17),
    knees: [xyz(20), xyz(23)],
    wristConfidence: read(26),
    balanceConfidence: read(27),
  }
}

// Court space, +X to the player's right. Only the animation clock changes.
// The sim owns arrival time, reach, stroke choice, speed and spin.
export function applyCycle(pose, track, hit, age) {
  const fore = hit.hand > 0,
    ma = track > 0
  const clip = cycles[(ma ? 'blue' : 'black') + (fore ? 'Fore' : 'Back')]
  const power = hit.power ?? 0.45
  const loop = /拉|弧圈|扑正手|爆冲/.test(hit.label ?? '')
  const timing = fore ? (loop ? (ma ? 1 : 1.055) : 1.13) : ma ? 1.08 : 1.19
  const time = age * timing
  const f = sample(clip, time)
  const w = (1 - smooth(time, fore ? 0.17 : 0.125, fore ? 0.36 : 0.3)) * (0.64 + 0.36 * power)
  const wind = 1 - smooth(time, -0.17, 0)
  const turn = smooth(time, -0.125, 0.097)
  const push = smooth(time, -0.17, 0.052)
  const size = fore ? (loop ? 1 : 0.74) : 0.85
  const rotation = fore ? clamp(f.shoulders, -1.29, 0.82) * size : clamp(f.shoulders, -0.38, 0.38)
  pose.shoulders = mix(pose.shoulders, rotation, w * 0.65)
  pose.hips = mix(pose.hips, clamp(f.hips, -0.85, 0.59) * size, w * 0.48)
  pose.lean = mix(pose.lean, clamp(f.pitch, -0.76, ma ? -0.395 : -0.46), w * 0.62)
  pose.shift.x += clamp(f.lateral, -0.135, 0.135) * 0.23 * w
  pose.shift.y += clamp(f.height, -0.065, 0.06) * 0.34 * w
  pose.shift.z -= w * (fore ? 0.038 : 0.055) * push
  // A compact receiver keeps the free hand below the chest. In the long
  // forehand the free arm leads the turn, then folds towards the ribs.
  const free = f.balance
  free.x = clamp(free.x, -0.5, fore ? 0.23 : -0.1)
  free.y = clamp(free.y, 0.12, 0.49)
  free.z = clamp(free.z, -0.58, -0.145)
  pose.balance.lerp(free, smooth(f.balanceConfidence, 0.25, 0.88) * 0.65 * w)
  if (fore) {
    pose.balance.x += (0.08 * wind - 0.04 * turn) * w
    pose.balance.y += 0.054 * wind * w
  }
  const read = smooth(f.wristConfidence, 0.4, 0.92)
  const reach = fore ? 0.64 : 0.32
  const delta = f.hand.clampLength(0, reach)
  // Use the wrist arc outside the contact window. The hand is not the
  // paddle centre, especially on a forehand finishing above the head.
  const arc = smooth(Math.abs(time), 0.012, 0.105) * read * w
  pose.path.lerp(delta, arc * (fore ? 0.26 : 0.32) * size)
  const finish = smooth(time, 0, 0.145) * (1 - smooth(time, 0.17, 0.32))
  if (fore) {
    pose.path.x += (ma ? 0.04 : -0.098) * finish * w
    pose.path.y += (ma ? 0.048 : -0.026) * finish * w
    pose.path.z += (0.082 * wind - 0.075 * finish) * w
    // The two brush directions meet at the same point. Load lower on a
    // slow spinny opener; carry the fast drive further through the ball.
    if (/高调|拉下旋/.test(hit.label)) {
      pose.path.y += 0.078 * finish - 0.094 * wind
      pose.shift.y -= 0.041 * wind
      pose.path.z -= 0.085 * wind
    } else if (/前冲|爆冲/.test(hit.label)) {
      pose.path.y += 0.071 * wind - 0.096 * finish
      pose.path.z -= 0.106 * finish
      pose.shoulders += 0.095 * turn * w
    }
  } else {
    pose.path.z -= (ma ? 0.121 : 0.088) * finish * w
    pose.path.y += (ma ? -0.018 : 0.045) * finish * w
  }
  // The finger axis estimates the handle elevation, not the rubber normal.
  // Keep pronation independent so incoming spin still changes the blade.
  const tip = clamp(f.fingers.y, -0.88, 0.95)
  const elevation = fore
    ? mix(-0.61 * wind, ma ? 0.96 : 0.59, finish) + tip * 0.23
    : -0.28 * wind + 0.21 * finish + tip * 0.21
  const azimuth = fore
    ? 0.3 + 0.48 * wind + (ma ? 1.08 : 1.55) * finish
    : -0.43 - 0.19 * wind - (ma ? 1.13 : 0.88) * finish
  const brush = /前冲|爆冲/.test(hit.label) ? -0.13 : /高调|拉下旋/.test(hit.label) ? 0.12 : 0
  const face = (loop ? -0.31 : -0.16) + 0.13 * wind - 0.11 * finish + brush
  pose.orientation.slerp(racket(hit.hand, face, azimuth, elevation), w * (0.34 + 0.48 * arc))
  const elbow = f.elbow
  elbow.y = Math.min(-0.3, elbow.y)
  elbow.x = clamp(elbow.x, 0.12, 0.93)
  pose.elbow.lerp(elbow.normalize(), w * read * (fore ? 0.35 : 0.58)).normalize()
  pose.neck = f.neck.normalize()
  pose.neck.y = clamp(pose.neck.y, 0.38, 0.95)
  pose.neck.z = Math.min(pose.neck.z, -0.35)
  pose.neck.x = clamp(pose.neck.x, -0.48, 0.48)
  pose.neck.normalize()
  pose.knees = f.knees.map((k, i) => {
    const s = i ? 1 : -1
    return v(s * clamp(k.x * s, 0.15, 0.6), 0, -1).normalize()
  })
  pose.drive = w * (fore ? push : turn) * (1 - smooth(time, 0.11, 0.34))
}
