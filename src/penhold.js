import * as T from 'three'
import { clamp, mix } from './physics.js'
import { racket } from './strokes.js'

const v = (...xyz) => new T.Vector3(...xyz)
const smooth = T.MathUtils.smoothstep

// Local +Y points to the tip. On a traditional backhand it points left
// through a hanging guard, keeping the playing face (-Z) towards the ball.
export const penOrientation = (hand, open, yaw, tip) =>
  racket(1, open, yaw, hand > 0 ? tip : -Math.PI - tip)

// Two cubic segments share a velocity at the strike. Distances are metres
// in the player's frame, +X to the racket side, -Z towards the net.
function sweep(back, point, end, age, before, after) {
  const loading = age < 0
  const duration = loading ? before : after
  const u = clamp(Math.abs(age) / duration, 0, 1)
  const tangent = end.clone().sub(back).multiplyScalar(1.65 / (before + after))
  return point.clone().lerp(loading ? back : end, smooth(u, 0, 1))
    .addScaledVector(tangent, (loading ? -1 : 1) * duration * u * (1 - u) ** 2)
}

// Relative beats from BV1mkEgzuEkc 69.33–70.08 and BV1564y1S7mp
// 59.89–60.89. Retarget the hand path to each actual contact and let the
// athlete rig solve the wrist, elbow and feet for each body and handedness.
export function penPath(pose, hit, age, dx, depth, track) {
  const { hand, power = 0.5, label = '', y } = hit
  const compact = track < 0
  const fore = hand === 1
  const attack = label === '直板反手攻'
  const block = !fore && !attack
  const loop = fore && /拉|弧圈|扑正手|爆冲/.test(label)
  const before = block ? 0.094 : attack ? 0.165 : loop ? 0.171 : 0.137
  const after = block ? 0.087 : attack ? 0.125 : loop ? 0.161 : 0.128
  const load = smooth(-age, 0, before)
  const finish = smooth(age, 0, after)
  const recover = smooth(age, after + (block ? 0.008 : 0.021), block ? 0.24 : 0.35)
  const strength = 0.68 + 0.32 * power
  const hip = smooth(age, -before, after * 0.35)
  const turn = smooth(age, -before * 0.65, after * 0.72)
  const low = compact ? 0.044 : 0
  const point = v(dx, y, -depth)
  let back, end, opening, yaw, tip
  if (fore) {
    // Load the racket-side leg. The hip starts opening while the blade
    // still trails the shoulder. Extend forward and fold above the brow.
    back = v(0.5 + 0.16 * power, Math.max(0.61, y - (loop ? 0.31 : 0.13) * strength),
      (loop ? 0.16 : 0.06) - low)
    end = v(loop ? -0.035 : 0.085, (loop ? 1.53 : 1.36) - low, loop ? -0.49 : -0.59)
    pose.shift.set(mix(0.111, -0.092, hip), -0.083 * load + 0.024 * finish, -0.05 * turn).multiplyScalar(strength)
    pose.hips = mix(-0.59, 0.37, hip) * strength
    pose.shoulders = mix(-0.93, 0.77, turn) * strength
    pose.lean = -0.44 - 0.23 * load + 0.12 * finish
    pose.roll = 0.13 * load - 0.09 * finish
    pose.elbow.set(0.68, -0.76 + 0.36 * finish, 0.29 - 1.08 * turn).normalize()
    pose.free.set(-0.08 * turn, 0.13 * load, -0.095 * load)
    opening = (loop ? -0.29 : -0.17) + 0.14 * load - 0.12 * finish
    yaw = 0.23 - 0.64 * load + 0.7 * finish
    tip = -0.53 - 0.22 * load + 0.82 * finish
  } else if (attack) {
    // Traditional single-sided attack. Carry the elbow across the torso,
    // press from the waist, then extend out to the racket side.
    back = v(-0.43, Math.max(0.73, y - 0.17), -0.295)
    end = v(0.565, 1.455 - low, -0.706)
    pose.shift.set(mix(-0.108, 0.168, hip), -0.065 * load, -0.092 * turn)
    pose.hips = mix(0.43, -0.35, hip)
    pose.shoulders = mix(0.73, -0.65, turn)
    pose.lean = -0.51 - 0.13 * load
    pose.roll = 0.14 * load - 0.23 * finish
    pose.elbow.set(0.86, -0.24 - 0.29 * finish, -0.65 + 0.55 * turn).normalize()
    pose.free.set(-0.19 * turn, 0.18, 0.15 * turn)
    opening = -0.2 + 0.19 * load - 0.18 * finish
    // Only after release does the forearm turn far enough to expose
    // the unglued back to the opponent. The trailing foot lifts in balance.
    yaw = -0.17 + 0.62 * load - 1.68 * finish
    tip = -0.29 + 0.21 * load + 1.22 * finish
    pose.trailLift = smooth(age, -0.07, 0.115) * strength
  } else {
    // Push-block: set the forearm in front, meet the rise with a quiet
    // wrist, and make the punch longer only when the player adds effort.
    back = v(dx - 0.035, y - 0.02, -Math.max(0.325, depth - 0.105))
    end = v(dx + 0.048 + power * 0.06, y + 0.021 + power * 0.048, -Math.min(0.75, depth + 0.082 + power * 0.084))
    pose.shift.set(-0.025 * load, -0.018, -0.036 * turn)
    pose.hips = mix(0.11, -0.045, hip)
    pose.shoulders = mix(0.23, -0.11, turn)
    pose.lean = -0.48
    pose.elbow.set(0.77, -0.41, -0.59).normalize()
    pose.free.set(-0.05, 0.03, 0.02)
    opening = -0.13 + 0.044 * load - 0.054 * finish
    yaw = -0.18 + 0.14 * load - 0.16 * finish
    tip = -0.31 - 0.08 * load + 0.05 * finish
  }
  const target = sweep(back, point, end, age, before, after)
  target.lerp(v(0.13, 0.96 - low, -0.56), recover)
  pose.path.copy(target.sub(point))
  pose.armWeight = pose.weight * (1 - recover)
  pose.weight *= 1 - recover
  pose.raisedElbow = true
  pose.knees = [v(-0.28, 0, -1), v(0.37 + load * 0.19, 0, -1)]
  pose.drive = block ? 0.1 : strength * hip
  pose.orientation.copy(penOrientation(hand, opening, yaw, tip))
}

// Preserve the authored short-ball, chop and smash paths. Undo the
// shakehand face swap, then rotate only inside the blade plane.
export function penSpecial(pose, hand) {
  if (hand < 0) pose.orientation.multiply(new T.Quaternion().setFromAxisAngle(v(0, 1, 0), Math.PI))
  pose.orientation.multiply(new T.Quaternion().setFromAxisAngle(v(0, 0, 1), -0.41 * hand))
}
