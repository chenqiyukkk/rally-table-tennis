import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { H, L, W, NET } from './physics.js'
import { makeNet } from './net-cord.js'
import { makeCourtside, makeCourtsideSeating } from './stands.js'
import { normalizeArenaTheme, readArenaTheme } from './arena-theme.js'
import { CHRISTMAS_SCENE_STYLE, buildChristmasArena } from './christmas-arena.js'
import { NIGHT_SCENE_STYLE, buildNightArena } from './night-arena.js'
import { paintArena } from './arena-cel.js'
import { paintAnime } from './arena-anime.js'

export const PI = Math.PI
export const material = (color, basic = false) =>
  basic ? new T.MeshBasicMaterial({ color }) : new T.MeshStandardMaterial({ color, roughness: 0.8 })
export function mesh(g, m, parent, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(g, m.isMaterial ? m : material(m))
  parent.add(o)
  o.position.set(x, y, z)
  return o
}
const cube = new T.BoxGeometry()
export function box(p, m, x, y, z, w, h, d) {
  const o = mesh(cube, m, p, x, y, z)
  o.scale.set(w, h, d)
  return o
}
export function texture(w, h, draw, repeat = false) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping
  return tex
}
export function decal(parent, map, x, y, z, w, h, floor = false, opacity = 1) {
  const o = mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false }),
    parent,
    x,
    y,
    z,
  )
  if (floor) o.rotation.x = -PI / 2
  return o
}
export function word(ctx, x, y, size, color = '#fff', name = 'RALLY') {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 100, size / 100)
  ctx.transform(1, 0, -0.26, 1, 0, 0)
  ctx.fillStyle = color
  ctx.font = '1000 102px "Arial Black",Arial'
  ctx.textBaseline = 'middle'
  const w = ctx.measureText(name).width
  ctx.translate(-(w + 141) / 2, 0)
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(33 * i, 36 - i * 19 - 36, 24, 36 + i * 19)
  }
  ctx.fillText(name, 119, 5)
  ctx.restore()
}
let radial
export function shadow(parent, w, h, opacity = 0.7) {
  radial ??= texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#000')
    g.addColorStop(0.46, '#0008')
    g.addColorStop(1, '#0000')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  return decal(parent, radial, 0, 0.003, 0, w, h, true, opacity)
}
// Three requires all contributors to a batch to agree on indexing. Preserve
// shared vertices and hard seams; a flat part needs only a sequential index.
export function indexedCopy(source) {
  const g = source.clone()
  if (!g.index) {
    const n = g.attributes.position.count
    const indices = n >= 65536 ? new Uint32Array(n) : new Uint16Array(n)
    for (let i = 0; i < n; i++) indices[i] = i
    g.setIndex(new T.BufferAttribute(indices,1))
  }
  return g
}

function batch(group, surface = new T.MeshStandardMaterial({ vertexColors: true })) {
  const set = []
  group.updateMatrixWorld(true)
  group.traverse((o) => {
    if (!o.isMesh) return
    const g = indexedCopy(o.geometry)
    g.applyMatrix4(o.matrixWorld)
    if (surface.vertexColors) {
      const cols = new Float32Array(g.attributes.position.count * 3)
      for (let i = 0; i < cols.length; i += 3) o.material.color.toArray(cols, i)
      g.setAttribute('color', new T.BufferAttribute(cols, 3))
    }
    set.push(g)
  })
  group.clear()
  return mesh(mergeGeometries(set), surface, group)
}

const courtWidth = 8.4,
  courtLength = 14.4
const black = 0x0c1322,
  graphite = 0x212e43,
  alloy = 0x68778b,
  pearl = 0xecf6ff
const rose = 0xf34169,
  wine = 0x931f46
const ends = [-1, 1]

