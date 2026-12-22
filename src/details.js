import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { mesh, box, PI } from './arena.js'

// Small pieces within one rigid part share a draw call.
const sphere = new T.SphereGeometry(1, 15, 10)
const point = (a) => new T.Vector3(...a)
export function form(p, m, pos, size, angles = [0, 0, 0]) {
  const o = mesh(sphere, m, p, ...pos)
  o.scale.set(...size)
  o.rotation.set(...angles)
  return o
}
export function sweep(parent, color, coords, radii, n = 10) {
  const curve = new T.CatmullRomCurve3(coords.map(point))
  const count = (coords.length - 1) * 3
  const g = new T.TubeGeometry(curve, count, 1, n, false)
  const pos = g.attributes.position
  for (let i = 0; i <= count; i++) {
    const t = i / count,
      center = curve.getPointAt(t)
    const f = t * (radii.length - 1),
      j = Math.min(Math.floor(f), radii.length - 2)
    const r = T.MathUtils.lerp(radii[j], radii[j + 1], f - j)
    for (let k = 0; k <= n; k++) {
      const idx = i * (n + 1) + k
      const p = new T.Vector3().fromBufferAttribute(pos, idx).sub(center).multiplyScalar(r).add(center)
      pos.setXYZ(idx, p.x, p.y, p.z)
    }
  }
  g.computeVertexNormals()
  return mesh(g, color, parent)
}
export function combine(p) {
  const list = []
  for (const part of p.children) {
    if (!part.isMesh) continue
    part.updateMatrix()
    const g = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone()
    g.applyMatrix4(part.matrix)
    const colors = new Float32Array(3 * g.attributes.position.count)
    for (let i = 0; i < colors.length; i += 3) part.material.color.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    list.push(g)
  }
  p.clear()
  const geometry = mergeGeometries(list)
  mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.77 }), p)
  list.forEach((g) => g.dispose())
}

export const bladeCenter = 0.13
export const wristOffset = new T.Vector3(-0.028, -0.041, 0.016)
export function shakehand(bat, skin) {
  const shape = new T.Shape()
  shape.moveTo(-0.014, 0.042)
  shape.bezierCurveTo(-0.033, 0.061, -0.076, 0.058, -0.076, 0.131)
  shape.bezierCurveTo(-0.076, 0.229, 0.076, 0.229, 0.076, 0.131)
  shape.bezierCurveTo(0.076, 0.058, 0.033, 0.061, 0.014, 0.042)
  shape.closePath()
  const layer = (color, z, depth, inset) => {
    const geo = new T.ExtrudeGeometry(shape, {
      depth,
      curveSegments: 30,
      bevelThickness: 0.00045,
      bevelSize: 0.0005,
      bevelSegments: 2,
    })
    const o = mesh(geo, color, bat, 0, bladeCenter * inset, z - depth / 2)
    o.scale.set(1 - inset, 1 - inset, 1)
  }
  layer(0xe4bc87, 0, 0.006, 0)
  for (const s of [-1, 1]) {
    layer(0x623d31, s * 0.002, 0.0003, 0)
    layer(s === 1 ? 0xca1827 : 0x18171b, s * 0.005, 0.0038, 0.014)
    box(bat, 0x402d24, 0, 0.003, s * 0.007, 0.029, 0.103, 0.008)
    box(bat, 0xe1b17c, 0, 0.003, s * 0.011, 0.008, 0.102, 0.001)
    box(bat, 0x293d60, -0.006, 0.003, s * 0.011, 0.003, 0.102, 0.001)
  }
  box(bat, 0xc29871, 0, 0.005, 0, 0.03, 0.112, 0.008)
  form(bat, 0x29324a, [0, -0.049, 0], [0.018, 0.004, 0.012])
  combine(bat)
  const hand = playingHand(skin, 0)
  const pinch = playingHand(skin, 1)
  // Identical topology lets the fingers relax without teleporting or
  // fading the entire hand. The palm and the wrist anchor stay fixed.
  for (const channel of ['position', 'normal']) {
    hand.geometry.morphAttributes[channel] = [pinch.geometry.attributes[channel]]
  }
  hand.updateMorphTargets()
  hand.name = 'Grip'
  bat.add(hand)
  return (amount) => {
    hand.morphTargetInfluences[0] = amount
  }
}

