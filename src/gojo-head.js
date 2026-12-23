import * as T from 'three'
import { mesh } from './arena.js'
import { form, sweep, combine } from './details.js'

const { cos, sin, exp, abs, PI } = Math
const tau = 2 * PI
const vec = (...xyz) => new T.Vector3(...xyz)
const skin = 0xffdfc9

// The face uses a single continuous nose / cheek surface, with its ink lines
// sampled back onto the same surface. Coordinates below are in millimetres.
const profile = [
  [-118, 1, 1, -64, 0],
  [-115, 14, 12, -59, 0],
  [-109, 28, 23, -53, 0],
  [-97, 43, 40, -42, 0],
  [-85, 57, 56, -31, 0],
  [-79, 61, 60, -29, 0],
  [-73, 65, 65, -26, 0],
  [-68, 68, 68, -23, 0],
  [-62, 71, 72, -20, 0],
  [-57, 74, 76, -17, 2],
  [-54, 75, 77, -16, 4],
  [-50, 77, 79, -15, 9],
  [-47, 78, 80, -14, 13],
  [-42, 80, 82, -13, 12],
  [-35, 82, 85, -11, 10],
  [-23, 85, 89, -8, 6],
  [-11, 87, 94, -5, 4],
  [0, 88, 99, 0, 3],
  [34, 86, 94, 0, 0],
  [76, 69, 74, 5, 0],
  [108, 1, 1, 9, 0],
]
function curvePoint([y, w, d, z, nose], a) {
  const x = w * sin(a),
    front = cos(a)
  const cheek = front > 0 ? front ** 0.86 : front
  return [x, y, z - d * cheek - (front > 0 ? nose * exp((-x * x) / 47) : 0)]
}
function lineOnFace(x, y) {
  const i = profile.findIndex((p) => p[0] >= y)
  const a = profile[i - 1],
    b = profile[i]
  const r = (y - a[0]) / (b[0] - a[0])
  const depth = (p) => curvePoint(p, Math.asin(x / p[1]))[2]
  return [x, y, T.MathUtils.lerp(depth(a), depth(b), r) - 0.46]
}

// All painted surfaces share a material. The UV pair carries the pigment family
// and an artist-defined value for each lock, cheek, or blindfold pleat.
function topology(head, color, rows, count, sample) {
  const geometry = new T.BufferGeometry()
  const positions = [],
    uv = [],
    index = []
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < count; i++) {
      const k = positions.length / 3
      const [x, y, z, layer, value] = sample(i, j, (tau * i) / count)
      positions.push(x / 1000, y / 1000, z / 1000)
      uv.push(layer, value)
      if (j === 0) continue
      const next = i + 1 === count ? k - count + 1 : k + 1
      index.push(k - count, k, next - count, next - count, k, next)
    }
  geometry.setIndex(index)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  mesh(geometry, color, head)
}

function line(head, color, coords, widths, sides = 5) {
  const obj = sweep(
    head,
    color,
    coords.map((p) => p.map((x) => x * 0.001)),
    widths.map((w) => w * 0.001),
    sides,
  )
  obj.geometry.attributes.uv.array.fill(0)
}