// A small tile of fibre grain is cheaper to generate than reading back a full-size floor.
function grain(c, w, h, amplitude) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 128
  const ctx = tile.getContext('2d')
  const pixels = ctx.createImageData(128, 128)
  let seed = 73
  for (let i = 0; i < pixels.data.length; i += 4) {
    seed = (seed * 16807) % 2147483647
    const n = seed / 2147483647 - 0.5
    const value = n < 0 ? 0 : 255
    pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value
    pixels.data[i + 3] = amplitude * Math.abs(n)
  }
  ctx.putImageData(pixels, 0, 0)
  c.fillStyle = c.createPattern(tile, 'repeat')
  c.fillRect(0, 0, w, h)
}

function pool(c, x, y, rx, ry, color) {
  c.save()
  c.translate(x, y)
  c.scale(rx, ry)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  g.addColorStop(0, color)
  g.addColorStop(1, 'transparent')
  c.fillStyle = g
  c.fillRect(-1, -1, 2, 2)
  c.restore()
}

function floorMap(c, w, h) {
  const g = c.createRadialGradient(w / 2, h / 2, 90, w / 2, h / 2, h * 0.58)
  g.addColorStop(0, '#b33553')
  g.addColorStop(0.55, '#972541')
  g.addColorStop(1, '#55152c')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  c.save()
  // Use court metres for seams, printing, and the baked contact shadows.
  c.translate(w / 2, h / 2)
  c.scale(w / courtWidth, h / courtLength)
  for (let i = -2; i <= 2; i++) {
    c.fillStyle = '#330a280f'
    c.fillRect(i * 1.6 - 0.005, -courtLength / 2, 0.01, courtLength)
    c.fillStyle = '#ffaaa011'
    c.fillRect(i * 1.6 + 0.006, -courtLength / 2, 0.006, courtLength)
  }
  for (const s of ends) {
    c.save()
    c.rotate((s * PI) / 2)
    pool(c, 0, -2.02, 3.35, 1.68, '#ff99892a')
    c.translate(0, -2.06)
    c.scale(0.01, 0.01)
    word(c, 0, -7, 34, '#ffebe5b8')
    c.fillStyle = '#ffe3db99'
    c.font = 'bold 9px Arial'
    c.textAlign = 'center'
    c.fillText('C E N T R E    C O U R T', -2, 21)
    c.restore()
    c.save()
    if (s === 1) c.rotate(PI)
    // Tone-on-tone swoops keep the centre of play clean.
    for (let i = 0; i < 12; i++) {
      c.strokeStyle = '#ffb6c128'
      c.lineWidth = 0.018
      c.beginPath()
      c.moveTo(-4.2, 3 + i * 0.13)
      c.bezierCurveTo(-2.4, 6.4 + i * 0.15, -0.25, 4.45 + i * 0.2, 2.65, 7.2)
      c.stroke()
    }
    c.fillStyle = '#21081832'
    c.fillRect(-courtWidth / 2, -courtLength / 2, 0.19, courtLength)
    c.fillRect(-courtWidth / 2, -courtLength / 2, courtWidth, 0.19)
    pool(c, -courtWidth / 2 - 0.04, 0, 0.32, 9.5, '#ff477939')
    pool(c, 0, -courtLength / 2 - 0.04, 6, 0.36, '#ff477939')
    c.restore()
    pool(c, 0, s * 0.95, 1.08, 0.36, '#150b1eee')
    for (const t of ends) pool(c, t * 0.49, s * 0.96, 0.4, 0.24, '#100819f9')
  }
  pool(c, 0, 0, 1.9, 2.6, '#150a1bda')
  pool(c, 0, 0, 1.25, 1.95, '#130919ba')
  c.restore()
  grain(c, w, h, 24)
}

// Swept ribs. Each profile is a closed pair of quadratic curves in local XY.
function rib(group, color, z, depth, x, y, mid, farY, gauge) {
  const path = new T.Shape()
  path.moveTo(-x, y)
  path.quadraticCurveTo(0, mid, x, farY)
  path.lineTo(x, farY + gauge)
  path.quadraticCurveTo(0, mid + gauge, -x, y + gauge)
  path.closePath()
  mesh(
    new T.ExtrudeGeometry(path, { depth, curveSegments: 16, bevelEnabled: false }),
    color,
    group,
    0,
    0,
    z - depth / 2,
  )
}

