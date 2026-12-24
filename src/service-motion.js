import { Vector3, MathUtils, Matrix4, Quaternion } from 'three'
import { clamp, mix } from './physics.js'
import { handDrop, palmGap, serveCrouch, serveHoldY, styles, tossHeight, zone } from './motion.js'
const v = (...args) => new Vector3(...args)
const smooth = MathUtils.smoothstep

// Both demonstration views share the same release, apex and contact.
const demoCharge = 0.58
const height = tossHeight(demoCharge)
const initial = Math.sqrt(19.62 * height)
export const demoFlight = (initial + Math.sqrt(initial ** 2 - 19.62 * (zone.ideal - serveHoldY))) / 9.81
export function demoServe(age) {
  const t = Math.max(0, age + demoFlight)
  const rise = t * (initial - 4.905 * t)
  return {
    phase: t === 0 ? 'ready' : 'toss',
    charge: demoCharge * clamp(1 + (age + demoFlight) / 0.45, 0, 1),
    y: serveHoldY + rise,
    vy: t === 0 ? 0 : initial - 9.81 * t,
    progress: rise / height,
  }
}

// Local +Y points along the handle, +Z out of the red rubber. Set the
// roll explicitly: projecting a requested spin onto a hanging racket
// made the rubber flip when the handle passed through that direction.
function grip(axis, red) {
  const y = axis.normalize()
  const x = y.clone().cross(red).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)))
}

// Local -Z is the thumb (black) side of the shakehand grip. The hand
// first comes in, then accelerates out through contact. Keep the black
// face leading, including while opening for underspin.
export function hookRacket(time, top, side) {
  const brush = smooth(time, -0.16, -0.012)
  const finish = smooth(time, 0.01, 0.174)
  const yaw = 0.36 + 0.29 * brush + 0.1 * clamp(side / 100, -1, 1) - 0.24 * finish
  const tip = mix(-0.37, 0.23, brush) + finish * 0.51
  const axis = v(Math.sin(yaw), Math.tan(tip), -Math.cos(yaw)).normalize()
  const red = v(Math.cos(yaw), 0, Math.sin(yaw))
  const open = top < 0 ? clamp(-top / 118, 0, 0.96) : -clamp(top / 310, 0, 0.31)
  red.applyAxisAngle(axis, Math.asin(open) * (0.64 + 0.36 * brush) * (1 - 0.75 * finish))
  return grip(axis, red)
}

// Anchor the wrist (not the blade centre). A short tap finishes drawing
// during the ascent. Holding Space finishes more of that arc in the hand.
export function serviceDraw(kind, compact, charge, beat, time) {
  const lift = smooth(beat.progress, 0, 0.82)
  const load = mix(1 - (1 - clamp(charge, 0, 1)) ** 2, 1, lift)
  const hook = kind === 2
  const weight = 1 - smooth(time, hook ? -0.225 : -0.21, hook ? -0.052 : -0.07)
  const fold = smooth(beat.progress, 0.77, 1.59)
  if (!hook) {
    // Side opener: the red side is visible from behind the right
    // shoulder. Raise the tip, then roll the black side into the ball.
    const wrist = v(0.375, 1.066, -0.12).lerp(compact ? v(0.368, 1.204, 0.116) : v(0.34, 1.252, 0.138), load)
    wrist.y += 0.045 * lift - 0.051 * fold
    wrist.z += 0.022 * lift - 0.046 * fold
    const axis = v(0.72, 0.31, -0.63).lerp(v(0.38, 0.854, -0.36), load)
    axis.lerp(v(0.694, 0.55, -0.54), fold)
    return {
      wrist,
      weight,
      load,
      orientation: grip(axis, v(0.51, 0.06, 0.86)),
      pole: v(0.32, -0.82, 0.74)
        .lerp(v(0.26, -0.65, 0.92), load)
        .normalize(),
    }
  }
  // Right-handed mirror of the end-line view (27.0–28.9 s).
  // Dip below the palm and pull the grip past the playing hip.
  const wrist = v(0.195, 0.93, -0.209).lerp(v(0.236, 0.925, 0.225), load)
  wrist.y -= Math.sin(Math.PI * load) * 0.052
  // The arm trails the toss. Shorten the arc on a low toss so the
  // forearm has time to come back around without snapping at the elbow.
  const trail = smooth(beat.progress, 0.18, 0.946)
  const wrap = smooth(beat.progress, 0.85, 1.729)
  const short = smooth(time, -0.315, -0.165)
  wrist
    .lerp(v(0.137 + 0.228 * short, 1.445 - 0.068 * short, 0.289 - 0.099 * short), trail)
    .lerp(v(0.552, 0.984, -0.012), wrap)
  // The elbow leads. Circle outside the shoulder on the way up,
  // then fold the grip back towards the rear shoulder.
  wrist.x += 0.157 * Math.sin(Math.PI * trail)
  wrist.z -= 0.078 * Math.sin(Math.PI * trail)
  const axis = v(0.121, -0.18, -0.97).lerp(v(0.335, -0.73, -0.58), load)
  axis.lerp(v(0.94, 0.11, -0.38), lift).lerp(v(0.32, -0.413, -0.86), fold)
  const pole = v(0.55, -0.89, 0.75).lerp(v(0.27, -0.76, 1.34), load)
  pole.lerp(v(-0.74, 0.27, 1.46), trail).lerp(v(0.23, -0.37, 1.12), wrap)
  const red = v(0.95, -0.32, 0.37).lerp(v(0.85, -0.19, 0.48), lift)
  red.lerp(v(0.86, -0.33, 0.41), fold)
  return { wrist, weight, load, orientation: grip(axis, red), pole: pole.normalize() }
}