function face(head, loose) {
  topology(head, skin, profile.length, 96, (i, j, a) => {
    const p = curvePoint(profile[j], a)
    const blush = 1 - 0.19 * exp(-((abs(p[0]) - 49) ** 2 + (p[1] + 41) ** 2) / 470)
    return [...p, 2, blush]
  })
  // Subtle, broken strokes leave a highlight in the lip and below the nose.
  const stroke = (points, widths, color) =>
    line(
      head,
      color,
      points.map((p) => lineOnFace(...p)),
      widths,
      8,
    )
  stroke(
    loose
      ? [
          [-21, -76],
          [-13, -74],
          [-4, -73.2],
          [4, -73.5],
          [12, -73.5],
          [18, -74.3],
          [22, -75.5],
        ]
      : [
          [-24, -69],
          [-20, -71.7],
          [-8, -73.5],
          [2, -73.8],
          [11, -73],
          [20, -71],
          [25, -68],
        ],
    [0.22, 0.82, 0.92, 1.2, 1, 0.75, 0.18],
    0x683642,
  )
  stroke(
    [
      [-8, -79],
      [-2, -80],
      [6, -79.5],
      [9, -78],
    ],
    [0.08, 1.35, 0.86, 0.09],
    0xe09f93,
  )
  if (!loose)
    stroke(
      [
        [-7, -76],
        [-1, -76.5],
        [4, -76],
      ],
      [0.2, 0.67, 0.06],
      0xffefe2,
    )
  stroke(
    [
      [-7, -51],
      [-3, -53],
      [-1, -53],
    ],
    [0.3, 0.65, 0.1],
    0xc47c71,
  )
  stroke(
    [
      [2, -49],
      [5, -51],
      [7, -50],
    ],
    [0.1, 0.64, 0.24],
    0xb16d63,
  )
  stroke(
    [
      [1, -40],
      [0.6, -44],
      [-0.3, -45],
    ],
    [0.08, 0.9, 0.21],
    0xfff3e6,
  )
  for (const s of [-1, 1]) {
    const ear = (col, x, y, z, w, h, d, rz) =>
      form(
        head,
        col,
        [(s * x) / 1000, y / 1000, z / 1000],
        [w / 1000, h / 1000, d / 1000],
        [0.13, -0.34 * s, -s * rz],
      )
    ear(0xf5bea3, 87, -25, -1, 12, 26, 11, 0.27)
    ear(0xd6887c, 92, -21, -8, 7, 18, 4, 0.24)
    line(
      head,
      skin,
      [
        [s * 82, -11, -8],
        [s * 96, -3, -8],
        [s * 101, -16, -6],
        [s * 91, -42, -7],
        [s * 82, -47, -10],
      ],
      [1.2, 3.4, 3.6, 2.3, 0.18],
      7,
    )
    line(
      head,
      skin,
      [
        [s * 87, -31, -12],
        [s * 92, -21, -13],
        [s * 94, -12, -10],
        [s * 89, -17, -11],
      ],
      [1.6, 2.4, 1.7, 0.31],
    )
    line(
      head,
      0x914b54,
      [
        [s * 86, -29, -12],
        [s * 88, -24, -13],
        [s * 89, -19, -14],
      ],
      [0.36, 1.5, 0.12],
    )
  }
}

function blindfold(head) {
  const rows = [
    [-25, 89, 97, 0.06],
    [-28, 93, 104, 0.04],
    [-27, 94, 106, 0.16],
    [-24, 95, 107, 0.54],
    [-19, 95, 107, 0.41],
    [-12, 94, 106, 0.12],
    [-10, 94, 106, 0.06],
    [-8, 95, 107, 0.75],
    [-4, 96, 108, 0.98],
    [1, 96, 108, 0.63],
    [9, 95, 107, 0.33],
    [13, 94, 106, 0.12],
    [14, 94, 106, 0.08],
    [15, 95, 107, 0.56],
    [18, 96, 108, 0.75],
    [25, 96, 107, 0.51],
    [31, 96, 106, 0.34],
    [33, 95, 104, 0.24],
    [33, 89, 92, 0.09],
  ]
  topology(head, 0x141325, rows.length, 84, (i, j, a) => {
    const [h, w, d, shade] = rows[j]
    const brow = 11 * (1 - cos(a)) - 8 * cos(2 * a) + 1.7 * sin(3 * a)
    const wrap = 5 * sin(a * 2 + 0.8) * cos(h * 0.075 + 0.13) + 2 * sin(a + 0.2) * cos(h * 0.084)
    const z = -d * cos(a) - 3 * exp(-(sin(a) ** 2) / 0.054)
    return [w * sin(a), h + brow + wrap, z, 3, shade]
  })
}