function pedestal(solid, lights, accent) {
  for (const s of ends) {
    const z = s * 0.96
    // Mount the end frames and the crown of each arch to the underside.
    box(solid, black, 0, 0.683, z, 1.4, 0.088, 0.14)
    box(solid, graphite, s * 0.48, 0.67, 0, 0.127, 0.114, 0.33)
    box(solid, black, 0, 0.047, z, 1.32, 0.074, 0.16)
    box(solid, graphite, 0, 0.088, z, 1.27, 0.038, 0.143)
    for (const t of ends) {
      box(solid, graphite, 0.49 * t, 0.022, z, 0.26, 0.044, 0.19)
      box(solid, alloy, 0.49 * t, 0.04, z, 0.25, 0.006, 0.193)
      box(solid, black, 0.48 * t, 0.625, z, 0.32, 0.046, 0.23)
      // Each light strip sits flush with its own rib, including on the far end.
      const side = t * s
      const y = side > 0 ? 0.095 : 0.515,
        to = side > 0 ? 0.515 : 0.095
      rib(solid, t > 0 ? graphite : black, z + t * 0.04, 0.076, 0.56, y, 0.1, to, 0.105)
      rib(lights, accent, z + t * 0.04 + s * 0.039, 0.004, 0.56, y + 0.018, 0.118, to + 0.018, 0.012)
    }
    box(solid, black, 0, 0.255, s * 1.051, 0.227, 0.131, 0.024)
    for (let j = -1; j <= 1; j++) {
      box(lights, 0xffccd0, 0.039 * j, 0.253, s * 1.064, 0.021, 0.077, 0.005).rotation.z = -0.36 * s
    }
    for (const [group, color, offset, depth, y, mid, gauge] of [
      [solid, black, 0, 0.1, 0.069, 0.963, 0.11],
      [lights, accent, 0.052, 0.004, 0.086, 0.98, 0.012],
    ]) {
      const part = new T.Group()
      part.position.x = s * (0.48 + offset)
      part.rotation.y = PI / 2
      group.add(part)
      rib(part, color, 0, depth, 1.014, y, mid, y, gauge)
    }
  }
}

