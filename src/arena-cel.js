import * as T from 'three'
import { W, L, NET, H } from './physics.js'

function fill(c, color, path) {
  c.fillStyle = color
  c.fill(new Path2D(path))
}

function tableMap(c, w, h, winter) {
  // Low-contrast reflections, with the competition markings left unbroken.
  const gradient = c.createLinearGradient(0, 0, w, h)
  gradient.addColorStop(0, winter ? '#086038' : '#14518f')
  gradient.addColorStop(0.6, winter ? '#108653' : '#1477b4')
  gradient.addColorStop(1, winter ? '#0c663f' : '#215599')
  c.fillStyle = gradient
  c.fillRect(0, 0, w, h)
  c.save()
  c.scale(w, h)
  fill(c, winter ? '#97ffbe1d' : '#72fffc1d', 'M0 .24L.26 0H.66L0 .59Z M0 .66L.73 0H.76L0 .69Z')
  fill(c, winter ? '#083c3a39' : '#11306930', 'M.37 1L1 .46V.57L.48 1Z M.5 1L1 .58V.96L.94 1Z')
  const shadow = (0.42 * (NET - H)) / (2 * L)
  c.fillStyle = '#0a204f48'
  c.fillRect(0, 0.5, 1, shadow)
  const line = 0.003 / (2 * W)
  c.fillStyle = '#d6f6ff'
  c.fillRect(0.5 - line / 2, 0, line, 1)
  c.restore()
}

function floorMap(c, w, h, winter, word) {
  // The maple and winter cranberry courts share the same sun direction.
  // Keep all markings and shadows in world metres so they rotate with a replay.
  c.translate(w / 2, h / 2)
  c.scale(w / 8.4, h / 14.4)
  const paint = c.createLinearGradient(-3, -5, 4, 4)
  paint.addColorStop(0, winter ? '#751d40' : '#92536b')
  paint.addColorStop(0.46, winter ? '#ad314a' : '#cc7956')
  paint.addColorStop(1, winter ? '#601c3f' : '#784369')
  c.fillStyle = paint
  c.fillRect(-4.2, -7.2, 8.4, 14.4)
  for (let i = -18; i < 18; i++) {
    c.fillStyle = '#24184623'
    c.fillRect(i * 0.24, -7.2, 0.008, 14.4)
    for (let j = -4; j <= 4; j++) {
      const y = j * 2 + ((i * 73) % 7) / 3
      c.fillStyle = (i * 9 + j * 17) % 5 === 0 ? '#ffe5bc10' : '#2e226006'
      c.fillRect(i * 0.24 + 0.008, y, 0.232, 2)
      c.fillStyle = '#1e234c25'
      c.fillRect(i * 0.24, y, 0.24, 0.009)
    }
  }
  for (const side of [-1, 1]) {
    c.save()
    c.scale(side, side)
    fill(c, '#17135045', 'M-4.2 -7.2H4.2V-5.5L-4.2 -1.5Z')
    fill(
      c,
      winter ? '#ffaf7634' : '#ffd48852',
      'M-4.2 1L4.2 -3V-2L-4.2 2Z M-4.2 2.1L4.2 -1.9V-1.78L-4.2 2.22Z',
    )
    fill(c, winter ? '#321d4aab' : '#281946a6', 'M-4.2 5.2L3.2 7.2H-4.2Z M-4.2 1L-3.56 6.25L-4.2 6Z')
    c.fillStyle = '#ffd6a3aa'
    c.fillRect(-4.1, -7.12, 8.2, 0.017)
    c.fillRect(4.08, -7.12, 0.017, 14.24)
    c.translate(-2.07, 0)
    c.rotate(-Math.PI / 2)
    c.scale(0.01, 0.01)
    word(c, 0, 0, 35, winter ? '#ffe6babc' : '#fff0c9cc')
    c.restore()
  }
  const cast = 0.58 * H
  fill(c, '#12134275', `M${-W} ${-L}H${W}l${cast} ${cast}V${L + cast}H${cast - W}L${-W} ${L}Z`)
  c.fillStyle = '#190e32a1'
  for (const s of [-1, 1]) {
    c.fillRect(-0.68, s * 0.96 - 0.09, 1.35, 0.18)
    c.fillRect(-0.61, s * 0.96 + 0.09, 1.29, 0.034)
  }
}