// The hook loads over the racket-side foot before the lead foot plants.
// Fold the ribcage over the hips through the strike. The head follows
// the resulting collar, with the same spine in both visibility modes.
export function hookTransfer(body, beat, time, compact) {
  const settle = 1 - smooth(time, 0.049, 0.329)
  const descend = smooth(time, -0.316, 0.04)
  const lift = smooth(beat.progress, 0.12, 0.94)
  const lead = lift * (1 - descend)
  const reach = smooth(time, -0.09, 0.126)
  const hinge = 1.08 - 0.377 * lift + 0.452 * descend
  body.rotation.x = mix(body.rotation.x, -hinge, settle)
  body.rotation.z = mix(body.rotation.z, 0.35 - 0.04 * lift + 0.124 * descend, settle)
  body.position.x = mix(body.position.x, -0.041 + 0.004 * lead - 0.071 * reach - 0.269 * (1 - lift), settle)
  body.position.y = mix(
    body.position.y,
    (compact ? 0.738 : 0.76) + 0.026 * lead - 0.004 * (1 - lift) - 0.038 * descend,
    settle,
  )
  body.position.z = mix(body.position.z, 0.091 + 0.009 * lead - 0.128 * descend - 0.05 * reach, settle)
}

// Use velocity to disambiguate the apex. A rounded height just below
// the top gave two different hand positions on consecutive frames.
export function tossPhase(ball, toss) {
  if (ball.vy === 0 && toss <= 0) return 0
  // With a low release the ball reaches the striking zone before falling
  // all the way back to the palm. Finish the recorded downswing there.
  const origin = ball.originY ?? serveHoldY
  const base = ball.vy < 0 && origin < serveHoldY ? zone.ideal : origin
  const launch = Math.sqrt(ball.vy ** 2 + 19.62 * Math.max(0, ball.y - base))
  return clamp(1 - ball.vy / Math.max(0.01, launch), 0, 2)
}

