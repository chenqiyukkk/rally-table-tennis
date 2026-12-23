import * as T from 'three'
import { mesh, box } from './arena.js'

// Extruded cap UVs are in metres. A tiny, repeating tile gives the pips a
// staggered pitch without thousands of cylinders per player. Mips flatten
// the relief at the far end of the table instead of flickering between rows.
const textures = new Map()
function tile(key, side, width, height, pixel) {
  if (textures.has(key)) return textures.get(key)
  const bytes = new Uint8Array(side * side * 4)
  for (let y = 0, i = 0; y < side; y++) {
    for (let x = 0; x < side; x++, i += 4) {
      const rgb = pixel((x + 0.5) / side, (y + 0.5) / side)
      bytes.set(rgb, i)
      bytes[i + 3] = 255
    }
  }
  const texture = new T.DataTexture(bytes, side, side)
  texture.repeat.set(1 / width, 1 / height)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.generateMipmaps = true
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  texture.anisotropy = 4
  texture.needsUpdate = true
  textures.set(key, texture)
  return texture
}

// Pitch, top diameter and apparent height (mm), plus surface roughness.
const rubber = {
  inverted: [0, 0, 0, 0.49],
  short: [3.24, 2.30, 0.9, 0.59],
  medium: [3.02, 1.93, 1.25, 0.61],
  long: [2.8, 1.55, 1.66, 0.66],
}
function pipTile(type, normals) {
  const [pitch, diameter, height] = rubber[type]
  return tile(type + normals, 64, pitch / 1000, pitch * Math.sqrt(3) / 1000, (u, v) => {
    const x = u - (v < 0.5 ? 0.25 : 0.75)
    const dx = x - Math.round(x), dy = ((v % 0.5) - 0.25) * Math.sqrt(3)
    const d = Math.hypot(dx, dy)
    const r = (2 * pitch * d) / diameter
    const rim = Math.exp(-((r - 0.95) ** 2) / 0.031)
    if (normals) {
      const k = rim * 0.91
      return [128 + 126 * k * dx / d, 128 + 126 * k * dy / d, 128 + 126 * Math.sqrt(1 - k * k)]
    }
    const tone = 255 - (45 + 33 * height) * T.MathUtils.smoothstep(r, 0.83, 1.11)
    return [tone, tone, tone]
  })
}
function rubberSheet(parent, shape, pos, z, sign) {
  const mat = new T.MeshStandardMaterial()
  const sheet = layer(parent, shape, mat, z + sign * 0.0017, sign * 0.0021, 0.00017)
  sheet.name = pos
  let type
  return (face) => {
    mat.color.set(face.color)
    if (type === face.type) return
    type = face.type
    const pips = type !== 'inverted'
    mat.map = pips ? pipTile(type, false) : null
    mat.normalMap = pips ? pipTile(type, true) : null
    mat.roughness = rubber[type][3]
    mat.needsUpdate = true
  }
}

// The two bevels are part of the specified thickness, so a perpendicular
// ray from the ball centre touches the visible surface at the IK anchor.
function layer(parent, outline, mat, z, thickness, bevel = 0.0003) {
  const geometry = new T.ExtrudeGeometry(outline, {
    depth: Math.abs(thickness) - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
    curveSegments: 14,
  })
  return mesh(geometry, mat, parent, 0, 0, Math.min(z, z + thickness) + bevel)
}
function inlay(parent, z) {
  // Enamel insert with the three diagonal bars from the court wordmark.
  const badge = new T.CylinderGeometry(0.0056, 0.0056, 0.0008, 24)
  mesh(badge, 0x152435, parent, 0, -0.027, z).rotation.x = Math.PI / 2
  for (let i = -1; i <= 1; i++) {
    const bar = box(parent, 0xd6ff66, i * 0.0023, -0.027 - i * 0.0005, z - 0.0005,
      0.0013, 0.0047 - i * 0.0012, 0.00026)
    bar.rotation.z = 0.22
  }
}
function shakeBlade(root, combine) {
  const core = new T.Group()
  const shape = new T.Shape()
  shape.moveTo(-0.014, 0.042)
  shape.bezierCurveTo(-0.033, 0.061, -0.076, 0.058, -0.076, 0.131)
  shape.bezierCurveTo(-0.076, 0.229, 0.076, 0.229, 0.076, 0.131)
  shape.bezierCurveTo(0.076, 0.058, 0.033, 0.061, 0.014, 0.042)
  shape.closePath()
  layer(core, shape, 0xe4bc87, -0.0032, 0.0064)
  for (const s of [-1, 1]) {
    const ply = layer(core, shape, 0x623d31, s * 0.0018, s * 0.00048, 0.00008)
    ply.scale.set(1.004, 1.004, 1)
    ply.position.y -= 0.13 * 0.004
    layer(core, shape, 0xe79251, s * 0.0032, s * 0.0017, 0.00009)
    box(core, 0x402d24, 0, 0.003, s * 0.007, 0.029, 0.103, 0.008)
    box(core, 0xe1b17c, 0, 0.003, s * 0.011, 0.008, 0.102, 0.001)
    box(core, 0x293d60, -0.006, 0.003, s * 0.011, 0.003, 0.102, 0.001)
  }
  box(core, 0xc29871, 0, 0.005, 0, 0.03, 0.112, 0.008)
  box(core, 0x29324a, 0, -0.05, 0, 0.031, 0.004, 0.023)
  inlay(core, -0.0117)
  combine(core)
  core.name = 'ShakeBlade'
  root.add(core)
  const front = rubberSheet(root, shape, 'ForehandRubber', -0.0032, -1)
  const back = rubberSheet(root, shape, 'BackhandRubber', 0.0032, 1)
  return ({ forehand, backhand }) => {
    front(forehand)
    back(backhand)
  }
}

