import { arc, disc, fade, fract, glint, halo, kanji, noise, paint, particles, speedInk, tau } from './gojo-art.js'

// The closing cut starts on the live character's seal. A diagonal parting in
// the blindfold reveals a single eye, whose pupil becomes the event horizon.
function eye(c, t, w, h) {
  const zoom = fade(t, 1.53, 1.94)
  const aperture = fade(t, 0.99, 1.235)
  const r = Math.min(w * 0.23, h * 0.31) * (0.84 + 0.16 * aperture + zoom ** 2 * 10)
  const span = (w + h) / r
  const a = aperture * 1.37
  c.save()
  c.translate(w / 2, h / 2)
  c.rotate(-0.158 * (1 - zoom))
  c.scale(r, r)
  // Two offset edges are the moving strips of the blindfold.
  c.fillStyle = '#020615'
  c.fillRect(-span, -a - 0.095, span * 2, 2 * a + 0.19)
  c.fillStyle = '#78eaff'
  c.fillRect(-span, -a - 0.018, span * 2, 0.018)
  c.fillRect(-span, a, span * 2, 0.01)
  c.beginPath()
  c.rect(-span, -a, span * 2, 2 * a)
  c.clip()
  const face = c.createLinearGradient(-2.5, -1.1, 2.4, 0.4)
  for (const [pos, color] of [[0,'#364067'],[0.26,'#ccaeb8'],[0.71,'#ffebdf'],[1,'#806f89']])
    face.addColorStop(pos, color)
  c.fillStyle = face
  c.fillRect(-span, -2, 2 * span, 4)
  paint(c, 'M-4 -1.7H4L2.5 -.75Q1.13 -1.1 -.55 -.39L-2.24 .43L-2.65 1.03L-3 1.5H-4Z', '#988fa7')
  const shape = 'M-2.13 .23 Q.51 -1.46 2.63 -.47 Q1.9 .54 .6 .8 Q-.47 1 -2.13 .23'
  paint(c, shape, '#f6faff')
  paint(c, 'M-2.13 .23 Q.51 -1.46 2.63 -.47 Q2.24 -.38 2.09 -.05 Q-.35 -.39 -2.13 .23', '#abb2cd')

  c.save()
  c.clip(new Path2D(shape))
  const iris = c.createLinearGradient(0, -0.65, 0, 0.83)
  for (const [pos, color] of [[0,'#061248'],[0.42,'#006bef'],[0.87,'#4dffff'],[1,'#e7ffff']])
    iris.addColorStop(pos, color)
  disc(c, 0, 0, 0.98, '#010827')
  disc(c, 0, 0, 0.93, iris)
  // Fine radial fibres, a double corona and asymmetrical reflections.
  for (const { a, v, p, k } of particles) {
    const x = Math.cos(a), y = Math.sin(a)
    const d = 0.31 + v * 0.46
    c.beginPath()
    c.moveTo(x * d, y * d)
    c.lineTo(x * (0.93 - p * 0.15), y * (0.93 - p * 0.15))
    c.lineWidth = 0.003 + 0.009 * k
    c.strokeStyle = k < 0.7 ? '#d2ffff7a' : '#05258472'
    c.stroke()
  }
  for (let i = 0; i < 7; ++i) {
    const angle = t * 0.82 + i * 0.89
    arc(c, 0.79, angle, 0.69, 0.018, '#d7ffff')
    arc(c, 0.61, angle, 0.92, 0.065, '#19adff', t * 9, 0.054)
    arc(c, 0.52, angle, 0.82, 0.025, '#ffffff', t * 9, 0.018)
  }
  const pupil = 0.27 + 0.12 * fade(t, 1.32, 1.04) + 0.33 * zoom
  halo(c, 0, 0, 0.71, '#09236e', '#81fdff', '#00c7ff00')
  disc(c, 0, 0, pupil + 0.03, '#d5ffff')
  disc(c, 0, 0, pupil, '#02061f')
  disc(c, 0, 0, pupil * 0.71, '#00010b')
  halo(c, -0.51, -0.31, 0.44, '#fff', '#79ffffaa', '#79ffff00')
  disc(c, -0.49, -0.32, 0.143, '#fff')
  disc(c, -0.68, -0.12, 0.058, '#fff')
  disc(c, 0.53, 0.47, 0.09, '#f7ffff')
  disc(c, 0.5, 0.32, 0.027, '#fff')
  glint(c, -0.49, -0.32, 0.44)
  glint(c, 0.53, 0.47, 0.21)
  for (let i = 0; i < 42; ++i) {
    const { a, p, k } = particles[i]
    const d = 0.37 + p * 0.52
    disc(c, d * Math.cos(a), d * Math.sin(a), 0.004 + k * 0.017, '#edffffc7')
  }
  c.restore()

  paint(c, 'M-2.46 .27 Q.02 -1.48 2.55 -.84 L3.03 -1.19 L2.64 -.7 L3.1 -.83 L2.62 -.46 Q.67 -1.29 -2.09 .32Z', '#0a112a')
  paint(c, 'M-2.08 .11 Q-.1 -1.38 2.03 -.97 Q-.06 -1.5 -2.08 .11', '#755977')
  paint(c, 'M-2.13 .23 Q-.47 1 .6 .8 Q1.9 .54 2.63 -.47 Q1.87 .62 .61 .83 Q-.47 1 -2.13 .23', '#201b32')
  paint(c, 'M-.27 .96 Q.91 1.22 1.73 .65 Q.92 1.29 -.27 .96', '#895d73')
  paint(c, 'M-2.7 -.38Q-.63 -.76 .58 -1.68L-.09 -1.72Q-1.24 -.92 -2.7 -.38', '#232137')
  paint(c, 'M-2.67 -.48Q-.69 -.95 .46 -1.7L-.11 -1.75Q-1.29 -1.05 -2.67 -.48', '#f8ffff')
  for (let i = 0; i < 11; ++i) {
    c.save()
    c.translate(1.22 + 0.117 * i, -0.814 + 0.008 * i)
    c.scale(0.21 + i * 0.03, 0.2 + noise(i) * 0.5)
    paint(c, 'M0 0Q.32 -.08 .71 -.39Q.47 -.08 .18 .038Z', '#0a112a')
    c.restore()
  }
  // Icy, angular fringe passes in front of the far corner of the eye.
  paint(c,'M-9 -2H-2.77Q-2.36 -.1 -1.36 1.54L-2.64 -.14Q-2.43 1.47 -2.11 2H-9ZM9 -2H3Q2.92 -.02 1.54 1.63L2.97 .27L2.15 2H9Z','#8894b3')
  paint(c,'M-9 -2H-2.85Q-2.4 -.1 -1.37 1.55L-2.9 -.37Q-2.6 1.63 -2.3 2H-9ZM9 -2H3.09Q3.01 -.1 1.66 1.5L3.5 -.56L2.23 2H9Z','#edf6ff')
  paint(c,'M-3.28 -2Q-3.57 0 -2.58 1.72L-3.92 -.25L-3.64 2H-5.37L-4.76 -2ZM4.6 -2L3.34 1.6L4.48 -.43L4.35 1.98H6V-2Z','#bac8e2')
  halo(c, 0, 0.5, 1.38, '#08eaff21', '#3dbbfa16', '#2fcfff00')
  c.restore()
}

