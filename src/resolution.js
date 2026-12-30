// Defer WebGL resolution changes until between points so rallies never stall
// on framebuffer reallocation, while still letting steady 60 Hz displays recover.
export function createResolutionScaler() {
  let scale = 1,
    frameSum = 0,
    frameCount = 0,
    lastChange = 0,
    pending = null
  return {
    get scale() {
      return scale
    },
    get pending() {
      return pending
    },
    step(now, seconds, midRally, hidden = false) {
      if (hidden) return null
      if (pending != null) {
        if (midRally) return null
        scale = pending
        pending = null
        lastChange = now
        return scale
      }
      if (seconds < 0.002 || now - lastChange < 3500) return null
      frameSum += seconds
      if (++frameCount < 72) return null
      const average = frameSum / frameCount
      frameSum = frameCount = 0
      const next =
        average > 0.0235
          ? Math.max(0.72, scale - 0.14)
          : average < 0.0178 && now - lastChange >= 8000
            ? Math.min(1, scale + 0.07)
            : scale
      if (Math.abs(next - scale) < 0.01) return null
      if (midRally) {
        pending = next
        return null
      }
      scale = next
      lastChange = now
      return scale
    },
  }
}