// Curved asymmetric locks grown from the hairline. A broad ridge, the two
// painted flanks and the wispy tip follow one shared cubic. Shorter locks
// interleave with the long ones, instead of forming concentric crowns.
function lock(head, p, width, azimuth, tone, flip = 1) {
  const path = new T.CubicBezierCurve3(...p.map((pt) => vec(...pt)))
  const outward = vec(sin(azimuth), 0, -cos(azimuth))
  const normal = vec(),
    across = vec()
  const planes = [
    [-1, 0, 0.23],
    [-0.72, 0.32, 0.62],
    [-0.42, 0.43, 0.86],
    [-0.08, 0.56, 1],
    [0.15, 0.44, 0.91],
    [0.48, 0.32, 0.68],
    [0.67, 0.22, 0.52],
    [1, 0, 0.1],
    [0.52, -0.34, 0.21],
    [0, -0.46, 0.22],
    [-0.52, -0.24, 0.1],
  ]
  const widths = [0.65, 0.96, 1, 0.89, 0.72, 0.52, 0.33, 0.15, 0.008]
  let c
  topology(head, 0xffffff, widths.length, planes.length, (i, j) => {
    const f = j / (widths.length - 1)
    if (i === 0) {
      c = path.getPoint(f)
      const axis = path.getTangent(f)
      across.crossVectors(outward, axis).normalize()
      normal.crossVectors(axis, across).normalize()
      across.applyAxisAngle(axis, flip * 0.62 * (f - 0.3))
      normal.applyAxisAngle(axis, flip * 0.62 * (f - 0.3))
    }
    const [u, v, level] = planes[i]
    const w = width * widths[j] * 0.76
    const pos = c
      .clone()
      .addScaledVector(across, u * w)
      .addScaledVector(normal, v * w * 0.79)
    const depth = 0.42 + 0.55 * T.MathUtils.smoothstep(f, 0, 0.73)
    return [pos.x, pos.y, pos.z, 4, tone * depth * level]
  })
}