// Bake the far field once. Broad blue dust lanes hold thousands of fine
// particles while only the nearby stars need a per-frame perspective pass.
let stars
function distantStars() {
  const layer = document.createElement('canvas')
  layer.width = layer.height = 1024
  const c = layer.getContext('2d')
  for (let i = 0; i < 6200; ++i) {
    const x = noise(i) * 1024, p = noise(i + 7200), k = noise(i + 13200)
    const gas = i < 135
    const lane = 512 + 81 * Math.cos(x / 143) + 48 * Math.sin(x / 54 + p)
    const y = i < 2200 ? p * 1024 : lane + (p - 0.5) * (78 + k * 561)
    if (gas) {
      halo(c, x, y, 38 + 131 * k, i % 2 ? '#9389eb23' : '#6dcbff20', '#3987dd00')
    } else {
      const size = 0.32 + k ** 6 * 1.3
      c.fillStyle = i % 4 === 0 ? '#ccedffd6' : '#80b5fc9c'
      c.fillRect(x, y, size, size)
    }
  }
  return layer
}

function singularity(c, t, w, h) {
  const s = Math.min(w, h)
  const blast = 1 - fade(t, 1.9, 2.65)
  const r = s * (0.18 + 0.014 * (t - 2) + 0.33 * blast)
  const warp = 1.8 * fade(t, 1.68, 2.56) + (t - 2) * 0.14
  c.save()
  c.translate(w / 2, h / 2)
  c.fillStyle = '#01020d'
  c.fillRect(-w/2, -h/2, w, h)
  halo(c, 0, 0, s * 0.96, '#236cba', '#0d2b5a', '#09103a', '#04031900')
  c.rotate(-0.24 + 0.08 * (t - 2.7))
  stars ??= distantStars()
  const backdrop = Math.hypot(w, h) * (1 + 0.022 * t)
  c.drawImage(stars, -backdrop / 2, -backdrop / 2, backdrop, backdrop)
  for (const { a, p, v, k } of particles) {
    const d = fract(p + warp * (0.7 + 0.3 * v))
    const dist = r + d ** 2 * (w + h) * 0.5
    const x = Math.cos(a) * dist, y = Math.sin(a) * dist
    const size = (0.001 + k ** 3 * 0.002) * s
    c.beginPath()
    c.moveTo(x, y)
    const smear = (0.01 + 0.66 * blast) * k
    c.lineTo(x * (1 + smear), y * (1 + smear))
    c.strokeStyle = k < 0.67 ? '#66daff90' : '#fdeaff'
    c.lineWidth = size * (0.5 + v)
    c.stroke()
    if (v < 0.055) glint(c, x, y, size * 12, '#e6feffdd')
  }
  // Separate strata of incandescent gas rotate at different speeds. The
  // flattened orbital plane is occluded by the sphere, then lensed over it.
  c.save()
  c.scale(1, 0.18)
  halo(c, 0, 0, w + h, '#e2ffffaa', '#0c91ff7a', '#6832fb45', '#5832fb00')
  for (let i = 0; i < 68; ++i) {
    const { a, p, v, k } = particles[i]
    arc(c, r * (1.1 + 6 * p), a + t * (1 + k), 1 + v, r * k * 0.078, i % 3 ? '#c9ffffb8' : '#ac8cff')
  }
  c.restore()
  halo(c, 0, 0, r * 1.94, '#001f84', '#f4ffff', '#1c82e7ad', '#0b348500')
  for (let i = 0; i < 90; ++i) {
    const { a, p, v, k } = particles[i]
    const d = 1 + p ** 3 * 0.88
    arc(c, r * d, a + t * (1 + k) / d, v + 0.3, r * k * 0.028,
      i % 3 ? '#cfffffbf' : '#7777ff80', t * 4, 0.024 * r * p)
  }
  disc(c, 0, 0, r * 1.06, '#defbff')
  disc(c, 0, 0, r * 1.024, '#70ddff')
  disc(c, 0, 0, r, '#010414')
  disc(c, 0, 0, r * 0.986, '#000008')
  for (let i = 0; i < 40; ++i) {
    const { a, p, v, k } = particles[i]
    arc(c, r * (0.96 - p ** 3 * 0.6), a + t * (k + 0.33), 0.9 * v, r * k * 0.009, '#378dff78')
  }
  c.save()
  c.scale(1, 0.038)
  halo(c, 0, 0, r * 2.5, '#dcffffc2', '#6bcfff', '#106bff00')
  c.restore()
  for (const dir of [-1, 1]) {
    halo(c, dir * r, 0, r * 0.54, '#fff', '#9aefff84', '#0da7ff00')
    glint(c, dir * r, 0, r * 1.34, '#fff', 0.083)
  }
  c.restore()
}

