import { arc, fade, fract, glint, halo, kanji, paint, particles, speedInk, tau } from './gojo-art.js'

const palette = {
  blue: { deep: '#0016cb', main: '#006fff', ice: '#46faff', name: '蒼', label: '術式順転', dir: -1 },
  red: { deep: '#a5002a', main: '#ff002b', ice: '#ff8d67', name: '赫', label: '術式反転', dir: 1 },
  fire: { deep: '#9b0620', main: '#ff5408', ice: '#ffdf70', name: '開', label: '竈', dir: 1 },
}

export function sixEyes(c, x, y, r, t, rate = 1) {
  c.save()
  c.translate(x, y)
  c.globalAlpha *= 0.4 + 0.6 * fade(rate, 0.82, 0.25)
  halo(c, 0, 0, r * 5, '#a1edff00', '#5ecaff88', '#50d3ff39', '#00aaff00')
  for (let i = 0; i < 6; ++i) {
    const a = (tau * i) / 6 + t
    arc(c, r * 1.51, a, 0.97, r * 0.15, '#d6ffff')
    arc(c, r * (2.42 + 0.2 * Math.sin(2 * t)), a, 0.86, r * 0.1, '#8eeeffb8')
    glint(c, r * 2.43 * Math.cos(a), r * 2.43 * Math.sin(a), r * 0.66, '#dfffff')
  }
  glint(c, 0, 0, r * 7, '#cbffff95', 0.04)
  c.restore()
}

// The same field is seen from either seat. Particle travel and wavefronts go
// in opposite directions for attraction and repulsion. Leave the centre open
// during live play so that the two-colour timing aid is still visible.
function vortex(c, kind, t, x, y, r) {
  const { deep, main, ice, dir } = palette[kind]
  const sense = dir * t
  c.save()
  c.translate(x, y)
  halo(c, 0, 0, r * 2.2, deep + '00', main + 'ec', deep + '78', main + '00')
  for (let i = 0; i < 3; ++i) {
    const u = fract(sense * 2 + i / 3)
    const radius = r * (0.63 + u * 1.24)
    c.save()
    c.globalAlpha *= Math.sin(u * Math.PI) ** 2
    arc(c, radius, i * 2 + 2 * t, 6.1, r * 0.024, ice)
    arc(c, radius + r * 0.05, i * 2 + 2 * t, 4.1, r * 0.02, '#fff')
    c.restore()
  }
  c.save()
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 6; ++i) {
    const a = (i * tau) / 6 + (i % 2 ? 1 : -1) * sense * 5.2
    const d = r * (0.54 + i * 0.055)
    arc(c, d, a, 2.24, r * 0.11, main + 'b0', sense * 9, r * 0.15)
    arc(c, d, a, 2.1, r * 0.04, ice, sense * 9, r * 0.15)
    arc(c, d * 0.74, a * 1.25, 2, r * 0.09, '#ffffffc5', sense * 7, r * 0.08)
  }
  for (let i = 0; i < 54; ++i) {
    const { a, p, k, v } = particles[i]
    const u = fract(p + sense * (1 + k))
    const d = r * (0.67 + (0.44 + v * 1.87) * u)
    const theta = a + u * (dir > 0 ? 0.048 : 0.67)
    const x = Math.cos(theta),
      y = Math.sin(theta)
    const size = (0.012 + 0.043 * v) * r * Math.sin(Math.PI * u)
    c.beginPath()
    c.moveTo(d * x - y * size, d * y + x * size)
    const length = d - dir * (0.28 + v * 0.71) * r
    const tail = theta - dir * (dir > 0 ? 0.02 : 0.36)
    c.lineTo(length * Math.cos(tail), length * Math.sin(tail))
    c.lineTo(d * x + y * size, d * y - x * size)
    c.fillStyle = i % 3 ? ice + '9f' : main
    c.fill()
    if (i % 5 === 0) glint(c, d * x, d * y, size * 8, '#fff')
  }
  c.restore()
  c.restore()
}

function callout(c, kind, x, y, size) {
  const { name, label, main, ice } = palette[kind]
  c.save()
  c.translate(x, y)
  c.scale(size / 100, size / 100)
  c.rotate(-0.075)
  paint(c, 'M-105 72L-32 -37L-79 -9L60 -97L37 -69L119 -94L26 32L76 1L-80 88L-10 34Z', main + 'ca')
  paint(
    c,
    'M-93 52L-61 14L-90 26L19 -71L-12 -37L98 -86L59 -43L85 -51L-24 66L-11 45L-96 82L-47 31Z',
    '#030312ec',
  )
  c.transform(1, 0, -0.1, 1, 0, 0)
  c.shadowColor = main
  c.shadowBlur = size * 0.08
  const left = -51
  kanji(c, label, left, -2, label.length === 2 ? 31 : 22, '#ebfaff', 1.02, true)
  kanji(c, name, 12, 2, 89, ice)
  kanji(c, name, 16, -2, 89, '#fff')
  c.restore()
}

export function force(c, field, w, h, x, y, r, mine, reduced) {
  const { kind, age, duration } = field
  const s = Math.min(w, h)
  const t = reduced ? 0.23 : age
  c.save()
  c.globalAlpha = reduced ? 0.73 : fade(age, 0, 0.045) * fade(age, duration, duration - 0.13)
  if (kind === 'fire') {
    const rim = c.createRadialGradient(x, y, 0, x, y, Math.hypot(w,h)*.72)
    rim.addColorStop(0, '#ff420000')
    rim.addColorStop(.45, '#ff761429')
    rim.addColorStop(1, '#b10a09be')
    c.fillStyle = rim
    c.fillRect(0, 0, w, h)
  }
  if (!reduced) speedInk(c, w, h, x, y, t * 15, palette[kind].ice + '60', 0.27)
  if (r > 0) vortex(c, kind, t, x, y, Math.min(s * 0.11, Math.max(s * 0.059, r * 4.5)))
  const dx = s * (0.147 + 0.2 * fade(t, 0.13, 0.01))
  const inkX = mine ? w - dx : dx
  const overlap = Math.abs(inkX - x) < 0.235 * s && Math.abs(h * 0.396 - y) < 0.235 * s
  callout(c, kind, inkX, h * (overlap ? 0.66 : 0.396), s * 0.12)
  c.restore()
}
