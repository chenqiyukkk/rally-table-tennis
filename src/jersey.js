import * as T from 'three'
import { mesh, texture } from './arena.js'

// UV layout: centre of back at 1/4, centre of chest at 3/4. Ink follows
// the rotating shoulder yoke and the waist independently.
const maps = new Map()
function fabric(ma) {
  if (maps.has(ma)) return maps.get(ma)
  const map = texture(1536, 768, (c, w, h) => {
    const main = c.createLinearGradient(0, 0, 0, h)
    const colors = ma
      ? ['#064676', '#00abd2', '#087da9', '#073459']
      : ['#080e1b', '#263044', '#151c2a', '#090d18']
    colors.forEach((col, i) => main.addColorStop([0, 0.19, 0.56, 1][i], col))
    c.fillStyle = main
    c.fillRect(0, 0, w, h)
    const accent = ma ? '#93f6ff' : '#ffba66'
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
            [332, y + 31],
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
          ma ? '#04d5e4' : '#ee4535',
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
    c.fillStyle = '#ffffff4a'
    c.fillRect(0, 714, w, 2)
    c.fillRect(0, 720, w, 2)
    c.textAlign = 'center'
    c.fillStyle = '#f8fdff'
    c.shadowColor = '#00122c88'
    c.shadowOffsetY = 3
    c.font = '900 65px Arial'
    c.fillText(ma ? '小蓝' : '小橙', 384, 266, 421)
    c.font = '900 102px Arial'
    c.fillText('CHN', 384, 370)
    c.shadowOffsetY = 0
    c.fillStyle = accent
    c.fillRect(324, 397, 120, 5)
    c.fillStyle = '#eb302c'
    c.fillRect(1236, 196, 88, 59)
    c.fillStyle = '#ffdf4a'
    for (const [x, y, r] of [
      [1253, 213, 10],
      [1269, 202, 3],
      [1275, 209, 3],
      [1275, 217, 3],
      [1269, 224, 3],
    ]) {
      c.beginPath()
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5,
          radius = i % 2 ? r * 0.43 : r
        c.lineTo(x + radius * Math.sin(a), y - radius * Math.cos(a))
      }
      c.fill()
    }
    c.fillStyle = 'white'
    c.font = 'italic 900 32px Arial'
    c.fillText('RALLY', 1025, 242, 94)
    c.font = 'italic 900 57px Arial'
    c.fillText('CHINA', 1152, 368)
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
  maps.set(ma, map)
  return map
}

const sections = [
  [-0.076, 0.01, 0.01],
  [-0.069, 0.168, 0.115],
  [-0.044, 0.181, 0.121],
  [0.01, 0.179, 0.119],
  [0.07, 0.183, 0.125],
  [0.13, 0.176, 0.12],
  [0.19, 0.171, 0.119],
  [0.27, 0.164, 0.116],
  [0.34, 0.163, 0.114],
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
const ring = 48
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
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.89, map: fabric(true) })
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
  return (body, hipYaw, left, right, track) => {
    const ma = track > 0
    material.map = fabric(ma)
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
      const width = w * (ma ? 0.97 : 1.055) * T.MathUtils.lerp(1, breadth, blend)
      const wrinkles = 0.0048 * Math.exp(-((h - 0.21) ** 2) / 0.054)
      for (let i = 0; i < ring; i++) {
        const fold =
          wrinkles *
          (Math.sin((i * 14 * Math.PI) / ring + twist * h * 7) +
            0.73 * Math.sin(35 * h + sin[i] * 4 + twist * 3))
        point
          .set(sin[i] * (width + fold), 0, cos[i] * (d * (ma ? 0.96 : 1.07) + fold))
          .applyQuaternion(rotation)
          .add(center)
        positions.setXYZ(j * stride + i, point.x, point.y, point.z)
        if (i === 0) positions.setXYZ(j * stride + ring, point.x, point.y, point.z)
      }
    }
    positions.needsUpdate = true
    geo.computeVertexNormals()
    const normal = geo.attributes.normal
    for (let j = 0; j < sections.length; j++) {
      const a = j * stride,
        b = a + ring
      line.fromBufferAttribute(normal, a).add(axis.fromBufferAttribute(normal, b)).normalize()
      for (const i of [a, b]) normal.setXYZ(i, line.x, line.y, line.z)
    }
  }
}
