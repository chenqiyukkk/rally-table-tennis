import { arc, disc, fade, fract, glint, halo, kanji, particles, tau } from './gojo-art.js'
import { purpleCel } from './gojo-cel.js'

// One clock drives the cel, orbit and release. At the pinch all three
// coordinates converge, then the projectile comes out of the picture plane.
const { sin, cos, PI } = Math
function bolt(c, x, y, dx, dy, t, seed, width) {
  const path = new Path2D()
  path.moveTo(x, y)
  for (let j = 1; j <= 21; j++) {
    const p = particles[seed + j]
    const u = j / 21
    const jitter =
      sin(u * PI) * (0.063 * sin(u * 14 + t * 18 + seed) + 0.039 * sin(u * 32 - t * 30) + 0.124 * (p.k - 0.5))
    const v = u + 0.044 * (p.v - 0.5)
    const a = x + v * dx - dy * jitter,
      b = y + v * dy + dx * jitter
    path.lineTo(a, b)
    if (j === 6 || j === 14) {
      path.lineTo(a + dx * 0.048 + dy * 0.041, b + dy * 0.048 - dx * 0.041)
      path.lineTo(a + dx * 0.085 + dy * 0.036, b + dy * 0.085 - dx * 0.036)
      path.lineTo(a + dx * 0.18 + dy * 0.146, b + dy * 0.18 - dx * 0.146)
      path.moveTo(a, b)
    }
  }
  c.lineJoin = 'bevel'
  for (const [k, color] of [
    [13, '#9c19ff28'],
    [5, '#bc31ff8d'],
    [2.1, '#f099ff'],
    [1, '#fffaff'],
  ]) {
    c.lineWidth = k * width
    const glow = c.createLinearGradient(x, y, x + dx, y + dy)
    glow.addColorStop(0, color)
    glow.addColorStop(0.56, color)
    glow.addColorStop(1, '#c44aff00')
    c.strokeStyle = glow
    c.stroke(path)
  }
}

function convergence(c, x, y, s, t) {
  const fusion = fade(t, 0.545, 0.909)
  const hold = fade(t, 0.88, 1.045)
  c.save()
  c.globalAlpha *= fade(t, 0.27, 0.53) * fade(t, 1.165, 1.07)
  const radius = s * (0.35 - 0.35 * fusion)
  c.translate(x, y)
  c.rotate(-0.52)
  if (t < 0.96)
    for (const side of [-1, 1]) {
      // A pair of counterposed lights leave tapered trails in depth.
      const color = side > 0 ? '#ff083d' : '#0085ff'
      const angle = 0.64 + 6.5 * (t - 0.31) + 9.1 * t * t
      let px, py
      c.save()
      c.globalAlpha *= fade(t, 0.96, 0.796)
      for (let i = 20; i >= 0; i--) {
        const a = angle - i * 0.093
        const tail = 1 - i / 21
        const z = side * sin(a),
          k = 1 / (1.22 - 0.35 * z)
        const r = k * (radius + s * 0.0028 * i) * side
        const u = cos(a) * r,
          v = sin(a) * r * 0.52
        if (i !== 20) {
          c.beginPath()
          c.moveTo(px, py)
          c.lineTo(u, v)
          c.lineCap = 'round'
          c.strokeStyle = color + 'b2'
          c.lineWidth = s * tail * k * 0.019
          c.stroke()
          c.strokeStyle = '#fffcffcf'
          c.lineWidth = s * tail * k * 0.004
          c.stroke()
        }
        px = u
        py = v
      }
      const r = s * (0.025 + 0.008 * side * sin(angle))
      halo(c, px, py, r * 4.3, '#fff', color, color + '78', color + '00')
      disc(c, px, py, r * 0.55, '#fff')
      glint(c, px, py, r * 3, '#fff', 0.23)
      c.restore()
    }
  c.globalCompositeOperation = 'lighter'
  const size = s * (0.023 + 0.084 * fusion + 0.092 * hold)
  halo(c, 0, 0, size * 1.56, '#fff', '#d239ffbc', '#7d0eff2f', '#6a03ff00')
  glint(c, 0, 0, size * 1.36, '#fffffb', 0.51)
  c.rotate(0.71)
  glint(c, 0, 0, size * 1.1, '#fff', 0.32)
  c.restore()
}

