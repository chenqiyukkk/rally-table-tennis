import { updateClothNormals } from './cloth-normals.js'
import * as T from 'three'
import { mesh, texture } from './arena.js'

// UV layout: centre of back at 1/4, centre of chest at 3/4. Ink follows
// the rotating shoulder yoke and the waist independently.
const maps = new Map()
function fabric(look, name) {
  if (maps.has(look)) return maps.get(look)
  // Draw at 2x design coordinates. One mipmapped print is shared by all
  // seats, replay and preview rigs for the same character.
  const map = texture(768, 384, (c) => {
    const w = 1536, h = 768
    c.scale(0.5, 0.5)
    const main = c.createLinearGradient(0, 0, 0, h)
    const kit = new T.Color(look.kit)
    const tone = (k) => kit.clone().multiplyScalar(k).getStyle()
    const colors = [tone(0.38), tone(0.98), tone(0.65), tone(0.19)]
    colors.forEach((col, i) => main.addColorStop([0, 0.19, 0.56, 1][i], col))
    c.fillStyle = main
    c.fillRect(0, 0, w, h)
    const accent = new T.Color(look.trim).getStyle()
    const stripe = (points, color, width) => {
      c.strokeStyle = color
      c.lineWidth = width
      c.beginPath()
      points.forEach(([x, y]) => c.lineTo(x, y))
      c.stroke()
    }
    for (const offset of [0, 768]) {
      c.save()
      c.translate(offset, 0)
      // Repeated chevrons are woven into the lower panels.
      for (let j = 0; j < 32; j++) {
        const y = 380 + j * 16
        stripe(
          [
            [42, y - 135],
            [384, y + 31],
            [724, y - 188],
          ],
          j % 4 ? '#ffffff10' : '#050c2438',
          j % 4 ? 3 : 9,
        )
      }
      for (const side of [-1, 1]) {
        c.save()
        c.translate(384, 0)
        c.scale(side, 1)
        stripe(
          [
            [420, 766],
            [335, 539],
            [314, 339],
            [408, 98],
          ],
          '#081529',
          139,
        )
        stripe(
          [
            [330, 768],
            [276, 519],
            [253, 382],
          ],
          tone(1),
          14,
        )
        stripe(
          [
            [315, 768],
            [267, 526],
            [249, 434],
          ],
          accent,
          4,
        )
        stripe(
          [
            [62, 52],
            [318, 143],
            [423, 213],
          ],
          '#0d1829',
          88,
        )
        stripe(
          [
            [100, 105],
            [307, 174],
            [399, 231],
          ],
          accent,
          6,
        )
        stripe(
          [
            [181, 146],
            [308, 190],
            [399, 248],
          ],
          '#ffffff85',
          3,
        )
        c.restore()
      }
      c.restore()
    }
    // Fine warp threads, collar piping and double-stitched bottom hem.
    for (let i = 0; i < w; i += 5) {
      c.fillStyle = '#ffffff09'
      c.fillRect(i, 0, 1, h)
      c.fillStyle = '#040d2010'
      c.fillRect(i + 2, 0, 1, h)
    }
    c.fillStyle = '#0c1424'
    c.fillRect(0, 0, w, 73)
    c.fillStyle = accent
    c.fillRect(0, 72, w, 6)
    // The shirt tucks under the waistband. Both use the shorts dye so that
    // the two moving thigh panels meet cleanly during a deep, wide stance.
    c.fillStyle = '#19263e'
    c.fillRect(0, 644, w, 124)
    c.fillStyle = '#ffffff38'
    c.fillRect(0, 634, w, 2)
    c.fillRect(0, 640, w, 2)
    c.textAlign = 'center'
    c.fillStyle = '#f8fdff'
    c.shadowColor = '#00122c88'
    c.shadowOffsetY = 3
    c.font = 'bold 62px "Microsoft YaHei", sans-serif'
    c.fillText(name, 384, 260, 395)
    c.font = 'italic 900 96px Arial'
    c.fillText('RALLY', 384, 368)
    c.shadowOffsetY = 0
    c.fillStyle = accent
    c.fillRect(324, 397, 120, 5)
    c.save()
    c.transform(1, 0, -0.24, 1, 0, 0)
    for (let i = 0; i < 3; i++) c.fillRect(1300 + i * 22, 215 - i * 12, 16, 26 + i * 12)
    c.restore()
    c.fillStyle = 'white'
    c.font = 'italic 900 72px Arial'
    c.fillText('RALLY', 1152, 365)
    stripe(
      [
        [1052, 389],
        [1252, 389],
      ],
      accent,
      4,
    )
  })
  map.wrapS = T.RepeatWrapping
  maps.set(look, map)
  return map
}

