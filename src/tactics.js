import { handedness, extraReach } from './characters.js'
import { isLongPips } from './equipment.js'
import { clamp, L } from './physics.js'
import { brushThreshold, neutral } from './motion.js'
import { timeToSample } from './gojo.js'

// The same boundaries are painted on the machine's nine-zone target.
export const shortDepth = 0.6
export const longDepth = 0.95
export const smashHeight = 1.32
export const airDepth = 0.44
export const shortContact = 0.67
export const jumpTiming = { lift: 0.045, hit: 0.065, lastHit: 0.465, land: 0.505, ready: 0.65 }
export const cpuSpeed = [1.59, 1.96, 2.48, 3.35]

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
    const left = timeToSample(g, k)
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
  const left = timeToSample(g, peak)
  if (left < 0.1 + Math.abs(peak.z + depth - p.z) / 3.2) return null
  return { move, left }
}

// Read the opponent's momentum once. Attack the open corner, occasionally
// play behind a recovering opponent or jam a stationary receiver at the body.
export function manongAim(human) {
  const x = human.x + 0.14 * human.vx
  const choice = Math.random()
  if (Math.abs(x) <= 0.38 && choice < 0.24) return x
  const open = Math.abs(x) > 0.15 ? -Math.sign(x) : choice > 0.62 ? 1 : -1
  const reverse = Math.abs(x) > 0.15 && choice > 0.82
  return (reverse ? -open : open) * (0.68 + 0.25 * Math.random())
}

function manongPlan(g, service) {
  const { ai, ball, samples, human } = g
  const speed = Math.hypot(ball.vx, ball.vz)
  const peak = samples.reduce((a, b) => b.y > a.y ? b : a)
  const attack = peak.y >= smashHeight && peak.y < 2.12 && peak.z < -1.08 && peak.t >= 0.42
  const smash = g.last.includes('扣杀')
  const retreat = !attack && !service && samples.at(-1).z < -2.08 &&
    (smash || ai.z < -2.5 || (speed > 9 && Math.random() < 0.43))
  const delay = (smash ? 0.137 : 0.09) + Math.random() * 0.035
  // Pick a contact AFTER the bounce. Step back for long serves so a
  // backhand loop is not crowded into a flick. Penalise late footwork.
  const deepServe = service && -g.landing.z >= longDepth
  const target = retreat ? 2.32 : deepServe ? 1.61 : -g.landing.z < shortDepth ? 1.06 : 1.49
  const rank = k => {
    const lateral = Math.min(Math.abs(k.x + 0.39 - ai.x), Math.abs(k.x - 0.155 - ai.x))
    const travel = Math.hypot(lateral, k.z - 0.46 - ai.z)
    const late = Math.max(0, travel - cpuSpeed[g.level] * (k.t - delay - 0.04))
    return k.y - 0.65 * Math.abs(k.z + target) - 0.72 * late
  }
  const contact = attack ? peak : samples.reduce((a, b) => rank(b) > rank(a) ? b : a)
  const hand = contact.x - ai.x < (attack ? 0.22 : -0.12) ? 1 : -1
  const x = clamp(contact.x + (hand === 1 ? 0.39 : -0.155), -2.85, 2.85)
  const z = -clamp(-contact.z + (attack ? airDepth : 0.47), deepServe ? 1.93 : 1.49, 3.78)
  const aim = manongAim(human)
  const plan = { hand, x, z, delay, aim, retreat, motion: neutral, charge: 0.6 }
  const longPips = isLongPips(g.rivalEquipment, hand)
  if (service && (g.launch?.hidden || g.launch?.captainServe) && !longPips) {
    return { ...plan, misread: true, motion: { ...neutral, up: Math.random() * 1.4 - 0.75 } }
  }
  if (attack) return { ...plan, attack, jump: peak.t - 0.27, charge: 0.97 }
  const choice = Math.random()
  const short = !deepServe && -contact.z < L - 0.13
  const touch = short && (human.z > 2.5 || choice < 0.16)
  if (touch) return { ...plan, charge: 0.18 }
  if (retreat && choice < (smash ? 0.54 : 0.14)) return { ...plan, lob: true, charge: 0.27 }
  if ((retreat && choice < 0.4) || (short && choice < 0.36)) {
    return { ...plan, charge: 0.42, motion: { ...neutral, up: -0.82, pitch: 0.6 } }
  }
  if (!service && !retreat && speed > 9 && choice < 0.32) return { ...plan, charge: 0.23 }
  const top = longPips ? 0 : contact.top
  if (!retreat && !short && top > -12 && choice > 0.79) return plan
  // Lift backspin and brush across the ball to bend the return toward the sideline.
  const up = top < -12 ? 0.82 : 0.44 + Math.random() * 0.31
  const across = Math.sign(aim) * (0.18 + Math.random() * 0.36)
  return { ...plan, motion: { aim, up, across, speed: 0.52, pitch: 0.55 } }
}

