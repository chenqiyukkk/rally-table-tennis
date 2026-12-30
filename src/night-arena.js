import * as T from 'three'
import { H, L, W } from './physics.js'

export const NIGHT_SCENE_STYLE = Object.freeze({
  background: 0x081630,
  fogColor: 0x0b1b39,
  fogDensity: 0.038,
  hemiSky: 0xe2f3ff,
  hemiGround: 0xaac3e8,
  hemiIntensity: 1.55,
  mainColor: 0xfff3dc,
  mainIntensity: 2.34,
  rimColor: 0x77dfff,
  rimIntensity: 3.05,
})

const sides = [-1, 1]
const radians = Math.PI / 2
function stripe(c, color, x, y, w, h) {
  c.fillStyle = color
  c.fillRect(x, y, w, h)
}
function polygon(c, color, points) {
  c.fillStyle = color
  c.beginPath()
  c.moveTo(points[0], points[1])
  for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.closePath()
  c.fill()
}
function gradient(c, y1, y2, colors) {
  const paint = c.createLinearGradient(0, y1, 0, y2)
  for (const [at, color] of colors) paint.addColorStop(at, color)
  return paint
}

// Draw a single waterfront panorama at load time. The seed belongs to the
// scenery, so constructing a replay cannot advance a live opponent's RNG.
function waterfront(c, w, h, pool) {
  let seed = 287
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const shore = 864
  stripe(
    c,
    gradient(c, 0, shore, [
      [0, '#03081c'],
      [0.56, '#081738'],
      [0.76, '#0f3262'],
      [0.91, '#245584'],
      [1, '#bd6c81'],
    ]),
    0,
    0,
    w,
    shore,
  )
  for (let i = 0; i < 260; i++) {
    const x = random() * w,
      y = random() * 700
    stripe(c, i % 9 === 0 ? '#c8dfff88' : '#a3bbeb48', x, y, 1.3, 1.3)
  }
  for (let i = 0; i < 36; i++) {
    pool(c, random() * w, 550 + random() * 250, 150 + random() * 155, random() * 16 + 2, '#d1afed17')
  }
  // Distant apartment blocks, offices, then shorter riverfront buildings.
  const lamps = ['#ffc592', '#a3deef', '#7fbbe9', '#ffe1a7', '#72b9eb']
  for (let layer = 0; layer < 3; layer++) {
    const near = layer === 1
    for (let x = -5; x < w; ) {
      const span = 13 + Math.floor(random() * (near ? 48 : 28))
      const tall = (layer === 2 ? 13 : 33) + random() ** 1.6 * [88, 154, 36][layer]
      const y = Math.floor(shore - tall)
      const color = ['#214579', '#0b1f43', '#102644'][layer]
      const tint = lamps[Math.floor(random() * lamps.length)]
      const interval = near ? 6 : 4
      stripe(c, color, x, y, span, tall + 2)
      stripe(c, '#04142f6b', x + span * 0.68, y, span * 0.32, tall + 2)
      stripe(c, color, x + span * 0.2, y - 4, span * 0.66, 5)
      if (tall > 98) {
        const glow = random() < 0.5 ? '#50e5ff' : '#ff877b'
        stripe(c, glow, x, y + 2, span, 1.3)
        stripe(c, glow + '88', x, y, 1.2, tall)
        stripe(c, '#051b3c', x + 6, y - 12, 1.5, 13)
        pool(c, x + 6, y - 12, 6, 6, '#ff705590')
        stripe(c, '#ffbf94', x + 5, y - 13, 2, 2)
      }
      for (let j = y + 6; j < shore; j += interval) {
        const chance = 0.25 + random() * 0.6
        for (let i = x + 2; i < x + span - 3; i += interval - 1) {
          if (random() > chance) continue
          const alpha = layer === 0 ? '55' : random() > 0.45 ? 'ba' : '66'
          stripe(c, tint + alpha, i, j, interval - 2.4, 2.5)
        }
      }
      x += span + Math.floor(random() * 5) - 2
    }
    if (layer === 0) stripe(c, '#5281bb2c', 0, 0, w, shore)
  }

  // A twisting observation tower on the east bank, off the line of play.
  c.save()
  c.translate(1188, shore)
  c.scale(0.92, 0.68)
  pool(c, 0, -202, 104, 159, '#de77cf63')
  stripe(c, '#66bde8', -1.6, -287, 3.2, 76)
  stripe(c, '#ff9c88', -1, -306, 2, 23)
  pool(c, 0, -306, 11, 11, '#ff8253bb')
  stripe(c, '#ffe5ad', -1.3, -307, 2.6, 2.6)
  const towerColor = gradient(c, -236, 0, [
    [0, '#ffd0b2'],
    [0.3, '#ff6184'],
    [0.55, '#be72fa'],
    [0.86, '#48d9fb'],
    [1, '#2168a7'],
  ])
  for (let n = 0; n < 22; n++) {
    const t = (2 * Math.PI * n) / 22
    c.strokeStyle = towerColor
    c.lineWidth = n % 2 ? 1.7 : 0.7
    c.beginPath()
    c.moveTo(Math.cos(t) * 22, -230 + Math.sin(t) * 4)
    c.quadraticCurveTo(19 * Math.sin(t), -140, Math.cos(t + 2.58) * 35, 0)
    c.stroke()
  }
  for (let i = 0; i < 4; i++) {
    stripe(c, i % 2 ? '#fd8797' : '#ffe4cd', -21, -232 + i * 4, 42, 2.3)
  }
  stripe(c, '#163a61', -17, -240, 34, 6)
  stripe(c, '#ffa57a', -17, -240, 34, 1.8)
  c.restore()

  // Cable bridge, with two slender pylons and a warm trace of traffic.
  for (const x of [425, 694]) {
    polygon(c, '#19305a', [x - 16, shore, x - 3, 744, x + 3, 744, x + 16, shore])
    for (const s of sides) {
      for (let j = 1; j <= 11; j++) {
        c.strokeStyle = '#f7ba916e'
        c.lineWidth = 1.2
        c.beginPath()
        c.moveTo(x + s * 2, 754 + (11 - j) * 3)
        c.lineTo(x + s * (j + 1) * 11, 827)
        c.stroke()
      }
      stripe(c, '#ffc69a', x - 2, 741, 4, 4)
    }
  }
  stripe(c, '#15223d', 246, 827, 678, 9)
  stripe(c, '#ffb979', 246, 827, 678, 2)
  for (let i = 0; i < 130; i++) {
    stripe(c, '#ffe2aa', random() * 678 + 246, 826, random() * 5 + 2, 1.8)
  }
  stripe(c, '#162948', 0, shore - 5, w, 5)
  stripe(c, '#77d2ff', 0, shore - 2, w, 1.5)
  // The thin broken reflections are baked into the same opaque texture.
  stripe(c, '#0a2144', 0, shore, w, h - shore)
  c.save()
  c.globalAlpha = 0.73
  for (let y = 0; y < h - shore; y += 2) {
    c.drawImage(c.canvas, 0, shore - y * 1.53 - 2, w, 2, (random() - 0.5) * 12, shore + y, w, 2)
  }
  c.restore()
  for (let i = 0; i < 2600; i++) {
    stripe(
      c,
      i % 12 ? '#12275973' : '#91edff60',
      w * random(),
      shore + random() * 162,
      4 + random() * 19,
      0.9,
    )
  }
  stripe(
    c,
    gradient(c, shore, h, [
      [0, '#1951991a'],
      [1, '#041734f5'],
    ]),
    0,
    shore,
    w,
    h - shore,
  )
  pool(c, w / 2, shore, 190, 218, '#051437ec')
  for (const s of sides) pool(c, w / 2 + s * 836, 580, 390, 630, '#081838c9')
}