function makeTable(scene, solid, lights, { accent = rose, edge = wine, panel, topMaterial } = {}) {
  pedestal(solid, lights, accent)
  // The top plane, sidelines and net use the collision model's metre coordinates.
  box(solid, 0x081938, 0, H - 0.019, 0, W * 2, 0.037, L * 2)
  const top = topMaterial ? null : texture(1024, 1536, (c, w, h) => {
    c.fillStyle = '#073d73'
    c.fillRect(0, 0, w, h)
    for (const s of ends) pool(c, w / 2, h / 2 + s * 477, 800, 655, '#308ada49')
    // Soft occlusion along the lower tape.
    pool(c, w / 2, h / 2, w, 39, '#06112f55')
    grain(c, w, h, 13)
    // Mipmaps keep the 3 mm line continuous even when it projects below one pixel.
    const line = (0.003 / (2 * W)) * w
    c.fillStyle = '#eaf6ff'
    c.fillRect((w - line) / 2, 0, line, h)
  })
  const surface = topMaterial ?? new T.MeshStandardMaterial({ map: top, roughness: 0.84 })
  const table = mesh(new T.PlaneGeometry(2 * W, 2 * L), surface, scene, 0, H, 0)
  table.rotation.x = -PI / 2
  const apron = texture(1536, 96, panel ?? ((c, w, h) => {
    c.fillStyle = '#0a1428'
    c.fillRect(0, 0, w, h)
    for (const s of ends) {
      pool(c, w / 2 + s * 530, 0, 460, 144, '#2a4467b5')
      c.save()
      c.translate(w / 2 + s * 681, 0)
      c.transform(1, 0, -0.45, 1, 0, 0)
      for (let i = 0; i < 7; i++) {
        c.fillStyle = i === 3 ? '#ed3760' : '#cf47686a'
        c.fillRect(-73 + i * 26, 0, 11, h)
      }
      c.restore()
    }
    word(c, w / 2, h / 2, 73, '#e8edf9')
  }))
  const aprons = new T.Group()
  scene.add(aprons)
  for (const s of ends) {
    box(solid, pearl, s * (W - 0.01), H + 0.0003, 0, 0.02, 0.0005, 2 * L)
    box(solid, pearl, 0, H + 0.0003, s * (L - 0.01), W * 2 - 0.04, 0.0005, 0.02)
    for (const [angle, span, distance] of [
      [s === 1 ? 0 : PI, W * 2, L],
      [(s * PI) / 2, L * 2, W],
    ]) {
      const x = Math.sin(angle),
        z = Math.cos(angle)
      const rim = (g, color, y, h, d, inset) =>
        (box(g, color, x * (distance - inset), H - y, z * (distance - inset), span - 0.004, h, d).rotation.y =
          angle)
      rim(lights, accent, 0.021, 0.015, 0.012, 0.005)
      rim(solid, black, 0.075, 0.096, 0.064, 0.042)
      rim(solid, edge, 0.119, 0.012, 0.046, 0.032)
      rim(lights, accent, 0.114, 0.005, 0.006, 0.008)
      const pieces = span > 2 ? 2 : 1
      for (let i = 0; i < pieces; i++) {
        const shift = ((i + 0.5 - pieces / 2) * span) / pieces
        mesh(
          new T.PlaneGeometry(span / pieces - 0.025, 0.08),
          black,
          aprons,
          x * (distance - 0.008) + z * shift,
          H - 0.07,
          z * (distance - 0.008) - x * shift,
        ).rotation.y = angle
      }
    }
  }
  batch(aprons, new T.MeshBasicMaterial({ map: apron }))
  const postX = W + NET - H
  for (const s of ends) {
    const x = s * (postX - 0.014)
    box(solid, graphite, s * (W + 0.048), H - 0.043, 0, 0.208, 0.044, 0.065)
    box(solid, black, x, H + 0.048, 0, 0.028, 0.205, 0.036)
    box(solid, alloy, x, NET - 0.006, 0, 0.028, 0.012, 0.04)
    box(solid, accent, x, H + 0.031, 0, 0.029, 0.021, 0.037)
    box(solid, black, s * (W + 0.016), H - 0.097, 0, 0.028, 0.105, 0.046)
    box(solid, graphite, s * (W - 0.006), H - 0.143, 0, 0.078, 0.019, 0.045)
    mesh(new T.CylinderGeometry(0.009, 0.009, 0.075, 10), alloy, solid, s * (W - 0.027), H - 0.158)
    mesh(new T.CylinderGeometry(0.023, 0.023, 0.019, 12), black, solid, s * (W - 0.027), H - 0.197)
  }
  const net = texture(
    256,
    64,
    (c, w, h) => {
      c.fillStyle = '#061428'
      for (let i = 0; i < w; i += 8) c.fillRect(i, 0, 2, h)
      for (let i = 0; i < h; i += 8) c.fillRect(0, i, w, 2)
    },
    true,
  )
  net.repeat.set(4.75, 1.5)
  table.netCord = makeNet(scene, net, pearl)
  box(solid, graphite, 0, H + 0.003, 0, 2 * postX - 0.039, 0.006, 0.004)
  return table
}

