import * as T from 'three'

// Millimetres from the wrist joint. +x is the thumb, -y the palm and -z the fingertips.
// Fit elliptical sections to each phalanx and rotate the sections through the joints.
function fingers(cross) {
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
          p.y += 25 * pad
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

  sealDigits(part, cross)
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

export function sealHand(parent, cel) {
  const hand = new T.Group()
  parent.add(hand)
  const salute = fingers(false),
    crossed = fingers(true)
  const palm = new T.Mesh(salute, cel())
  hand.add(palm)
  hand.sign = (cast, tint, power) => {
    palm.geometry = cast === 'portrait' || !cast ? salute : crossed
    const uniforms = palm.material.uniforms
    uniforms.tint.value.copy(tint)
    uniforms.power.value = power
  }
  return hand
}
