import * as T from 'three'
import { H, L, W, NET } from './physics.js'
import { makeNet } from './net-cord.js'
import { createSnowFlakes, sampleSnowPosition } from './arena-theme.js'

const PI = Math.PI
const ends = [-1, 1]
const courtWidth = 8.4
const courtLength = 14.4

// Christmas stadium palette: warm spruce, holiday velvet crimson, frosted snow,
// and champagne gold — tuned to keep high contrast for the white/yellow ball.
const pineDark = 0x0c211b
const pineMid = 0x16382d
const bronze = 0x9b7e4c
const gold = 0xffcb5c
const warmGlow = 0xffe49e
const ruby = 0xd92b45
const burgundy = 0x6e1326
const snowWhite = 0xf2f8ff
const snowShade = 0xc9ddf0

export const CHRISTMAS_SCENE_STYLE = Object.freeze({
  background: 0x071324,
  fogColor: 0x0b182c,
  fogDensity: 0.041,
  hemiSky: 0xfff5e4,
  hemiGround: 0x8fb3cc,
  hemiIntensity: 1.56,
  mainColor: 0xffe9c8,
  mainIntensity: 2.25,
  rimColor: 0xb0d9ff,
  rimIntensity: 2.2,
})

function drawSnowflake(c, x, y, r, color, lineWidth = 1.6) {
  c.save()
  c.translate(x, y)
  c.strokeStyle = color
  c.lineWidth = lineWidth
  c.lineCap = 'round'
  for (let i = 0; i < 6; i++) {
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(0, -r)
    c.moveTo(0, -r * 0.56)
    c.lineTo(-r * 0.25, -r * 0.78)
    c.moveTo(0, -r * 0.56)
    c.lineTo(r * 0.25, -r * 0.78)
    c.stroke()
    c.rotate(PI / 3)
  }
  c.restore()
}

