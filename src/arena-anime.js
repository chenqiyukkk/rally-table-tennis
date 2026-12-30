import * as T from 'three'
import { W, L, NET, H } from './physics.js'

const ink = '#131933'

function shape(c, color, path) {
  c.fillStyle = color
  c.fill(new Path2D(path))
}

function rect(c, color, x, y, w, h) {
  c.fillStyle = color
  c.fillRect(x, y, w, h)
}

// A two-dot tile on a diagonal screen. Only use it at the edges of light
// and shadow, keeping the middle of the court clear for play.
function screenTone(c, color, pitch) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = pitch
  const t = tile.getContext('2d')
  t.fillStyle = color
  for (const n of [0.25, 0.75]) {
    t.beginPath()
    t.arc(pitch * n, pitch * n, pitch * 0.18, 0, Math.PI * 2)
    t.fill()
  }
  return c.createPattern(tile, 'repeat')
}

function floor(c, w, h, winter) {
  // Layout in centimetres from the table centre. All strokes turn with the
  // camera in replays, including the silhouettes of the frame and feet.
  c.translate(w / 2, h / 2)
  c.scale(w / 840, h / 1440)
  const ground = winter ? '#bd3851' : '#d97e59'
  const light = winter ? '#db5455' : '#f6a462'
  const shade = winter ? '#882449' : '#af565d'
  const dark = winter ? '#561d40' : '#71374c'
  const gleam = winter ? '#ffaf80' : '#ffe7a3'
  const tone = screenTone(c, '#3d133f63', 7)
  rect(c, ground, -420, -720, 840, 1440)
  for (const s of [-1, 1]) {
    c.save()
    c.scale(s, s)
    shape(c, shade, 'M-420 -720H420V-641L-252 -210L-207 -254L-420 -124Z')
    shape(c, dark, 'M-420 -720H420V-691L320 -655L344 -676L-420 -357Z')
    shape(c, tone, 'M-420 -481L267 -665L-420 -287Z M-420 -172L-35 -370L-420 -93Z')
    shape(c, light, 'M-420 -83L-288 -128L-316 -104L420 -520V-365L-153 -67L-102 -105L-420 77Z')
    shape(c, gleam + '90', 'M-420 -86L-16 -290L-420 -68Z M25 -146L420 -361V-347Z M280 -274L420 -342V-338Z')
    shape(c, dark, 'M-420 -720L-386 -585L-405 -602L-404 -505L-411 -528L-420 349Z')
    rect(c, gleam, -414, -711, 828, 2)
    rect(c, gleam, -414, -711, 2, 1422)
    // Short broken reflections of the clerestory windows.
    for (let i = 0; i < 5; i++) {
      c.save()
      c.translate(-354 + i * 27, 30 - i * 18 + (i % 3) * 4)
      c.transform(1, -0.51, 0, 1, 0, 0)
      shape(c, gleam + '55', 'M0 -41L22 -43V4L15 -2L12 14L10 4L0 8Z M0 14H6V20H0Z')
      c.restore()
    }
    c.restore()
  }
  // A hard shadow with a thin penumbra of dots, no ambient-occlusion pools.
  const x = 100 * W,
    z = 100 * L,
    offset = H * 49
  const cast = `M${-x} ${-z}H${x}l${offset} ${offset}V${z + offset}H${offset - x}L${-x} ${z}Z`
  c.save()
  c.translate(8, 8)
  shape(c, tone, cast)
  c.restore()
  shape(c, '#4015389e', cast)
  for (const s of [-1, 1]) {
    c.save()
    c.translate(0, 96 * s)
    shape(c, '#21162c', 'M-69 -7L65 -9L76 12L26 14L43 16L-64 13Z')
    c.restore()
  }
}

function top(c, w, h, winter) {
  c.scale(w / 640, h / 1120)
  const base = winter ? '#118651' : '#1675be'
  const light = winter ? '#22a262' : '#268fd0'
  const shadow = winter ? '#096349' : '#175194'
  rect(c, base, 0, 0, 640, 1120)
  shape(c, light, 'M0 69L115 0H594L184 218L234 170L0 310Z M0 335L260 185L0 361Z')
  shape(c, shadow, 'M0 1120L303 948L242 999L640 780V1120Z M640 756L443 869L640 736Z')
  shape(c, screenTone(c, ink + '52', 9), 'M0 0H362L0 134Z M640 1120H223L640 960Z')
  // Top, net shadow and centre line keep regulation dimensions.
  rect(c, '#13193368', 0, 560, 640, (0.49 * (NET - H) * 1120) / (2 * L))
  const line = (0.003 / (2 * W)) * 640
  rect(c, '#edf9ff', 320 - line / 2, 0, line, 1120)
  c.strokeStyle = ink
  c.lineWidth = 5
  c.strokeRect(8, 8, 624, 1104)
}

