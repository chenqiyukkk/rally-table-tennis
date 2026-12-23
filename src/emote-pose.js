import { DoubleSide, MathUtils, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Shape, ShapeGeometry, Vector3 } from 'three'
import { emotes } from './emotes.js'

const smooth = MathUtils.smoothstep
const tau = 2 * Math.PI

const eye = new Vector3(), gaze = new Quaternion(), scale = new Vector3()
// Use the reflected rig's world transform so a left-handed player's turn
// follows the planted shoe in the opposite direction. Only blend at the
// edges of the clip, never interpolate across the 360° turn itself.
export function emoteCamera(camera, { head, weight }) {
  if (!weight) return
  head.updateWorldMatrix(true, false)
  head.matrixWorld.decompose(eye, gaze, scale)
  eye.set(0, 0.012, -0.066).applyMatrix4(head.matrixWorld)
  camera.position.lerp(eye, weight)
  camera.quaternion.slerp(gaze, weight)
  camera.fov = MathUtils.lerp(camera.fov, Math.max(82, camera.fov), weight)
}

// Wrist targets are offsets from each shoulder, in the torso's frame (-Z
// forward). The same targets go through the arm solver for either playing hand.
export function emotePose(action) {
  if (!action || !Object.hasOwn(emotes, action.id)) return null
  const u = action.age / emotes[action.id].duration
  if (!(u >= 0 && u < 1)) return null
  const pulse = (start, peak, hold, end) => smooth(u, start, peak) * (1 - smooth(u, hold, end))
  const pose = {
    weight: pulse(0, 0.16, 0.82, 1),
    lean: -0.1, twist: 0, tilt: 0, lift: 0.045, shift: 0,
    head: [0.08, 0, 0],
    palm: [0.3, 0, -0.25], blade: [-0.23, 0.5, -1.05],
    freePole: [-0.8, -0.6, 0.2], gripPole: [0.8, -0.6, 0.2],
    mouth: 0.56 * pulse(0.05, 0.16, 0.3, 0.43) + 0.48 * pulse(0.43, 0.51, 0.6, 0.73),
  }
  switch (action.id) {
    case 'beckon': {
      // Two quick inward sweeps, chin up and racket on the hip.
      const curl = pulse(0.2, 0.32, 0.36, 0.5) + pulse(0.52, 0.63, 0.69, 0.83)
      pose.twist = -0.54 + 0.2 * curl
      pose.lean = -0.18 + 0.19 * curl
      pose.head = [0.32 - 0.15 * curl, 0.46, -0.11]
      pose.free = [0.16 - 0.18 * curl, 0.04 + 0.15 * curl, -0.485 + 0.24 * curl]
      pose.palm = [0.14 + 1.86 * curl, -0.19, 0]
      pose.grip = [0.045, -0.35, -0.085]
      pose.blade = [-0.24, 0.3, -2.26]
      break
    }
    case 'groove': {
      // Shift onto one leg before kicking the other heel up. The shoulders
      // and hips counter-rotate on the beat and freeze on the last kick.
      const beat = tau * (0.75 + 2 * smooth(u, 0, 0.84))
      const sway = Math.sin(beat), dip = Math.cos(beat) ** 2
      pose.shift = 0.133 * sway
      pose.lift = 0.057 - 0.15 * dip
      pose.lean = -0.12 - 0.33 * dip
      pose.twist = 0.59 * sway
      pose.tilt = 0.27 * sway
      pose.hips = -0.21 * sway
      pose.step = sway
      pose.head = [0.12 + 0.09 * dip, -0.43 * sway, -0.35 * sway]
      pose.free = [-0.22 - 0.17 * sway, -0.02 + 0.31 * sway, -0.24]
      pose.grip = [0.22 - 0.17 * sway, -0.02 - 0.31 * sway, -0.24]
      pose.blade = [-0.19, 0.13, -1.2 - 0.92 * sway]
      pose.fist = true
      break
    }
    case 'crown': {
      const lift = smooth(u, 0.1, 0.35), settle = smooth(u, 0.4, 0.57)
      const height = 0.11 + 0.4 * lift - 0.2 * settle
      const width = 0.27 - 0.35 * lift + 0.06 * settle
      pose.lean = -0.2 + 0.32 * lift
      pose.lift = -0.04 + 0.14 * lift - 0.055 * settle
      pose.crown = { rise: 0.155 * (1 - settle), alpha: lift }
      pose.head = [0.24 - 0.19 * lift, -0.24 * settle, 0.08 * settle]
      pose.free = [-width, height, -0.14]
      pose.grip = [width, height, -0.14]
      pose.palm = [1.22, -0.61, 0.28]
      pose.blade = [-0.2, -0.18, -0.48]
      pose.freePole = [-1, -0.1, 0]
      pose.gripPole = [1, -0.1, 0]
      break
    }
    case 'spin': {
      // Wind up, pull the arms in for the fastest part of the turn, then
      // open wide to brake. A single supporting shoe stays on the floor.
      const coil = pulse(0.02, 0.16, 0.18, 0.33), tuck = pulse(0.22, 0.4, 0.58, 0.78)
      pose.spin = tau * smooth(u, 0.18, 0.8)
      pose.wake = pulse(0.17, 0.36, 0.59, 0.81)
      pose.twist = -0.71 * coil + 0.59 * Math.cos(pose.spin) * tuck
      pose.lift = 0.046 - 0.15 * coil + 0.058 * tuck
      pose.shift = -0.089 * tuck
      pose.step = -pulse(0.11, 0.24, 0.72, 0.87)
      pose.head = [0.12, 0.57 * Math.sin(pose.spin), 0]
      pose.free = [-0.52 + 0.58 * tuck, 0.1 + 0.04 * tuck, -0.11 - 0.15 * tuck]
      pose.grip = [0.52 - 0.61 * tuck, 0.1 - 0.18 * tuck, -0.11 - 0.15 * tuck]
      pose.blade = [-0.31, 0.12, -1.3 + 0.9 * tuck]
      pose.palm = [0.13, 1.4 - tuck, 0]
      break
    }
    case 'flex': {
      const flex = pulse(0.15, 0.27, 0.38, 0.49) + pulse(0.48, 0.58, 0.77, 0.91)
      const turn = Math.sin(tau * u)
      pose.lift = 0.064 * flex
      pose.lean = -0.18 + 0.28 * flex
      pose.twist = 0.46 * turn
      pose.head = [0.21 - 0.28 * flex, 0.38 * turn, 0]
      pose.free = [-0.34 + 0.19 * flex, 0.15 + 0.12 * flex, -0.1]
      pose.grip = [0.34 - 0.19 * flex, 0.15 + 0.12 * flex, -0.1]
      pose.fist = true
      pose.freePole = [-1, -0.24, 0]
      pose.gripPole = [1, -0.24, 0]
      pose.blade = [-0.34, 0, 0.3]
      break
    }
    case 'listen': {
      const lean = pulse(0.13, 0.36, 0.7, 0.9), nod = Math.sin(tau * 2 * u)
      pose.lean = -0.12 - 0.29 * lean
      pose.lift = 0.04 - 0.12 * lean
      pose.tilt = 0.34 * lean
      pose.shift = -0.103 * lean
      pose.twist = -0.66 * lean
      pose.head = [0.27 + 0.13 * nod, -0.23, -0.18]
      pose.free = [0.062, 0.231, 0.048]
      pose.palm = [1.29, -0.13, -0.35]
      pose.freePole = [-1, -0.16, 0]
      pose.grip = [0.365, -0.32, 0.137]
      pose.blade = [0.16, 0.42, -2.1]
      break
    }
    case 'bow': {
      const bow = pulse(0.18, 0.46, 0.6, 0.85)
      pose.lift = 0.06 - 0.081 * bow
      pose.lean = -0.03 - 1.06 * bow
      pose.depth = 0.145 * bow
      pose.head = [0.01 - 0.18 * bow, 0, 0]
      pose.free = [0.134, -0.046, -0.108 + 0.149 * bow]
      pose.palm = [0.54, -1.38, -0.81]
      pose.grip = [0.46 - 0.38 * bow, -0.21 - 0.12 * bow, 0.25 * bow]
      pose.blade = [0.2, 0.16, -1.57 - 0.63 * bow]
      break
    }
    case 'dab': {
      const snap = pulse(0.13, 0.29, 0.72, 0.89)
      pose.lift = 0.03 - 0.139 * snap
      pose.shift = -0.11 * snap
      pose.twist = -0.39 * snap
      pose.tilt = 0.31 * snap
      pose.lean = -0.1 - 0.31 * snap
      pose.head = [-0.55 * snap, 0.39 * snap, 0.25 * snap]
      pose.free = [0.27 * snap, 0.12 + 0.104 * snap, -0.31 + 0.111 * snap]
      pose.freePole = [-0.58, 1, 0]
      pose.grip = [0.32 + 0.214 * snap, 0.17 * snap, -0.04]
      pose.gripPole = [0.15, -1, 0]
      pose.blade = [-0.05, 0.06, -1.25]
      pose.palm = [0.32, -1.54, 0]
      break
    }
    case 'cheer': {
      const raise = pulse(0.06, 0.24, 0.3, 0.45) + pulse(0.44, 0.61, 0.74, 0.9)
      pose.lift = -0.093 + 0.187 * raise
      pose.lean = -0.41 + 0.48 * raise
      pose.head = [0.29 - 0.13 * raise, -0.29 * Math.sin(tau * u), 0]
      pose.free = [-0.29, -0.22 + 0.66 * raise, -0.25 + 0.18 * raise]
      pose.grip = [0.29, -0.22 + 0.66 * raise, -0.25 + 0.18 * raise]
      pose.palm = [0.18 + 1.28 * raise, 0.92, 0]
      pose.blade = [-0.33, 0.28, -1.71 + 1.23 * raise]
      break
    }
    case 'heart': {
      const close = smooth(u, 0.14, 0.36), sway = close * Math.sin(tau * (u - 0.33) * 1.45)
      const width = 0.25 - 0.407 * close
      pose.heart = { rise: 0.1 * smooth(u, 0.36, 0.83), size: close * (1 + 0.15 * Math.sin(tau * 3 * u)) }
      pose.shift = -0.065 * sway
      pose.tilt = 0.14 * sway
      pose.head = [0.11, -0.14 * sway, 0.2 * sway]
      pose.free = [-width, 0.21 + 0.266 * close, -0.095]
      pose.grip = [width, 0.21 + 0.266 * close, -0.095]
      pose.freePole = [-1, 0.46, 0]
      pose.gripPole = [1, 0.46, 0]
      pose.palm = [0.3, -0.54, -0.44]
      pose.blade = [-0.13, -0.04, -0.81]
      break
    }
  }
  return pose
}