function drawStar2D(c, x, y, outerR, innerR, color) {
  c.save()
  c.translate(x, y)
  c.beginPath()
  for (let i = 0; i < 10; i++) {
    const a = (i * PI) / 5 - PI / 2
    const r = i % 2 === 0 ? outerR : innerR
    if (i === 0) c.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else c.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  c.closePath()
  c.fillStyle = color
  c.fill()
  c.restore()
}

function christmasFloorMap(c, w, h, { pool, word, grain }) {
  const g = c.createRadialGradient(w / 2, h / 2, 95, w / 2, h / 2, h * 0.6)
  g.addColorStop(0, '#9a1c31')
  g.addColorStop(0.55, '#7c1325')
  g.addColorStop(1, '#440916')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  c.save()
  c.translate(w / 2, h / 2)
  c.scale(w / courtWidth, h / courtLength)
  for (let i = -2; i <= 2; i++) {
    c.fillStyle = '#25050d14'
    c.fillRect(i * 1.6 - 0.005, -courtLength / 2, 0.01, courtLength)
    c.fillStyle = '#ffdca014'
    c.fillRect(i * 1.6 + 0.006, -courtLength / 2, 0.006, courtLength)
  }
  for (const s of ends) {
    c.save()
    c.rotate((s * PI) / 2)
    pool(c, 0, -2.02, 3.35, 1.68, '#ffbe7826')
    c.translate(0, -2.06)
    c.scale(0.01, 0.01)
    word(c, 0, -7, 34, '#fff1d4c4')
    c.fillStyle = '#ffe5b09c'
    c.font = 'bold 9px Arial'
    c.textAlign = 'center'
    c.fillText('W I N T E R    C O U R T', -2, 21)
    c.restore()

    c.save()
    if (s === 1) c.rotate(PI)
    // Tone-on-tone golden festive ribbon swoops on the outer corners only.
    for (let i = 0; i < 10; i++) {
      c.strokeStyle = i === 0 ? '#ffd77d42' : '#ffe3a822'
      c.lineWidth = i === 0 ? 0.024 : 0.015
      c.beginPath()
      c.moveTo(-4.2, 3.2 + i * 0.14)
      c.bezierCurveTo(-2.4, 6.45 + i * 0.14, -0.25, 4.65 + i * 0.18, 2.75, 7.2)
      c.stroke()
    }
    // Delicate translucent snowflakes etched into the outer floor wings.
    for (const [fx, fy, fr] of [
      [-3.15, 5.55, 0.42],
      [-2.1, 6.35, 0.28],
      [3.1, 5.85, 0.36],
      [2.05, 6.45, 0.24],
    ]) {
      drawSnowflake(c, fx, fy, fr, '#fff1d02a', 0.026)
    }
    // Perimeter frosted shadow & warm holiday bounce glow.
    c.fillStyle = '#1b040a35'
    c.fillRect(-courtWidth / 2, -courtLength / 2, 0.2, courtLength)
    c.fillRect(-courtWidth / 2, -courtLength / 2, courtWidth, 0.2)
    pool(c, -courtWidth / 2 - 0.04, 0, 0.34, 9.5, '#ffbe5830')
    pool(c, 0, -courtLength / 2 - 0.04, 6, 0.38, '#ffbe5830')
    c.restore()

    pool(c, 0, s * 0.95, 1.08, 0.36, '#14050dee')
    for (const t of ends) pool(c, t * 0.49, s * 0.96, 0.4, 0.24, '#10030af9')
  }
  pool(c, 0, 0, 1.9, 2.6, '#14050dda')
  pool(c, 0, 0, 1.25, 1.95, '#11040aba')
  c.restore()
  grain(c, w, h, 22)
}

function christmasPedestal(solid, lights, { box, rib }) {
  for (const s of ends) {
    const z = s * 0.96
    box(solid, pineDark, 0, 0.683, z, 1.4, 0.088, 0.14)
    box(solid, pineMid, s * 0.48, 0.67, 0, 0.127, 0.114, 0.33)
    box(solid, pineDark, 0, 0.047, z, 1.32, 0.074, 0.16)
    box(solid, pineMid, 0, 0.088, z, 1.27, 0.038, 0.143)
    for (const t of ends) {
      box(solid, pineMid, 0.49 * t, 0.022, z, 0.26, 0.044, 0.19)
      box(solid, bronze, 0.49 * t, 0.04, z, 0.25, 0.006, 0.193)
      box(solid, pineDark, 0.48 * t, 0.625, z, 0.32, 0.046, 0.23)
      const side = t * s
      const y = side > 0 ? 0.095 : 0.515
      const to = side > 0 ? 0.515 : 0.095
      rib(solid, t > 0 ? pineMid : pineDark, z + t * 0.04, 0.076, 0.56, y, 0.1, to, 0.105)
      rib(
        lights,
        t > 0 ? gold : ruby,
        z + t * 0.04 + s * 0.039,
        0.004,
        0.56,
        y + 0.018,
        0.118,
        to + 0.018,
        0.012,
      )
    }
    box(solid, pineDark, 0, 0.255, s * 1.051, 0.227, 0.131, 0.024)
    for (let j = -1; j <= 1; j++) {
      box(lights, warmGlow, 0.039 * j, 0.253, s * 1.064, 0.021, 0.077, 0.005).rotation.z = -0.36 * s
    }
    for (const [group, color, offset, depth, y, mid, gauge] of [
      [solid, pineDark, 0, 0.1, 0.069, 0.963, 0.11],
      [lights, gold, 0.052, 0.004, 0.086, 0.98, 0.012],
    ]) {
      const part = new T.Group()
      part.position.x = s * (0.48 + offset)
      part.rotation.y = PI / 2
      group.add(part)
      rib(part, color, 0, depth, 1.014, y, mid, y, gauge)
    }
  }
}

function makeChristmasTable(root, solid, lights, helpers) {
  const { box, mesh, texture, decal, batch, pool, word, grain, rib } = helpers
  christmasPedestal(solid, lights, { box, rib })
  box(solid, 0x09241b, 0, H - 0.019, 0, W * 2, 0.037, L * 2)
  const top = texture(1024, 1536, (c, w, h) => {
    // Deep spruce tournament green gives classic Christmas warmth & high ball contrast.
    c.fillStyle = '#0b4b38'
    c.fillRect(0, 0, w, h)
    for (const s of ends) pool(c, w / 2, h / 2 + s * 477, 800, 655, '#2b956f42')
    pool(c, w / 2, h / 2, w, 40, '#041c1460')
    grain(c, w, h, 13)
    const line = (0.003 / (2 * W)) * w
    c.fillStyle = '#f3fbff'
    c.fillRect((w - line) / 2, 0, line, h)
  })
  const surface = new T.MeshStandardMaterial({ map: top, roughness: 0.84 })
  const table = mesh(new T.PlaneGeometry(2 * W, 2 * L), surface, root, 0, H, 0)
  table.rotation.x = -PI / 2

  const apron = texture(1536, 96, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#5a1020')
    g.addColorStop(1, '#310712')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (const s of ends) {
      pool(c, w / 2 + s * 530, 0, 440, 144, '#0f5c427a')
      c.save()
      c.translate(w / 2 + s * 676, 0)
      c.transform(1, 0, -0.45, 1, 0, 0)
      for (let i = 0; i < 7; i++) {
        c.fillStyle = i === 3 ? '#ffd066' : i % 2 === 0 ? '#d92b4588' : '#f4f9ff55'
        c.fillRect(-73 + i * 26, 0, 11, h)
      }
      c.restore()
      drawSnowflake(c, w / 2 + s * 365, h / 2, 23, '#ffe7a8c8', 2.4)
      drawStar2D(c, w / 2 + s * 255, h / 2, 11, 5, '#ffd066cc')
    }
    word(c, w / 2, h / 2, 72, '#fff4dc')
  })
  const aprons = new T.Group()
  root.add(aprons)
  for (const s of ends) {
    box(solid, snowWhite, s * (W - 0.01), H + 0.0003, 0, 0.02, 0.0005, 2 * L)
    box(solid, snowWhite, 0, H + 0.0003, s * (L - 0.01), W * 2 - 0.04, 0.0005, 0.02)
    for (const [angle, span, distance] of [
      [s === 1 ? 0 : PI, W * 2, L],
      [(s * PI) / 2, L * 2, W],
    ]) {
      const x = Math.sin(angle)
      const z = Math.cos(angle)
      const rim = (g, color, y, h, d, inset) =>
        (box(g, color, x * (distance - inset), H - y, z * (distance - inset), span - 0.004, h, d).rotation.y =
          angle)
      rim(lights, gold, 0.021, 0.015, 0.012, 0.005)
      rim(solid, pineDark, 0.075, 0.096, 0.064, 0.042)
      rim(solid, burgundy, 0.119, 0.012, 0.046, 0.032)
      rim(lights, ruby, 0.114, 0.005, 0.006, 0.008)
      const pieces = span > 2 ? 2 : 1
      for (let i = 0; i < pieces; i++) {
        const shift = ((i + 0.5 - pieces / 2) * span) / pieces
        mesh(
          new T.PlaneGeometry(span / pieces - 0.025, 0.08),
          pineDark,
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
    box(solid, pineMid, s * (W + 0.048), H - 0.043, 0, 0.208, 0.044, 0.065)
    box(solid, pineDark, x, H + 0.048, 0, 0.028, 0.205, 0.036)
    box(solid, bronze, x, NET - 0.006, 0, 0.028, 0.012, 0.04)
    box(solid, ruby, x, H + 0.031, 0, 0.029, 0.021, 0.037)
    box(solid, pineDark, s * (W + 0.016), H - 0.097, 0, 0.028, 0.105, 0.046)
    box(solid, pineMid, s * (W - 0.006), H - 0.143, 0, 0.078, 0.019, 0.045)
    mesh(new T.CylinderGeometry(0.009, 0.009, 0.075, 10), bronze, solid, s * (W - 0.027), H - 0.158)
    mesh(new T.CylinderGeometry(0.023, 0.023, 0.019, 12), pineDark, solid, s * (W - 0.027), H - 0.197)
  }
  const net = texture(
    256,
    64,
    (c, w, h) => {
      c.fillStyle = '#07241a'
      for (let i = 0; i < w; i += 8) c.fillRect(i, 0, 2, h)
      for (let i = 0; i < h; i += 8) c.fillRect(0, i, w, 2)
    },
    true,
  )
  net.repeat.set(4.75, 1.5)
  table.netCord = makeNet(root, net, 0xfff8e8)
  box(solid, pineMid, 0, H + 0.003, 0, 2 * postX - 0.039, 0.006, 0.004)
  return table
}

function christmasSurrounds(root, solid, lights, { box, mesh, texture, batch, pool, word }) {
  const map = texture(2048, 192, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h)
    g.addColorStop(0, '#0d3b2d')
    g.addColorStop(1, '#061c15')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    // Festive crimson corner panels + warm spruce center.
    pool(c, 360, h, 460, h * 2.1, '#9e17309e')
    pool(c, w - 360, h, 460, h * 2.1, '#9e17309e')
    pool(c, w / 2, h, 500, 360, '#16634878')
    // Top gold border line & subtle frosted snowfall speckles.
    c.fillStyle = '#ffd166aa'
    c.fillRect(0, 4, w, 5)
    c.fillStyle = '#e6394699'
    c.fillRect(0, h - 10, w, 6)
    for (const x of [340, 1708]) word(c, x, h * 0.48, 76, '#fff0cc')
    // Center festive lettering
    c.save()
    c.fillStyle = '#ffe9b8'
    c.font = 'bold 42px Arial, "Microsoft YaHei", sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText('M E R R Y   C H R I S T M A S', w / 2, h * 0.5)
    c.restore()
    // Sweeping golden ribbon lines
    for (let j = 0; j < 5; j++) {
      c.strokeStyle = j === 0 ? '#ffd16688' : '#ffcf6638'
      c.lineWidth = j === 0 ? 4 : 2
      c.beginPath()
      c.moveTo(575, h + 10)
      c.bezierCurveTo(860 + j * 45, 132, 910 + j * 45, 16, 1140 + j * 45, -8)
      c.stroke()
    }
    for (const [sx, sy, sr] of [
      [110, 56, 22],
      [620, 48, 26],
      [740, 136, 17],
      [1308, 136, 17],
      [1428, 48, 26],
      [1938, 56, 22],
    ]) {
      drawSnowflake(c, sx, sy, sr, '#fff4d899', 2.2)
    }
    for (let i = 1; i < 3; i++) {
      c.fillStyle = '#020b0977'
      c.fillRect((i * w) / 3, 0, 5, h)
    }
  })

  const screens = new T.Group()
  root.add(screens)
  const bulbGeo = new T.SphereGeometry(0.026, 6, 5)
  const bulbColors = [warmGlow, ruby, 0x62eb9e, gold]

  for (const s of ends) {
    for (const [span, d, angle, n] of [
      [courtWidth, courtLength / 2, s === 1 ? 0 : PI, 1],
      [courtLength, courtWidth / 2, (s * PI) / 2, 2],
    ]) {
      const x = Math.sin(angle)
      const z = Math.cos(angle)
      box(solid, pineDark, -d * x, 0.375, -d * z, span + 0.06, 0.75, 0.065).rotation.y = angle
      // Crisp snow-frosted cap resting along the top rail of every surround wall.
      box(solid, snowWhite, -d * x, 0.756, -d * z, span + 0.08, 0.022, 0.086).rotation.y = angle
      box(lights, gold, -d * x, 0.736, -d * z, span, 0.011, 0.072).rotation.y = angle
      for (let i = 0; i < n; i++) {
        const offset = ((i + 0.5) / n - 0.5) * span
        mesh(
          new T.PlaneGeometry(span / n - 0.015, 0.71),
          pineDark,
          screens,
          (0.034 - d) * x + z * offset,
          0.376,
          (0.034 - d) * z - x * offset,
        ).rotation.y = angle
      }
      // Subtle draped festive bulbs along the outer top edge of the surround rail.
      const bulbStep = 0.72
      const bulbCount = Math.floor((span - 0.4) / bulbStep)
      for (let i = 0; i <= bulbCount; i++) {
        const t = (i / bulbCount - 0.5) * (span - 0.5)
        const swag = Math.abs(Math.sin((i % 4) * (PI / 4))) * 0.06
        const bx = (0.044 - d) * x + z * t
        const bz = (0.044 - d) * z - x * t
        mesh(bulbGeo, bulbColors[i % bulbColors.length], lights, bx, 0.715 - swag, bz)
      }
    }
  }
  batch(screens, new T.MeshBasicMaterial({ map }))
}

function christmasStands(root, solid, lights, { box, mesh, texture, batch, pool, word, spectator }) {
  const audience = []
  const crowdMaterial = new T.MeshBasicMaterial({ vertexColors: true })
  // Festive holiday winter knitwear palette (cranberry, spruce, cream, plum, navy, camel).
  const colors = [
    0x7c1d2e, 0x174736, 0x9b263a, 0x223752, 0x5f382d, 0x245440, 0x8a6b3d, 0x4b243f, 0x9b8d7d,
  ]
  const dummy = new T.Object3D()
  const tint = new T.Color()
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
    const g = c.createLinearGradient(0, 0, w, 0)
    g.addColorStop(0, '#0c3024')
    g.addColorStop(0.5, '#591122')
    g.addColorStop(1, '#0c3024')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    for (const x of [0, w]) pool(c, x, 0, w * 0.28, h * 3, '#1f7a5870')
    pool(c, w / 2, h, 420, 330, '#e33b5666')
    c.fillStyle = '#ffd16688'
    c.fillRect(0, 4, w, 4)
    c.fillRect(0, h - 8, w, 4)
    c.fillStyle = '#fff0cc'
    c.font = 'italic bold 44px Arial'
    c.textAlign = 'center'
    c.fillText('M E R R Y   C H R I S T M A S', w / 2, 79)
    for (const x of [214, 1322]) word(c, x, 62, 54, '#ffe7a6')
    for (const sx of [78, 390, 1146, 1458]) drawSnowflake(c, sx, 64, 22, '#fff2cf99', 2)
  })

  const fascias = new T.Group()
  root.add(fascias)
  for (let a = 0; a < 4; a++) {
    const angle = (PI * a) / 2
    const near = a % 2 ? 6.15 : 9.85
    const extent = a % 2 ? 9.85 : 6.15
    const panels = new T.Group()
    const rails = new T.Group()
    const signs = new T.Group()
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
    root.add(people)
    const rows = 8
    const pitch = 0.585
    const rowDepth = 0.76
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
    box(panels, pineDark, 0, 0.63, -near, extent * 2, 1.26, 0.19)
    // Snow-frosted grandstand wall ledge + warm golden festive light strip.
    box(panels, snowShade, 0, 1.275, 0.04 - near, extent * 2, 0.04, 0.25)
    box(rails, gold, 0, 1.22, 0.12 - near, extent * 2, 0.024, 0.048)
    box(rails, ruby, 0, 1.15, 0.12 - near, extent * 2, 0.018, 0.03)
    for (let i = -4; i <= 4; i++) {
      const x = (extent * i) / 4
      box(panels, 0x162922, x, 0.62, 0.1 - near, 0.036, 1.24, 0.052)
      box(rails, warmGlow, x, 1.039, 0.13 - near, 0.038, 0.14, 0.008)
    }
    for (let j = 0; j < rows; j++) {
      const z = -(near + 0.37 + j * rowDepth)
      const halfSpan = extent + j * rowDepth
      const y = 0.84 + j * 0.47 + (j >= 4 ? 0.84 : 0)
      box(panels, 0x0b1621, 0, y - 0.14, z, halfSpan * 2 + rowDepth, 0.68, 0.8)
      box(panels, 0x162632, 0, y + 0.264, z, halfSpan * 2, 0.15, 0.5)
      if (j === 4) {
        const n = a % 2 ? 4 : 3
        box(panels, pineDark, 0, y - 0.03, z + 0.48, halfSpan * 2, 0.7, 0.14)
        box(rails, gold, 0, y + 0.255, z + 0.56, halfSpan * 2, 0.028, 0.042)
        box(rails, ruby, 0, y - 0.326, z + 0.56, halfSpan * 2, 0.028, 0.042)
        for (let k = 0; k < n; k++) {
          mesh(
            new T.PlaneGeometry((halfSpan * 2) / n, 0.54),
            pineDark,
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
          box(rails, 0xd9a85b, x, y + 0.204, z + 0.38, 0.39, 0.018, 0.042)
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
    box(panels, 0x0c1927, 0, 6, -near - 6.18, extent * 2 + 13, 6.1, 0.14)
    for (let i = -5; i <= 5; i++) {
      const x = i * 3.1
      box(panels, 0x162b38, x, 7.19, -near - 6.04, 0.166, 3.55, 0.14)
      box(rails, 0xd4a55a, x, 6.2, -near - 5.83, 2.93, 0.051, 0.04)
    }
  }
  batch(fascias, new T.MeshBasicMaterial({ map: ribbon }))
  return audience
}

function christmasCanopy(root, solid, lights, { box, mesh, texture, batch, pool }) {
  const halos = new T.Group()
  root.add(halos)
  box(solid, 0x06101e, 0, 9.4, 0, 32, 0.2, 33)
  for (let j = -5; j <= 5; j++) {
    box(solid, 0x142736, 0, 8.74, j * 3, 32, 0.19, 0.18)
    box(solid, 0x0f1f2c, 0, 8.08, j * 3, 32, 0.13, 0.12)
    for (let i = -10; i < 10; i++)
      box(solid, 0x162936, i * 1.6, 8.41, j * 3, 1.74, 0.061, 0.061).rotation.z = i % 2 ? 0.39 : -0.39
    if (Math.abs(j) > 3) continue
    for (const x of [-6.5, -3.25, 3.25, 6.5]) {
      box(solid, 0x14252f, x, 7.96, j * 3, 1.65, 0.18, 0.47)
      for (let k = -2; k <= 2; k++)
        box(lights, 0xffe8b5, x + k * 0.304, 7.853, j * 3, 0.274, 0.033, 0.37)
      mesh(new T.PlaneGeometry(4.7, 2.7), snowWhite, halos, x, 7.8, j * 3).rotation.x = PI / 2
    }
  }
  for (let i = -4; i <= 4; i++) box(solid, 0x182b3a, i * 3.25, 8.98, 0, 0.18, 0.28, 31)

  // Overhead festive catenary fairy-light strands across the winter arena ceiling.
  const bulbGeo = new T.SphereGeometry(0.055, 6, 5)
  const palette = [warmGlow, 0xffd166, 0xff4d64, 0x62f0a5]
  const strands = [
    [[-6.1, 6.9, -9.4], [6.1, 6.9, -9.4], 0.95, 22],
    [[-6.1, 6.9, 9.4], [6.1, 6.9, 9.4], 0.95, 22],
    [[-6.1, 7.2, -5.2], [6.1, 7.2, -5.2], 0.8, 20],
    [[-6.1, 7.2, 5.2], [6.1, 7.2, 5.2], 0.8, 20],
    [[-6.1, 7.2, -9.2], [6.1, 7.2, -2.5], 1.05, 24],
    [[6.1, 7.2, -9.2], [-6.1, 7.2, -2.5], 1.05, 24],
    [[-6.1, 7.2, 9.2], [6.1, 7.2, 2.5], 1.05, 24],
    [[6.1, 7.2, 9.2], [-6.1, 7.2, 2.5], 1.05, 24],
  ]
  for (let s = 0; s < strands.length; s++) {
    const [a, b, sag, steps] = strands[s]
    for (let i = 1; i < steps; i++) {
      const u = i / steps
      const x = a[0] + (b[0] - a[0]) * u
      const z = a[2] + (b[2] - a[2]) * u
      const y = a[1] + (b[1] - a[1]) * u - Math.sin(u * PI) * sag
      mesh(bulbGeo, palette[(i + s) % palette.length], lights, x, y, z)
    }
  }

  // Subtle winter stars dotted across the dark high ceiling.
  const starGeo = new T.OctahedronGeometry(0.05, 0)
  let seed = 9103
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 65; i++) {
    const sx = (next() * 2 - 1) * 14
    const sz = (next() * 2 - 1) * 14.5
    mesh(starGeo, i % 3 === 0 ? warmGlow : 0xd6ecff, lights, sx, 9.22, sz)
  }

  const map = texture(128, 64, (c) => {
    pool(c, 64, 32, 64, 32, '#ffae425c')
    pool(c, 64, 32, 33, 12, '#fff5d8dc')
  })
  batch(
    halos,
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending }),
  )
}