const sections = [
  [-0.076, 0.01, 0.01],
  [-0.069, 0.161, 0.104],
  [-0.044, 0.172, 0.118],
  [0.01, 0.169, 0.121],
  [0.07, 0.166, 0.117],
  [0.12, 0.164, 0.115],
  [0.135, 0.171, 0.119],
  [0.21, 0.165, 0.116],
  [0.31, 0.159, 0.114],
  [0.41, 0.166, 0.118],
  [0.5, 0.175, 0.123],
  [0.6, 0.182, 0.13],
  [0.71, 0.197, 0.138],
  [0.82, 0.205, 0.136],
  [0.91, 0.216, 0.123],
  [1, 0.217, 0.111],
  [1.06, 0.189, 0.1],
  [1.1, 0.129, 0.083],
  [1.135, 0.078, 0.07],
  [1.16, 0.067, 0.066],
  [1.17, 0.001, 0.001],
]
const ring = 28
const stride = ring + 1
const sin = Array.from({ length: ring }, (_, i) => Math.sin(2 * Math.PI * (i / ring - 0.25)))
const cos = Array.from({ length: ring }, (_, i) => Math.cos(2 * Math.PI * (i / ring - 0.25)))
export function jersey(root) {
  const geo = new T.BufferGeometry(),
    indices = [],
    uv = []
  const positions = new T.BufferAttribute(new Float32Array(sections.length * stride * 3), 3)
  positions.setUsage(T.DynamicDrawUsage)
  const colors = []
  for (let j = 0; j < sections.length; j++) {
    const h = sections[j][0]
    for (let i = 0; i <= ring; i++) {
      const k = j * stride + i
      if (j && i < ring) indices.push(k - stride, k + 1 - stride, k, k + 1 - stride, k + 1, k)
      // Duplicate the underarm seam so the last quad does not sample the full jersey.
      uv.push(i / ring, (h + 0.076) / 1.246)
      const shade = 1 - 0.17 * Math.abs(sin[i % ring]) ** 6 - 0.09 * Math.cos(h * 28) * Math.exp(-h * 6)
      colors.push(shade, shade, shade)
    }
  }
  geo.setIndex(indices)
  geo.setAttribute('position', positions)
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.89 })
  const shirt = mesh(geo, material, root)
  shirt.name = 'Jersey'
  shirt.frustumCulled = false
  const hips = new T.Quaternion(),
    rotation = new T.Quaternion(),
    shoulders = new T.Quaternion()
  const line = new T.Vector3(),
    axis = new T.Vector3(),
    center = new T.Vector3(),
    point = new T.Vector3()
  const middle = new T.Vector3(),
    y = new T.Vector3(0, 1, 0)
  function select(look, name, lefty) {
    material.map = fabric(look, name)
    // Mirror each panel about its own centre when the pose is reflected.
    material.map.repeat.x = lefty ? -1 : 1
    material.map.offset.x = lefty ? 0.5 : 0
  }
  function update(body, hipYaw, left, right, build) {
    hips.setFromAxisAngle(y, hipYaw)
    middle.lerpVectors(left, right, 0.5)
    line.subVectors(right, left)
    const breadth = T.MathUtils.clamp(line.length() / 0.39, 0.9, 1.16)
    axis.set(1, 0, 0).applyQuaternion(body.quaternion)
    shoulders.setFromUnitVectors(axis, line.normalize()).multiply(body.quaternion)
    const twist = body.rotation.y - hipYaw
    for (let j = 0; j < sections.length; j++) {
      const [h, w, d] = sections[j]
      const blend = T.MathUtils.smoothstep(h, 0, 0.96)
      rotation.slerpQuaternions(hips, shoulders, blend)
      center.lerpVectors(body.position, middle, h)
      const width = w * T.MathUtils.lerp(build, breadth * (build > 1.12 ? 1.09 : 1), blend)
      const wrinkles = 0.0048 * Math.exp(-((h - 0.21) ** 2) / 0.054)
      for (let i = 0; i < ring; i++) {
        const fold =
          wrinkles *
          (Math.sin((i * 14 * Math.PI) / ring + twist * h * 7) +
            0.73 * Math.sin(35 * h + sin[i] * 4 + twist * 3))
        point
          .set(sin[i] * (width + fold), 0, cos[i] * (d * build + fold))
          .applyQuaternion(rotation)
          .add(center)
        positions.setXYZ(j * stride + i, point.x, point.y, point.z)
        if (i === 0) positions.setXYZ(j * stride + ring, point.x, point.y, point.z)
      }
    }
    positions.needsUpdate = true
    updateClothNormals(geo)
    const normal = geo.attributes.normal
    for (let j = 0; j < sections.length; j++) {
      const a = j * stride,
        b = a + ring
      line.fromBufferAttribute(normal, a).add(axis.fromBufferAttribute(normal, b)).normalize()
      for (const i of [a, b]) normal.setXYZ(i, line.x, line.y, line.z)
    }
  }
  return { select, update }
}
