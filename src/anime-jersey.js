import { updateClothNormals } from './cloth-normals.js'
import * as T from 'three'
import { mesh, texture } from './arena.js'

// The shadow print and the cut at the waist are specific to each uniform.
// All other knit panels use the roster colour, including the socks and shoes.
const print = {
  ma: '#1650ad',
  fan: '#bf2921',
  captain: '#900d37',
  waixie: '#492099',
  heart: '#b21137',
  xiaozhan: '#401477',
  gibbon: '#005456',
  dazuo: '#ec6f13',
  liuge: '#66bd20',
  manong: '#670e32',
}
const navy = '#12213c',
  paper = '#f7fcff'
function artwork(c, id, trim, front) {
  const shade = print[id]
  const patch = (color, ...points) => {
    c.fillStyle = color
    c.beginPath()
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
    c.closePath()
    c.fill()
  }
  const pair = (draw) => {
    draw()
    c.save()
    c.translate(768, 0)
    c.scale(-1, 1)
    draw()
    c.restore()
  }
  // Keep a clear field through the shoulder blades for the name.
  const rise = front ? 0 : 114
  c.save()
  c.translate(0, rise)
  switch (id) {
    case 'fan': // fast rising diagonal
      patch(shade, 0, 253, 386, 416, 233, 418, 704, 634, 0, 730)
      patch(navy, 0, 322, 435, 524, 237, 500, 515, 642, 0, 695)
      patch(trim, 0, 290, 349, 461, 239, 432, 0, 338)
      break
    case 'captain':
      pair(() => {
        patch(shade, 0, 228, 384, 431, 384, 698, 0, 482)
        patch(navy, 0, 224, 384, 408, 384, 482, 0, 317)
        patch(trim, 0, 312, 384, 486, 384, 504, 0, 339)
      })
      break
    case 'waixie':
      patch(shade, 0, 551, 614, 321, 468, 438, 768, 251, 768, 711, 0, 711)
      patch(navy, 185, 640, 472, 444, 442, 522, 768, 308, 768, 622, 513, 721)
      patch(trim, 768, 353, 517, 522, 573, 504, 768, 430)
      break
    case 'heart':
      patch(shade, 0, 330, 296, 485, 477, 446, 768, 323, 768, 732, 0, 732)
      patch(navy, 0, 392, 250, 452, 305, 432, 362, 526, 428, 392, 468, 453, 768, 374, 768, 750, 0, 750)
      patch(
        trim,
        0,
        365,
        241,
        446,
        309,
        411,
        361,
        491,
        425,
        356,
        473,
        434,
        768,
        346,
        768,
        382,
        467,
        462,
        428,
        403,
        364,
        542,
        304,
        441,
        250,
        462,
        0,
        406,
      )
      break
    case 'xiaozhan':
      patch(shade, 0, 238, 247, 456, 178, 317, 633, 674, 0, 695)
      patch(navy, 0, 342, 405, 654, 0, 719)
      patch(trim, 0, 277, 353, 566, 126, 421, 0, 344)
      patch(trim, 768, 351, 547, 606, 768, 437)
      break
    case 'gibbon':
      pair(() => {
        patch(shade, 0, 157, 178, 424, 343, 618, 0, 706)
        patch(navy, 0, 222, 148, 408, 82, 352, 281, 645, 0, 698)
        patch(trim, 0, 284, 241, 524, 152, 476, 0, 344)
      })
      break
    case 'dazuo':
      patch(shade, 0, 651, 0, 354, 238, 552, 607, 681)
      patch(navy, 768, 129, 568, 284, 222, 691, 768, 676)
      patch(paper, 768, 108, 416, 431, 569, 270, 768, 81)
      patch(shade, 768, 404, 521, 654, 768, 698)
      break
    case 'liuge':
      patch(shade, 0, 169, 315, 611, 0, 711)
      patch(navy, 0, 560, 768, 314, 768, 477, 0, 746)
      patch(trim, 0, 479, 420, 390, 0, 531)
      patch(trim, 768, 496, 406, 638, 768, 544)
      break
    case 'manong':
      pair(() => {
        patch(shade, 0, 133, 252, 453, 168, 433, 324, 709, 0, 704)
        patch(navy, 0, 144, 168, 354, 131, 319, 259, 691, 0, 692)
        patch(trim, 0, 222, 202, 424, 149, 410, 263, 635, 96, 368, 144, 382, 0, 264)
      })
      break
  }
  c.restore()
  // Raglan seams carry through to the collar. A single folded wedge on
  // either side of the waistband stays readable from the match camera.
  pair(() => {
    patch(navy, 0, 307, 132, 441, 151, 590, 208, 746, 0, 761)
    patch(shade, 63, 66, 229, 36, 152, 74, 23, 273)
    patch(trim, 31, 276, 169, 62, 202, 53, 153, 102)
    patch('#0c102848', 93, 521, 313, 603, 157, 569, 241, 638, 107, 603)
    patch('#08162c34', 122, 610, 326, 667, 150, 647)
    patch('#ffffff2d', 121, 549, 267, 597, 187, 577)
  })
}