function addChristmasTree(solid, lights, glows, { mesh }, x, z, scale = 1, seedOffset = 0) {
  const tree = new T.Group()
  tree.position.set(x, 0, z)
  const treeLights = new T.Group()
  treeLights.position.set(x, 0, z)
  solid.add(tree)
  lights.add(treeLights)

  // Soft snow mound beneath the tree.
  const mound = mesh(new T.CylinderGeometry(0.62 * scale, 1.05 * scale, 0.14 * scale, 12), snowShade, tree, 0, 0.06 * scale, 0)
  mound.rotation.y = seedOffset

  // Sturdy cedar trunk.
  mesh(new T.CylinderGeometry(0.11 * scale, 0.17 * scale, 0.65 * scale, 8), 0x4c2b19, tree, 0, 0.34 * scale, 0)

  // 5 layered snow-capped spruce tiers with crisp frosted bough rims.
  const tiers = [
    [1.0, 1.06, 1.02, 0x0c452e],
    [0.85, 0.96, 1.56, 0x105337],
    [0.69, 0.86, 2.08, 0x14613f],
    [0.53, 0.76, 2.56, 0x186f48],
    [0.35, 0.68, 2.99, 0x1e7e53],
  ]
  const baubleGeo = new T.SphereGeometry(0.072 * scale, 7, 5)
  const lightDotGeo = new T.SphereGeometry(0.038 * scale, 5, 4)
  const baublePalette = [0xff3858, 0xffd166, 0x7be6ff, 0xfff3db, 0xff5a36]

  tiers.forEach(([radius, height, cy, green], tierIndex) => {
    const r = radius * scale
    const h = height * scale
    const y = cy * scale
    const rot = seedOffset + tierIndex * 0.42
    const cone = mesh(new T.ConeGeometry(r, h, 9), green, tree, 0, y, 0)
    cone.rotation.y = rot
    // Subtle snow frosting resting on the outer sloped boughs near each tier rim.
    const snowRim = mesh(
      new T.ConeGeometry(r * 0.99, h * 0.26, 9),
      snowWhite,
      tree,
      0,
      y - h * 0.34,
      0,
    )
    snowRim.rotation.y = rot + 0.08
    if (tierIndex === tiers.length - 1) {
      const tipSnow = mesh(new T.ConeGeometry(r * 0.56, h * 0.44, 9), snowWhite, tree, 0, y + h * 0.29, 0)
      tipSnow.rotation.y = rot
    }

    // Spiral bauble ornaments & twinkling warm golden tree lights.
    const ornamentCount = Math.max(4, 8 - tierIndex)
    for (let i = 0; i < ornamentCount; i++) {
      const a = (i / ornamentCount) * PI * 2 + tierIndex * 0.7 + seedOffset
      const frac = 0.24 + (i % 2) * 0.22
      const br = r * (1 - frac) + 0.03 * scale
      const by = y - h / 2 + h * frac
      const color =
        baublePalette[Math.abs(tierIndex * 3 + i + Math.round(seedOffset * 7)) % baublePalette.length]
      mesh(baubleGeo, color, treeLights, Math.cos(a) * br, by, Math.sin(a) * br)

      const la = a + PI / ornamentCount
      const lr = r * 0.78 + 0.025 * scale
      mesh(lightDotGeo, warmGlow, treeLights, Math.cos(la) * lr, y - h * 0.2, Math.sin(la) * lr)
    }
  })

  // Radiant golden 3D star topper + crossed glow sprite halo.
  const starY = 3.48 * scale
  const core = mesh(new T.OctahedronGeometry(0.17 * scale, 0), 0xffe478, treeLights, 0, starY, 0)
  core.scale.set(1.15, 1.35, 0.5)
  const rayV = mesh(new T.OctahedronGeometry(0.19 * scale, 0), 0xfff2a8, treeLights, 0, starY, 0)
  rayV.scale.set(0.45, 1.45, 0.45)
  const rayH = mesh(new T.OctahedronGeometry(0.19 * scale, 0), 0xffd15c, treeLights, 0, starY, 0)
  rayH.scale.set(1.45, 0.45, 0.45)

  for (const angle of [0, PI / 2]) {
    const halo = mesh(new T.PlaneGeometry(0.95 * scale, 0.95 * scale), snowWhite, glows, x, starY, z)
    halo.rotation.y = angle
  }
}