function title(c, t, w, h) {
  const horizontal = w >= h
  const s = Math.min(w, h)
  // Fit the vertical title and reading above the gallery controls, including
  // nearly square viewports where the central disc occupies much of the frame.
  const reading = Math.min(0.38 * h, 0.455 * h - 46)
  const step = Math.min(s * 0.21, Math.max(w, h) * 0.114,
    horizontal ? Infinity : Math.max(0.045 * h, (reading - 0.233 * s - 0.034 * h) / 2))
  const size = 0.78 * step
  c.save()
  c.translate(w * 0.5, h * 0.5)
  for (let i = 0; i < 4; ++i) {
    const p = fade(t, 2.27 + i * 0.081, 2.56 + i * 0.081)
    const pos = (i === 0 || i === 3 ? 1.6 : 0.5) * step + s * (0.233 + 0.12 * (1 - p))
    const d = (i < 2 ? -1 : 1) * pos
    c.save()
    c.globalAlpha *= p
    c.translate(horizontal ? d : 0, horizontal ? 0 : d)
    c.shadowColor = '#00071d'
    c.shadowBlur = size * 0.18
    kanji(c, '無量空処'[i], -2, 0, size, '#4793ed')
    kanji(c, '無量空処'[i], 2, 0, size, '#7761bf')
    kanji(c, '無量空処'[i], 0, 0, size, '#fff')
    c.restore()
  }
  c.globalAlpha *= fade(t, 2.69, 3.14)
  kanji(c, 'むりょうくうしょ', 0, reading,
    Math.max(12, s * 0.027), '#d4faff', 1.72)
  c.restore()
}

