export const ARENA_THEME_KEY = 'rally.arena.v1'
export const DEFAULT_ARENA_THEME = 'christmas'
export const ARENA_THEMES = Object.freeze(['classic', 'christmas'])

export function normalizeArenaTheme(value) {
  return value === 'classic' || value === 'christmas' ? value : DEFAULT_ARENA_THEME
}

export function readArenaTheme(storage) {
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    return normalizeArenaTheme(store?.getItem?.(ARENA_THEME_KEY))
  } catch {
    return DEFAULT_ARENA_THEME
  }
}

export function saveArenaTheme(theme, storage) {
  const normalized = normalizeArenaTheme(theme)
  try {
    const store = storage === undefined ? globalThis.localStorage : storage
    store?.setItem?.(ARENA_THEME_KEY, normalized)
  } catch {}
  return normalized
}

// Keep falling snow strictly outside the central playing corridor so the
// white/yellow ball stays razor-sharp against the spruce table and backdrop.
export function isSafeSnowPosition(x, y, z) {
  return Math.abs(x) > 2.35 || Math.abs(z) > 3.65 || y > 2.55
}

export function createSnowFlakes(count = 260) {
  let seed = 20251225
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const flakes = []
  while (flakes.length < count) {
    const x = (next() * 2 - 1) * 7.6
    const z = (next() * 2 - 1) * 10.6
    const y = 0.25 + next() * 8.15
    const amp = 0.08 + next() * 0.16
    // Guarantee the entire horizontal sway envelope stays outside the play box.
    const innerX = Math.max(0, Math.abs(x) - amp)
    const innerZ = Math.max(0, Math.abs(z) - amp)
    if (innerX <= 2.35 && innerZ <= 3.65 && y <= 2.55) continue
    flakes.push({
      x,
      y,
      z,
      speed: 0.36 + next() * 0.42,
      phase: next() * Math.PI * 2,
      freq: 0.45 + next() * 0.55,
      amp,
      minY: innerX <= 2.35 && innerZ <= 3.65 ? 2.65 : 0.15,
      maxY: 8.45,
    })
  }
  return flakes
}

export function sampleSnowPosition(flake, time) {
  const span = flake.maxY - flake.minY
  const wrapped = ((flake.y - flake.minY - flake.speed * time) % span + span) % span
  const y = flake.minY + wrapped
  const x = flake.x + Math.sin(time * flake.freq + flake.phase) * flake.amp
  const z = flake.z + Math.cos(time * flake.freq * 0.8 + flake.phase) * flake.amp * 0.7
  return { x, y, z }
}