// Japanese square penhold. The one-ply blade, cork wings, raised hook
// and thin rear pad all meet at the same shoulders, below the rubber cut.
function crown() {
  const shape = new T.Shape()
  shape.moveTo(-0.058, 0.066)
  shape.bezierCurveTo(-0.0707, 0.085, -0.0677, 0.138, -0.064, 0.166)
  shape.bezierCurveTo(-0.061, 0.19, -0.044, 0.1947, 0, 0.1947)
  shape.bezierCurveTo(0.044, 0.1947, 0.061, 0.19, 0.064, 0.166)
  shape.bezierCurveTo(0.0677, 0.138, 0.0707, 0.085, 0.058, 0.066)
  return shape
}
function neck(shape, end) {
  shape.bezierCurveTo(0.046, 0.046, 0.0105, 0.041, 0.0105, 0.023)
  shape.lineTo(0.0105, end)
  shape.lineTo(-0.0105, end)
  shape.lineTo(-0.0105, 0.023)
  shape.bezierCurveTo(-0.0105, 0.041, -0.046, 0.046, -0.058, 0.066)
  shape.closePath()
  return shape
}
function corkGrain() {
  let seed = 39
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const pores = Array.from({ length: 55 }, () => [random(), random(), 0.002 + 0.022 * random()])
  return tile('cork', 128, 0.029, 0.036, (u, v) => {
    const pore = pores.some(([x, y, r]) => (u - x) ** 2 + (v - y) ** 2 < r * r)
    const t = pore ? 52 + random() * 100 : 207 + random() * 48
    return [t, t, t]
  })
}
function japaneseBlade(root, combine) {
  const map = tile('grain', 128, 0.033, 0.08, (u, v) => {
    const line = Math.sin(2 * Math.PI * (u * 9 + 0.05 * Math.sin(v * 2 * Math.PI))) ** 6
    return [255 - 30 * line, 255 - 60 * line, 255 - 76 * line]
  })
  const wood = new T.MeshStandardMaterial({ color: 0xf1c791, roughness: 0.68, map })
  const blade = layer(root, neck(crown(), -0.04), wood, -0.005, 0.01)
  blade.name = 'Hinoki'
  const cork = new T.Group()
  const wing = new T.Shape()
  wing.moveTo(-0.058, 0.066)
  wing.lineTo(0.058, 0.066)
  layer(cork, neck(wing, 0.016), 0xd3986a, -0.005, -0.0011, 0.00016)
  const pad = new T.Shape()
  pad.moveTo(-0.058, 0.066)
  pad.quadraticCurveTo(-0.063, 0.074, -0.064, 0.086)
  pad.quadraticCurveTo(0, 0.122, 0.064, 0.086)
  pad.quadraticCurveTo(0.063, 0.074, 0.058, 0.066)
  layer(cork, neck(pad, -0.04), 0xbf855c, 0.005, 0.0024, 0.00022)
  const handle = new T.Shape()
  handle.moveTo(-0.01, -0.0395)
  handle.lineTo(-0.009, 0.0515)
  handle.lineTo(0.009, 0.0515)
  handle.lineTo(0.01, -0.0395)
  handle.closePath()
  const hook = layer(cork, handle, 0xe2ad82, -0.005, -0.020, 0.00085)
  const points = hook.geometry.attributes.position
  for (let i = 0; i < points.count; i++) {
    const k = T.MathUtils.clamp(points.getZ(i) / 0.0183, 0, 1)
    points.setX(i, points.getX(i) * (0.76 + 0.24 * k))
  }
  hook.geometry.computeVertexNormals()
  inlay(cork, -0.025)
  layer(cork, crown(), 0xe79251, -0.005, -0.0017, 0.00009)
  combine(cork)
  const grip = cork.children[0]
  grip.material.map = corkGrain()
  grip.name = 'Cork'
  root.add(grip)
  const seal = new T.MeshStandardMaterial({ roughness: 0.83 })
  const back = layer(root, crown(), seal, 0.005, 0.00014, 0.000025)
  back.name = 'BackSeal'
  const face = rubberSheet(root, crown(), 'ForehandRubber', -0.005, -1)
  return ({ forehand }) => {
    face(forehand)
    const color = parseInt(forehand.color.slice(1), 16)
    seal.color.setHex(Math.max(color >> 16, (color >> 8) & 255, color & 255) < 85 ? 0xaa2031 : 0x22242a)
  }
}

export function buildRacket(root, jpen, combine) {
  return jpen ? japaneseBlade(root, combine) : shakeBlade(root, combine)
}
