// Shared ink, light and deterministic particles for the court and the two cut-ins.
// Never sample Math.random here: in solo play it also drives the opposing player.
export const tau = Math.PI * 2
export const jp = '"Yu Mincho","Hiragino Mincho ProN","Noto Serif JP","MS Mincho","STKaiti","SimSun",serif'
export const fade = (t, a, b) => {
  const p = Math.min(1, Math.max(0, (t - a) / (b - a)))
  return p * p * (3 - 2 * p)
}
export const fract = x => x - Math.floor(x)
export const noise = i => fract(Math.sin(i * 88.17 + 4.1) * 7593.36)
export const particles = Array.from({ length: 320 }, (_, i) => ({
  a: tau * noise(i), v: noise(i + 400), p: noise(i + 800), k: noise(i + 1200),
}))

export function paint(c, path, color) {
  c.fillStyle = color
  c.fill(new Path2D(path))
}

export function disc(c, x, y, r, fill) {
  c.beginPath()
  c.arc(x, y, r, 0, tau)
  c.fillStyle = fill
  c.fill()
}

export function halo(c, x, y, r, ...stops) {
  const g = c.createRadialGradient(x, y, 0, x, y, r)
  for (let i = 0; i < stops.length; ++i) g.addColorStop(i / (stops.length - 1), stops[i])
  disc(c, x, y, r, g)
}

export function glint(c, x, y, r, color = '#fff', squash = 1) {
  c.save()
  c.translate(x, y)
  c.scale(r, r * squash)
  paint(c, 'M-1 0 Q0 -.015 0 -1 Q.01 -.01 1 0 Q.01 .01 0 1 Q-.01 .01 -1 0', color)
  c.restore()
}

// Broken, tapered energy rings. Displacing both edges by the same band-limited
// noise keeps the streaks moving on the ball, without frame-to-frame flicker.
export function arc(c, r, angle, sweep, width, color, t = 0, wobble = 0) {
  const n = Math.max(12, Math.ceil(26 * Math.abs(sweep)))
  c.beginPath()
  for (let i = 0; i <= 2 * n; ++i) {
    const u = i <= n ? i / n : 2 - i / n
    const a = angle + u * sweep
    const d = r + (i <= n ? 0 : width * Math.sin(u * Math.PI))
      + wobble * (Math.sin(11 * a + t) * 0.44 + Math.cos(17 * a - t) * 0.42 + Math.sin(31 * a - t) * 0.28)
    c.lineTo(d * Math.cos(a), d * Math.sin(a))
  }
  c.fillStyle = color
  c.fill()
}

// A burst of radial speed lines. The far end stays outside the frame, leaving
// the action clear in the centre even on portrait screens.
export function speedInk(c, w, h, x, y, t, color, spread = 0.42) {
  c.save()
  c.translate(x, y)
  c.beginPath()
  for (let i = 0; i < 120; ++i) {
    const { a, p, k, v } = particles[i]
    const dx = Math.cos(a), dy = Math.sin(a)
    const length = Math.min((dx > 0 ? w - x : -x) / dx, (dy > 0 ? h - y : -y) / dy)
    const r = length * (1 - spread * (0.45 + v * 0.55) * (1 + Math.sin(t + p * tau)) * 0.5)
    const thick = Math.min(w, h) * 0.009 * k ** 3
    c.moveTo(r * dx, r * dy)
    c.lineTo(length * dx - thick * dy, length * dy + thick * dx)
    c.lineTo(length * dx + thick * dy, length * dy - thick * dx)
    c.closePath()
  }
  c.fillStyle = color
  c.fill()
  c.restore()
}

export function kanji(c, text, x, y, size, color, spacing = 1.15, vertical = false) {
  c.textBaseline = 'middle'
  c.textAlign = 'center'
  c.font = '900 ' + size + 'px ' + jp
  c.fillStyle = color
  for (let i = 0; i < text.length; ++i) {
    const d = (i - (text.length - 1) / 2) * size * spacing
    c.fillText(text[i], x + (vertical ? 0 : d), y + (vertical ? d : 0))
  }
}