function playingHand(skin, pinch) {
  const bat = new T.Group()
  // The last three fingers wrap the handle, the index rests on the rubber.
  form(bat, skin, [-0.021, -0.002, 0.015], [0.029, 0.05, 0.027], [0.14, -0.28, -0.24])
  form(bat, skin, [-0.021, -0.032, 0.014], [0.033, 0.037, 0.029], [0.1, 0, -0.47])
  for (let i = 0; i < 3; i++) {
    const y = 0.022 - i * 0.019
    // Open the little finger furthest; keep the middle finger near the
    // neck of the handle to support the thumb/index pinch.
    const loose = pinch * (0.43 + i * 0.285)
    const tip = [-0.004 + loose * 0.043, y + 0.001 - loose * 0.008, -0.018 + loose * 0.009]
    sweep(
      bat,
      skin,
      [
        [-0.031, y, 0.015],
        [-0.006, y, 0.024],
        [0.019 + loose * 0.004, y, 0.017 + loose * 0.009],
        [0.024 + loose * 0.016, y - loose * 0.003, -0.003 + loose * 0.017],
        [0.013 + loose * 0.031, y - loose * 0.006, -0.018 + loose * 0.016],
        tip,
      ],
      [0.013, 0.011, 0.0104, 0.0096, 0.009, 0.0072],
    )
    form(bat, skin, tip, [0.0078, 0.0075, 0.0076])
  }
  sweep(
    bat,
    skin,
    [
      [-0.035, 0.012, 0.016],
      [-0.026, 0.038, 0.018],
      [-0.009, 0.054 + 0.008 * pinch, 0.016],
      [0.018, 0.065 + 0.013 * pinch, 0.015],
      [0.039, 0.079 + 0.004 * pinch, 0.014],
      [0.046 - 0.006 * pinch, 0.083, 0.013],
    ],
    [0.014, 0.012, 0.0105, 0.009, 0.0087, 0.007],
    14,
  )
  form(bat, skin, [0.041 - 0.004 * pinch, 0.081, 0.014], [0.008, 0.0075, 0.008])
  form(bat, 0xedb394, [0.036 - 0.004 * pinch, 0.077, 0.022], [0.007, 0.005, 0.0018], [0, 0, 0.49])
  sweep(
    bat,
    skin,
    [
      [-0.04, -0.019, 0.009],
      [-0.036, 0.006, -0.012],
      [-0.024, 0.036 + pinch * 0.01, -0.019],
      [-0.007, 0.045 + pinch * 0.019, -0.018],
      [0.003, 0.045 + pinch * 0.023, -0.018],
    ],
    [0.022, 0.019, 0.013, 0.011, 0.009],
  )
  form(bat, skin, [0.003, 0.045 + pinch * 0.023, -0.018], [0.01, 0.01, 0.0095])
  combine(bat)
  return bat.children[0]
}
export function closedFist(hand, skin) {
  form(hand, skin, [0, 0, 0.009], [0.046, 0.028, 0.057])
  for (let i = 0; i < 4; i++) {
    const x = 0.03 - i * 0.02
    const z = -0.046 + Math.abs(1 - i) * 0.003
    sweep(hand, skin, [
      [x, -0.008, 0], [x, -0.01, z], [x, 0.022, z - 0.006],
      [x, 0.034, z + 0.016], [x, 0.024, -0.008],
    ], [0.013, 0.013, 0.012, 0.011, 0.009])
  }
  sweep(hand, skin, [
    [0.018, 0.002, 0.026], [0.041, 0.014, -0.003], [0.035, 0.044, -0.016],
    [0.004, 0.046, -0.027],
  ], [0.018, 0.015, 0.013, 0.01])
  combine(hand)
}
export function openPalm(hand, skin, relaxed = false) {
  form(hand, skin, [0, 0, 0.009], [0.045, 0.021, 0.057])
  form(hand, skin, [0.017, -0.005, 0.006], [0.031, 0.02, 0.043])
  for (let j = 0; j < 4; j++) {
    const x = 0.03 - j * 0.019,
      len = [0.102, 0.114, 0.107, 0.088][j]
    const curl = relaxed ? 0.047 + j * 0.006 : 0
    sweep(
      hand,
      skin,
      [
        [x, 0, -0.012],
        [x, 0.001, -0.045],
        [x * 1.09, 0.002 + curl * 0.32, -len * 0.78],
        [x * 1.07, 0.009 + curl * 0.82, -len + curl * 0.69],
        [x * 1.07, 0.012 + curl, -len - 0.005 + curl * 0.89],
      ],
      [0.012, 0.0105, 0.009, 0.0086, 0.007],
    )
    form(hand, skin, [x * 1.07, 0.01 + curl * 0.96, -len + curl * 0.81], [0.0075, 0.0075, 0.0095])
  }
  sweep(
    hand,
    skin,
    [
      [0.015, 0, 0.028],
      [0.046, 0.004, 0.003],
      [0.059, 0.01, -0.019],
      [0.06, 0.016, -0.032],
      [0.06, 0.02, -0.036],
    ],
    [0.019, 0.013, 0.011, 0.01, 0.002],
  )
  combine(hand)
}
export function features(head, skin, skin2, hair, cpu) {
  // Bridge, tip, nostrils and a shaped lip line.
  form(head, skin, [0, -0.032, -0.121], [0.012, 0.029, 0.012], [0.26, 0, 0])
  form(head, skin, [0, -0.054, -0.134], [0.014, 0.011, 0.009])
  sweep(
    head,
    0x763e39,
    [
      [-0.026, -0.088, -0.107],
      [-0.008, -0.086, -0.114],
      [0, -0.087, -0.115],
      [0.009, -0.086, -0.114],
      [0.026, -0.088, -0.107],
    ],
    [0.0003, 0.0026, 0.0024, 0.0026, 0.0003],
  )
  form(head, skin2, [0, -0.091, -0.111], [0.018, 0.004, 0.003])
  for (const s of [-1, 1]) {
    form(head, skin, [s * 0.101, -0.026, 0.001], [0.018, 0.034, 0.019], [0.12, 0, s * -0.16])
    form(head, skin2, [s * 0.115, -0.024, -0.006], [0.005, 0.019, 0.01])
    form(head, 0x62362b, [s * 0.009, -0.061, -0.136], [0.003, 0.002, 0.003])
    const x = s * 0.044
    form(head, 0xede6da, [x, -0.019, -0.113], [0.018, 0.0065, 0.004], [0, -s * 0.35, 0])
    form(head, 0x2a1914, [x, -0.019, -0.116], [0.006, 0.0064, 0.004])
    form(head, 0xf7eade, [x - 0.001, -0.017, -0.12], [0.0016, 0.0016, 0.001])
    sweep(
      head,
      hair,
      [
        [s * 0.024, -0.017, -0.12],
        [x, -0.012, -0.117],
        [s * 0.065, -0.016, -0.101],
      ],
      [0.0005, 0.0025, 0.0006],
    )
    sweep(
      head,
      hair,
      [
        [s * 0.019, -0.004, -0.123],
        [x, 0.003, -0.118],
        [s * 0.061, 0.005, -0.106],
        [s * 0.076, 0.002, -0.092],
      ],
      [0.002, 0.005, 0.004, 0.0007],
    )
  }
  // Tapered, overlapping strands follow the curvature of the skull.
  const dir = cpu ? -1 : 1
  for (let i = 0; i < 54; i++) {
    const a = (i * 2 * PI) / 54,
      x = Math.sin(a),
      z = Math.cos(a),
      wave = Math.sin(i * 19.2)
    const fringe = z < -0.48
    const tips = fringe ? 0.042 + 0.012 * wave : z > 0.34 ? -0.045 + 0.013 * wave : -0.005 + 0.011 * wave
    const strand = sweep(
      head,
      [0x201d23, 0x242227, 0x191720, 0x201f25][i % 4],
      [
        [-0.03 * dir, 0.144, 0.014],
        [x * 0.061 - 0.019 * dir, 0.14 + 0.009 * wave, z * 0.066],
        [x * 0.099, 0.091 + 0.01 * wave, z * 0.112],
        [x * 0.103 + 0.007 * dir, 0.041 + tips * 0.36, z * 0.119],
        [x * 0.092 + 0.014 * dir, tips, z * 0.103 + 0.006],
      ],
      [0.006, 0.018, 0.015, 0.011, 0.001],
      6,
    )
    if (fringe) strand.position.z = -0.008
  }
  combine(head)
}

