import * as T from 'three'
import { serveHoldY } from './motion.js'

const v = (...args) => new T.Vector3(...args)
const { smoothstep: smooth, lerp: mix } = T.MathUtils

// The motion capture permits the two shoulders to translate independently.
// Carry its centre and orientation onto the fitted clavicles, then
// transport each elbow's bend plane about the same fixed wrist target.
export function fitShoulders(limbs, chest, neck, hook, sideBend, bat, free, armScale = 1) {
  const { shoulder: left } = limbs[0].joints
  const span = v().subVectors(limbs[1].joints.shoulder, left)
  const radius = 0.167 + 0.005 * smooth(span.length(), 0.422, 0.52)
  span.normalize()
  // Lower the near clavicle as the chin comes forward. A simple twist
  // about the spine can put the sleeve against the player's ear.
  span.lerp(v(0.014, 0.25, 1).normalize(), sideBend * 0.87).normalize()
  const deviation = neck.dot(span)
  const compression = deviation - 0.232 * Math.tanh(deviation / 0.232)
  span.addScaledVector(neck, -compression).normalize()
  for (const { s, joints, hand } of limbs) {
    const { shoulder, elbow, wrist } = joints
    const ray = v().subVectors(wrist, shoulder).normalize()
    const pole = v().subVectors(elbow, shoulder)
    pole.addScaledVector(ray, -ray.dot(pole)).normalize()
    shoulder.copy(chest).addScaledVector(span, s * radius)
    const axis = v().subVectors(wrist, shoulder)
    let reach = Math.max(0.001, axis.length())
    axis.multiplyScalar(1 / reach)
    // Slow down before lockout. Once the ball is away, the racket and
    // hand must finish together on the shoulder's reachable arc.
    // Apply the extension limit in the player's own arm lengths. A long
    // arm needs the same bend at a proportionally greater reach.
    const over = reach - 0.518 * armScale
    if (s > 0 && free && over > 0) {
      const slack = 0.032 * armScale
      const retract = (over - slack * Math.tanh(over / slack)) * free
      reach -= retract
      wrist.addScaledVector(axis, -retract)
      hand.position.copy(wrist)
      bat.position.addScaledVector(axis, -retract)
    }
    pole.applyQuaternion(new T.Quaternion().setFromUnitVectors(ray, axis))
    if (s > 0 && hook) {
      // The wrist passes from behind the shoulder to in front of it.
      // Transport the bend around that arc to avoid the pole singularity
      // when the handle nearly touches the sleeve.
      const turn = v(-axis.z, 0, axis.x).normalize()
      const down = v().crossVectors(axis, turn).normalize()
      turn.lerp(down, 0.305).normalize()
      const bend = new T.Quaternion().setFromUnitVectors(pole.normalize(), turn)
      pole.applyQuaternion(new T.Quaternion().slerp(bend, hook))
    }
    const scale = Math.max(armScale, reach / 0.552)
    const upper = 0.287 * scale,
      lower = 0.27 * scale
    const straight = T.MathUtils.clamp(
      (reach * reach + upper * upper - lower * lower) / (2 * reach),
      0,
      upper,
    )
    elbow
      .copy(shoulder)
      .addScaledVector(axis, straight)
      .addScaledVector(pole, Math.sqrt(Math.max(0, upper * upper - straight * straight)))
  }
}