function surrounds(scene, solid, lights, { panel, accent = 0x8e375d } = {}) {
  const map = texture(2048, 192, panel ?? ((c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#1c2a4e')
    g.addColorStop(1, '#09152d')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (const x of [384, 1664]) {
      pool(c, x, h, 440, h * 2, '#1743869c')
      word(c, x, h * 0.5, 82, '#c2d4ee')
    }
    pool(c, w / 2, h, 395, 350, '#c51c575e')
    for (let j = 0; j < 8; j++) {
      c.strokeStyle = j === 0 ? '#e34578' : '#dd477655'
      c.lineWidth = j === 0 ? 6 : 3
      c.beginPath()
      c.moveTo(571, h + 8)
      c.bezierCurveTo(885 + j * 40, 138, 889 + j * 42, 7, 1094 + j * 40, -6)
      c.stroke()
    }
    for (let i = 1; i < 3; i++) {
      c.fillStyle = '#01081b77'
      c.fillRect((i * w) / 3, 0, 5, h)
    }
  }))
  const screens = new T.Group()
  scene.add(screens)
  for (const s of ends) {
    for (const [span, d, angle, n] of [
      [courtWidth, courtLength / 2, s === 1 ? 0 : PI, 1],
      [courtLength, courtWidth / 2, (s * PI) / 2, 2],
    ]) {
      const x = Math.sin(angle),
        z = Math.cos(angle)
      box(solid, black, -d * x, 0.375, -d * z, span + 0.06, 0.75, 0.065).rotation.y = angle
      box(lights, accent, -d * x, 0.746, -d * z, span, 0.011, 0.071).rotation.y = angle
      for (let i = 0; i < n; i++) {
        const offset = ((i + 0.5) / n - 0.5) * span
        mesh(
          new T.PlaneGeometry(span / n - 0.015, 0.72),
          black,
          screens,
          (0.034 - d) * x + z * offset,
          0.376,
          (0.034 - d) * z - x * offset,
        ).rotation.y = angle
      }
    }
  }
  batch(screens, new T.MeshBasicMaterial({ map }))
}

// The audience is only ever viewed from the court. Model the visible side of
// each torso and face as a curved shell, baking in the shade under the lights.
function spectator(rows) {
  const positions = [],
    shades = [],
    index = []
  rows.forEach(([y, radius, depth, shade], i) => {
    for (let j = 0; j < 4; j++) {
      const edge = !j || j === 3
      positions.push(radius * [-1, -0.49, 0.49, 1][j], y, edge ? -0.02 : depth)
      const v = edge ? 0.48 * shade : shade
      shades.push(v, v, v)
      if (i && j) {
        const k = 4 * i + j
        index.push(k - 5, k - 4, k, k - 5, k, k - 1)
      }
    }
  })
  const shell = new T.BufferGeometry()
  shell.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  shell.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
  shell.setIndex(index)
  return shell
}

