import * as T from 'three'

// Illustrate in face coordinates. A curved strip follows the actual cheek,
// including its tapered chin, nose bridge and inset sockets. A single mesh
// holds the line work, whites, two-tone irises and moving eyelids.
const faces = {
  // iris, reflected colour, brow height, tilt, eye width, mouth, smile
  ma: [0x102858, 0x32d7fa, 13, 5.2, 21, 20, 1],
  fan: [0x53221a, 0xffae31, 15, 6.1, 22, 19, 0],
  captain: [0x352021, 0xf2a844, 15, 6.8, 21, 20, -1],
  waixie: [0x322557, 0xb28cfc, 12, 3.8, 22, 22, 4],
  heart: [0x681629, 0xff7231, 14, 6.2, 21, 22, 7],
  gibbon: [0x0e4845, 0x4fe7b7, 12, 3.5, 21, 19, 2],
  xiaozhan: [0x1b1744, 0x974ff3, 10, 4.5, 21, 17, 0],
  dazuo: [0x202c55, 0x759cd9, 13, 5.6, 22, 21, 3],
  liuge: [0x173c4d, 0x72dfac, 12, 4.2, 20, 20, 2],
}
const bell = (x, r) => Math.exp((-x * x) / (r * r))
const { clamp, smoothstep } = T.MathUtils
export function illustrateFace(head, id) {
  const info = head.userData.faceLandmarks
  if (!info || !faces[id]) return
  const { w, height, hair, shades, taper } = info
  const [iris, shine, arch, tilt, span, mouth, smile] = faces[id]
  const vertices = [],
    rgb = [],
    triangles = [],
    closed = []
  const paint = new T.Color()
  const ink = 0x11132b
  const depth = (u, v) => {
    const y = (v * 0.001) / height,
      jaw = smoothstep(-y, 0.14, 1)
    const x = (u * 0.001) / (w * (1 - taper * jaw))
    const nose = bell(x, 0.145) * (17 * bell(y + 0.266, 0.115) + 9 * bell(y + 0.1, 0.24))
    const socket = bell(Math.abs(x) - 0.38, 0.24) * bell(y + 0.083, 0.13)
    return -(98 * Math.max(0, 1 - x * x - y * y) ** 0.36 + nose - 5 * socket + 38 * jaw)
  }
  function point(x, y, d, color, blink = y) {
    const index = vertices.length / 3
    vertices.push(0.001 * x, 0.001 * y, 0.001 * (depth(x, y) - d))
    closed.push(0.001 * x, 0.001 * blink, 0.001 * (depth(x, blink) - d))
    paint.setHex(color).toArray(rgb, rgb.length)
    return index
  }
  function strip(n, sample) {
    let prev
    for (let i = 0; i <= n; i++) {
      const [a, b] = sample(i / n)
      if (prev) triangles.push(prev[0], prev[1], a, a, prev[1], b)
      prev = [a, b]
    }
  }
  function line(s, x0, x1, curve, radius, z, color) {
    strip(18, (u) => {
      const x = s * T.MathUtils.lerp(x0, x1, u),
        y = curve(u),
        k = radius(u)
      return [point(x, y - k, z, color), point(x, y + k, z, color)]
    })
  }
  for (const s of [-1, 1]) {
    if (!shades) {
      const cx = 34,
        cy = -10
      // Lens-shaped eye with a sharper outer corner. The upper lid casts a
      // short cool shadow which contracts to a stroke on the closed pose.
      function band(start, end, z, sub, fn) {
        strip(sub, (t) => {
          const offset = T.MathUtils.lerp(start, end, t),
            x = s * (cx + offset)
          const u = offset / span,
            f = Math.max(0.001, 1 - u * u)
          const centre = cy + 0.5 * tilt * u
          const hi = centre + (id === 'captain' ? 7.4 : 8.65) * f
          const lo = centre - 7.75 * f
          const shut = centre - 3 * f
          const [a, b, c, d, k = 0] = fn(t, hi, lo, centre, f)
          return [point(x, a, z, c, shut - k), point(x, b, z, d ?? c, shut + k)]
        })
      }
      band(-span, span, 1.32, 28, (_, hi, lo) => [lo, hi, 0xfffcf5])
      band(-span, span, 1.62, 28, (_, hi, lo, m, f) => [hi - 4.2 * f, hi, 0xd7d4e3])
      const disk = (ox, oy, r, z, c1, c2 = c1) => {
        band(ox - r, ox + r, z, 26, (t, hi, lo) => {
          const delta = r * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2))
          const a = clamp(cy + oy - delta, lo, hi),
            b = clamp(cy + oy + delta, lo, hi)
          return [a, b, c1, c2]
        })
      }
      disk(-1.65, 1, 9.42, 1.98, ink)
      disk(-1.65, 0.95, 8.32, 2.36, shine, iris)
      disk(-1.65, 3.5, 6.49, 2.74, iris, ink)
      disk(-1.65, 1.4, 4.21, 3.11, ink)
      disk(-1.55 - 3.18 * s, 3.96, 2.66, 3.5, 0xffffff)
      disk(-1.62 + 3.5 * s, -3.3, 1.1, 3.5, 0xfffdf0)
      band(-span, span, 3.72, 24, (t, hi, lo, m, f) => [lo - 0.97 * f, lo + 0.46 * f, 0x69312f])
      band(-span, span, 4.07, 28, (t, hi, lo, m, f) => [
        hi - 1.08 * f,
        hi + 3.46 * f + 1.93 * t,
        ink,
        ink,
        1.42 * f + 0.2,
      ])
      line(
        s,
        cx - span - 1,
        cx + span + 6,
        (t) => 0.1 + (arch + 1) * Math.sin(1.94 * t) + 1.2 * t,
        (t) => 0.19 + 3.97 * Math.pow(1 - t, 0.47) + 0.76 * Math.sin(t * Math.PI),
        2.45,
        hair,
      )
      line(
        s,
        21,
        52,
        (t) => 0.2 + 6.5 * Math.sin(2.2 * t) + t * 2,
        (t) => 0.56 * Math.sin(t * Math.PI),
        1.35,
        0x9e5045,
      )
    }
    // Inner helix and small hatch marks below the outer eye.
    for (let j = 0; j < 3; j++)
      line(
        s,
        43 + 4.6 * j,
        46 + 4.6 * j,
        (t) => -26 + t * 5 + j * 0.95,
        (t) => 0.59 * Math.sin(Math.PI * t),
        1.31,
        0xb65b4b,
      )
    line(
      s,
      5.1,
      10,
      (t) => -34.6 + 1.35 * t,
      (t) => 0.79 * Math.sin(t * Math.PI),
      1.9,
      0xad5143,
    )
  }
  line(
    1,
    -3.7,
    3.3,
    (t) => -34.1 - 1.86 * Math.sin(t * Math.PI),
    (t) => 0.87 * Math.sin(t * Math.PI),
    1.84,
    0x96362f,
  )
  line(
    1,
    -mouth,
    mouth,
    (t) => -54.6 + smile * (2 * t - 1) ** 2 + 1.32 * Math.sin(3.25 * t + 0.4),
    (t) => 0.13 + 1.51 * Math.sin(t * Math.PI) ** 0.55,
    2.1,
    0x491e29,
  )
  line(
    1,
    -7,
    7,
    (t) => -61 - 0.58 * Math.sin(t * Math.PI),
    (t) => 0.89 * Math.sin(t * Math.PI),
    1.52,
    0xcc7055,
  )
  // Keep lids open through contact. Draw the inside of the mouth as a
  // curved strip so it deforms with the cheek on an exhale or a smile.
  const focus = vertices.slice(),
    breath = vertices.slice(),
    grin = vertices.slice()
  for (let i = 0; i < vertices.length; i += 3) {
    const u = vertices[i] * 1000,
      v = vertices[i + 1] * 1000,
      a = Math.abs(u)
    const d = depth(u, v) - vertices[i + 2] * 1000
    const shift = (arr, y) => {
      arr[i + 1] = y * 0.001
      arr[i + 2] = (depth(u, y) - d) * 0.001
    }
    if (v > -0.5 && a > 8) shift(focus, v - 3.4 * (1 - smoothstep(a, 18, 52)))
    if (v < -44) {
      const k = Math.min(1, a / mouth)
      const e = (i / 3) % 2 === 0 ? -1 : 1
      shift(breath, v + e * 15 * (1 - k * k) - (e < 0 ? 2 : 0))
      shift(grin, v + (6 - smile * 0.7) * k * k - 1)
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setIndex(triangles)
  g.morphAttributes.position = [closed, focus, breath, grin].map((p) => new T.Float32BufferAttribute(p, 3))
  const marks = new T.Mesh(
    g,
    new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true, toneMapped: false }),
  )
  marks.name = 'CourtExpression'
  head.add(marks)
  return (t, { effort, breath, smile }) => {
    const u = (t + id.length * 0.41) % 3.83
    const weights = marks.morphTargetInfluences
    weights[0] = (1 - smoothstep(Math.abs(u - 0.114), 0.012, 0.069)) * (1 - smoothstep(effort, 0.12, 0.4))
    weights[1] = effort * (1 - weights[0])
    weights[2] = Math.min(0.43, breath)
    weights[3] = smile
  }
}