// Axis Z is normal to the rubber. Rotating about it changes the direction
// of the handle without changing the shot's spin or the contact plane.
export function seatGrip(bat, pen, kind, hand, t, pose, shot = '') {
  if (kind != null) {
    if (kind === 2 && pen && hand > 0) {
      bat.rotateZ(-0.69 * (1 - smooth(Math.abs(t), 0.034, 0.153)))
    } else if (kind === 3 && hand > 0) {
      const sweep = smooth(t, pen ? -0.053 : 0.025, pen ? 0.093 : 0.128) * (1 - smooth(t, 0.171, 0.315))
      bat.rotateZ((pen ? -1.12 : -0.66) * sweep)
    } else if (kind === 1 && pen && hand < 0) {
      bat.rotateZ(-0.56 * smooth(t, -0.36, -0.165) * (1 - smooth(t, -0.085, 0.085)))
    }
  } else if (pose) {
    if (hand < 0) {
      if (pen) {
        const push = /搓球|劈长|摆短|削球/.test(shot)
        const flick = shot === '反手拧拉'
        const roll = push ? -0.98 : flick ? -0.91 : -0.385
        bat.rotateZ(
          roll *
            pose.armWeight *
            (1 - smooth(t, push || flick ? 0.015 : -0.06, push || flick ? 0.188 : 0.093)),
        )
      }
    } else {
      const roll = pen
        ? mix(-0.75, 0.59, smooth(t, -0.18, 0.037))
        : shot.includes('扣杀')
          ? 0.738
          : shot === '扑正手'
            ? 0.68
            : 0.56
      bat.rotateZ(roll * pose.armWeight)
    }
  }
  if (pose && pen && kind == null) {
    const brush = smooth(t, -0.154, -0.044) * (1 - smooth(t, 0.045, 0.161))
    const tilt =
      hand > 0
        ? shot === '削球'
          ? 0.866
          : /搓球|摆短|劈长/.test(shot)
            ? 0.47
            : 0
        : /扣杀|放高球/.test(shot)
          ? 0.565
          : 0
    bat.rotateZ(-tilt * brush)
  }
}

// Short shots start over the end line, in front of the shirt. The
// racket centre stays on the incoming ball at t=0. Lead the elbow out
// on low lobs and let a reaching forehand finish in front of the face.
export function shapeReturn(h, off, stroke, t, pose, pen, elbow) {
  const label = stroke.label ?? ''
  const load = pose.armWeight * smooth(-t, 0.002, 0.093)
  const through = pose.armWeight * smooth(t, 0.009, 0.087) * (1 - smooth(t, 0.172, 0.32))
  if (/搓球|劈长|摆短/.test(label)) {
    const short = label === '摆短'
    const depth = short ? 0.648 : 0.571
    const target = stroke.hand > 0 ? 0.31 : pen ? -0.115 : -0.071
    h.lerp(v(target, stroke.y + 0.066, -depth).sub(off), load)
    h.z -= 0.054 * load
    elbow.lerp(v(0.73, -0.61, -0.38), load).normalize()
  } else if (label.includes('挑打')) {
    h.lerp(v(0.404, stroke.y - 0.036, -0.505).sub(off), load)
  } else if (label === '削球') {
    h.lerp(v(stroke.hand > 0 ? 0.48 : -0.287, stroke.y + 0.285, -0.476).sub(off), load)
    h.z -= 0.084 * load
    h.x += 0.109 * smooth(t, 0.033, 0.132) * (1 - smooth(t, 0.177, 0.274))
    h.z -= 0.194 * smooth(t, 0.005, 0.061) * (1 - smooth(t, 0.168, 0.239))
    h.y += 0.072 * smooth(t, 0.138, 0.247) * (1 - smooth(t, 0.278, 0.38))
    elbow.lerp(v(0.68, -0.73, -0.26), pose.armWeight).normalize()
  } else if (label === '上步拧拉') {
    h.z -= 0.084 * load
  } else if (label === '放高球') {
    h.x += 0.171 * load * stroke.hand
    h.z -= 0.036 * load
  } else if (label === '扑正手') {
    h.x += 0.151 * load
    h.y += 0.062 * load
    h.z -= 0.162 * through
    h.x += 0.057 * through
  }
  if (stroke.hand > 0 && /搓球|劈长|摆短/.test(label)) {
    // The push ends above the tabletop, even with a short penhold blade.
    h.y += 0.116 * smooth(t, 0.007, 0.086) * (1 - smooth(t, 0.224, 0.35))
  }
  if (stroke.hand < 0 && label === '放高球') {
    // Extend the forearm down the line before the racket rises past the nose.
    const lift = pose.armWeight * smooth(t, 0.003, 0.085) * (1 - smooth(t, 0.201, 0.34))
    h.z -= 0.211 * lift
    h.x += 0.107 * lift
    h.y -= 0.059 * lift
  }
  if (stroke.hand < 0 && label.includes('扣杀')) h.z -= 0.16 * load
  if (label.includes('扣杀') || label === '削球') {
    // Stabilise the low finish so the bottom rim clears the table.
    const height = label === '削球' ? 0.935 : 1.057
    h.y += Math.max(0, height - h.y) * through
    h.z += 0.079 * through
  }
}