function stands(scene, solid, lights) {
  const audience = []
  const crowdMaterial = new T.MeshBasicMaterial({ vertexColors: true })
  const colors = [0x1b3052, 0x2b3b51, 0x37475f, 0x19263e, 0x354471, 0x682842, 0x266279, 0x30273e, 0x727288]
  const dummy = new T.Object3D(),
    tint = new T.Color()
  let seed = 19
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const profiles = [
    spectator([
      [-0.59, 0.19, 0.16, 0.08],
      [-0.44, 0.25, 0.18, 0.31],
      [-0.202, 0.214, 0.165, 0.78],
      [-0.145, 0.086, 0.132, 0.98],
    ]),
    spectator([
      [-0.16, 0.061, 0.118, 0.26],
      [-0.036, 0.115, 0.162, 0.86],
      [0.066, 0.127, 0.151, 0.29],
      [0.136, 0.068, 0.052, 0.07],
    ]),
  ]
  const ribbon = texture(1536, 128, (c, w, h) => {
    c.fillStyle = '#101838'
    c.fillRect(0, 0, w, h)
    for (const x of [0, w]) pool(c, x, 0, w * 0.27, h * 3, '#4a82ea77')
    pool(c, w / 2, h, 380, 330, '#d33d7057')
    c.fillStyle = '#a3bfe1'
    c.font = 'italic bold 49px Arial'
    c.textAlign = 'center'
    c.fillText('T A B L E   T E N N I S', w / 2, 81)
    for (const x of [226, 1310]) word(c, x, 61, 58, '#bad4fa')
  })
  const fascias = new T.Group()
  scene.add(fascias)
  for (let a = 0; a < 4; a++) {
    const angle = (PI * a) / 2
    const near = a % 2 ? 6.15 : 9.85
    const extent = a % 2 ? 9.85 : 6.15
    const panels = new T.Group(),
      rails = new T.Group(),
      signs = new T.Group()
    for (const [p, g] of [
      [solid, panels],
      [lights, rails],
      [fascias, signs],
    ]) {
      p.add(g)
      g.rotation.y = angle
    }
    const people = new T.Group()
    people.rotation.y = angle
    scene.add(people)
    const rows = 8,
      pitch = 0.585,
      rowDepth = 0.76
    const capacity = rows * (2 * Math.floor((extent + (rows - 1) * rowDepth) / pitch) + 1)
    const crowd = profiles.map((geo) => new T.InstancedMesh(geo, crowdMaterial, capacity))
    people.add(...crowd)
    audience.push(crowd)
    let count = 0
    function instance(m, x, y, z, w, h, d, color) {
      dummy.position.set(x, y, z)
      dummy.scale.set(w, h, d)
      dummy.rotation.y = random() * 0.61 - 0.31
      dummy.updateMatrix()
      m.setMatrixAt(count, dummy.matrix)
      m.setColorAt(count, tint.setHex(color))
    }
    box(panels, black, 0, 0.63, -near, extent * 2, 1.26, 0.19)
    box(rails, 0x47648c, 0, 1.26, 0.12 - near, extent * 2, 0.026, 0.055)
    box(rails, 0x263856, 0, 1.18, 0.12 - near, extent * 2, 0.019, 0.03)
    for (let i = -4; i <= 4; i++) {
      const x = (extent * i) / 4
      box(panels, 0x1b2437, x, 0.62, 0.1 - near, 0.036, 1.24, 0.052)
      box(rails, 0x4f72a6, x, 1.039, 0.13 - near, 0.038, 0.14, 0.008)
    }
    for (let j = 0; j < rows; j++) {
      const z = -(near + 0.37 + j * rowDepth)
      const halfSpan = extent + j * rowDepth
      const y = 0.84 + j * 0.47 + (j >= 4 ? 0.84 : 0)
      box(panels, 0x09112a, 0, y - 0.14, z, halfSpan * 2 + rowDepth, 0.68, 0.8)
      box(panels, 0x142141, 0, y + 0.264, z, halfSpan * 2, 0.15, 0.5)
      if (j === 4) {
        const n = a % 2 ? 4 : 3
        box(panels, black, 0, y - 0.03, z + 0.48, halfSpan * 2, 0.7, 0.14)
        box(rails, 0x30639a, 0, y + 0.255, z + 0.56, halfSpan * 2, 0.025, 0.04)
        box(rails, 0xa13d61, 0, y - 0.326, z + 0.56, halfSpan * 2, 0.025, 0.04)
        for (let k = 0; k < n; k++) {
          mesh(
            new T.PlaneGeometry((halfSpan * 2) / n, 0.54),
            black,
            signs,
            halfSpan * ((2 * k + 1) / n - 1),
            y - 0.04,
            z + 0.562,
          )
        }
      }
      const seats = Math.floor((halfSpan - 0.3) / pitch)
      for (let i = -seats; i <= seats; i++) {
        const x = i * pitch
        if (Math.abs(i) % 9 === 5) {
          box(rails, 0x6689ba, x, y + 0.204, z + 0.38, 0.39, 0.018, 0.042)
          continue
        }
        if (random() < 0.11) continue
        const h = y + 0.758 + random() * 0.17
        const width = 0.9 + random() * 0.25
        instance(crowd[0], x, h, z, width, 1, 1, colors[Math.floor(random() * colors.length)])
        instance(
          crowd[1],
          x + (random() - 0.5) * 0.074,
          h,
          z + 0.04,
          width,
          1,
          1,
          random() < 0.45 ? 0x775255 : 0x624542,
        )
        count++
      }
    }
    for (const m of crowd) m.count = count
    box(panels, 0x121b34, 0, 6, -near - 6.18, extent * 2 + 13, 6.1, 0.14)
    for (let i = -5; i <= 5; i++) {
      const x = i * 3.1
      box(panels, 0x1d3051, x, 7.19, -near - 6.04, 0.166, 3.55, 0.14)
      box(rails, 0x6290b9, x, 6.2, -near - 5.83, 2.93, 0.051, 0.04)
    }
  }
  batch(fascias, new T.MeshBasicMaterial({ map: ribbon }))
  return audience
}

