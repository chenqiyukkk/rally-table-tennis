import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ARENA_THEME_KEY,
  ARENA_THEMES,
  DEFAULT_ARENA_THEME,
  createSnowFlakes,
  isSafeSnowPosition,
  normalizeArenaTheme,
  readArenaTheme,
  sampleSnowPosition,
  saveArenaTheme,
} from '../src/arena-theme.js'

test('first visit opens the riverfront, previously chosen arenas still take priority', () => {
  const map = new Map()
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  }
  assert.deepEqual(ARENA_THEMES, ['night', 'classic', 'christmas'])
  assert.equal(DEFAULT_ARENA_THEME, 'night')
  assert.equal(readArenaTheme(storage), 'night')
  assert.equal(normalizeArenaTheme('unknown'), 'night')
  assert.equal(saveArenaTheme('classic', storage), 'classic')
  assert.equal(map.get(ARENA_THEME_KEY), 'classic')
  assert.equal(readArenaTheme(storage), 'classic')
  assert.equal(saveArenaTheme('christmas', storage), 'christmas')
  assert.equal(readArenaTheme(storage), 'christmas')
  assert.equal(saveArenaTheme('night', storage), 'night')
  assert.equal(readArenaTheme(storage), 'night')

  const broken = {
    getItem() {
      throw new Error('blocked')
    },
    setItem() {
      throw new Error('blocked')
    },
  }
  assert.equal(readArenaTheme(broken), 'night')
  assert.equal(saveArenaTheme('classic', broken), 'classic')

  // Simulate private mode where even reading globalThis.localStorage throws SecurityError.
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() {
      throw new Error('SecurityError')
    },
  })
  try {
    assert.equal(readArenaTheme(), 'night')
    assert.equal(saveArenaTheme('classic'), 'classic')
  } finally {
    if (desc) Object.defineProperty(globalThis, 'localStorage', desc)
    else delete globalThis.localStorage
  }
})

test('christmas snowfall stays strictly outside the central hitting corridor at all times', () => {
  const flakes = createSnowFlakes(260)
  assert.equal(flakes.length, 260)
  for (let step = 0; step < 30; step++) {
    const t = step * 0.65
    for (const flake of flakes) {
      const p = sampleSnowPosition(flake, t)
      assert.ok(
        isSafeSnowPosition(p.x, p.y, p.z),
        `Snowflake entered central hitting corridor at t=${t}: (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`,
      )
      assert.ok(p.y >= flake.minY - 1e-6 && p.y <= flake.maxY + 1e-6)
    }
  }
})