export function clearReturnElbow(pole, label, weight, backhand, t) {
  // Keep the outside of the elbow in front of the ribs as the upper arm
  // drops. On the chop the forearm then has space to move across the body.
  if (label === '削球') pole.lerp(v(0.54, -0.27, -1).normalize(), 0.83 * weight).normalize()
  else if (/放高球|挑打|扣杀/.test(label)) pole.lerp(v(1, -0.52, 0.15).normalize(), 0.72 * weight).normalize()
  else if (!backhand) {
    const opening = label === '正手挡球' ? 0.68 : 0.58 * (1 - smooth(t, 0.012, 0.113))
    pole.lerp(v(0.97, -0.48, -0.028).normalize(), opening * weight).normalize()
  }
}

// The knuckles run across a conventional handle but diagonally over a
// penhold blade. This is the measured centre line at the wrist opening.
export function gripDirection(pen, orientation, out = v()) {
  if (pen) out.set(-0.68, 0.72, -0.14)
  else out.set(0.045, 0.999, 0.032)
  return out.normalize().applyQuaternion(orientation)
}

export function leadElbow(pole, shoulder, wrist, bat, pen, amount) {
  const ray = v().subVectors(wrist, shoulder).normalize()
  const aim = gripDirection(pen, bat.quaternion).negate()
  // Move only around the reach axis. Crossing the straight-arm position
  // must not reverse the elbow.
  const turn = ray.dot(v().crossVectors(pole, aim))
  pole.applyAxisAngle(ray, 0.98 * turn * amount)
}

export function followWrist(bat, joints, wristOffset, pen, amount) {
  if (amount <= 0) return
  const shaft = gripDirection(pen, bat.quaternion)
  const forearm = v().subVectors(joints.wrist, joints.elbow).normalize()
  const angle = shaft.angleTo(forearm)
  if (angle < 0.44) return
  // Preserve small brushes. Feed excessive extension back into the
  // orientation of the racket only when it is clear of the ball.
  const excess = (angle - 0.44) * smooth(angle, 0.44, 1)
  const delta = new T.Quaternion().setFromUnitVectors(shaft, forearm)
  bat.quaternion.premultiply(new T.Quaternion().slerp(delta, (amount * excess) / angle))
  bat.position.copy(joints.wrist).sub(v().copy(wristOffset).applyQuaternion(bat.quaternion))
}

// Set the rubber on edge while waiting. Roll about the hand's long axis
// after fitting the forearm, keeping both the wrist centre and its bend.
export function squareGuard(bat, wrist, wristOffset, pen, amount, serving, backServe) {
  if (!amount) return
  const axis = gripDirection(pen, bat.quaternion)
  const normal = v(0, 0, 1).applyQuaternion(bat.quaternion)
  const b = axis.z * normal.x - axis.x * normal.z
  // b is the change in height of the normal per radian of roll. A
  // gradual correction stays continuous as the incoming shot changes.
  let roll = -normal.y * b
  if (serving) {
    // A penhold backhand can start exactly face up. Use the same edge
    // throughout the draw, including when the normal crosses vertical.
    const a = normal.y - axis.y * normal.dot(axis)
    const sense = backServe ? 1 : Math.sign(b)
    const angle = Math.atan2(-sense * a, sense * b)
    roll = backServe
      ? T.MathUtils.clamp(angle, -1.64, 1.64)
      : T.MathUtils.clamp(angle, -1.3, 1.3) * smooth(Math.abs(b), 0.015, 0.13)
  }
  bat.rotateOnWorldAxis(axis, amount * roll)
  bat.position.copy(wrist).sub(v().copy(wristOffset).applyQuaternion(bat.quaternion))
}