function addGiftBox(solid, lights, { box }, x, z, w, h, d, wrapColor, ribbonColor, yaw = 0, baseY = 0) {
  const g = new T.Group()
  g.position.set(x, baseY + h / 2, z)
  g.rotation.y = yaw
  solid.add(g)
  const gl = new T.Group()
  gl.position.set(x, baseY + h / 2, z)
  gl.rotation.y = yaw
  lights.add(gl)

  box(g, wrapColor, 0, 0, 0, w, h, d)
  // Lid overhang for crafted 3D silhouette.
  box(g, wrapColor, 0, h * 0.36, 0, w * 1.06, h * 0.24, d * 1.06)
  // Satin ribbon bands around both axes.
  const rw = Math.min(w, d) * 0.2
  box(gl, ribbonColor, 0, 0.01, 0, rw, h + 0.03, d * 1.08)
  box(gl, ribbonColor, 0, 0.01, 0, w * 1.08, h + 0.03, rw)
  // Ribbon bow loops on top.
  for (const s of ends) {
    const loop = box(gl, ribbonColor, s * rw * 0.65, h / 2 + rw * 0.42, 0, rw * 1.1, rw * 0.65, rw * 0.55)
    loop.rotation.z = -s * 0.42
  }
}

function addCandyCane(solid, lights, { mesh, box }, x, z, height = 2.05, yaw = 0) {
  const cane = new T.Group()
  cane.position.set(x, 0, z)
  cane.rotation.y = yaw
  solid.add(cane)
  const cl = new T.Group()
  cl.position.set(x, 0, z)
  cl.rotation.y = yaw
  lights.add(cl)

  const radius = 0.084
  const shaftHeight = height * 0.72
  const segments = 10
  const segH = shaftHeight / segments
  const cyl = new T.CylinderGeometry(radius, radius, segH + 0.005, 10)
  for (let i = 0; i < segments; i++) {
    const color = i % 2 === 0 ? 0xe62945 : snowWhite
    mesh(cyl, color, cane, 0, segH * (i + 0.5), 0)
  }

  // Smooth curved candy-cane hook built from short cylinder arcs.
  const hookRadius = 0.27
  const hookSegs = 10
  const arcSpan = PI * 1.14
  const stepAngle = arcSpan / hookSegs
  const arcLen = hookRadius * stepAngle * 1.2
  const hookCyl = new T.CylinderGeometry(radius, radius, arcLen, 10)
  for (let i = 0; i < hookSegs; i++) {
    const a = (i + 0.5) * stepAngle
    const px = hookRadius * (1 - Math.cos(a))
    const py = shaftHeight + hookRadius * Math.sin(a)
    const part = mesh(hookCyl, (segments + i) % 2 === 0 ? 0xe62945 : snowWhite, cane, px, py, 0)
    part.rotation.z = -a
  }
  const endA = arcSpan
  mesh(
    new T.SphereGeometry(radius, 8, 6),
    snowWhite,
    cane,
    hookRadius * (1 - Math.cos(endA)),
    shaftHeight + hookRadius * Math.sin(endA),
    0,
  )
  // Festive holly-green & gold bow accent tied below the candy-cane curve.
  box(cane, 0x156845, 0, shaftHeight - 0.14, 0, 0.22, 0.08, 0.22)
  for (const s of ends) {
    box(cl, gold, s * 0.13, shaftHeight - 0.14, 0.09, 0.13, 0.09, 0.05).rotation.z = s * 0.35
  }
}

