import { tossPhase } from './service-motion.js'
import * as T from 'three'
import recordings from '../assets/serves.json' with { type: 'json' }
import { clamp, mix } from './physics.js'

const vector = (xyz) => new T.Vector3().fromArray(xyz).multiplyScalar(0.001)
const smooth = T.MathUtils.smoothstep
const up = new T.Vector3(0, 1, 0)
const yaw = (line) => Math.atan2(-line.z, line.x)

function frame(clip, index) {
  const i = Math.floor(clamp(index, 0, clip.frames.length - 1))
  const j = Math.min(i + 1, clip.frames.length - 1)
  const a = clamp(index - i, 0, 1)
  const joints = new Map(
    clip.joints.map((id, k) => [id, vector(clip.frames[i][k]).lerp(vector(clip.frames[j][k]), a)]),
  )
  return (id) => joints.get(id).clone()
}
const midpoint = (sample, a, b) => sample(a).lerp(sample(b), 0.5)

export function serveRecording(kind, track = 1) {
  return (
    recordings[
      kind === 2 ? 'hook' : kind === 1 ? 'back' : kind === 3 ? 'axe' : track < 0 ? 'sideBlack' : 'side'
    ] ?? recordings.side
  )
}

// The fingers establish the direction of the hand and therefore the handle.
// Pose landmarks estimate the finger positions; the racket face remains
// controlled by the real-time spin input.
function handleAxis(sample, clip) {
  if (![16, 18, 20, 22].every((id) => clip.joints.includes(id))) return null
  return sample(18)
    .add(sample(20))
    .add(sample(22))
    .multiplyScalar(1 / 3)
    .sub(sample(16))
    .normalize()
}

export function measuredRacket(axis, top, side, hand = 1) {
  if (!axis || axis.lengthSq() < 0.5) return null
  const y = axis.clone().normalize()
  const opening = top < 0 ? clamp(-top / 115, 0, 0.992) : -clamp(top / 310, 0, 0.3)
  const face = new T.Vector3(
    (0.35 + side * 0.003) * (1 - 0.65 * Math.max(0, opening)),
    opening,
    -Math.sqrt(Math.max(0.15, 1 - opening * opening)),
  )
  if (hand > 0) face.negate() // Local -Z is the forehand rubber.
  const z = face.addScaledVector(y, -face.dot(y))
  if (z.lengthSq() < 0.025) z.set(0, 1, 0).addScaledVector(y, -y.y)
  if (z.lengthSq() < 0.025) z.set(1, 0, 0).addScaledVector(y, -y.x)
  z.normalize()
  const x = y.clone().cross(z).normalize()
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z))
}

