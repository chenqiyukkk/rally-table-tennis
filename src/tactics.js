import { handedness, extraReach } from './characters.js'
import { clamp, L } from './physics.js'
import { brushThreshold, neutral } from './motion.js'

// The same boundaries are painted on the machine's nine-zone target.
export const shortDepth = 0.6
export const longDepth = 0.95
export const smashHeight = 1.32
export const airDepth = 0.44
export const shortContact = 0.67
export const jumpTiming = { lift: 0.045, hit: 0.065, lastHit: 0.465, land: 0.505, ready: 0.65 }

export const jumpAge = (player, time) => (player.jumpAt == null ? Infinity : time - player.jumpAt)

export function jumpLift(age) {
  // Ballistic flight, with the feet on the court during load and recovery.
  const t = age - jumpTiming.lift
  return t > 0 && age < jumpTiming.land ? 4.905 * t * (jumpTiming.land - age) : 0
}

export function airShot(age, hand, y) {
  if (age < jumpTiming.hit || age > jumpTiming.lastHit) return ''
  if (hand === 1) return y >= smashHeight ? '大力扣杀' : ''
  return y >= 0.99 ? '跳跃反手弧圈' : ''
}

export function jammedFlick(game, p, s, hand, b, power, up) {
  if (game.rally !== 1 || (!game.launch?.stroke && !game.machine) || hand !== -1) return false
  if (!game.landing || Math.abs(game.landing.z) < longDepth || b.y >= smashHeight) return false
  // A deep bounce can pass the end line before the first reachable frame.
  // Recognise the same close-table flick there, but leave a regular loop
  // from behind the end line and a soft touch or cut alone.
  const crowded = b.z * s < L - 0.13 || (p.z * s <= 1.78 && b.z * s < L + 0.08)
  return crowded && (up >= brushThreshold || (up > -brushThreshold && power >= 0.44))
}

// Only samples AFTER the legal bounce are candidates. Find the earliest
// high contact at this stance, or show where to move for the high point.
export function smashCue(g) {
  if (g.phase !== 'play' || g.receiver !== 1 || g.recovering || g.letServe || !g.samples?.length) return null
  const p = g.human
  if (g.ball.z >= p.z) return null
  const extra = extraReach(g.athleteId)
  const depth = g.samples.at(-1).z < 1.45 ? shortContact + extra : airDepth
  let peak
  for (const k of g.samples) {
    if (k.t < g.elapsed || k.y < smashHeight || k.y > 2.12) continue
    if (!peak || k.y > peak.y) peak = k
    const dz = p.z - k.z
    if (dz > depth || dz <= 0.1) continue
    const dx = (k.x - p.x) * handedness(g.athleteId)
    const left = k.t - g.elapsed
    const age = jumpAge(p, g.time)
    const airborne = age < jumpTiming.land && age + left <= jumpTiming.lastHit
    if (!airborne && left < jumpTiming.hit + Math.max(0, jumpTiming.ready - age)) return null
    const backhand = dx < -0.015 && dx >= -0.56 - extra
    const move = dx < -0.56 - extra || dx > 0.76 + extra ? (k.x < p.x ? 'A 左移' : 'D 右移') : ''
    const now = !move && age >= jumpTiming.ready && left <= 0.395
    return { move, left, airborne, now, backhand }
  }
  if (!peak) return null
  const move = peak.z > p.z - depth ? 'S 退台' : 'W 上步'
  if (peak.t - g.elapsed < 0.1 + Math.abs(peak.z + depth - p.z) / 3.2) return null
  return { move, left: peak.t - g.elapsed }
}

// Decide once per incoming ball. All targets still have to be reached
// through ordinary movement and the same bounce/contact tests as a human.
export function cpuRallyPlan(g) {
  const { samples, level, ball, ai, last } = g
  const high = samples.reduce((a, b) => (b.y > a.y ? b : a))
  if (high.y >= smashHeight && high.y < 2.12 && high.z < -1.08) {
    return {
      x: high.x + 0.39,
      z: -clamp(-high.z + airDepth, 1.54, 3.6),
      hand: 1,
      delay: [0.29, 0.21, 0.15][level],
      jump: high.t - 0.27,
      motion: neutral,
      attack: true,
    }
  }
  const speed = Math.hypot(ball.vx, ball.vz)
  const smash = last.includes('扣杀')
  const deep = ai.z < -2.46
  const pressure = smash || speed > 8.6 || (deep && speed > 6.2)
  if (!pressure || samples.at(-1).z > -2.08) return null
  const target = deep || smash ? 2.65 : 2.32
  const intercept = samples.find((k) => -k.z >= target || (k.vy < 0 && k.y < 0.83)) ?? samples.at(-1)
  const hand = intercept.x < ai.x - 0.13 ? 1 : -1
  // Reading a full-speed punch late leaves very little time at the table.
  // A defender already behind the end line has the extra flight for a save.
  const rushed = last === '大力扣杀' && !deep
  const delay = rushed
    ? [0.263, 0.236, 0.211][level] + (Math.random() - 0.5) * 0.072
    : [0.19, 0.14, 0.105][level]
  const lobChance = [0.45, 0.37, 0.28][level] + clamp((speed - 9.5) * 0.06, 0, 0.22)
  const lob = Math.random() < (smash ? 0.78 : lobChance)
  return {
    hand,
    x: intercept.x + (hand === 1 ? 0.39 : -0.155),
    z: intercept.z - 0.43,
    delay,
    retreat: true,
    lob,
    motion: neutral,
  }
}