function addWreath(solid, lights, { mesh, box }, x, y, z, yaw = 0, radius = 0.34) {
  const w = new T.Group()
  w.position.set(x, y, z)
  w.rotation.y = yaw
  solid.add(w)
  const wl = new T.Group()
  wl.position.set(x, y, z)
  wl.rotation.y = yaw
  lights.add(wl)

  const leafGeo = new T.SphereGeometry(0.11, 6, 5)
  const bulbGeo = new T.SphereGeometry(0.032, 5, 4)
  const n = 12
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2
    const px = Math.cos(a) * radius
    const py = Math.sin(a) * radius
    mesh(leafGeo, i % 2 === 0 ? 0x13593a : 0x1c724b, w, px, py, 0)
    if (i % 2 === 0) {
      mesh(bulbGeo, i % 4 === 0 ? warmGlow : ruby, wl, px * 1.02, py * 1.02, 0.09)
    }
  }
  // Crimson velvet ribbon bow at the bottom of the wreath.
  box(wl, ruby, 0, -radius - 0.03, 0.09, 0.12, 0.1, 0.06)
  for (const s of ends) {
    box(wl, ruby, s * 0.12, -radius - 0.01, 0.08, 0.15, 0.1, 0.04).rotation.z = s * 0.32
    box(wl, ruby, s * 0.07, -radius - 0.15, 0.07, 0.07, 0.19, 0.03).rotation.z = -s * 0.22
  }
}