export function domain(c, t, w, h) {
  const s = Math.min(w, h)
  if (t < 1.92) {
    c.save()
    c.globalAlpha = fade(t, 0, 0.24)
    const shade = c.createRadialGradient(w / 2, h / 2, s * 0.15, w / 2, h / 2, Math.max(w, h) * 0.62)
    shade.addColorStop(0, '#041e6100')
    shade.addColorStop(1, '#020415fd')
    c.fillStyle = shade
    c.fillRect(0, 0, w, h)
    speedInk(c, w, h, w / 2, h / 2, t * 8, '#86dfff66', 0.38)
    c.fillStyle = '#010511'
    c.fillRect(0, 0, w, s * 0.058)
    c.fillRect(0, h - s * 0.058, w, s * 0.058)
    c.shadowColor = '#000112'
    c.shadowBlur = 9
    const size = Math.min(s * 0.103, w * 0.102)
    for (let i = 0; i < 4; ++i) {
      const p = fade(t, 0.06 + i * 0.124, 0.28 + i * 0.124)
      c.globalAlpha = p * fade(t, 1.14, 0.99)
      const x = Math.max(size * 1.03, w * 0.115), y = 0.5 * h + (i - 1.5) * size * 1.31 - size * 0.6 * (1 - p)
      kanji(c, '領域展開'[i], x - 2, y, size, '#00b8ff')
      kanji(c, '領域展開'[i], x, y, size, '#fff')
    }
    c.restore()
    if (t >= 0.99) eye(c, t, w, h)
  }
  if (t < 1.7) return
  c.save()
  c.globalAlpha = fade(t, 1.7, 1.92)
  singularity(c, t, w, h)
  title(c, t, w, h)
  const flash = fade(t, 1.71, 1.86) * (1 - fade(t, 1.86, 2.22))
  if (flash > 0) {
    c.fillStyle = 'rgba(194,245,255,' + flash * 0.8 + ')'
    c.fillRect(0, 0, w, h)
  }
  c.fillStyle = 'rgba(1,5,17,' + fade(t, 4.07, 4.48) * 0.88 + ')'
  c.fillRect(0, 0, w, h)
  c.restore()
}