export function trainer(shoe, base, dark, white, s) {
  form(shoe, dark, [0, -0.083, -0.052], [0.067, 0.026, 0.147])
  form(shoe, white, [0, -0.068, -0.054], [0.069, 0.028, 0.151])
  form(shoe, white, [0, -0.044, -0.064], [0.065, 0.046, 0.135])
  form(shoe, base, [0, -0.034, 0.022], [0.064, 0.052, 0.066])
  form(shoe, white, [0, -0.02, -0.027], [0.062, 0.054, 0.084])
  for (let j = 0; j < 4; j++) {
    const z = -0.05 - 0.017 * j,
      y = 0.027 - 0.009 * j
    sweep(
      shoe,
      dark,
      [
        [-0.032, y - 0.009, z],
        [0, y, z - 0.006],
        [0.032, y - 0.009, z],
      ],
      [0.003, 0.003, 0.003],
      6,
    )
  }
  for (let i = 0; i < 3; i++) {
    const z = -0.024 - i * 0.019
    sweep(
      shoe,
      base,
      [
        [s * 0.06, -0.061, z],
        [s * 0.064, -0.038, z - 0.015],
        [s * 0.056, -0.02, z - 0.03],
      ],
      [0.004, 0.006, 0.004],
      6,
    )
  }
  combine(shoe)
}