function hair(head, loose) {
  // Main swept silhouette. Vary height and curl independently of the roots.
  const rings = [
    [14, 91, 103],
    [38, 98, 110],
    [72, 100, 112],
    [103, 89, 93],
    [126, 68, 60],
    [143, 28, 24],
    [148, 1, 1],
  ]
  topology(head, 0xeaf1ff, rings.length, 36, (i, j, a) => {
    const [y, w, d] = rings[j]
    return [w * sin(a), (y + 9 * (1 - cos(a))) * (loose ? 0.89 : 1), 9 - d * cos(a), 4, 0.16 + j * 0.04]
  })
  // The cropped nape follows the skull under the band. Sink both ends
  // into the temples, leaving a clear strip of neck above the collar.
  const crop = [
    [-39, 76, 80, -11],
    [-32, 83, 90, -9],
    [-15, 88, 97, -5],
    [2, 90, 101, 0],
    [24, 91, 102, 1],
    [45, 84, 92, 3],
  ]
  topology(head, 0xb8c7ea, crop.length, 64, (i, j, a) => {
    const [y, w, d, cz] = crop[j]
    const back = T.MathUtils.smoothstep(-cos(a), -0.05, 0.27)
    const r = 0.83 + 0.17 * back
    const notch = (7 * sin(a) ** 2 + 2.8 * sin(a * 19) + 1.9 * cos(13 * a)) * (1 - j / 5)
    return [w * sin(a) * r, y + notch, cz - d * cos(a) * r, 4, 0.035 + j * 0.037]
  })
  if (loose) {
    // Wind lifts the crown into overlapping, side-swept sheets.
    for (let i = 0; i < 17; ++i) {
      const x = 14 * (i - 8),
        r = sin(7.12 * i),
        k = cos(4.96 * i)
      lock(
        head,
        [
          [x * 0.33, 93, 16],
          [x * 0.41 + 10, 161, -99 + 36 * k],
          [x * 0.77 + 62, 134 + 29 * r, -109 + 19 * k],
          [x * 0.69 + 103, 110 + 44 * r + 13 * k, -81 + 31 * k],
        ],
        31 + 10 * k,
        x * 0.009,
        1.26,
        i % 2 ? 1 : -1,
      )
    }
    for (let i = 0; i < 17; i++) {
      const x = i * 10 - 75,
        r = sin(2.68 * i),
        k = cos(i * 5.56)
      lock(
        head,
        [
          [x * 0.6, 96, 12],
          [x * 0.6 + 21, 168 + 17 * r, -83],
          [x * 0.6 + 88, 118 + 46 * k, -138 + 44 * r],
          [x * 0.6 + 121, 124 + 54 * k, -78 + 38 * r],
        ],
        13 + 7 * r,
        x * 0.008,
        1.01,
        i % 2 ? 1 : -1,
      )
    }
    // A shorter, windblown crown for the unmasked cut-in. Leave a gap
    // above the lit eye, with one strand crossing the far brow.
    for (let i = 0; i < 28; i++) {
      const a = (tau * i) / 28,
        x = sin(a),
        z = -cos(a),
        r = sin(i * 4.47)
      const tip = 128 + 22 * cos(i * 5.75)
      lock(
        head,
        [
          [32 * x, 106, 26 * z],
          [80 * x, 174 + 21 * r, 79 * z],
          [110 * x - 17, 117 + 28 * r, 105 * z],
          [tip * x + 30, 83 + 55 * r, tip * z + 22],
        ],
        31,
        a,
        1,
        i % 2 ? 1 : -1,
      )
      if (z > -0.66)
        lock(
          head,
          [
            [77 * x, 78, 90 * z],
            [102 * x, 46, 117 * z],
            [106 * x - 3, 13, 110 * z],
            [119 * x - 8, -14 + 29 * r, 106 * z + 21],
          ],
          20,
          a,
          0.96,
        )
    }
    for (const [x, tx, y, z, w] of [
      [-60, -112, -48, -58, 25],
      [-53, -85, -19, -81, 24],
      [-42, -68, -42, -101, 24],
      [-25, -50, -17, -110, 28],
      [-9, -29, -29, -119, 26],
      [12, -6, -33, -120, 22],
      [32, 13, -10, -119, 26],
      [39, 57, 4, -117, 24],
      [52, 72, -29, -99, 19],
      [64, 93, -15, -86, 25],
      [72, 97, -52, -54, 22],
      [-10, -81, 20, -111, 19],
      [18, -29, 1, -126, 18],
      [31, 3, 13, -132, 20],
      [48, 96, 30, -107, 22],
      [-29, -8, -35, -113, 25],
      [-12, -54, 2, -98, 33],
      [15, 40, 0, -109, 25],
      [5, 18, -25, -112, 21],
      [49, 65, -35, -90, 18],
      [-55, -78, -39, -88, 22],
    ]) {
      const a = x * 0.014
      lock(
        head,
        [
          [x * 0.63, 116, -26],
          [x, 114, -126],
          [tx + 31, 34, z - 17],
          [tx, y, z],
        ],
        w * 1.37,
        a,
        1.08,
        -1,
      )
    }
    return
  }
  // Break up the smooth cap visible between the swept-back tips.
  for (let i = -4; i <= 4; i++) {
    const x = i * 16,
      h = 169 + 17 * sin(4.68 * i) - 0.32 * Math.abs(x)
    lock(
      head,
      [
        [x * 0.62, 78, -59],
        [x - 17, 113, -78],
        [x + 4, h - 15, -42],
        [x + 18, h, -5],
      ],
      25,
      x * 0.009,
      1.07,
      i % 2 ? 1 : -1,
    )
  }
  // A layered fan over each temple and the back of the skull.
  for (let i = -10; i <= 10; i++) {
    const a = PI + i * 0.216,
      x = sin(a),
      z = -cos(a),
      k = sin(i * 3.29),
      m = sin(i * 7.91)
    const top = 93 + 29 * m + 16 * z
    lock(
      head,
      [
        [83 * x, 17 + 17 * z, 10 + 95 * z],
        [122 * x, 55, 11 + 127 * z],
        [91 * x + 26 * k, top - 11, 15 + 114 * z],
        [133 * x + 9 * k, top, 33 + (122 + 21 * k) * z],
      ],
      22 + 3 * k,
      a,
      0.93,
      i % 2 ? 1 : -1,
    )
    const b = a + 0.116,
      l = sin(b),
      d = -cos(b)
    lock(
      head,
      [
        [57 * l, 64, 6 + 79 * d],
        [89 * l + 12, 95, 18 + 119 * d],
        [91 * l - 21 * m, 135, 22 + 94 * d],
        [(89 + 31 * k) * l + 24 * m, 151 + 26 * k, 48 + 99 * d],
      ],
      27,
      b,
      1.13,
    )
  }
  // Hero locks: a curled forelock, long central sweep and scattered flyaways.
  for (const [x, y, z, dx, dy, dz, w, turn] of [
    [-67, 36, -63, -132, 116, -84, 25, -1],
    [-53, 42, -56, -108, 151, -29, 30, -1],
    [-44, 62, -39, -65, 172, 42, 33, -1],
    [-11, 79, 0, -31, 201, 93, 34, -1],
    [23, 71, 2, 49, 197, 77, 36, 1],
    [49, 56, -35, 94, 168, 33, 31, 1],
    [56, 36, -66, 127, 119, -26, 30, 1],
    [76, 37, -51, 144, 96, -70, 21, 1],
    [-62, 24, -78, -114, 78, -106, 19, -1],
    [-48, 25, -84, -83, 121, -88, 23, -1],
    [-24, 27, -75, -70, 162, -39, 30, -1],
    [12, 36, -58, 5, 177, 18, 34, 1],
    [43, 32, -76, 88, 157, -54, 25, 1],
    [56, 23, -87, 120, 109, -84, 20, 1],
    [-32, 27, -91, -38, 141, -84, 24, 1],
    [-3, 24, -93, 38, 159, -60, 31, 1],
    [28, 23, -94, 96, 102, -92, 24, 1],
    [40, 22, -90, 93, 73, -104, 14, 1],
    [4, 24, -101, -16, 121, -90, 18, -1],
    [-42, 28, -91, -87, 89, -111, 13, -1],
  ]) {
    const a = Math.atan2(x, -z)
    lock(
      head,
      [
        [x, y, z],
        [x * 1.12 + 14 * turn, y + (dy - y) * 0.38, z - 33],
        [dx - 29 * turn, dy - 32, dz - 23],
        [dx, dy, dz],
      ],
      w,
      a * 0.72,
      1 + 0.15 * cos(x),
      turn,
    )
    if (w > 21) {
      lock(
        head,
        [
          [x, y + 4, z],
          [x * 1.24 + 21 * turn, y + (dy - y) * 0.48, z - 37],
          [dx - 34 * turn, dy - 26, dz - 39],
          [dx + 8 * turn, dy - 9, dz - 20],
        ],
        w * 0.42,
        a * 0.72,
        1.12,
        -turn,
      )
    }
  }
  // Fine wisps cross the larger locks, particularly along the hairline.
  for (let i = -6; i <= 6; i++) {
    const a = i * 0.206,
      x = sin(a),
      z = -cos(a)
    const y = 97 + 47 * cos(a) + 22 * sin(i * 11.4)
    const tip = 98 * x + 36 * sin(i * 7.45)
    lock(
      head,
      [
        [85 * x, 20 + 12 * x * x, 101 * z],
        [116 * x - 12, 58, 119 * z],
        [tip - 16, y - 38, 132 * z],
        [tip + 8, y, 96 * z],
      ],
      9 + 5 * cos(i * 3.1),
      a,
      0.92,
      i % 2 ? 1 : -1,
    )
  }
}

// The two poses use identical facial proportions. Cache immutable vertices
// across gallery, player and rival, but keep animation uniforms per seat.
const heads = new Map()
export function headGeometry(loose) {
  if (!heads.has(loose)) {
    const head = new T.Group()
    face(head, loose)
    if (!loose) blindfold(head)
    hair(head, loose)
    combine(head)
    heads.set(loose, head.children[0].geometry)
  }
  return heads.get(loose)
}