function canopy(scene, solid, lights) {
  const halos = new T.Group()
  scene.add(halos)
  box(solid, 0x0b1726, 0, 9.4, 0, 32, 0.2, 33)
  for (let j = -5; j <= 5; j++) {
    box(solid, 0x1d334a, 0, 8.74, j * 3, 32, 0.19, 0.18)
    box(solid, 0x132638, 0, 8.08, j * 3, 32, 0.13, 0.12)
    for (let i = -10; i < 10; i++)
      box(solid, 0x1a2d3c, i * 1.6, 8.41, j * 3, 1.74, 0.061, 0.061).rotation.z = i % 2 ? 0.39 : -0.39
    if (Math.abs(j) > 3) continue
    for (const x of [-6.5, -3.25, 3.25, 6.5]) {
      box(solid, 0x182a38, x, 7.96, j * 3, 1.65, 0.18, 0.47)
      for (let k = -2; k <= 2; k++) box(lights, 0xc0dcff, x + k * 0.304, 7.853, j * 3, 0.274, 0.033, 0.37)
      mesh(new T.PlaneGeometry(4.7, 2.7), pearl, halos, x, 7.8, j * 3).rotation.x = PI / 2
    }
  }
  for (let i = -4; i <= 4; i++) box(solid, 0x203549, i * 3.25, 8.98, 0, 0.18, 0.28, 31)
  const map = texture(128, 64, (c) => {
    pool(c, 64, 32, 64, 32, '#4182f66e')
    pool(c, 64, 32, 33, 12, '#dbf4ffdf')
  })
  batch(
    halos,
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
  )
}

const CLASSIC_SCENE_STYLE = Object.freeze({
  background: 0x091523,
  fogColor: 0x091529,
  fogDensity: 0.055,
  hemiSky: 0xfffaff,
  hemiGround: 0xb2cadc,
  hemiIntensity: 1.52,
  mainColor: 0xfff5e9,
  mainIntensity: 2.17,
  rimColor: 0xc6e9ff,
  rimIntensity: 2.45,
})

function freezeStatic(root) {
  root.updateMatrixWorld(true)
  root.traverse((node) => {
    if (node.isMesh) {
      node.matrixAutoUpdate = false
      node.matrixWorldAutoUpdate = false
    }
  })
}

function buildClassicArena(root) {
  const solid = new T.Group(),
    lights = new T.Group()
  root.add(solid, lights)
  box(solid, 0x101b30, 0, -0.032, 0, 29, 0.05, 33)
  const ground = mesh(
    new T.PlaneGeometry(courtWidth, courtLength),
    new T.MeshBasicMaterial({ map: texture(1280, 2048, floorMap) }),
    root,
  )
  ground.rotation.x = -PI / 2
  const table = makeTable(root, solid, lights)
  surrounds(root, solid, lights)
  const audience = stands(root, solid, lights)
  makeCourtsideSeating(solid, lights, box)
  canopy(root, solid, lights)
  const structure = batch(solid)
  batch(lights, new T.MeshBasicMaterial({ vertexColors: true }))
  return { ground, table, audience, structure }
}