function addSnowman(solid, lights, { mesh, box }, x, z, yaw = 0, scale = 1) {
  const man = new T.Group()
  man.position.set(x, 0, z)
  man.rotation.y = yaw
  solid.add(man)
  const ml = new T.Group()
  ml.position.set(x, 0, z)
  ml.rotation.y = yaw
  lights.add(ml)

  // Three plump snow spheres.
  const b1 = mesh(new T.SphereGeometry(0.41 * scale, 12, 9), snowWhite, man, 0, 0.35 * scale, 0)
  b1.scale.set(1, 0.9, 1)
  const b2 = mesh(new T.SphereGeometry(0.3 * scale, 12, 9), snowWhite, man, 0, 0.87 * scale, 0)
  b2.scale.set(1, 0.92, 1)
  mesh(new T.SphereGeometry(0.21 * scale, 12, 9), snowWhite, man, 0, 1.3 * scale, 0)

  // Festive crimson wool scarf + hanging tail.
  mesh(new T.CylinderGeometry(0.21 * scale, 0.23 * scale, 0.1 * scale, 12), ruby, man, 0, 1.11 * scale, 0)
  const tail = box(man, ruby, 0.11 * scale, 0.95 * scale, 0.23 * scale, 0.095 * scale, 0.28 * scale, 0.04 * scale)
  tail.rotation.z = -0.18
  box(ml, gold, 0.125 * scale, 0.84 * scale, 0.24 * scale, 0.098 * scale, 0.032 * scale, 0.044 * scale).rotation.z = -0.18

  // Bright carrot nose pointing along local +Z.
  const nose = mesh(
    new T.ConeGeometry(0.036 * scale, 0.2 * scale, 7),
    0xff7b1c,
    ml,
    0,
    1.29 * scale,
    0.26 * scale,
  )
  nose.rotation.x = PI / 2

  // Charcoal eyes & belly buttons.
  const coal = new T.SphereGeometry(0.025 * scale, 6, 5)
  for (const s of ends) {
    mesh(coal, 0x121722, man, s * 0.078 * scale, 1.35 * scale, 0.182 * scale)
  }
  for (let i = 0; i < 3; i++) {
    mesh(coal, 0x121722, man, 0, (0.72 + i * 0.12) * scale, (0.29 - Math.abs(i - 1) * 0.02) * scale)
  }

  // Cheerful twig arms raised slightly.
  const armGeo = new T.CylinderGeometry(0.017 * scale, 0.023 * scale, 0.52 * scale, 6)
  for (const s of ends) {
    const arm = mesh(armGeo, 0x5c3820, man, s * 0.42 * scale, 0.98 * scale, 0.02 * scale)
    arm.rotation.z = -s * 1.05
    arm.rotation.y = s * 0.2
  }

  // Jaunty black top hat with crimson ribbon, golden buckle & snow-dusted crown.
  const hat = new T.Group()
  hat.position.set(0, 1.48 * scale, 0)
  hat.rotation.z = -0.1
  man.add(hat)
  const hatLights = new T.Group()
  hatLights.position.set(0, 1.48 * scale, 0)
  hatLights.rotation.z = -0.1
  ml.add(hatLights)
  mesh(new T.CylinderGeometry(0.29 * scale, 0.29 * scale, 0.036 * scale, 12), 0x161d29, hat, 0, 0, 0)
  mesh(new T.CylinderGeometry(0.175 * scale, 0.195 * scale, 0.3 * scale, 12), 0x1c2536, hat, 0, 0.16 * scale, 0)
  mesh(new T.CylinderGeometry(0.188 * scale, 0.194 * scale, 0.062 * scale, 12), ruby, hatLights, 0, 0.055 * scale, 0)
  box(hatLights, gold, 0, 0.058 * scale, 0.195 * scale, 0.072 * scale, 0.068 * scale, 0.018 * scale)
  // Crisp snow-frosted cap on top of the hat so its silhouette pops cleanly!
  mesh(new T.CylinderGeometry(0.185 * scale, 0.182 * scale, 0.042 * scale, 12), snowWhite, hat, 0, 0.32 * scale, 0)
  mesh(new T.CylinderGeometry(0.285 * scale, 0.292 * scale, 0.016 * scale, 12), snowShade, hat, 0, 0.022 * scale, 0)
}