function apron(c, w, h, winter, word) {
  rect(c, ink, 0, 0, w, h)
  shape(c, winter ? '#842545' : '#21467b', 'M0 5H601L443 73L480 36L185 86H0Z M1536 89H954L1332 14H1536Z')
  for (const x of [74, 123, 172, 1370, 1419, 1468]) {
    shape(c, winter ? '#ffd681' : '#ff7652', `M${x} 5h34l-40 82h-34Z`)
  }
  word(c, w / 2, h / 2, 70, '#faefd8')
}

function boards(c, w, h, winter, word) {
  const flare = winter ? '#f7b861' : '#ed644d'
  rect(c, ink, 0, 0, w, h)
  rect(c, winter ? '#173740' : '#213d72', 4, 6, w - 8, h - 14)
  shape(c, ink, 'M0 150L736 44L596 90L1271 0H2048V22L1369 144L1467 95L777 192H0Z')
  shape(c, screenTone(c, '#75d1fc5c', 9), 'M0 0H893L0 117Z M2048 192H1343L2048 65Z')
  shape(c, flare, 'M0 0H259L0 48Z M1928 192L2048 156V192Z')
  if (winter) {
    shape(c, '#89314d', 'M624 192L975 37L922 85L1424 0L864 151L909 113Z')
    for (const x of [681, w - 681]) {
      c.save()
      c.translate(x, h / 2)
      c.scale(0.7, 0.7)
      for (let i = 0; i < 6; i++) {
        c.rotate(Math.PI / 3)
        shape(c, flare, 'M-5 0V-38L-29 -57L-25 -62L-5 -49V-78H5V-49L25 -62L29 -57L5 -38V0Z')
      }
      c.restore()
    }
  } else {
    shape(
      c,
      flare,
      'M613 192L814 62L796 104L979 16L736 165L761 125Z M1069 176L1272 46L1258 85L1435 0L1201 149L1227 109Z',
    )
    shape(c, '#ffb787', 'M663 186L795 89L772 127L887 72Z M1103 162L1246 88L1221 132L1283 96Z')
  }
  for (const x of [369, 1679]) word(c, x, 94, 85, winter ? '#d7bc9c' : '#adc4e5')
}

function supporter(c, pick) {
  const color = pick(['#293962', '#374978', '#613359', '#315678', '#773644', '#286070', '#423f75'])
  const face = pick(['#95647b', '#b07b7c', '#845977', '#b3818c'])
  const hair = pick([
    'M-11 -1L-15 -12L-8 -10L-11 -15L-3 -12L4 -16L4 -12L14 -14L11 0L6 -4L2 -1L-3 -6Z',
    'M-11 14Q-20 -15 -1 -14Q14 -16 14 17L8 14L7 0L1 -5L3 -1L-8 -4L-7 13Z',
    'M-11 4Q-17 -10 -5 -12Q12 -16 12 4L6 -5L1 -2L2 -6L-9 0Z',
  ])
  shape(c, ink, 'M-26 40L-24 20L-8 11L-12 -1Q-9 -17 5 -11Q17 -8 8 12L23 19L26 40Z')
  shape(c, color, 'M-23 31L-21 21L-9 13L-3 19L10 13L20 20L24 40H-24Z')
  shape(c, '#89bcde94', 'M-22 28L-21 20L-8 13L-5 17L-11 16Z M10 13L22 20L13 17L10 16L-3 19Z')
  shape(c, '#171831a8', 'M-24 40L-22 26L-14 33L-16 26L-3 35L18 25L14 34L24 30V40Z')
  shape(c, face, 'M-10 -3L-3 -9L10 -4L7 7L1 12L-6 8Z')
  shape(c, '#3b224680', 'M-7 -7H10L8 7L2 11L5 3L-2 -1L-8 0Z')
  shape(c, ink, hair)
  shape(c, '#688bc0', 'M-12 -5L-9 -12L-4 -11L3 -13L-4 -10L-5 -9L-8 -9Z')
  shape(c, ink, 'M-7 0L-2 1L-3 3L-6 2Z M1 1L6 0L5 2L1 3Z')
  if (pick([true, false])) shape(c, '#432042', 'M-4 5H3L1 9H-2Z')
  const pose = pick([0, 0, 1, 2, 3])
  if (pose === 1) {
    shape(c, ink, 'M-22 31L-29 10L-33 -9L-30 -17L-21 -13L-20 6L-12 24Z')
    shape(c, face, 'M-20 26L-26 10L-30 -8L-29 -13L-24 -12L-23 8L-17 22Z')
    shape(c, color, 'M-18 31L-27 16L-19 12L-9 22Z')
  }
  if (pose === 2) {
    shape(c, ink, 'M-21 27L-7 20L-7 13L2 14L8 10L19 30L13 33L2 24L-19 35Z')
    shape(c, face, 'M-19 28L-5 21V14L1 16L-1 23L-19 32Z M3 15L8 12L16 28L11 28Z')
  }
  if (pose === 3) shape(c, '#bc555b', 'M-12 -3Q-10 -18 5 -14L12 -7L17 -3L2 -6Z')
}

