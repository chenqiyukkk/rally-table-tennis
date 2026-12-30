const key = 'rally.quality.v1'
export const qualityMode = (value) => (value === 'smooth' || value === 'sharp' ? value : 'auto')
export function readQuality() {
  try {
    return qualityMode(localStorage.getItem(key))
  } catch {
    return 'auto'
  }
}
export function saveQuality(mode) {
  try {
    localStorage.setItem(key, qualityMode(mode))
  } catch {}
}

// Keep adaptive scaling between rallies in all three profiles. Smooth uses
// the compact body and a 20% smaller linear resolution even from first serve.
export function detailScale(mode, scale) {
  if (mode === 'smooth') return 0.8 * scale
  if (mode === 'sharp') return Math.max(0.93, scale)
  return scale
}
export function renderRatio(mode, scale, width, height, dpr, touch) {
  if (!(width > 0 && height > 0)) return 1
  const sharp = mode === 'sharp'
  const budget = sharp ? (touch ? 2800000 : 4800000) : touch ? 1800000 : 3600000
  return Math.max(
    1 / Math.min(width, height),
    detailScale(mode, scale) * Math.min(dpr, sharp ? 2 : 1.65, Math.sqrt(budget / (width * height))),
  )
}

// Only read() allocates. Keep at most 120 actual display intervals, measured
// ahead of the safety clamp that limits the simulation step after a stall.
export function frameMeter() {
  const buffer = new Float64Array(120)
  let next = 0,
    count = 0,
    previous = null
  return {
    frame(now) {
      if (!Number.isFinite(now)) return
      if (previous != null && now > previous) {
        buffer[next] = now - previous
        next = (next + 1) % buffer.length
        count = Math.min(buffer.length, count + 1)
      }
      previous = now
    },
    interrupt() {
      previous = null
    },
    clear() {
      next = count = 0
      previous = null
    },
    read() {
      const history = Array.from(
        { length: count },
        (_, i) => buffer[(buffer.length + next - count + i) % buffer.length],
      )
      const sorted = history.slice().sort((a, b) => a - b)
      const span = history.reduce((sum, gap) => sum + gap, 0)
      return {
        frames: count,
        history,
        fps: span ? Math.round((1000 * count) / span) : null,
        peak: count ? Math.round(sorted[count - 1]) : null,
        p95: count ? Math.round(sorted[Math.ceil(0.95 * count) - 1]) : null,
      }
    },
  }
}