const maps = new Map()
function fabric(id, name, lefty, palette) {
  const team = palette.team.getStyle(),
    trim = palette.trim.getStyle()
  const key = [id, name, lefty, team, trim].join('/')
  if (maps.has(key)) return maps.get(key)
  const map = texture(768, 384, (c) => {
    c.scale(0.5, 0.5)
    c.fillStyle = team
    c.fillRect(0, 0, 1536, 768)
    for (const front of [false, true]) {
      c.save()
      c.translate(front ? 768 : 0, 0)
      c.beginPath()
      c.rect(0, 0, 768, 768)
      c.clip()
      artwork(c, id, trim, front)
      const high = id === 'dazuo' || id === 'liuge'
      c.fillStyle = high ? navy : paper
      c.textAlign = 'center'
      if (front) {
        c.font = 'italic 900 56px Arial'
        c.fillText('RALLY', 323, 235, 197)
        c.transform(1, 0, -0.23, 1, 0, 0)
        for (let j = 0; j < 3; j++) c.fillRect(502 + j * 24, 199 - j * 13, 16, 34 + j * 13)
      } else {
        c.font = 'bold 86px "Microsoft YaHei",sans-serif'
        c.fillText(name, 384, 246, 353)
        c.font = 'italic 900 93px Arial'
        c.fillText('RALLY', 384, 346, 332)
        c.fillStyle = trim
        c.fillRect(326, 375, 116, 9)
      }
      c.restore()
    }
    c.fillStyle = navy
    c.fillRect(0, 0, 1536, 71)
    c.fillStyle = trim
    c.fillRect(0, 46, 1536, 8)
    // Exposed sternum inside the binding. Preserve it when the shoulder
    // line turns away from the head through a left-handed hook serve.
    c.fillStyle = '#e9a475'
    c.fillRect(0, 0, 1536, 28)
    c.fillStyle = palette.dark.getStyle()
    c.fillRect(0, 688, 1536, 80)
    c.fillStyle = navy
    c.fillRect(0, 688, 1536, 12)
  })
  // Mirror each panel about its own centre to compensate for negative
  // root scale. Sharing the same map between both seats must not flip text.
  map.wrapS = T.RepeatWrapping
  map.repeat.x = lefty ? -1 : 1
  map.offset.x = lefty ? 0.5 : 0
  maps.set(key, map)
  return map
}