function gallery(c, w, h, winter, word) {
  const glow = winter ? '#fec898' : '#abdeff'
  const tier = winter ? '#493057' : '#213d73'
  rect(c, ink, 0, 0, w, h)
  rect(c, tier, 0, 340, w, 492)
  // Backlit stands and ceiling lattice. Warm and cool glints stay up in the
  // trusses rather than crossing the opponent and the ball at eye height.
  for (let x = 0; x < w; x += 128) {
    c.save()
    c.translate(x, 0)
    shape(c, '#27375a', 'M0 0H8V339H0Z M0 330L128 213V225L0 342Z')
    shape(c, '#43568c', 'M0 344H5V462H0Z M5 459L128 340V349L13 459Z')
    shape(c, ink, 'M0 351V337H128V354H48L89 404H75L28 354Z')
    c.restore()
  }
  rect(c, ink, 0, 435, w, 25)
  rect(c, '#698cc1', 0, 447, w, 2)
  rect(c, '#0d1633', 0, 451, w, 24)
  let seed = 41
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const pick = (colors) => colors[Math.floor(random() * colors.length)]
  for (const upper of [true, false]) {
    const baseline = upper ? 530 : 707
    const step = upper ? 38 : 45
    for (let row = 0; row < 3; row++) {
      const y = baseline + row * step
      rect(c, '#171b3a', 0, y + 9, w, step - 6)
      for (let x = -step; x < w + step; x += step) {
        const i = Math.floor(x / step)
        if (i % 10 === 7) {
          for (let j = 0; j < 3; j++) rect(c, '#48639b', x, y + 15 * j, step, 3)
          continue
        }
        if (random() < 0.04) continue
        c.save()
        c.translate(x + (row % 2) * 9 + random() * 6, y + random() * 11 - 6)
        const size = (upper ? 0.8 : 0.95) + random() * 0.18
        c.scale(pick([size, -size]), size)
        c.rotate((random() - 0.5) * 0.45)
        supporter(c, pick)
        c.restore()
      }
    }
    if (upper) rect(c, '#26306083', 0, 476, w, 160)
  }
  // A single continuous illustrated ribbon over the balcony.
  rect(c, ink, 0, 628, w, 56)
  rect(c, winter ? '#793453' : '#254884', 0, 631, w, 41)
  rect(c, glow, 0, 630, w, 2)
  rect(c, winter ? '#da8553' : '#cf536e', 0, 672, w, 3)
  c.font = 'italic bold 17px Arial'
  for (let x = 0; x < w; x += 512) {
    c.textAlign = 'left'
    word(c, x + 256, 651, 22, glow)
    if (!x) continue
    rect(c, '#11193b', x - 128, 632, 256, 40)
    c.textAlign = 'center'
    c.fillStyle = glow
    c.fillText(winter ? 'M E R R Y   C H R I S T M A S' : 'T A B L E    T E N N I S', x, 659)
  }
  const tone = screenTone(c, glow + '35', 8)
  for (let x = 128; x < w; x += 256) {
    c.save()
    c.translate(x, 467)
    rect(c, '#16172d', -90, -20, 180, 40)
    rect(c, glow + '80', -85, -15, 170, 31)
    for (let i = -2; i <= 2; i++) rect(c, '#fff6d7', i * 34 - 14, -12, 28, 25)
    shape(c, glow + 'd6', 'M-155 0L-48 -4L-37 -8L-34 -42L-31 -5L125 0L-29 5L-34 52L-38 4Z')
    shape(c, glow + '15', 'M-83 14H84L-119 271L-84 198L-266 342Z')
    shape(c, tone, 'M-68 17L-145 204L-75 132L52 17Z')
    c.restore()
  }
  rect(c, '#10163748', 0, 0, w, h)
}