function addLampPost(solid, lights, glows, { mesh, box }, x, z) {
  const iron = 0x17242d
  // Base plinth & slender column scaled so the glowing amber lantern shines in gameplay view.
  mesh(new T.CylinderGeometry(0.15, 0.23, 0.3, 8), iron, solid, x, 0.15, z)
  mesh(new T.CylinderGeometry(0.052, 0.08, 1.88, 8), iron, solid, x, 1.2, z)
  // Decorative cross-bar with festive crimson ribbon accents.
  box(solid, iron, x, 1.88, z, 0.52, 0.045, 0.045)
  box(lights, ruby, x, 1.79, z, 0.14, 0.12, 0.14)
  // Cozy glowing warm amber lantern head.
  mesh(new T.CylinderGeometry(0.23, 0.15, 0.4, 6), warmGlow, lights, x, 2.34, z)
  // Snow-frosted lantern cap & finial.
  mesh(new T.ConeGeometry(0.3, 0.22, 6), iron, solid, x, 2.64, z)
  mesh(new T.ConeGeometry(0.25, 0.13, 6), snowWhite, solid, x, 2.69, z)
  for (const angle of [0, PI / 2]) {
    const halo = mesh(new T.PlaneGeometry(1.5, 1.5), snowWhite, glows, x, 2.34, z)
    halo.rotation.y = angle
  }
}

function addFestiveProps(root, solid, lights, helpers) {
  const { mesh, box, texture, batch, pool } = helpers
  const glows = new T.Group()
  root.add(glows)

  // Gentle frosted snow apron along the perimeter aisles outside the court surrounds.
  for (const s of ends) {
    box(solid, 0xbfd5ea, 0, -0.003, s * 8.52, 12.2, 0.012, 2.52)
    box(solid, 0xbfd5ea, s * 5.18, -0.003, 0, 1.88, 0.012, 14.5)
  }

  // 4 Grand Hero Corner Christmas Trees (visible in 3rd-person, 1st-person & replay).
  for (const sx of ends) {
    for (const sz of ends) {
      const tx = sx * 4.72
      const tz = sz * 8.12
      addChristmasTree(solid, lights, glows, { mesh }, tx, tz, 1.08, (sx + 2) * 0.7 + sz)

      // Stacked festive gift pyramids peeking cheerfully above the surrounds!
      addGiftBox(solid, lights, { box }, tx - sx * 0.72, tz - sz * 0.52, 0.54, 0.52, 0.5, ruby, gold, 0.22 * sx, 0)
      addGiftBox(solid, lights, { box }, tx - sx * 0.72, tz - sz * 0.52, 0.4, 0.38, 0.38, 0x156845, 0xfff0cc, -0.32 * sx, 0.52)
      addGiftBox(solid, lights, { box }, tx - sx * 0.72, tz - sz * 0.52, 0.28, 0.26, 0.28, 0xcf932b, ruby, 0.15 * sx, 0.9)

      addGiftBox(solid, lights, { box }, tx - sx * 0.14, tz - sz * 0.72, 0.46, 0.5, 0.44, 0x1d4375, gold, -0.35 * sz, 0)
      addGiftBox(solid, lights, { box }, tx - sx * 0.14, tz - sz * 0.72, 0.34, 0.34, 0.34, ruby, snowWhite, 0.28 * sz, 0.5)
      addGiftBox(solid, lights, { box }, tx + sx * 0.58, tz - sz * 0.58, 0.48, 0.42, 0.4, 0xcf932b, ruby, 0.48, 0)

      // 2 Secondary Snow-Capped Promenade Pines flanking the far/near back walls
      // (staying well clear of the central x ∈ [-1.7, 1.7] ball sightline!).
      addChristmasTree(solid, lights, glows, { mesh }, sx * 2.75, sz * 8.58, 0.78, sx * 1.1 - sz * 0.5)
      addGiftBox(solid, lights, { box }, sx * 2.02, sz * 8.15, 0.48, 0.5, 0.46, 0x156845, gold, 0.25 * sx, 0)
      addGiftBox(solid, lights, { box }, sx * 2.02, sz * 8.15, 0.34, 0.34, 0.34, ruby, snowWhite, -0.2 * sx, 0.5)

      // 4 Giant Striped Candy Canes framing the promenade corners.
      addCandyCane(solid, lights, { mesh, box }, sx * 3.68, sz * 7.82, 2.15, sx > 0 ? PI * 0.85 : PI * 0.15)

      // 4 Charming 3D Snowmen standing cleanly in the side aisles (1.55m clear of courtside stairs).
      const manYaw = Math.atan2(-sx * 4.95, -sz * 2.8)
      addSnowman(solid, lights, { mesh, box }, sx * 5.02, sz * 4.58, manYaw, 0.96)

      // 4 Glowing Victorian Winter Streetlamps between the snowmen & corner trees.
      addLampPost(solid, lights, glows, { mesh, box }, sx * 5.18, sz * 6.32)

      // 4 Festive Pine Wreaths mounted on the far/near grandstand front wall flanking the court.
      addWreath(solid, lights, { mesh, box }, sx * 1.92, 1.18, sz * 9.66, sz > 0 ? PI : 0, 0.32)
    }
  }

  // Soft warm golden glow sprite shared by all tree star toppers & winter streetlamps.
  const glowMap = texture(128, 128, (c) => {
    pool(c, 64, 64, 62, 62, '#ffb84560')
    pool(c, 64, 64, 28, 28, '#fff4cfcc')
  })
  batch(
    glows,
    new T.MeshBasicMaterial({
      map: glowMap,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
    }),
  )
}