function buildWindows(root, solid, lights, { mesh, box, batch, texture, pool }) {
  const map = texture(2048, 1024, (c, w, h) => waterfront(c, w, h, pool))
  map.wrapS = T.RepeatWrapping
  const windows = new T.Group()
  root.add(windows)
  const glass = new T.MeshBasicMaterial({ map, fog: false })
  for (let i = 0; i < 4; i++) {
    const angle = i * radians
    const distance = i % 2 ? 7.25 : 10.5
    const span = i % 2 ? 21 : 14.5
    const geometry = new T.PlaneGeometry(span, 10)
    const uv = geometry.attributes.uv
    for (let j = 0; j < uv.count; j++) {
      uv.setX(j, (i % 2 ? 1 : 0.5) + ((uv.getX(j) - 0.5) * span) / 21)
    }
    mesh(geometry, glass, windows, -Math.sin(angle) * distance, 5, -Math.cos(angle) * distance).rotation.y =
      angle
    const frame = new T.Group()
    frame.position.set(-Math.sin(angle) * (distance - 0.3), 0, -Math.cos(angle) * (distance - 0.3))
    frame.rotation.y = angle
    solid.add(frame)
    const strip = frame.clone()
    lights.add(strip)
    const bays = i % 2 ? 8 : 6
    for (let p = 0; p <= bays; p++) {
      const x = span * (p / bays - 0.5)
      // The uninterrupted central glazing leaves a dark, quiet backdrop for the ball.
      if (p !== bays / 2) {
        box(frame, 0x0a1d38, x, 4.84, 0, 0.115, 9.68, 0.16)
        box(frame, 0x243b5e, x - 0.052, 4.84, 0.088, 0.012, 9.68, 0.018)
      }
      if (Math.abs(x) > span * 0.34) {
        box(frame, 0x0c203a, x, 4.3, 0.08, 0.24, 8.6, 0.48)
        box(strip, 0x488ead, x - 0.08, 2.68, 0.327, 0.018, 3.6, 0.025)
      }
    }
    box(frame, 0x0a1a31, 0, 0.43, 0, span, 0.86, 0.3)
    box(frame, 0x25435a, 0, 0.89, 0.01, span, 0.06, 0.35)
    box(strip, 0x3a98b6, 0, 0.92, 0.15, span, 0.026, 0.035)
    for (const y of [3.94, 4.24, 6.92]) {
      box(frame, 0x07172a, 0, y, 0.055, span, 0.072, 0.24)
      box(frame, 0x224463, 0, y - 0.038, 0.062, span, 0.012, 0.26)
    }
    for (let x = -span / 2; x < span / 2 - 0.7; x += 0.78) {
      box(frame, 0x152f4d, x + 0.34, 4.09, 0.04, 0.48, 0.034, 0.12).rotation.z = 0.71
      box(frame, 0x152f4d, x + 0.7, 4.09, 0.04, 0.48, 0.034, 0.12).rotation.z = -0.71
    }
    for (const s of sides) {
      const x = s * span * 0.23
      box(frame, 0x051e35, x, 3.9, 0.19, 1.05, 0.3, 0.38)
      for (let j = -2; j <= 2; j++) {
        box(strip, 0x9feafa, x + j * 0.189, 3.885, 0.386, 0.145, 0.112, 0.035)
      }
    }
  }
  batch(windows, glass)
}