// Normal rallies only. Commit at the opponent's impact, so a human can
// recover to the open lane or change direction while the ball is travelling.
export function varyRally(g, plan) {
  if (!plan || g.rally < 4 || g.level < 1 || g.level > 2 ||
      plan.attack || plan.retreat || plan.lob || g.online || g.training) return plan
  const level = g.level
  const chance = (level === 1 ? .34 : .54) + .21 * clamp((g.rally-5)/13,0,1)
  const roll = Math.random()
  if (roll >= chance) return plan
  const p = g.human
  const lane = p.x + .13 * p.vx
  const wide = Math.abs(lane) > .23
  const flank = wide ? -Math.sign(lane) : (Math.random() < .5 ? -1 : 1)
  const pace = level === 2 ? .66 : .51
  const motion = { ...neutral, up:g.ball.top < -27 ? .71 : .16, pitch:.33 }
  // A short shot can only be played over the tabletop. Walk to a viable
  // ball and use a real light touch; a long ball still requires a full drive.
  if (p.z > 2.48 && g.landing && -g.landing.z < .81) {
    const k = g.samples.find(k => k.z >= -1.13 && k.z <= -.88 && k.y > .82 && k.t > plan.delay+.1)
    if (k) {
      const x = k.x + g.cpuDirection * (plan.hand === 1 ? .39 : -.155)
      return { ...plan, x, z:-1.54, charge:.17, aim:flank*.54, motion:{ ...neutral, up:-brushThreshold*.5 } }
    }
  }
  // A soft return lets the receiver step in and attack on the rise. The
  // tighter angle and bigger swing cost control and stamina on tired legs.
  if (g.rally >= 8 && roll < (level === 2 ? .38 : .23) &&
      g.ball.top > -27 && Math.hypot(g.ball.vx,g.ball.vz) < 7.45) {
    const early = g.samples.find(k => k.z < -1.33 && k.z > -1.56 && k.y > .88 && k.t > plan.delay+.12)
    if (early) {
      const x = early.x + g.cpuDirection * (plan.hand === 1 ? .39 : -.155)
      const width = level === 2 ? .91 : .7
      return {
        ...plan, x, z:early.z - .44, aim:flank*width, charge:level===2 ? .82 : .68,
        motion:{...neutral, pitch:.63, up:.38, across:flank*.21, speed:.41},
      }
    }
  }
  // Wrong-foot a fast recovery occasionally. Otherwise target the elbow
  // when the opponent is tight to the end line or open up the other side.
  const behind = level === 2 && Math.abs(p.vx)>1.1 && roll < .19
  if (!behind && !wide && p.z<1.83)
    return {...plan, aim:clamp((lane + .095 * g.direction)/.659,-.42,.42), motion, charge:pace}
  const side = behind ? -Math.sign(p.vx) : flank
  const width = (level === 2 ? .78 : .59) + .1 * Math.random()
  motion.across = side * .18
  return { ...plan, aim:side * width, motion, charge:pace }
}

// Decide once per incoming ball. All targets still have to be reached
// through ordinary movement and the same bounce/contact tests as a human.
export function cpuRallyPlan(g, service = false) {
  if (g.hell) return manongPlan(g, service)
  if (service) return null
  const { samples, level, ball, ai, last, cpuDirection = 1 } = g
  const high = samples.reduce((a, b) => (b.y > a.y ? b : a))
  if (high.y >= smashHeight && high.y < 2.12 && high.z < -1.08) {
    return {
      x: high.x + 0.39 * cpuDirection,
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
  const hand = (intercept.x - ai.x) * cpuDirection < -0.13 ? 1 : -1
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
    x: intercept.x + cpuDirection * (hand === 1 ? 0.39 : -0.155),
    z: intercept.z - 0.43,
    delay,
    retreat: true,
    lob,
    motion: neutral,
  }
}