// Render the nucleus with a dark centre, a thin bright rim and inclined
// plasma streaming around it. Its depth is shared with the moving debris.
function core(c, x, y, r, t) {
  c.save()
  c.translate(x, y)
  halo(c, 0, 0, r * 2.33, '#fcfaff', '#aa22ffeb', '#690af66d', '#2a006000')
  const sphere = c.createRadialGradient(0, 0, r * 0.04, 0, 0, r)
  for (const [p, color] of [
    [0, '#0f0326'],
    [0.49, '#240761'],
    [0.81, '#6905d3'],
    [0.926, '#c746ff'],
    [0.972, '#ffbbff'],
    [1, '#fff'],
  ])
    sphere.addColorStop(p, color)
  disc(c, 0, 0, r, sphere)
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 19; i++) {
    const { k, a, v } = particles[i]
    const u = a + t * (i % 2 ? 1 : -1) * (1.2 + v * 3.1)
    arc(
      c,
      r * (0.74 + 0.37 * k),
      u,
      0.56 + v * 1.5,
      r * (0.01 + 0.09 * v),
      i % 3 ? '#8c26ff94' : '#ff85fdb7',
      t * 9 + i,
      r * (0.06 + v * 0.14),
    )
  }
  c.rotate(-0.38)
  c.scale(1, 0.235)
  for (let i = 0; i < 6; i++) {
    const u = fract(1.9 * t + i / 6)
    arc(
      c,
      r * (1.36 + 0.92 * u),
      0.03 + u * 0.3,
      2.93,
      r * (0.23 - 0.21 * u),
      '#ffaffae5',
      t * 5 + i,
      r * 0.041,
    )
  }
  c.restore()
}

function strike(c, w, h, t, origin, reduced) {
  const s = Math.min(w, h)
  const fly = fade(t, 1.048, 1.55)
  const reach = fade(t, 1.36, 1.72)
  const size = Math.hypot(w, h)
  const r = s * (0.008 + 0.051 * fade(t, 0.909, 1.103) + 0.227 * fly) + size * 0.51 * reach ** 3
  const x = origin.x + (w * 0.48 - origin.x) * fly
  const y = origin.y + (h * 0.46 - origin.y) * fly
  if (!reduced && t < 1.18) convergence(c, origin.x, origin.y, s, t)
  if (t < 0.646 || t >= 1.76) return
  c.save()
  if (!reduced) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    c.globalAlpha *= fade(t, 0.646, 0.987) * fade(t, 1.68, 1.39)
    for (let i = 0; i < 6; i++) {
      const a = (i * tau) / 6 - 0.68 + 0.13 * sin(i * 7 + t * 4)
      const length = size * (0.52 + 0.1 * sin(i + t * 11)) * (i === 4 ? 0.55 : 1)
      const intensity = 0.64 + 0.36 * sin(t * 23 + i * 16)
      bolt(c, x, y, cos(a) * length, sin(a) * length, t, i * 27, s * (0.0009 + 0.0016 * intensity))
    }
    c.restore()
  }
  c.globalAlpha *= fade(t, 0.91, 1.038) * fade(t, 1.76, 1.623)
  core(c, x, y, r, t)
  glint(c, x, y, r * 3.5, '#fff3ffc2', 0.0065)
  c.restore()
}

// Particles expand past the camera on release, then drift in the wake.
function wake(c, w, h, t) {
  const s = Math.min(w, h)
  const launch = fade(t, 1.035, 1.4)
  const burst = fade(t, 1.34, 1.66) * fade(t, 2.19, 1.65)
  c.save()
  c.translate(w * 0.48, h * 0.46)
  c.scale(1, 0.76)
  for (let i = 0; i < 120; i++) {
    const { p, k, a, v } = particles[i]
    const z = fract(p + t * (0.27 + 0.24 * k) + launch * 0.16 + fade(t, 1.3, 1.99) * 0.5)
    const r = (s * (0.18 + k * 0.58)) / (1.05 - z)
    if (r > w + h) continue
    const u = cos(a),
      b = sin(a)
    const length = r * (0.016 + 0.69 * burst) * v
    const width = s * (0.001 + 0.006 * v) * sin(z * PI)
    c.fillStyle = i % 4 ? '#ffebff99' : '#b780ffb3'
    c.beginPath()
    c.moveTo(r * u, r * b)
    c.lineTo((r - length) * u - width * b, (r - length) * b + width * u)
    c.lineTo((r - length) * u + width * b, (r - length) * b - width * u)
    c.fill()
    if (i % 7 === 0) glint(c, r * u, r * b, width * 5, '#fddcffbd')
  }
  c.restore()
}

