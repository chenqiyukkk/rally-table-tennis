import { dt } from './physics.js'

// Accumulate wall time, as in the multiplayer Match clock. A slow frame
// can contain both a slow-motion toss and normal ball flight. Price each
// physics step at the speed active at its start, including in drills.
export function advanceSolo(game, elapsed, remainder, afterStep) {
  if (!Number.isFinite(elapsed) || elapsed <= 0) return remainder
  let left = remainder + Math.min(0.083, elapsed)
  while (true) {
    const cost = dt / game.rate
    if (!(cost > 0) || left + 1e-12 < cost) return Math.max(0, left)
    left -= cost
    game.tick(dt)
    afterStep?.(game)
  }
}
