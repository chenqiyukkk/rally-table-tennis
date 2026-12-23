import { arc, disc, fade, fract, glint, halo, kanji, paint, particles, speedInk, tau } from './gojo-art.js'

const palette = {
  blue: { deep: '#0016cb', main: '#006fff', ice: '#46faff', name: '蒼', label: '術式順転', dir: -1 },
  red: { deep: '#a5002a', main: '#ff002b', ice: '#ff8d67', name: '赫', label: '術式反転', dir: 1 },
  purple: { deep: '#4909df', main: '#ad32ff', ice: '#fa96ff', name: '茈', label: '虚式', dir: 1 },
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
function vortex(c, kind, t, x, y, r, live = false) {
  const { deep, main, ice, dir } = palette[kind]
  const sense = dir * t
  c.save()
  c.translate(x, y)
  halo(c, 0, 0, r * 2.2, live ? deep + '00' : '#fff', main + 'ec', deep + '78', main + '00')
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
  if (!live) halo(c, 0, 0, r * 0.59, '#fff', '#fff', ice, main + '00')
  if (!live) glint(c, 0, 0, r * 2.4, '#ffffffc0', 0.032)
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
  if (!reduced) speedInk(c, w, h, x, y, t * 15, palette[kind].ice + '60', 0.27)
  vortex(c, kind, t, x, y, Math.min(s * 0.11, Math.max(s * 0.059, r * 4.5)), true)
  const dx = s * (0.147 + 0.2 * fade(t, 0.13, 0.01))
  const inkX = mine ? w - dx : dx
  const overlap = Math.abs(inkX - x) < 0.235 * s && Math.abs(h * 0.396 - y) < 0.235 * s
  callout(c, kind, inkX, h * (overlap ? 0.66 : 0.396), s * 0.12)
  c.restore()
}

// An illustrated impact frame sits between the 3D windup and the release.
// Loading is optional. The 3D action and timing can run on their own.
const keyArt = typeof Image === 'function' ? new Image() : null
if (keyArt) {
  keyArt.decoding = 'async'
  keyArt.src = 'assets/gojo-purple.webp'
}

// Two offset ribbons trace the same crack. Rebuild the fine branches at
// 16 fps while the root and endpoint follow the fingers every frame.
function lightning(c, x, y, ex, ey, t, seed, thick, color = '#bf4bff') {
  const dx = ex - x,
    dy = ey - y
  const tick = Math.floor(t * 16)
  const path = new Path2D()
  path.moveTo(x, y)
  for (let j = 1; j < 19; j++) {
    const u = j / 19
    const r = particles[(tick * 7 + j + seed) % particles.length]
    const a =
      (r.k - 0.5) * Math.sin(u * Math.PI) * 0.15 + 0.046 * Math.sin(u * 11 + seed) * Math.sin(u * Math.PI)
    const b = u + (r.v - 0.5) * 0.057
    const q = x + dx * b - dy * a,
      p = y + dy * b + dx * a
    path.lineTo(q, p)
    if (j === 7 || j === 13) {
      path.lineTo(q + dx * 0.064 + dy * 0.033, p + dy * 0.064 - dx * 0.033)
      path.lineTo(q + dx * 0.069 + dy * 0.071, p + dy * 0.069 - dx * 0.071)
      path.lineTo(q + dx * 0.132 + dy * 0.088, p + dy * 0.132 - dx * 0.088)
      path.moveTo(q, p)
    }
  }
  path.lineTo(ex, ey)
  path.lineTo(ex, ey)
  c.save()
  c.lineJoin = 'bevel'
  for (const [k, clr] of [
    [11, color + '24'],
    [5, color + '65'],
    [2.4, color],
    [1, '#fff9ff'],
  ]) {
    c.lineWidth = thick * k
    c.strokeStyle = clr
    c.stroke(path)
  }
  c.restore()
}

function panel(c, w, h, t) {
  if (!keyArt?.naturalWidth || t < 0.37 || t > 0.973) return
  const s = Math.min(w, h)
  const f = fade(t, 0.37, 0.448) * fade(t, 0.973, 0.918)
  const iw = keyArt.naturalWidth,
    ih = keyArt.naturalHeight
  c.save()
  // A diagonal wipe exposes the frame at native aspect ratio.
  c.beginPath()
  const edge = f * (w + 0.27 * h)
  c.moveTo(0, 0)
  c.lineTo(edge, 0)
  c.lineTo(edge - 0.27 * h, h)
  c.lineTo(0, h)
  c.closePath()
  c.clip()
  let x, y
  if (w / h < 1.05) {
    const top = Math.max(w * 1.13, h * 0.68),
      artW = (iw * top) / ih
    c.drawImage(keyArt, w * 0.48 - artW * 0.455, Math.min(0, 0.26 * h - top * 0.34), artW, top)
    c.save()
    c.beginPath()
    c.moveTo(0, 0.64 * h)
    c.lineTo(w, 0.49 * h)
    c.lineTo(w, h)
    c.lineTo(0, h)
    c.closePath()
    c.clip()
    const low = Math.max(w * 1.085, h * 0.56),
      len = (iw * low) / ih
    x = Math.max(w * 0.69, w - 0.137 * len)
    y = h * 0.745
    c.drawImage(keyArt, x - 0.86 * len, y - 0.537 * low, len, low)
    c.restore()
    lightning(c, 0, 0.64 * h, w, 0.49 * h, t, 18, 1.6)
  } else {
    const k = Math.max(w / iw, h / ih),
      a = iw * k,
      b = ih * k
    const ox = (w - a) * 0.69,
      oy = (h - b) * 0.37
    c.drawImage(keyArt, ox, oy, a, b)
    x = ox + a * 0.86
    y = oy + b * 0.537
  }
  const charge = fade(t, 0.4, 0.96)
  const rad = s * (0.09 + 0.15 * charge)
  c.globalCompositeOperation = 'lighter'
  halo(c, x, y, rad, '#fff', '#c228ff87', '#980eff00')
  glint(c, x, y, rad * 1.71, '#fff', 0.49)
  lightning(c, x, y, w, h * 0.3, t, 84, 0.002 * s)
  lightning(c, x, y, 0.6 * w, h, t, 49, 0.0025 * s)
  for (let i = 0; i < 64; i++) {
    const { p, k, v } = particles[i]
    const u = fract(p - t * (0.35 + k))
    const r = (0.002 + 0.005 * v) * s
    disc(c, w * u, h * k, r, '#ffeaff90')
  }
  c.restore()
}

function charge(c, x, y, s, t) {
  const ease = fade(t, 0.09, 0.39),
    close = fade(t, 0.24, 0.49)
  const a = t * 6.1
  c.save()
  c.globalAlpha *= ease
  c.globalCompositeOperation = 'lighter'
  for (const dir of [-1, 1]) {
    const color = dir === 1 ? '#ff1043' : '#008bff'
    const dx = dir * s * (0.042 + 0.16 * (1 - close))
    const ex = x + Math.cos(a) * dx,
      ey = y + Math.sin(a) * dx * 0.69
    const r = s * (0.018 + 0.007 * ease)
    halo(c, ex, ey, r * 4, '#fff', color + 'a6', color + '00')
    disc(c, ex, ey, r * 0.46, '#fff')
    glint(c, ex, ey, r * 4, '#fff', 0.22)
    lightning(c, ex, ey, x, y, t, dir > 0 ? 62 : 4, 0.0016 * s, color)
    c.save()
    c.translate(x, y)
    c.scale(1, 0.69)
    for (let j = 0; j < 3; j++)
      arc(
        c,
        Math.abs(dx) + s * (0.009 * j),
        a + (dir < 0 ? Math.PI : 0) - 1.71,
        1.72,
        0.0042 * s,
        color,
        t * 16,
        0.013 * s,
      )
    c.restore()
  }
  c.restore()
}

export function purple(c, field, w, h, mine, reduced, anchor) {
  const s = Math.min(w, h)
  const { losses, age, duration } = field
  const t = reduced ? 1.65 : (age / duration) * 2.35
  const launch = fade(t, 1.025, 1.26)
  const after = fade(t, 1.23, 1.77),
    fadeOut = fade(t, 2.335, 1.955)
  const wide = w > h
  const px = anchor ? (1 + anchor.x) * w * 0.5 : w * 0.684
  const py = anchor ? (1 - anchor.y) * h * 0.5 : h * 0.58
  const x = px + (w * (wide ? 0.405 : 0.5) - px) * launch,
    y = py + (h * 0.475 - py) * launch
  c.save()
  c.globalAlpha = fadeOut
  const vignette = c.createRadialGradient(
    w * 0.47,
    h * 0.39,
    s * 0.16,
    w * 0.47,
    h * 0.39,
    Math.hypot(w, h) * 0.57,
  )
  vignette.addColorStop(0, '#1a042000')
  vignette.addColorStop(0.58, '#230439a6')
  vignette.addColorStop(1, '#070018fd')
  c.fillStyle = vignette
  c.fillRect(0, 0, w, h)
  if (t < 1.08) {
    c.save()
    c.globalAlpha *= fade(t, 0, 0.1)
    speedInk(c, w, h, w * 0.51, h * 0.38, t * 8, '#d3aaff62', 0.23)
    if (t < 0.19) {
      const reveal = fade(t, 0.064, 0.187)
      const yy = h * (1.18 - 1.38 * reveal)
      const flash = c.createLinearGradient(0, yy - 0.27 * h, 0, yy + 0.27 * h)
      flash.addColorStop(0, '#c256ff00')
      flash.addColorStop(0.5, '#f5dbffeb')
      flash.addColorStop(1, '#6e0cff00')
      c.fillStyle = flash
      c.fillRect(0, 0, w, h)
      lightning(c, 0, yy + h * 0.16, w, yy - h * 0.12, t, 24, s * 0.003)
    }
    if (t < 0.565) charge(c, x, y, s, t)
    if (t > 0.26) {
      lightning(c, x, y, w, h * 0.12, t, 11, 0.0027 * s)
      lightning(c, x, y, w * 0.17, h, t, 33, 0.002 * s)
    }
    c.restore()
    panel(c, w, h, t)
  }
  if (t > 0.902) {
    const flash = fade(t, 1.053, 1.102) * fade(t, 1.17, 1.102)
    c.save()
    c.globalAlpha *= fade(t, 0.905, 0.991)
    c.fillStyle = 'rgba(10,2,29,' + 0.87 * launch + ')'
    c.fillRect(0, 0, w, h)
    const r = s * (0.025 + 0.04 * fade(t, 0.96, 1.059) + 0.245 * launch + 0.155 * flash - 0.105 * after)
    halo(c, x, y, r * 3.6, '#efbeff', '#9117ff9c', '#5926dc2d', '#4a06bb00')
    if (!reduced) {
      for (let i = 0; i < 8; i++) {
        const a = i * 0.7854 + 0.33 * Math.sin(i + 2 * t)
        const dx = Math.cos(a),
          dy = Math.sin(a)
        const dist = (i % 2 ? 0.49 : 0.8) * Math.hypot(w, h)
        if (i > 1 && t < 1.072) continue
        lightning(c, x, y, x + dx * dist, y + dy * dist, t, i * 24 + 19, s * (i % 2 ? 0.0013 : 0.0032))
      }
      speedInk(c, w, h, x, y, t * 12, '#fcd1ffb3', 0.27 + launch * 0.33 + flash * 0.21)
    }
    c.save()
    c.translate(x, y)
    c.rotate(-0.37)
    c.scale(1, 0.26)
    for (let i = 0; i < 3; i++) {
      const u = fract(t * 1.72 + i / 3)
      arc(c, r * (1.24 + u * 1.7), u * 4, 5.9, r * 0.068, '#f9d5ffb0', t * 4, r * 0.065)
    }
    c.restore()
    vortex(c, 'purple', t, x, y, r)
    glint(c, x, y, (w + h) * (0.09 + launch * 0.38), '#ffbbffe4', 0.008)
    if (flash > 0) {
      c.fillStyle = 'rgba(255,237,255,' + flash * 0.72 + ')'
      c.fillRect(0, 0, w, h)
    }
    c.restore()
  }
  // The rule change appears after the strike has cleared the hand.
  c.globalAlpha *= fade(t, 1.165, 1.31)
  const tx = wide ? w * 0.78 : w * 0.76,
    ty = wide ? h * 0.405 : h * 0.196
  const size = s * (wide ? 0.2 : 0.235) * (1 + 0.21 * fade(t, 1.4, 1.16))
  c.shadowBlur = 9
  c.shadowColor = '#310143'
  kanji(c, '虚式', tx - size * 0.66, ty, size * 0.31, '#ecd2ff', 1.15, true)
  kanji(c, '茈', tx + size * 0.09, ty, size * 1.14, '#ba47ff')
  kanji(c, '茈', tx + size * 0.12, ty - size * 0.026, size * 1.14, '#fff')
  c.shadowBlur = 0
  const shade = c.createLinearGradient(0, h * 0.68, 0, h)
  shade.addColorStop(0, '#0b052300')
  shade.addColorStop(0.52, '#0b0523ec')
  shade.addColorStop(1, '#0b0523b4')
  c.fillStyle = shade
  c.fillRect(0, 0.68 * h, w, h)
  kanji(c, '本分作废 · 重发', w / 2, h * 0.813, Math.max(16, s * 0.043), '#fff', 1.25)
  if (losses) {
    const { stamina, morale } = losses[mine ? 0 : 1]
    kanji(
      c,
      '体力 −' + Math.round(stamina * 10) / 10 + '　士气 −' + Math.round(morale * 10) / 10,
      w / 2,
      h * 0.889,
      Math.max(12, s * 0.029),
      '#f9ddff',
      0.98,
    )
  }
  c.restore()
}