function matFloor(c, w, h, { pool, grain, word, courtWidth, courtLength }, mode) {
  const anime = mode === 'anime'
  const cel = mode === true
  const base = anime ? '#2b4069' : cel ? '#304574' : '#193763'
  const glow = anime ? '#485787' : cel ? '#556493' : '#2c5372'
  const backdrop = c.createRadialGradient(w * 0.5, h * 0.5, 20, w * 0.5, h * 0.5, h * 0.55)
  backdrop.addColorStop(0, glow)
  backdrop.addColorStop(0.42, base)
  backdrop.addColorStop(1, '#07152e')
  stripe(c, backdrop, 0, 0, w, h)
  c.save()
  c.translate(w / 2, h / 2)
  c.scale(w / courtWidth, h / courtLength)
  // Floor markings use the same metre coordinates as the mesh and physics.
  for (let i = -3; i <= 3; i++) {
    stripe(c, '#c3d4ff0c', i * 1.32, -7.2, 0.014, 14.4)
    stripe(c, '#050c270c', i * 1.32 + 0.014, -7.2, 0.009, 14.4)
  }
  for (const s of sides) {
    c.save()
    c.scale(s, s)
    pool(c, -3.48, -0.6, 3, 4.75, s === 1 ? '#04dbff5e' : '#ad61bc74')
    pool(c, 2.8, -3.86, 2.45, 2.45, '#ed626b78')
    // Raking blue light and broken window reflections flank the playing corridor.
    if (mode) {
      polygon(
        c,
        cel ? '#888bdf44' : '#da8cbd44',
        [-4.2, -3.99, -1.24, -5.9, -1.66, -5.36, 4.2, -7.2, 4.2, -6.48, -4.2, -2.45],
      )
      polygon(c, '#06183952', [-4.2, -7.2, 1, -7.2, -4.2, -5.59])
      polygon(c, '#95deff31', [-4.2, -3.99, -2.62, -5, -4.2, -3.87])
      if (anime) {
        polygon(
          c,
          s === 1 ? '#77ddfb1c' : '#fbbdae24',
          [-4.2, 1.18, -1.29, -0.77, -1.6, -0.36, -0.81, -0.67, -4.2, 2.37],
        )
        polygon(c, '#64c9fb23', [-4.2, 2.66, -2.31, 1.11, -4.2, 2.91])
        for (let i = 0; i < 6; i++) {
          const x = -3.85 + i * 0.28
          const y = -1.86 - i * 0.13
          polygon(c, '#90eaff2b', [x, y, x + 0.18, y - 0.09, x + 0.07, y + 0.65, x - 0.05, y + 0.79])
        }
      }
    }
    c.save()
    c.translate(-2.13, 0.03)
    c.rotate(-radians)
    c.scale(0.008, 0.008)
    word(c, 0, -8, 36, '#abdbef70')
    c.fillStyle = '#adeafa85'
    c.textAlign = 'center'
    c.font = 'bold 9px Arial'
    c.fillText('R I V E R S I D E', 0, 29)
    c.restore()
    stripe(c, '#6cd5fc7d', -4.09, -7.1, 8.18, 0.018)
    stripe(c, '#6cd5fc7d', -4.09, -7.1, 0.018, 14.2)
    c.restore()
  }
  pool(c, 0, 0, 1.53, 2.04, '#010822a1')
  polygon(c, mode ? '#061738a3' : '#03172d76', [
    -W,
    -L,
    W,
    -L,
    W + 0.26,
    -L + 0.26,
    W + 0.26,
    L + 0.32,
    -W + 0.27,
    L + 0.32,
    -W,
    L,
  ])
  for (const s of sides) {
    stripe(c, '#040e26d6', -0.68, s * 0.96 - 0.086, 1.4, 0.19)
    for (const q of sides) pool(c, s * 0.49, q * 0.96, 0.38, 0.25, '#000315ee')
  }
  c.restore()
  if (!mode) grain(c, w, h, 13)
}