// At contact, neither the centre of the rubber nor the normal can move.
// Allow the playing elbow to roll around the shoulder–wrist line until
// it reaches the side of the shirt. Both arm lengths remain unchanged.
export function trailHandle({ shoulder, elbow, wrist }, bat, pen, hips, chest, weight) {
  if (weight <= 0) return
  const shaft = gripDirection(pen, bat.quaternion)
  const forearm = v().subVectors(wrist, elbow).normalize()
  const bend = smooth(forearm.angleTo(shaft), 0.79, 1.48)
  if (!bend) return
  const axis = v().subVectors(wrist, shoulder).normalize()
  const offset = v().subVectors(elbow, shoulder)
  const radius = offset.clone().addScaledVector(axis, -axis.dot(offset))
  const line = v().subVectors(chest, hips)
  const proposed = v(),
    delta = v()
  const direction = -axis.dot(delta.crossVectors(radius, shaft)) / Math.max(0.045, radius.length())
  const angle = direction * bend * weight * 1.03
  function distance(ratio) {
    proposed
      .copy(offset)
      .applyAxisAngle(axis, angle * ratio)
      .add(shoulder)
    delta.subVectors(proposed, hips)
    const t = T.MathUtils.clamp(delta.dot(line) / Math.max(0.01, line.lengthSq()), 0, 1)
    return delta.addScaledVector(line, -t).length()
  }
  let lo = 0,
    hi = 1
  if (distance(1) < 0.216) {
    for (let i = 0; i < 5; i++) {
      const mid = (lo + hi) * 0.5
      if (distance(mid) < 0.216) hi = mid
      else lo = mid
    }
    distance(lo)
  }
  elbow.copy(proposed)
}

// Leave room for the blade beyond the knuckles. A wrist path taken
// from a single camera otherwise sends the tip right through the jaw.
export function loadHook(draw, beat, t) {
  const high = 1 - smooth(t, -0.42, -0.21)
  const coil = smooth(beat.progress, 0.29, 0.82)
  const sweep = 1 - smooth(beat.progress, 0.92, 1.58)
  const load = coil * sweep
  draw.wrist.x += load * (0.087 + 0.112 * high)
  draw.wrist.y -= load * (0.021 + 0.034 * high)
  draw.wrist.z += load * (0.095 + 0.084 * high)
  draw.pole.lerp(v(-0.47, 0.17, 1).normalize(), 0.64 * load).normalize()
}

export function clearSetup(kind, wrist, beat, t, pen) {
  if (kind === 0) {
    // Start the pendulum in front of the playing shoulder. In profile the
    // player's front is across the court, not down the table.
    const draw = 1 - smooth(t, -0.34, -0.14)
    wrist.x += (pen ? 0.188 : 0.157) * draw
    wrist.y -= 0.033 * draw
  } else if (kind === 1) {
    const wind = (1 - smooth(t, -0.305, -0.139)) * (1 - smooth(beat.progress, 1.07, 1.52))
    wrist.z -= (pen ? 0.125 : 0.164) * wind
    wrist.x += 0.045 * wind
  } else if (kind === 2) {
    // Keep the blade behind the tossing palm, even with a low ball
    // and the elbow folded in close for a reverse hook.
    const set = 1 - smooth(beat.progress, 0.042, 0.68)
    wrist.x += (pen ? 0.105 : 0.063) * set
    wrist.z += 0.069 * set
    wrist.y += 0.033 * set
    if (pen) wrist.y += 0.047 * smooth(t, 0.27, 0.34)
  }
}

export function separateElbow(pole, kind, pen, t) {
  const draw =
    kind === 0
      ? smooth(t, 0.022, 0.102) * (1 - smooth(t, 0.178, 0.317))
      : kind === 1 && pen
        ? 1 - smooth(t, -0.164, -0.067)
        : 0
  if (draw) pole.lerp(v(1, -0.45, 0.06).normalize(), draw * (kind === 0 ? 0.54 : 0.32)).normalize()
}

// Keep the free elbow on the outside of the ribcage. The empty hand
// makes room for a backhand, then returns in front of the body.
export function balance(wrist, pole, shoulder, body, pose, backhand, beat, kind, t) {
  if (beat && kind === 1) {
    const clear = smooth(beat.progress, 0.49, 1.29) * (1 - smooth(t, 0.015, 0.255))
    wrist.lerp(v(-0.483, 1.198, -0.217), clear)
    pole.lerp(v(-0.86, -0.81, 0).normalize(), clear)
  } else if (pose && !beat) {
    const load = smooth(-pose.shoulders, -0.28, 0.92)
    const open = backhand ? pose.weight : load * pose.weight
    if (!open) return
    if (backhand) {
      wrist.x -= 0.123 * open
      wrist.y += 0.145 * open
      wrist.z += 0.074 * open
    } else {
      const target = v(-0.122, -0.025, -0.38).applyQuaternion(body.quaternion).add(shoulder)
      target.y = Math.max(0.949, target.y)
      wrist.lerp(target, open)
    }
    pole.lerp(v(-0.87, -0.79, 0).normalize(), open)
  }
}

