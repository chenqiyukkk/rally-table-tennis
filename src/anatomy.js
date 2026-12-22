import * as T from 'three'
import { mesh } from './arena.js'
import { form } from './details.js'

const up = new T.Vector3(0, 1, 0)
const cylinders = new Map()
export function link(root, mat, radius, from = 0, to = 1, taper = 1) {
  if (!cylinders.has(taper)) cylinders.set(taper, new T.CylinderGeometry(taper, 1, 1, 18))
  const o = mesh(cylinders.get(taper), mat, root)
  const line = new T.Vector3()
  const draw = (a, b, scale = 1) => {
    line.subVectors(b, a)
    o.position.copy(a).addScaledVector(line, (from + to) / 2)
    o.scale.set(radius * scale, line.length() * (to - from), radius * scale)
    o.quaternion.setFromUnitVectors(up, line.normalize())
  }
  draw.mesh = o
  return draw
}

export function pivot(root, material, r, name) {
  const o = form(root, material, [0, 0, 0], [r, r, r])
  o.name = name
  const draw = (p, size = 1) => {
    o.position.copy(p)
    o.scale.setScalar(r * size)
  }
  draw.mesh = o
  return draw
}

// Each hinge is centred on the solved joint, including the in-game first-person wrists.
export function anatomy(root, s, shoe, glove, base, trim, dark, white) {
  const thigh = link(root, dark, 0.035, 0, 1, 0.82),
    calf = link(root, dark, 0.029, 0, 1, 0.82)
  const shorts = link(root, base, 0.043, 0, 0.3, 0.91),
    hem = link(root, trim, 0.04, 0.265, 0.3)
  const sock = link(root, white, 0.03, 0.73, 1),
    stripe = link(root, base, 0.031, 0.74, 0.81)
  const upper = link(root, dark, 0.028),
    sleeve = link(root, base, 0.038, 0, 0.38, 0.85)
  const piping = link(root, trim, 0.033, 0.35, 0.407),
    forearm = link(root, dark, 0.026, 0, 1, 0.84)
  const cuff = link(root, s > 0 ? base : glove, 0.029, 0.72, 0.9)
  const shoulder = new T.Object3D()
  root.add(shoulder)
  const prefix = s === 1 ? 'Right' : 'Left'
  const hip = pivot(root, dark, 0.048, prefix + 'Hip')
  const knee = pivot(root, base, 0.039, prefix + 'Knee')
  const elbow = pivot(root, base, 0.036, prefix + 'Elbow')
  const wrist = pivot(root, glove, 0.026, prefix + 'Wrist')
  const cap = pivot(root, base, 0.05, prefix + 'Shoulder')
  let size = 1
  function drawLeg(a, k) {
    hip(a, size)
    knee(k, size)
    for (const f of [thigh, shorts, hem]) f(a, k, size)
    for (const f of [calf, sock, stripe]) f(k, shoe.position, size)
  }
  function drawArm(a, e, h) {
    shoulder.position.copy(a)
    cap(a, size)
    elbow(e, size)
    wrist(h, size)
    for (const f of [upper, sleeve, piping]) f(a, e, size)
    forearm(e, h, size)
    cuff(e, h, size)
  }
  const showArm = (visible) => {
    for (const part of [upper, sleeve, piping, elbow, forearm, cuff, wrist]) part.mesh.visible = visible
  }
  return {
    shoulder,
    showArm,
    drawLeg,
    drawArm,
    forearm,
    cuff,
    setBuild: (compact) => {
      size = compact ? 1.11 : 0.97
    },
  }
}

// Separate shoulder girdle, thoracic and lumbar joints. Interpolate the
// curve between pelvis and collar along the two different spine tangents.
export function spine(root, base, trim, dark) {
  const v = () => new T.Vector3()
  const thorax = v(),
    lumbar = v(),
    collar = v(),
    length = v(),
    lower = v(),
    upper = v(),
    end = v()
  const T8 = pivot(root, base, 0.058, 'Thoracic'),
    L3 = pivot(root, dark, 0.049, 'Lumbar')
  const top = pivot(root, trim, 0.045, 'Collar')
  const straps = [link(root, base, 0.039), link(root, base, 0.039)]
  const low = link(root, dark, 0.04),
    mid = link(root, base, 0.049, 0, 1, 1.1),
    high = link(root, base, 0.052, 0, 1, 0.76)
  const badge = link(root, trim, 0.054, 0.16, 0.26)
  const belt = [link(root, dark, 0.042), link(root, dark, 0.042)]
  const upAxis = new T.Vector3(0, 1, 0)
  return (body, yaw, left, right, track) => {
    const k = track < 0 ? 1.13 : 1
    collar.lerpVectors(left, right, 0.5)
    length.subVectors(collar, body.position)
    lower.set(0, length.length(), 0).lerp(length, 0.52)
    upper.set(0, length.length(), 0).applyQuaternion(body.quaternion)
    for (const [node, t] of [
      [lumbar, 0.31],
      [thorax, 0.72],
    ]) {
      node
        .copy(body.position)
        .addScaledVector(length, t * t * (3 - 2 * t))
        .addScaledVector(lower, t * (1 - t) ** 2)
        .addScaledVector(upper, -t * t * (1 - t))
    }
    low(body.position, lumbar, k)
    mid(lumbar, thorax, k)
    high(thorax, collar, k)
    badge(thorax, collar, k)
    L3(lumbar, k)
    T8(thorax, k)
    top(collar, k)
    for (let i = 0; i < 2; i++) {
      straps[i](collar, i ? right : left, k)
      end
        .set(i ? 0.105 : -0.105, 0, 0)
        .applyAxisAngle(upAxis, yaw)
        .add(body.position)
      belt[i](body.position, end, k)
    }
  }
}