// A small atlas of spectators, shaded back from the court. Empty seats and
// the aisle gaps stay exactly where they were in the original stands.
function faces(c) {
  const ink = '#10132d'
  const hair = [
    'M31 48L23 23L36 26L32 11L53 18L62 6L70 12L92 6L86 19L106 18L96 46L81 30L72 46L60 34L48 42L46 32Z',
    'M29 65Q11 17 50 11Q92 -5 100 32L109 93L88 89L87 36L81 47L57 30L66 43L42 33L35 84L20 91Z',
    'M31 46Q16 25 35 14Q69 -4 94 21L102 51L88 42L82 32L75 38L46 31L40 46Z',
    'M29 55L22 35Q27 -1 73 10Q101 12 98 52L85 37L80 51L69 29L44 44L51 30Z',
  ]
  for (let i = 0; i < 16; i++) {
    const jersey = ['#5568a2', '#814561', '#2e7d94', '#434587', '#347494', '#936941', '#465c92', '#456d88'][
      i % 8
    ]
    const skin = ['#d19179', '#bc837d', '#a96b61'][i % 3]
    c.save()
    c.translate((i % 8) * 128 + 64, Math.floor(i / 8) * 192)
    if (i % 3 === 2) c.scale(-1, 1)
    c.translate(-64, 0)
    fill(c, ink, 'M5 190L11 114Q11 93 53 83V59H77V83Q115 86 117 114L124 190Z')
    fill(c, jersey, 'M9 187L16 107L44 88L63 111L84 88L111 104L119 187Z')
    fill(c, '#12193b98', 'M10 115L33 139L27 115L51 143L100 125L98 159L119 128V190H9Z')
    fill(c, '#ffce9e9e', 'M14 135L15 104L46 87L24 109Z M72 109L85 87L100 96L85 94Z')
    fill(c, ink, 'M31 31Q61 -6 96 27L93 67L67 88L54 86L32 65Z')
    fill(c, skin, 'M35 43L80 24L91 40L90 62L66 82L53 79L37 60Z')
    fill(c, '#51234e72', 'M40 35L86 30L90 62L69 80L76 59L62 47L46 45Z')
    fill(c, ink, hair[i % 4])
    fill(c, '#807393', 'M29 30Q39 8 68 13L50 17L57 18Z')
    fill(c, ink, 'M41 48L54 50L53 54L44 54Z M66 49L78 47L76 52L68 54Z')
    if (i % 3 !== 1) fill(c, ink, 'M51 63H69Q64 78 54 69Z')
    if (i % 5 === 0) fill(c, '#c95851', 'M22 37Q42 8 89 23L99 42L56 33Z')
    if ((i & 2) === 2) {
      for (let side = 0; side <= 1; side++) {
        c.save()
        if (side) {
          c.translate(128, 0)
          c.scale(-1, 1)
        }
        fill(c, ink, 'M7 140L18 119L47 111L50 91L65 96L64 124L16 160Z')
        fill(c, skin, 'M14 146L18 129L48 114L53 97L61 101L60 122L18 154Z')
        c.restore()
      }
    }
    c.restore()
  }
}

function drawGallery(rows, root, texture) {
  const position = [],
    uv = [],
    index = []
  const origin = root.matrixWorld.clone().invert()
  const seat = new T.Matrix4(),
    p = new T.Vector3(),
    centre = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ]
  let seed = 18
  for (const [bodies] of rows) {
    for (let j = 0; j < bodies.count; j++) {
      bodies.getMatrixAt(j, seat)
      seat.premultiply(bodies.matrixWorld).premultiply(origin)
      // Face the table so the side rows don't appear edge-on during a serve.
      const width = p.setFromMatrixColumn(seat, 0).length()
      seat.lookAt(centre, p.setFromMatrixPosition(seat).setY(0), up)
      seed = (seed * 16807) % 2147483647
      const frame = seed % 16,
        n = position.length / 3
      for (const [u, v] of corners) {
        p.set((u - 0.5) * 0.5 * width, v * 0.8 - 0.64, 0.15).applyMatrix4(seat)
        position.push(p.x, p.y, p.z)
        uv.push(((frame % 8) + u) / 8, (1 - Math.floor(frame / 8) + v) / 2)
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  const mat = new T.MeshBasicMaterial({ color: 0xb3bfe1, map: texture(1024, 384, faces), alphaTest: 0.4 })
  const gallery = new T.Mesh(geo, mat)
  root.add(gallery)
  return gallery
}

function inkSteel() {
  const mat = new T.MeshBasicMaterial({ vertexColors: true })
  // Use the existing batch's world normals. Lighting here is local to the
  // scenery and never changes the shading of the racket, players or ball.
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `
      #include <color_vertex>
      float key = dot(normal, vec3(-.55,.70,.45));
      vec3 shade = key < -.15 ? vec3(.24,.30,.55) : key < .6 ? vec3(.62,.69,.89) : vec3(1.21,1.16,1.07);
      vColor.rgb = vColor.rgb * shade + vec3(.003,.006,.025);
    `,
    )
  }
  return mat
}

// Called once per theme, only if the alternate style is requested.
export function paintArena(entry, theme, { texture, word }) {
  const { ground, table, structure, audience, root } = entry
  const gallery = drawGallery(audience, root, texture)
  const winter = theme === 'christmas'
  const surface = (w, h, draw) =>
    new T.MeshBasicMaterial({ map: texture(w, h, (c, x, y) => draw(c, x, y, winter, word)) })
  const colors = [
    [ground, ground.material, surface(840, 1440, floorMap)],
    [table, table.material, surface(640, 1024, tableMap)],
    [structure, structure.material, inkSteel()],
  ]
  return (enabled) => {
    gallery.visible = enabled
    for (const row of audience) for (const part of row) part.visible = !enabled
    for (const [node, original, painted] of colors) node.material = enabled ? painted : original
  }
}