// One mesh per athlete, with shared geometry. Keep the symbols above the
// hands and the spin wake below the knees, away from the usual flight path.
const heart = new Shape()
heart.moveTo(0, -0.094)
heart.bezierCurveTo(0.2, 0.03, 0.08, 0.145, 0, 0.058)
heart.bezierCurveTo(-0.08, 0.145, -0.2, 0.03, 0, -0.094)
const crown = new Shape()
crown.moveTo(-0.103, 0)
crown.lineTo(-0.136, 0.125)
crown.lineTo(-0.055, 0.069)
crown.lineTo(0, 0.157)
crown.lineTo(0.055, 0.069)
crown.lineTo(0.136, 0.125)
crown.lineTo(0.103, 0)
const shapes = {
  heart: new ShapeGeometry(heart),
  crown: new ShapeGeometry(crown),
  wake: new RingGeometry(0.63, 0.658, 42, 1, 0, tau * 0.72).rotateX(-Math.PI / 2),
}

export function emoteAccent(root) {
  const material = new MeshBasicMaterial({ side: DoubleSide, transparent: true, depthWrite: false })
  const mark = new Mesh(shapes.heart, material)
  root.add(mark)
  return (pose, head) => {
    mark.visible = !!(pose?.heart || pose?.crown || pose?.wake)
    if (!mark.visible) return
    mark.position.copy(head)
    mark.scale.setScalar(1)
    mark.rotation.set(0, 0, 0)
    if (pose.heart) {
      mark.geometry = shapes.heart
      mark.position.y += 0.347 + pose.heart.rise
      mark.scale.setScalar(pose.heart.size)
      material.color.setHex(0xff427d)
      material.opacity = pose.weight
    } else if (pose.crown) {
      mark.geometry = shapes.crown
      mark.position.y += 0.166 + pose.crown.rise
      material.color.setHex(0xffcf3b)
      material.opacity = pose.crown.alpha * pose.weight
    } else {
      mark.geometry = shapes.wake
      mark.position.set(-0.128, 0.24, 0)
      mark.rotation.set(0.25, pose.spin * 0.55, -0.12, 'YXZ')
      material.color.setHex(0x7ceaff)
      material.opacity = pose.wake * 0.85
    }
  }
}