// The generic celebration targets assume a flat mitten and no extended
// fingers. Leave room for the hand at the ear, across the chest and in
// front of the brow. All offsets stay in the local shoulder frame.
export function fitGesture(gesture, id) {
  const { free, grip } = gesture
  switch (id) {
    case 'beckon':
      grip[0] += 0.105
      grip[2] -= 0.066
      break
    case 'listen':
      free[0] -= 0.065
      free[2] -= 0.02
      break
    case 'bow':
      free[0] -= 0.032
      free[2] = -0.187
      gesture.freePole = [-0.76, -0.91, -0.45]
      gesture.palm = [0.23, -1.26, -0.56]
      break
    case 'dab':
      // Leave room behind the jaw when the chin drops over the elbow.
      gesture.head[0] *= 0.83
      gesture.head[2] *= 0.77
      free[2] -= 0.145
      gesture.freePole = [-0.63, 0.74, -0.49]
      break
    case 'heart':
      free[0] -= 0.039
      grip[0] += 0.039
      break
  }
}

// The torso turns through the old catch point during a hook. Sweep the
// empty hand out over the end line first, then bring it in from the left.
// Work in court space so a short toss never waits for a high-toss apex.
export function clearHook(wrist, pole, beat, t, ball, leanIn, drop, reverse, contactY) {
  const { progress } = beat
  const lift = smooth(progress, 0, 0.76)
  const weight = smooth(progress, 0, 0.45) * (1 - smooth(t, 0.25, 0.39))
  pole.lerp(v(-2.17, -1, 0).normalize(), 1 - smooth(progress, 0, 0.75))
  if (!weight) return
  const height = ball.y - (ball.originY ?? serveHoldY) + ball.vy ** 2 / 19.62
  const high = smooth(height, 0.32, 0.76)
  const sweep = smooth(Math.max((t + 0.441) / 0.408, (progress - 0.8) / 1.18), 0, 1)
  const recover = smooth(t, 0.015, 0.362)
  const hide = leanIn * (1 - smooth(Math.abs(t), 0.073, 0.285))
  const reach = v(0.22, 1.089 - drop, -0.46)
    .lerp(v(mix(0.417, 0.553, high), mix(1.326, 1.478, high), -0.448), lift)
    .lerp(reverse ? v(-0.35, 1.04, -0.737) : v(-0.369, 0.964, -0.86), sweep)
    .lerp(v(-0.31, 1.09, -0.451), recover)
  reach.x += 0.126 * hide
  reach.y += 0.096 * hide * smooth(t, 0.012, 0.095) * (1 - smooth(t, 0.122, 0.262))
  const sink =
    smooth(1.15 - contactY, 0.026, 0.103) * (1 - smooth(Math.abs(t), 0.07, 0.22)) * (0.64 + 0.36 * leanIn)
  reach.y += 0.129 * sink
  reach.x -= 0.134 * sink + 0.098 * hide * smooth(contactY, 1.14, 1.3)
  reach.z += 0.075 * Math.sin(sweep * Math.PI)
  wrist.lerp(reach, weight)
  pole
    .lerp(v(mix(0.36, -0.71, sweep), -1, 0).normalize(), smooth(progress, 0, 0.74) * (1 - recover))
    .normalize()
}

// Set the wrist only after the shoulder's final IK pass. Preserve the
// solved joint centre when changing the direction of the metacarpals.
export function alignPalm({ hand, joints }, weight) {
  if (weight <= 0) return
  const axis = v(0, 0, -1).applyQuaternion(hand.quaternion)
  const forward = v().subVectors(joints.wrist, joints.elbow).normalize()
  const correction = new T.Quaternion().setFromUnitVectors(axis, forward)
  hand.quaternion.premultiply(new T.Quaternion().slerp(correction, weight * 0.84))
  hand.position.copy(joints.wrist).sub(v(0, 0, 0.04).applyQuaternion(hand.quaternion))
}