function tableTop(c, w, h, { pool, grain }, mode) {
  const cel = mode === true
  stripe(
    c,
    gradient(c, 0, h, [
      [0, cel ? '#277cb4' : '#0983b3'],
      [0.51, cel ? '#165591' : '#065e95'],
      [1, cel ? '#206092' : '#0a73b1'],
    ]),
    0,
    0,
    w,
    h,
  )
  if (mode) {
    polygon(c, '#81f5ff2a', [0, 0, w * 0.74, 0, 0, h * 0.22])
    polygon(c, '#02174749', [w, h * 0.71, w, h, 0, h])
    if (mode === 'anime') {
      polygon(c, '#95f2ff3a', [0, h * 0.17, w * 0.56, 0, w * 0.64, 0, 0, h * 0.205])
      polygon(c, '#03124348', [w, h * 0.744, w, h * 0.795, w * 0.35, h * 0.93])
    }
  } else grain(c, w, h, 14)
  pool(c, w / 2, h / 2, w * 0.79, h * 0.028, '#04153688')
  const line = (0.003 / (2 * W)) * w
  stripe(c, '#ecfbff', (w - line) / 2, 0, line, h)
}

function fascia(c, w, h, word, pool, table) {
  stripe(
    c,
    gradient(c, 0, h, [
      [0, '#102952'],
      [1, '#081732'],
    ]),
    0,
    0,
    w,
    h,
  )
  for (const side of sides) {
    c.save()
    const x = w * (0.5 + side * (table ? 0.43 : 0.31))
    pool(c, x, h, w * 0.25, h * 1.2, '#159ad065')
    c.translate(w * 0.5, 0)
    c.scale(side, 1)
    c.transform(1, 0, -0.47, 1, 0, 0)
    const shift = w * (table ? 0.36 : 0.413)
    for (let i = 0; i < 6; i++) {
      stripe(c, i === 1 ? '#51dbf6' : i === 2 ? '#1a8ade' : '#1266a1', shift + i * 31, 0, 16, h)
    }
    c.restore()
    if (!table) word(c, x, h / 2, 71, '#8abfd9')
  }
  if (table) word(c, w / 2, h / 2, 70, '#d6f9ff')
  else {
    stripe(c, '#44cbf7', 0, h - 7, w, 4)
    stripe(c, '#3b8cbb', 0, 2, w, 2)
    for (let i = 0; i < 3; i++) {
      polygon(c, '#336296', [
        w / 2 - 45 + 32 * i,
        120,
        w / 2 - 25 + 32 * i,
        120,
        w / 2 - 4 + 32 * i,
        72,
        w / 2 - 24 + 32 * i,
        72,
      ])
    }
  }
}