// Height along the torso, half-width, half-depth, graphic row and neck dip.
// The lowered neckline follows the sternum rather than climbing into the chin.
const sections = [
  [0.02, 0.129, 0.083, 768],
  [0.058, 0.158, 0.108, 741],
  [0.084, 0.162, 0.111, 713],
  [0.127, 0.161, 0.112, 691],
  [0.135, 0.163, 0.113, 687],
  [0.15, 0.171, 0.121, 668],
  [0.173, 0.169, 0.12, 650],
  [0.203, 0.166, 0.118, 627],
  [0.242, 0.163, 0.116, 598],
  [0.298, 0.154, 0.11, 555],
  [0.36, 0.155, 0.113, 507],
  [0.44, 0.164, 0.119, 446],
  [0.54, 0.176, 0.126, 373],
  [0.659, 0.185, 0.131, 291],
  [0.75, 0.194, 0.13, 234],
  [0.83, 0.199, 0.125, 190],
  [0.922, 0.203, 0.116, 147],
  [0.983, 0.201, 0.108, 118, 0.007],
  [1.052, 0.184, 0.097, 99, 0.017],
  [1.1, 0.145, 0.09, 78, 0.03],
  [1.124, 0.088, 0.077, 61, 0.041],
  [1.145, 0.077, 0.068, 51, 0.046],
  [1.155, 0.063, 0.059, 34, 0.049],
  [1.151, 0.059, 0.055, 27, 0.048],
  [1.144, 0.056, 0.053, 19, 0.046],
  [1.126, 0.001, 0.001, 0, 0.019],
]
const ring = 36
const stride = ring + 1
const sin = Array.from({ length: ring }, (_, i) => Math.sin(2 * Math.PI * (i / ring - 0.25)))
const cos = Array.from({ length: ring }, (_, i) => Math.cos(2 * Math.PI * (i / ring - 0.25)))
export function animeJersey(root) {
  const geo = new T.BufferGeometry(),
    indices = [],
    uv = []
  const positions = new T.BufferAttribute(new Float32Array(sections.length * stride * 3), 3)
  positions.setUsage(T.DynamicDrawUsage)
  const colors = []
  for (let j = 0; j < sections.length; j++) {
    const [h, , , row] = sections[j]
    for (let i = 0; i <= ring; i++) {
      const k = j * stride + i
      if (j && i < ring) indices.push(k - stride, k + 1 - stride, k, k + 1 - stride, k + 1, k)
      // Duplicate the underarm seam so the last quad does not sample the full jersey.
      uv.push(i / ring, 1 - row / 768)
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
  function select(look, name, lefty, id) {
    const palette = {
      team: new T.Color(id === 'liuge' ? 0xb9ef19 : look.kit),
      trim: new T.Color(id === 'fan' ? 0xffcb1b : look.trim),
      dark: new T.Color(0x192a48),
      sock: new T.Color(0xe3edf6),
    }
    material.map = fabric(id, name, lefty, palette)
    return palette
  }
  function update(body, hipYaw, left, right, build) {
    hips.setFromAxisAngle(y, hipYaw)
    middle.lerpVectors(left, right, 0.5)
    line.subVectors(right, left)
    const breadth = T.MathUtils.clamp(line.length() / 0.352, 0.93, 1.115)
    axis.set(1, 0, 0).applyQuaternion(body.quaternion)
    shoulders.setFromUnitVectors(axis, line.normalize()).multiply(body.quaternion)
    const twist = body.rotation.y - hipYaw
    for (let j = 0; j < sections.length; j++) {
      const [h, w, d, , dip = 0] = sections[j]
      const blend = T.MathUtils.smoothstep(h, 0, 0.96)
      rotation.slerpQuaternions(hips, shoulders, blend)
      center.lerpVectors(body.position, middle, h)
      const width = w * T.MathUtils.lerp(build, breadth, blend)
      const wrinkles = 0.0037 * Math.exp(-((h - 0.205) ** 2) / 0.019)
      for (let i = 0; i < ring; i++) {
        const fold =
          wrinkles *
          (Math.sin((i * 14 * Math.PI) / ring + twist * h * 7) +
            0.73 * Math.sin(35 * h + sin[i] * 4 + twist * 3))
        point
          .set(sin[i] * (width + fold), -dip * Math.max(0, -cos[i]) ** 3, cos[i] * (d * build + fold))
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
