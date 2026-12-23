import * as T from 'three'

// Millimetres from the wrist joint. +x is the thumb, -y the palm and -z the fingertips.
// Fit elliptical sections to each phalanx and rotate the sections through the joints.
function fingers(cross, flick) {
  const geometry = new T.BufferGeometry()
  const positions = [],
    colors = [],
    indices = []
  const vec = (x, y, z) => new T.Vector3(x, y, z)
  const skin = new T.Color(0xffdcc4)
  const nail = new T.Color(0xfff2e8)
  const fold = new T.Color(0xb16b5c)
  const blush = new T.Color(0xd68c7d)

  // Each row gives the centre, width, depth and optional accent on the flexor side.
  function part(rows, shade, { palm, thumb, raised } = {}) {
    const count = palm ? 24 : 16
    const centres = rows.map(([x, d, h]) => vec(x, d, h))
    const base = skin.clone().lerp(blush, shade)
    const paint = new T.Color()
    for (const [j, center] of centres.entries()) {
      const [, , , width, depth = width, accent = 0] = rows[j]
      const along = palm
        ? vec(0, 0, 1)
        : centres[Math.min(j + 1, rows.length - 1)]
            .clone()
            .sub(centres[Math.max(j - 1, 0)])
            .normalize()
      const across = thumb
        ? vec(0, 1, 0).cross(along).normalize()
        : vec(1, 0, 0).addScaledVector(along, -along.x).normalize()
      const front = along.clone().cross(across)
      for (let i = 0; i < count; i++) {
        const angle = (2 * Math.PI * i) / count
        const x = Math.cos(angle),
          d = Math.sin(angle)
        const edge = Math.abs(x)
        const p = center
          .clone()
          .addScaledVector(across, x * width)
          .addScaledVector(front, d * depth * (1 + (palm ? 0.56 : 0.16) * x * x))
        paint.copy(base).lerp(fold, accent * Math.max(0, d))
        if (palm) {
          const pad = Math.max(0, -x) * Math.max(0, d) * T.MathUtils.smoothstep(p.z, 25, 70)
          p.y += (flick ? 10 : 25) * pad
          if (flick) {
            // A shallow arch bridges the knuckles when the fingers open.
            const arch = T.MathUtils.smoothstep(p.z, 61, 91)
            p.y -= 0.042 * arch * Math.max(p.z - 68, 0) * d
            p.z -= 0.17 * arch * Math.max(0, 5 - p.x)
          }
          paint.lerp(fold, 0.49 * pad)
          // Recesses between the tendons on the back of the hand.
          const dorsal = Math.max(0, -d) * T.MathUtils.smoothstep(p.z, 20, 72)
          const grooves = 0.5 + 0.5 * Math.cos(p.x * 0.32)
          p.y += dorsal * (grooves * 2.3 - 1)
          paint.lerp(blush, dorsal * grooves * 0.5)
        }
        if (raised || thumb) {
          const end = rows.length - j
          const face = thumb ? d : -d
          if (end >= 2 && end <= 6 && face > 0.61) {
            paint.lerp(fold, 0.48)
          }
          if (end >= 3 && end <= 5 && face > (end === 3 ? 0.9 : 0.72)) {
            paint.copy(nail)
            p.addScaledVector(front, thumb ? 0.35 : -0.35)
          }
          paint.lerp(fold, 0.64 * edge ** 8)
        } else if (!palm) paint.lerp(fold, 0.65 * edge ** 5)
        const k = positions.length / 3,
          next = (i + 1) % count ? k + 1 : k + 1 - count
        positions.push(0.001 * p.x, -0.001 * p.y, 0.001 * (40 - p.z))
        colors.push(paint.r, paint.g, paint.b)
        if (j) indices.push(k - count, next - count, k, k, next - count, next)
        if (i > 0 && i < count - 1) {
          if (!j) indices.push(k - i, next, k)
          if (j === rows.length - 1) indices.push(k - i, k, next)
        }
      }
    }
  }

  // The heel of the palm sits inside the cuff. Taper the knuckles into the
  // webbing below the two straight fingers and the pads of the curled pair.
  part(
    [
      [0, -1, -21, 0.1],
      [0, -1, -18, 15, 10],
      [0, 0, -12, 22, 16],
      [0, 0, -6, 26, 18],
      [0, 0, 3, 27, 18],
      [0, 0, 20, 31, 18.5],
      [0, 0.5, 42, 36, 17.8],
      [0, 1, 61, 40, 16.5],
      [0, 1, 75, 40, 15],
      [0, 1, 83, 39, 13],
      [5, 0, 90, 33, 11.8],
      [15, 0, 95, 19, 9],
      [17, 0, 98, 0.1],
    ],
    0.12,
    { palm: true },
  )

  if (flick) flick(part)
  else sealDigits(part, cross)
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function sealDigits(part, cross) {
  // Middle and index. Paint creases at the flexion joints and separate
  // the tips in depth before crossing at the second joint.
  for (const s of [-1, 1]) {
    const height = s < 0 ? 185 : 179
    const at = (h, r, accent = 0) => {
      const u = (h - 85) / (height - 85)
      const curl = Math.max(0, u - 0.45)
      const wrap = cross ? T.MathUtils.smoothstep(u, 0, 0.91) : 0
      const x = 18.5 - 5 * u * u + s * (10.25 - 2.6 * u - 15.5 * wrap)
      const d = 1 + 4 * u + 19 * curl * curl + (cross ? s * 10.2 * T.MathUtils.smoothstep(u, 0, 0.42) : 0)
      return [x, d, h, r, r * 0.98, accent]
    }
    part(
      [
        at(72, 8.6),
        at(84, 10.5),
        at(91, 10.7),
        at(100, 10.1),
        at(117, 9.1),
        at(125, 9.5),
        at(127, 9, 0.66),
        at(128, 9.45),
        at(132, 9.28),
        at(height - 31, 8),
        at(height - 26, 8.5),
        at(height - 24, 8.1, 0.65),
        at(height - 23, 8.35),
        at(height - 20, 8.3),
        at(height - 16, 8.15),
        at(height - 11, 8),
        at(height - 7, 7.7),
        at(height - 4, 6.8),
        at(height - 1, 4),
        at(height, 0.1),
      ],
      s < 0 ? 0.18 : 0,
      { raised: true },
    )
  }
  // Ring and little finger curl all the way into the palm. The distal pads
  // are tucked under the thumb, which comes across the front of both.
  part(
    [
      [-11, 0, 71, 11],
      [-11, 1, 86, 11],
      [-11, 10, 94, 10.3],
      [-11, 23, 99, 9.6],
      [-12, 29, 99, 10],
      [-12, 35, 95, 10],
      [-12, 37, 85, 9.4],
      [-12, 35, 76, 9],
      [-12, 32, 69, 8.4],
      [-11, 26, 64, 8],
      [-10, 21, 62, 6],
      [-10, 18, 62, 0.1],
    ],
    0.32,
  )
  part(
    [
      [-30, 1, 66, 9.5],
      [-30, 3, 78, 9.8],
      [-31, 12, 85, 9],
      [-31, 24, 89, 8.7],
      [-31, 30, 88, 9.3],
      [-31, 34, 82, 9],
      [-30, 35, 75, 8.2],
      [-29, 33, 67, 8.2],
      [-27, 26, 61, 7.5],
      [-26, 21, 59, 6.5],
      [-26, 17, 58, 0.1],
    ],
    0.18,
  )
  part(
    [
      [13, 4, 12, 12],
      [19, 10, 26, 17],
      [25, 17, 40, 17],
      [29, 25, 52, 14],
      [27, 34, 63, 13.2],
      [19, 41, 71, 11.7],
      [7, 47, 78, 11.4],
      [5, 48, 79, 11.6],
      [3, 49, 80, 11.3, 11.3, 0.45],
      [1, 50, 81, 11],
      [-4, 52, 82, 10.3],
      [-7, 54, 82.5, 10.2],
      [-13, 55, 83, 9.9],
      [-17, 55, 83, 9.1],
      [-20, 54, 83, 7.4],
      [-22, 53, 83, 5.1],
      [-23, 53, 83, 0.1],
    ],
    0,
    { thumb: true },
  )
}

// The index, ring and little fingers fan out around the pinch. Use the
// same lengths throughout the flick, bending at the MCP, PIP and DIP.
function fingerRows(x, height, lengths, angles, size) {
  const [splay, ...flex] = angles.map(T.MathUtils.degToRad)
  const joints = [new T.Vector3(x, 1, height)]
  for (const [i, a] of flex.entries()) {
    const span = lengths[i] * Math.cos(a)
    joints.push(
      joints[i]
        .clone()
        .add(new T.Vector3(span * Math.sin(splay), lengths[i] * Math.sin(a), span * Math.cos(splay))),
    )
  }
  const row = (i, t, radius, crease = 0) => {
    const p = joints[i].clone().lerp(joints[i + 1], t)
    return [p.x, p.y, p.z, radius * size, radius * size * 0.98, crease]
  }
  return [
    [x, 1, height - 15, 7 * size],
    row(0, 0, 10.5),
    row(0, 0.28, 10),
    row(0, 0.68, 9.2),
    row(0, 0.84, 9.45),
    row(0, 1, 9.2, 0.57),
    row(1, 0.22, 9.1),
    row(1, 0.54, 8.3),
    row(1, 0.82, 8.5),
    row(1, 1, 8.1, 0.53),
    row(2, 0.19, 8.3),
    row(2, 0.36, 8.15),
    row(2, 0.54, 8),
    row(2, 0.69, 7.7),
    row(2, 0.84, 6.4),
    row(2, 0.95, 4),
    row(2, 1, 0.1),
  ]
}

// The thumb clears the bent middle finger just before it springs forward.
// A bent index and the two open outer fingers distinguish this from a seal.
const flickKeys = [
  // Time, index, middle, ring, little, thumb MCP, IP and tip.
  [
    0,
    [7, 16, 46, 70],
    [0, 25, 56, 82],
    [-8, 20, 52, 84],
    [-16, 25, 66, 91],
    [43, 29, 50],
    [51, 41, 74],
    [49, 46, 96],
  ],
  [
    0.55,
    [10, 28, 71, 108],
    [2, 35, 93, 151],
    [-21, 20, 48, 79],
    [-38, 24, 61, 87],
    [30, 39, 58],
    [23, 65, 80],
    [8, 75.35, 106],
  ],
  [
    0.99,
    [12, 26, 67, 103],
    [2, 35, 93, 151],
    [-21, 20, 48, 79],
    [-38, 24, 61, 87],
    [39, 37, 56],
    [40, 61, 76],
    [34, 74, 102],
  ],
  [
    1.036,
    [14, 17, 53, 76],
    [0, 26, 61, 87],
    [-20, 10, 34, 56],
    [-35, 17, 46, 74],
    [46, 32, 52],
    [54, 51, 71],
    [56, 58, 99],
  ],
  [
    1.078,
    [15, 8, 39, 62],
    [-1, -6, 1, 13],
    [-18, -4, 14, 36],
    [-32, 8, 36, 59],
    [52, 27, 46],
    [65, 39, 66],
    [72, 42, 93],
  ],
  [
    1.1,
    [14, 11, 44, 65],
    [-2, 1, 12, 26],
    [-18, 1, 20, 42],
    [-34, 12, 41, 63],
    [49, 29, 49],
    [63, 40, 70],
    [68, 44, 97],
  ],
]

function flickFrame([time, index, middle, ring, little, base, joint, tip]) {
  const guide = new T.Vector3()
  const geometry = fingers(false, (part) => {
    const rows = fingerRows(8, 89, [43, 27, 23], middle, 1)
    part(rows, 0.13, { raised: true })
    part(fingerRows(29, 85, [41, 25, 22], index, 0.98), 0, { raised: true })
    part(fingerRows(-12, 84, [39, 25, 22], ring, 0.98), 0.13, { raised: true })
    part(fingerRows(-30, 77, [33, 20, 18], little, 0.85), 0.24, { raised: true })
    const thumb = [new T.Vector3(19, 10, 26), ...[base, joint, tip].map((p) => new T.Vector3(...p))]
    const at = (i, t, r, a = 0) => [
      ...thumb[i]
        .clone()
        .lerp(thumb[i + 1], t)
        .toArray(),
      r,
      r,
      a,
    ]
    part(
      [
        [13, 4, 12, 12],
        at(0, 0, 17),
        at(0, 0.56, 16),
        at(0, 0.84, 14),
        at(1, 0, 13.7),
        at(1, 0.21, 12.9),
        at(1, 0.67, 11.5),
        at(1, 0.89, 11.7),
        at(2, 0, 11, 0.49),
        at(2, 0.19, 11),
        at(2, 0.37, 10.5),
        at(2, 0.54, 10.3),
        at(2, 0.68, 9.9),
        at(2, 0.82, 8.8),
        at(2, 0.94, 5.6),
        at(2, 1, 0.1),
      ],
      0,
      { thumb: true },
    )
    const [x, d, h] = rows.at(-1)
    guide.set(x * 0.001, -d * 0.001, (40 - h) * 0.001)
    // Place the effect on the side of the pad in contact with the thumb.
    if (time === 0.55) guide.add(new T.Vector3(0.002, -0.002, -0.002))
  })
  return { time, geometry, guide }
}

// The cel shader reads position/normal directly. Blend the small indexed
// mesh in place, without allocating GPU buffers or adding a draw call per pose.
let flickFrames
function purpleFlick(pinch) {
  const keys = (flickFrames ??= flickKeys.map(flickFrame))
  const geometry = keys[0].geometry.clone()
  const { position, normal } = geometry.attributes
  for (const a of [position, normal]) a.setUsage(T.DynamicDrawUsage)
  geometry.boundingSphere = new T.Sphere(new T.Vector3(), 0.2)
  let last
  return (age) => {
    const t = T.MathUtils.clamp(age, 0, keys.at(-1).time)
    const now = t > keys[1].time && t < 0.96 ? keys[1].time : t
    if (last === now) return geometry
    last = now
    let k = 1
    while (now > keys[k].time) k++
    const a = keys[k - 1],
      b = keys[k]
    const start = k === 2 ? 0.96 : a.time
    const ratio = (now - start) / (b.time - start)
    const u = k < 3 ? T.MathUtils.smoothstep(ratio, 0, 1) : ratio
    pinch.lerpVectors(a.guide, b.guide, u)
    for (const channel of ['position', 'normal']) {
      const attr = geometry.attributes[channel]
      const from = a.geometry.attributes[channel].array,
        to = b.geometry.attributes[channel].array
      for (let i = 0; i < from.length; i++) attr.array[i] = from[i] + u * (to[i] - from[i])
      attr.needsUpdate = true
    }
    return geometry
  }
}

export function sealHand(parent, cel) {
  const hand = new T.Group()
  parent.add(hand)
  const salute = fingers(false),
    crossed = fingers(true)
  const palm = new T.Mesh(salute, cel())
  hand.add(palm)
  hand.userData.pinch = new T.Vector3(0.01, -0.067, -0.063)
  let flick
  hand.sign = (cast, tint, power, split, age = 0) => {
    if (cast === 'purple') {
      flick ??= purpleFlick(hand.userData.pinch)
      palm.geometry = flick(age)
    } else palm.geometry = cast === 'portrait' || !cast ? salute : crossed
    const uniforms = palm.material.uniforms
    uniforms.tint.value.copy(tint)
    uniforms.power.value = power
    uniforms.split.value = split
  }
  return hand
}