// Independently retime the four observed phases around the actual ball apex
// and contact. For a replay the exact frame interval is available directly.
export function capturedServe(kind, plan, wind, ball, toss, swing, age, track = 1) {
  const clip = serveRecording(kind, track)
  if (!clip || age > 0.72) return null
  // Do not squeeze the entire pre-serve recording into the first few
  // centimetres of the toss, especially on a low, quick serve.
  const readyFrame = mix(Math.max(0, clip.toss - 4), clip.toss - 1, clamp(wind * 0.8, 0, 1))
  let index
  if (Number.isFinite(plan?.previewAge)) index = clip.contact + plan.previewAge * clip.fps
  else if (swing) index = clip.contact + age * clip.fps
  else if (plan?.phase === 'ready' || (ball.vy === 0 && toss === 0)) index = readyFrame
  else if (ball.vy >= 0) {
    // Hook preparation already blends independently during the lift.
    const release =
      kind === 2 ? clip.toss : mix(readyFrame, clip.toss, smooth(tossPhase(ball, toss), 0, 0.75))
    index = release + (clip.apex - clip.toss) * tossPhase(ball, toss)
  } else index = mix(clip.apex, clip.contact, tossPhase(ball, toss) - 1)

  const guided = kind === 0 || kind === 2
  // Map the recording to the current toss. A high toss should extend the
  // windup, not leave the racket hovering on the ball for half a second.
  const elapsed = (index - clip.contact) / clip.fps
  const strikeTime = swing
    ? age
    : Number.isFinite(plan?.previewAge)
      ? plan.previewAge
      : ball.vy !== 0 || toss > 0
        ? -Math.max(0, (ball.vy + Math.sqrt(Math.max(0, ball.vy ** 2 + 19.62 * (ball.y - (plan?.contactY ?? 1.135))))) / 9.81)
        : -1
  const original = frame(clip, index),
    contact = frame(clip, clip.contact)
  let sample = original
  if (kind === 0) {
    // Keep the starting left shoulder toward the opponent. Rotate the
    // complete measured pose together, including feet and both wrists,
    // then release that correction as the player turns into contact.
    const turn = Math.atan2(
      Math.sin(-Math.PI / 2 - yaw(original(12).sub(original(11)))),
      Math.cos(-Math.PI / 2 - yaw(original(12).sub(original(11)))),
    )
    const factor = 1 - smooth(index, clip.toss, clip.contact)
    const origin = midpoint(original, 23, 24)
    sample = (id) =>
      original(id)
        .sub(origin)
        .applyAxisAngle(up, turn * factor)
        .add(origin)
  }
  const hip = midpoint(sample, 23, 24)
  const shoulders = midpoint(sample, 11, 12)
  const chest = shoulders.clone().sub(hip)
  const shoulderYaw = yaw(sample(12).sub(sample(11)))
  const hipYaw = yaw(sample(24).sub(sample(23)))
  const local = chest.clone().applyAxisAngle(up, -shoulderYaw)
  const contactHip = midpoint(contact, 23, 24)
  const contactHead = midpoint(contact, 7, 8)
  const legs = [-1, 1].map((s, i) => {
    const h = sample(23 + i),
      knee = sample(25 + i),
      foot = sample(27 + i)
    const pole = knee.clone().sub(h.clone().lerp(foot, 0.5)).normalize()
    return { foot, pole, yaw: Math.atan2(-(sample(31 + i).x - foot.x), -(sample(31 + i).z - foot.z)) }
  })
  const armPole = (side) =>
    sample(side === 1 ? 14 : 13)
      .sub(sample(side === 1 ? 12 : 11))
      .normalize()
  const recovery = swing ? 1 - (guided ? smooth(age, 0.13, 0.395) : smooth(age, 0.36, 0.72)) : 1
  const nearContact = guided
    ? 1 - smooth(Math.abs(strikeTime), 0, 0.145)
    : 1 - smooth(Math.abs(index - clip.contact), 0, 6)
  let axis = handleAxis(sample, clip),
    contactAxis = handleAxis(contact, clip)
  if (kind === 2 && contactAxis) {
    // The blade is slightly above the grip at frame 878 in the video.
    // Pose estimates track fingers, so correct the blade's small upward
    // angle at impact from the observed racket centre.
    contactAxis.y = Math.max(contactAxis.y, 0.21)
    contactAxis.normalize()
    axis?.lerp(contactAxis, nearContact * 0.88).normalize()
  }
  return {
    index,
    clip,
    recovery,
    guided,
    strikeTime,
    elapsed,
    hip,
    shoulderYaw,
    hipYaw,
    lean: clamp(Math.atan2(local.z, local.y), -1.22, 0.2),
    roll: clamp(-Math.atan2(local.x, local.y), -0.48, 0.48),
    contactHip,
    contactHead,
    head: midpoint(sample, 7, 8),
    wrist: sample(16),
    contactWrist: contact(16),
    axis,
    contactAxis,
    neck: midpoint(sample, 7, 8).sub(shoulders).normalize(),
    free: sample(15),
    leftPole: armPole(-1),
    rightPole: armPole(1),
    legs,
    // Head is a child of the neck. Only the torso/hip may move to occlude.
    nearContact,
  }
}
