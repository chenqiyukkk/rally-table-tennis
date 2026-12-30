import { manongSkills } from './characters.js'
import { clamp, drive } from './physics.js'
import { criticalTarget } from './shot-target.js'

// One state per 11-point game. A let and a successful appeal both replay
// the SAME point, so ready() must not advance either passive.
export function newManong() {
  return { swapUsed: false, swapFrom: null, drain: null, shock: false, shockNext: false }
}

// Keep the chosen line but drive deep, even on a defensive touch. As with
// a smash, the flight solver can add just enough time to clear the net.
export const criticalSpeed = 20
export const criticalSpin = 360
export function criticalDrive(ball, aimX, side = -1) {
  const {aim:x,depth} = criticalTarget(aimX)
  const z = -side * depth
  const duration = Math.hypot(x - ball.x, z - ball.z) / criticalSpeed
  return drive(ball, x, z, duration, criticalSpin, 0, 0.024)
}

// Preserve the two legal service bounces. The final kick accelerates off
// the receiving half, identically for live physics and the prediction path.
export function criticalServe(stroke, originX) {
  // From beyond the sideline a drive down the same line can miss the
  // server's own half. Bring that first bounce back inside the table.
  const aim = Math.abs(originX) > .68 && originX * stroke.aim > 0 ? 0 : clamp(stroke.aim, -.57, .57)
  return { ...stroke, aim, depth: 1.18, power: 1, top: criticalSpin, side: 0 }
}

// Apply after the normal rest and morale award. Fold the actual changes
// into the point summary, never into the next rally's spending counters.
function change(c, stamina, morale) {
  const energy = c.stamina
  const mood = Math.round(c.morale)
  c.stamina = clamp(energy + stamina, 0, 100)
  c.morale = clamp(c.morale + morale, 0, 100)
  c.lastPoint.spent += Math.max(0, energy - c.stamina)
  c.lastPoint.recovered += Math.max(0, c.stamina - energy)
  c.moraleDelta += Math.round(c.morale) - mood
}

export function settleManong(g) {
  const state = g.manong
  const [me, cpu] = g.conditions
  const [a, b] = g.score
  const finished = g.phase === 'over'
  state.shock = !finished && state.shockNext
  state.shockNext = false
  state.swapFrom = state.drain = null
  if ((a + b) % 2 === 0) {
    const stamina = Math.min(me.stamina, manongSkills.drain)
    const morale = Math.min(me.morale, manongSkills.drain)
    change(me, -stamina, -morale)
    change(cpu, stamina, morale)
    state.drain = { stamina, morale }
  }
  // Save the one use for a three-point deficit or the endgame. The
  // serve order depends only on the sum, which is invariant under a swap.
  const gap = a - b
  if (!finished && !state.swapUsed && gap > 0 && gap < 6 && (gap >= 3 || a >= 9)) {
    state.swapUsed = true
    state.swapFrom = [a, b]
    change(cpu, -cpu.stamina / 2, -cpu.morale / 2)
    g.score.reverse()
  }
}