export function buildNightArena(root, helpers) {
  const {
    box,
    mesh,
    texture,
    pool,
    word,
    courtWidth,
    courtLength,
    surrounds,
    canopy,
    batch,
    makeTable,
    makeCourtsideSeating,
  } = helpers
  const solid = new T.Group()
  const lights = new T.Group()
  root.add(solid, lights)
  box(solid, 0x0b1932, 0, -0.036, 0, 16, 0.052, 22)
  const ground = mesh(new T.PlaneGeometry(courtWidth, courtLength), new T.MeshBasicMaterial(), root)
  ground.rotation.x = -radians
  const table = makeTable(root, solid, lights, {
    accent: 0x6ce3f4,
    edge: 0x136aba,
    topMaterial: new T.MeshBasicMaterial(),
    panel: (c, w, h) => fascia(c, w, h, word, pool, true),
  })
  surrounds(root, solid, lights, {
    accent: 0x419fd6,
    panel: (c, w, h) => fascia(c, w, h, word, pool, false),
  })
  buildWindows(root, solid, lights, helpers)
  makeCourtsideSeating(solid, lights, box)
  canopy(root, solid, lights)
  const structure = batch(solid)
  batch(lights, new T.MeshBasicMaterial({ vertexColors: true }))
  const lit = structure.material
  const flat = new T.MeshBasicMaterial({ vertexColors: true })
  // Keep the same geometry for all three looks, including during replay scrubbing.
  const maps = new Map()
  function setLook(mode) {
    if (!maps.has(mode))
      maps.set(mode, {
        floor: texture(1008, 1728, (c, w, h) => matFloor(c, w, h, helpers, mode)),
        top: texture(640, 1120, (c, w, h) => tableTop(c, w, h, helpers, mode)),
      })
    const { floor, top } = maps.get(mode)
    ground.material.map = floor
    table.material.map = top
    structure.material = mode ? flat : lit
  }
  return { ground, table, structure, setLook }
}