function result(c, w, h, t, losses, mine, reduced) {
  const intro = fade(t, 1.43, 1.684)
  const show = fade(t, 1.51, 1.695)
  const s = Math.min(w, h)
  const tall = h > w
  c.save()
  c.globalAlpha *= intro
  const y = h * (tall ? 0.42 : 0.405)
  const size = s * (tall ? 0.33 : 0.254) * (1 + 0.36 * (1 - show) - 0.08 * fade(t, 1.62, 2.33))
  const x = w * 0.5 + 0.1 * size
  const voidSky = c.createRadialGradient(w / 2, y, 0, w / 2, y, Math.hypot(w, h) * 0.63)
  voidSky.addColorStop(0, '#7122bd')
  voidSky.addColorStop(0.39, '#240749')
  voidSky.addColorStop(0.78, '#09041e')
  voidSky.addColorStop(1, '#02020d')
  c.fillStyle = voidSky
  c.fillRect(0, 0, w, h)
  if (!reduced) {
    wake(c, w, h, t)
    c.save()
    c.globalAlpha *= 0.43
    for (const side of [-1, 1]) {
      const sx = x + side * size * 0.42
      bolt(c, sx, y, w * side * 0.61, -side * s * 0.16, t, side > 0 ? 157 : 213, 0.00155 * s)
    }
    c.restore()
  }
  c.globalAlpha *= show
  c.shadowBlur = 0.047 * s
  c.shadowColor = '#da3dff'
  kanji(c, '虚式', x - size * 0.73, y, size * 0.31, '#fff6ff', 1.21, true)
  kanji(c, '茈', x + 0.017 * size, y + 0.019 * size, size * 1.12, '#ae44ff')
  kanji(c, '茈', x, y, size * 1.12, '#fff')
  c.shadowBlur = 0
  c.globalAlpha *= fade(t, 1.575, 1.735)
  const base = h * (tall ? 0.64 : 0.71)
  kanji(c, '本分作废 · 重发', w / 2, base, Math.max(16, 0.044 * s), '#fff', 1.24)
  if (losses) {
    const { stamina, morale } = losses[mine ? 0 : 1]
    const cost = '体力 −' + Math.round(10 * stamina) / 10 + '　士气 −' + Math.round(10 * morale) / 10
    kanji(c, cost, w / 2, base + Math.max(26, 0.073 * s), Math.max(13, 0.031 * s), '#efdaff', 1)
  }
  c.restore()
}

export function purple(c, field, w, h, mine, reduced) {
  const t = reduced ? 1.88 : (field.age / field.duration) * 2.35
  // Fade the composited frame once. Fading each layer independently would
  // reveal the back of the hand, or leave the old camera visible in a gap.
  if (t < 1.684) {
    c.fillStyle = '#14082a'
    c.fillRect(0, 0, w, h)
    const origin = purpleCel(c, w, h, t)
    const s = Math.min(w, h)
    const rim = c.createRadialGradient(w * 0.5, h * 0.45, s * 0.21, w / 2, h * 0.45, Math.hypot(w, h) * 0.55)
    rim.addColorStop(0, '#15062c00')
    rim.addColorStop(1, '#100422c5')
    c.fillStyle = rim
    c.fillRect(0, 0, w, h)
    wake(c, w, h, t)
    strike(c, w, h, t, origin, reduced)
  }
  if (t > 1.43) result(c, w, h, t, field.losses, mine, reduced)
  if (reduced) return true
  const flare =
    fade(t, 1.04, 1.084) * fade(t, 1.19, 1.084) * 0.32 + fade(t, 1.45, 1.58) * fade(t, 1.716, 1.58) * 0.76
  if (flare > 0) {
    c.fillStyle = 'rgba(255,230,255,' + flare + ')'
    c.fillRect(0, 0, w, h)
  }
  const opacity = fade(t, 0, 0.121)
  if (opacity < 1) {
    c.save()
    c.globalCompositeOperation = 'destination-in'
    c.fillStyle = 'rgba(0,0,0,' + opacity + ')'
    c.fillRect(0, 0, w + 1, h + 1)
    c.restore()
  }
  return opacity === 1
}