function christmasCourtsideSeating(solid, lights, box) {
  const aisle = 5.29
  const deck = 0.56
  const lane = (index) => ((index % 4) - 1.5) * 1.16
  for (const side of ends) {
    const row = new T.Group()
    row.position.set(side * aisle, deck, 0)
    row.rotation.y = (-side * PI) / 2
    solid.add(row)
    const strips = row.clone()
    lights.add(strips)
    const accent = side < 0 ? gold : ruby
    box(row, pineDark, 0, -deck / 2, 0.06, 4.73, deck, 1.31)
    box(row, 0x1d3b30, 0, -0.025, 0.06, 4.76, 0.05, 1.34)
    for (const s of ends) {
      for (let step = 0; step < 2; step++) {
        const x = s * (2.53 + step * 0.3)
        const height = (deck * (2 - step)) / 3
        box(row, pineDark, x, -deck + height / 2, 0.06, 0.3, height, 1.24)
        box(strips, accent, x + s * 0.12, height - deck, 0.06, 0.04, 0.009, 1.19)
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = side * lane(i)
      box(row, 0x091612, x, 0.012, 0.04, 0.55, 0.024, 0.49)
      box(row, pineMid, x, 0.21, 0, 0.18, 0.4, 0.18)
      box(row, pineDark, x, 0.385, 0.03, 0.61, 0.08, 0.5)
      box(row, 0x6b182a, x, 0.435, 0.035, 0.54, 0.078, 0.45)
      box(row, pineMid, x, 0.688, -0.18, 0.555, 0.6, 0.087).rotation.x = -0.12
      box(row, 0x4f1220, x, 0.726, -0.131, 0.445, 0.44, 0.042).rotation.x = -0.12
      box(strips, accent, x, 0.959, -0.162, 0.407, 0.019, 0.013)
      for (const s of ends) {
        box(row, pineDark, x + s * 0.309, 0.52, 0.11, 0.045, 0.26, 0.047)
        box(row, pineMid, x + s * 0.309, 0.651, 0.05, 0.069, 0.038, 0.363)
      }
    }
  }
}

function makeSnowfall(root, texture) {
  const flakes = createSnowFlakes(320)
  const split = 190
  const sprite = texture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 30)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.45, '#edf7ffe6')
    g.addColorStop(1, '#d4ecff00')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })

  function buildLayer(slice, size, color, opacity) {
    const positions = new Float32Array(slice.length * 3)
    const geometry = new T.BufferGeometry()
    const attr = new T.BufferAttribute(positions, 3)
    geometry.setAttribute('position', attr)
    const material = new T.PointsMaterial({
      map: sprite,
      color,
      size,
      transparent: true,
      opacity,
      depthWrite: false,
      sizeAttenuation: true,
    })
    const points = new T.Points(geometry, material)
    points.frustumCulled = false
    root.add(points)
    return { slice, positions, attr, points }
  }

  const layers = [
    buildLayer(flakes.slice(0, split), 0.15, 0xf6fbff, 0.88),
    buildLayer(flakes.slice(split), 0.095, 0xfff5e0, 0.72),
  ]

  let elapsed = 0
  function setTime(t) {
    elapsed = t
    for (const layer of layers) {
      for (let i = 0; i < layer.slice.length; i++) {
        const p = sampleSnowPosition(layer.slice[i], elapsed)
        layer.positions[i * 3] = p.x
        layer.positions[i * 3 + 1] = p.y
        layer.positions[i * 3 + 2] = p.z
      }
      layer.attr.needsUpdate = true
    }
  }
  setTime(0)
  function tick(dt) {
    if (!dt) return
    setTime(elapsed + dt)
  }
  return { points: layers[0].points, tick, setTime }
}

export function buildChristmasArena(root, helpers) {
  const { box, mesh, texture, batch } = helpers
  const solid = new T.Group()
  const lights = new T.Group()
  root.add(solid, lights)
  box(solid, 0x162638, 0, -0.032, 0, 29, 0.05, 33)
  const ground = mesh(
    new T.PlaneGeometry(courtWidth, courtLength),
    new T.MeshBasicMaterial({ map: texture(1280, 2048, (c, w, h) => christmasFloorMap(c, w, h, helpers)) }),
    root,
  )
  ground.rotation.x = -PI / 2
  const table = makeChristmasTable(root, solid, lights, helpers)
  christmasSurrounds(root, solid, lights, helpers)
  const audience = christmasStands(root, solid, lights, helpers)
  christmasCourtsideSeating(solid, lights, box)
  addFestiveProps(root, solid, lights, helpers)
  christmasCanopy(root, solid, lights, helpers)
  const structure = batch(solid)
  batch(lights, new T.MeshBasicMaterial({ vertexColors: true }))
  const snow = makeSnowfall(root, texture)
  return { snow, ground, table, audience, structure }
}