// The front rail stays in place. The four walls sit behind the live seats
// and the winter props. Crop the side illustration on the shorter end walls.
function stands({ texture, mesh, batch, word }, winter) {
  const walls = new T.Group()
  const map = texture(2048, 832, (c, w, h) => gallery(c, w, h, winter, word))
  const mat = new T.MeshBasicMaterial({ map, fog: false })
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2
    const distance = i % 2 ? 6.05 : 9.75
    const span = i % 2 ? 19.5 : 12.1
    const g = new T.PlaneGeometry(span, 8)
    const uv = g.attributes.uv
    for (let j = 0; j < uv.count; j++) uv.setX(j, 0.5 + ((uv.getX(j) - 0.5) * span) / 19.5)
    mesh(g, mat, walls, -Math.sin(angle) * distance, 5.24, -Math.cos(angle) * distance).rotation.y = angle
  }
  return batch(walls, mat)
}

// Outer nibs sit just outside the painted lines. The original white strips,
// visible net, posts and tape still mark the actual boundaries.
function trim({ box, batch }) {
  const frame = new T.Group()
  const pen = new T.MeshBasicMaterial({ color: 0x101329, fog: false })
  for (const s of [-1, 1]) {
    box(frame, pen, s * (W + 0.003), H - 0.006, 0, 0.006, 0.013, 2 * L)
    box(frame, pen, 0, H - 0.006, s * (L + 0.003), 2 * W + 0.012, 0.013, 0.006)
    box(frame, pen, s * (W - 0.01), H - 0.127, 0, 0.012, 0.01, 2 * L)
    box(frame, pen, 0, H - 0.127, s * (L - 0.01), 2 * W, 0.01, 0.012)
  }
  box(frame, pen, 0, NET - 0.014, 0, 2 * (W + NET - H) - 0.043, 0.005, 0.006)
  return batch(frame, pen)
}

function floodlights(c) {
  shape(c, '#6199ff36', 'M2 34L41 19L87 20L126 34L85 46H39Z')
  shape(c, '#ffecbfa8', 'M0 32L47 30L43 28L61 29L66 3L67 27L84 29L80 31L128 32L68 35L65 56L62 36Z')
}

export function paintAnime(entry, theme, helpers) {
  const { texture, word } = helpers
  const winter = theme === 'christmas'
  const original = []
  const swap = (obj, painted) => original.push([obj, obj.material, painted])
  const print = (w, h, paint) =>
    new T.MeshBasicMaterial({ map: texture(w, h, (c, x, y) => paint(c, x, y, winter, word)), fog: false })
  swap(entry.ground, print(1008, 1728, floor))
  swap(entry.table, print(640, 1120, top))
  swap(entry.structure, new T.MeshBasicMaterial({ vertexColors: true }))
  // Both themes merge the six outward aprons and six inward surrounds into
  // two opaque textured panels. Keep the original geometry and all clips.
  entry.root.traverse((obj) => {
    if (!obj.isMesh || !obj.material.map || obj === entry.ground || obj === entry.table) return
    const g = obj.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    const { min, max } = g.boundingBox
    if (obj.material.transparent) {
      if (min.y > 7 && obj.material.blending === T.AdditiveBlending) {
        const lamps = obj.material.clone()
        lamps.map = texture(128, 64, floodlights)
        swap(obj, lamps)
      }
      return
    }
    if (max.y > H) return
    if (min.y > H / 2) swap(obj, print(1536, 96, apron))
    else swap(obj, print(2048, 192, boards))
  })
  const illustration = new T.Group()
  illustration.add(stands(helpers, winter), trim(helpers))
  entry.root.add(illustration)
  return (enabled) => {
    illustration.visible = enabled
    for (const row of entry.audience) for (const part of row) part.visible = !enabled
    for (const [node, before, painted] of original) node.material = enabled ? painted : before
  }
}