export function makeArena(scene, initialTheme = readArenaTheme(), initialLook = false) {
  const hemi = new T.HemisphereLight(CLASSIC_SCENE_STYLE.hemiSky, CLASSIC_SCENE_STYLE.hemiGround, CLASSIC_SCENE_STYLE.hemiIntensity)
  scene.add(hemi)
  const main = new T.DirectionalLight(CLASSIC_SCENE_STYLE.mainColor, CLASSIC_SCENE_STYLE.mainIntensity)
  main.position.set(-3, 8, 4)
  scene.add(main)
  const rim = new T.DirectionalLight(CLASSIC_SCENE_STYLE.rimColor, CLASSIC_SCENE_STYLE.rimIntensity)
  rim.position.set(2, 4, -6)
  scene.add(rim)

  const courtside = makeCourtside(scene, null, null, { box, mesh, batch })
  const helpers = { box, mesh, texture, decal, batch, pool, word, grain, rib, spectator,
    courtWidth, courtLength, makeTable, surrounds, canopy, makeCourtsideSeating }
  const themes = {
    classic: { build: buildClassicArena, style: CLASSIC_SCENE_STYLE },
    christmas: { build: buildChristmasArena, style: CHRISTMAS_SCENE_STYLE },
    night: { build: buildNightArena, style: NIGHT_SCENE_STYLE },
  }
  const built = new Map()
  let activeTheme = null
  let cel = initialLook

  function ensureTheme(name) {
    let entry = built.get(name)
    if (entry) return entry
    const root = new T.Group()
    root.name = 'Arena_' + name
    scene.add(root)
    const extras = themes[name].build(root, helpers)
    freezeStatic(root)
    entry = { root, ...extras }
    built.set(name, entry)
    return entry
  }

  function applyAtmosphere(style) {
    if (!scene.background?.isColor) scene.background = new T.Color(style.background)
    else scene.background.setHex(style.background)
    if (!scene.fog?.isFogExp2) scene.fog = new T.FogExp2(style.fogColor, style.fogDensity)
    else {
      scene.fog.color.setHex(style.fogColor)
      scene.fog.density = style.fogDensity
    }
    hemi.color.setHex(style.hemiSky)
    hemi.groundColor.setHex(style.hemiGround)
    hemi.intensity = style.hemiIntensity
    main.color.setHex(style.mainColor)
    main.intensity = style.mainIntensity
    rim.color.setHex(style.rimColor)
    rim.intensity = style.rimIntensity
  }

  function setCel(enabled) {
    cel = enabled === 'anime' ? 'anime' : !!enabled
    const entry = built.get(activeTheme)
    if (entry.mode === cel) return
    if (entry.setLook) {
      entry.setLook(cel)
      entry.mode = cel
      return
    }
    // Both painters capture the original materials the first time they run.
    entry.activePaint?.(false)
    if (cel === 'anime') entry.anime ??= paintAnime(entry, activeTheme, helpers)
    else if (cel) entry.paint ??= paintArena(entry, activeTheme, helpers)
    entry.activePaint = cel === 'anime' ? entry.anime : cel ? entry.paint : null
    entry.activePaint?.(true)
    entry.mode = cel
  }

  function setTheme(theme) {
    const next = normalizeArenaTheme(theme)
    if (activeTheme === next && built.has(next)) return next
    const target = ensureTheme(next)
    built.get(activeTheme)?.table.netCord.reset()
    for (const [name, entry] of built) entry.root.visible = name === next
    applyAtmosphere(themes[next].style)
    activeTheme = next
    setCel(cel)
    return target ? next : activeTheme
  }

  setTheme(initialTheme)

  return {
    ...courtside,
    get theme() {
      return activeTheme
    },
    setTheme,
    setCel,
    hitNet(contact) {
      built.get(activeTheme).table.netCord.hit(contact)
    },
    clearNet() {
      built.get(activeTheme).table.netCord.reset()
    },
    tick(elapsed) {
      const arena = built.get(activeTheme)
      arena.snow?.tick(elapsed)
      arena.table.netCord.tick(elapsed)
    },
    setTime(time, contact) {
      const arena = built.get(activeTheme)
      arena.snow?.setTime(time)
      arena.table.netCord.seek(contact,contact ? time-contact.time : 0)
    },
  }
}