// Time through the toss is linear, unlike height. Height alone is
// ambiguous on descent, and behaves badly with a high toss.
export function serviceBeat(capture, serving, ball, toss, stance, compact, wind) {
  const { strikeTime: t } = capture
  const progress = serving ? tossPhase(ball, toss) : 2
  const lift = smooth(progress, 0, 0.73)
  const load = smooth(progress, 1, 1.89)
  const push = smooth(t, -0.125, 0.126)
  const relax = smooth(t, 0.095, 0.354)
  // Replant over the left shoe before turning through the contact.
  const drive = (load * 0.64 + push * 0.36) * (1 - relax)
  const sink = (1 - lift) * (0.042 + 0.038 * wind) + load * 0.091 * (1 - push)
  const clear = stance === 2 ? smooth(progress, 0.722, 2) : smooth(progress, 0.37, 1.48)
  const open = 1 - smooth(progress, 0.46, 1.49)
  const rise = smooth(progress, 0, 0.48) * (1 - smooth(progress, 0.48, 1.46))
  const palm = v(styles[stance].offset, serveHoldY - palmGap, -0.46)
  // Lift the palm first, then sweep to the non-playing side and fold
  // towards the ribs. Never use the descending ball as an arm target.
  const side = stance === 0,
    hook = stance === 2
  const out = side ? v(0.035, 1.09, -0.607) : v(hook ? -0.392 : -0.408, 1.075, -0.414)
  const fold = side ? v(-0.224, 1.103, -0.477) : v(-0.31, 1.069, -0.38)
  palm.lerp(out, clear).lerp(fold, smooth(t, -0.095, 0.139))
  palm.y += rise * (compact ? 0.164 : 0.191)
  palm.z -= rise * 0.038
  if (hook) {
    const tossReach = smooth(progress, 0, 0.77) * (1 - smooth(progress, 0.65, 1.69))
    // Energy stays constant on both halves of the toss. A high
    // release leaves time to extend the empty palm before clearing it.
    const height = ball.y - (ball.originY ?? serveHoldY) + ball.vy ** 2 / 19.62
    const tall = smooth(height, 0.35, 0.74)
    const reach = smooth(progress, 0, 0.86) * (1 - smooth(progress, 0.86, 1.73))
    palm.x += mix(0.159 * tossReach, 0.43 * reach, tall)
    palm.z += mix(-0.016 * tossReach, 0.152 * reach, tall)
    palm.y += mix(0.074 * tossReach, 0.318 * reach, tall) - 0.128 * clear
    palm.x += (0.039 - 0.1 * smooth(t, -0.16, -0.015)) * clear
  }
  const rotY = mix(side ? -1.09 : stance === 1 ? 0.25 : -0.84, side ? -0.25 : 0.48, clear)
  const rotZ = -1.32 * (1 - open)
  return { progress, lift, drive, sink, push, clear, palm, rotY, rotZ, open, relax }
}

export function serveEyes(kind) {
  const side = kind === 0
  return {
    yaw: side ? 1.445 : kind === 1 ? -0.285 : kind === 2 ? 1.43 : 1.047,
    x: side ? -0.095 : kind === 1 ? 0.061 : kind === 2 ? -0.18 : -0.049,
    z: side ? -0.238 : kind === 2 ? -0.227 : -0.098,
    duration: side || kind === 2 ? 0.392 : 0.305,
  }
}

// The initial view looks along the short edge of the table. Follow
// elevation independently of azimuth, then turn back into the rally.
export function serveCamera(camera, player, ball, kind, toss, age, setup, direction = 1) {
  if (!setup && (age < 0 || age >= 0.4)) return
  const s = styles[kind],
    side = kind === 0
  const eyes = serveEyes(kind)
  const returnView = setup ? 0 : smooth(age, 0, eyes.duration)
  const weight = 1 - returnView
  const rise = setup ? toss : 0
  const tilt = eyes.yaw
  const x = player.x + eyes.x * direction
  const z = player.z + eyes.z
  const dip = setup ? handDrop * serveCrouch(player.crouch, toss, ball.vy) : 0
  const eyeHeight = 1.377 + (kind === 1 ? -0.059 : 0) + 0.063 * rise - dip
  const d = Math.hypot(s.offset - eyes.x, player.z - 0.46 - z)
  const pitch = Math.atan2((setup ? ball.y : player.swing.y) - eyeHeight, d)
  // The low hook draw would otherwise sit underneath the power meter.
  const lowHand = kind === 2 && setup ? 0.16 * (1 - smooth(tossPhase(ball, toss), 0, 0.85)) : 0
  const turn = setup && ball.vy < 0 ? smooth(1 - rise, 0.48, 1) : setup ? 0 : 1
  const front = camera.rotation.y
  const angle = -tilt + turn * (side ? 0.27 : kind === 1 ? -0.053 : kind === 2 ? 0.36 : 0.1)
  camera.position.lerp(v(x, eyeHeight, z), weight)
  camera.rotation.set(
    mix(camera.rotation.x, pitch * 0.85 - 0.045 - lowHand, weight),
    mix(front, angle * direction, weight),
    0,
    'YXZ',
  )
  camera.fov = mix(camera.fov, 76 + Math.max(0, 1.32 - camera.aspect) * 25, weight)
}
