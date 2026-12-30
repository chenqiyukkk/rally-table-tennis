import { blueSkill, redSkill, purpleSkill, sixEyesSkill } from './characters.js'
import { conditionProfile } from './condition.js'
import { voidShots } from './striker.js'
import { clamp } from './physics.js'

// On the remote seat both the ball and the receiver are already mirrored.
// Use the receiver's body axis so a high lob still has to descend into reach.
function receiver(g) {
  if (g.phase !== 'play' || g.review || g.diveCut != null || g.timeout) return null
  // A snapshot is team-relative. The server always simulates the ball
  // from the actual receiver's seat, but a teammate may be watching it.
  if (g.doubles?.active != null && g.receiver === 1 && g.doubles.active !== g.doubles.seat)
    return g.partnerGojo && g.partner
  return g.receiver === 1 ? g.gojo && g.human : g.rivalGojo && g.ai
}

function rateAt(p, side, x, y, z) {
  if (side * z <= 0) return 1
  const distance = Math.hypot(x - p.x, z - p.z, Math.max(0, y - 1.8))
  const far = clamp((distance - 0.42) / 2.1, 0, 1)
  return sixEyesSkill.rate + (0.82 - sixEyesSkill.rate) * far * far * (3 - 2 * far)
}

export function sixEyesRate(g) {
  const p = receiver(g)
  const b = g.ball
  return p ? rateAt(p, g.receiver, b.x, b.y, b.z) : 1
}

// Predictions are timestamped in flight seconds. Integrate the reciprocal
// slowdown to time the windup and jump on the (unscaled) player clock.
export function timeToSample(g, sample) {
  const left = sample.t - g.elapsed
  const p = receiver(g)
  if (!p || left <= 0) return left
  const b = g.ball
  let duration = 0
  for (let i = 0; i < 8; i++) {
    const f = (i + 0.5) / 8
    duration += 1 / rateAt(p, g.receiver,
      b.x + f * (sample.x - b.x), b.y + f * (sample.y - b.y), b.z + f * (sample.z - b.z))
  }
  return left * duration / 8
}

// Per-seat counters survive a change of receiver. A use starts the lock
// immediately, but the rally in which it was cast is never part of the wait.
export function newGojo(id) {
  return id === 'gojo' ? { blue: 0, red: 0, used: [], pending: null, field: null } : null
}

export function endGojoRally(state, scored) {
  if (!state) return
  for (const kind of ['blue', 'red']) {
    if (scored && state[kind] && !state.used.includes(kind)) state[kind]--
  }
  state.used.length = 0
  state.pending = state.field = null
}

export function canCast(g, kind, mine = true, s = mine ? g.gojo : g.rivalGojo) {
  if (!s || g.training || g.phase !== 'play' || g.review || g.timeout || g.diveCut != null) return false
  if (kind === 'purple') return !s.blue && (!s.red || s.pending?.kind === 'red')
  return (kind === 'blue' || kind === 'red') && !s[kind] && s.pending?.kind !== kind
}

function drain(c, fraction) {
  // Morale can grow beyond the opening rating. Its cap is always 100.
  const stamina = Math.min(c.stamina, conditionProfile(c).stamina * 0.6 * fraction)
  const morale = Math.min(c.morale, 40 * fraction)
  c.stamina -= stamina
  c.morale -= morale
  // A void rally should not count as expenditure or combo streaks in the
  // summary of the next point. Preserve match-level streaks and timeouts.
  c.loops = c.smashes = c.stalled = c.rallyMorale = c.shoutMorale = 0
  c.spent = c.recovered = 0
  return { stamina, morale }
}

function voidRally(g, mine, caster) {
  voidShots(g)
  let losses
  if (g.courtSeats) {
    const from = g.courtSeats.findIndex(p => p.gojo === caster)
    const target = (from + 1) % 4
    losses = []
    for (const { seat, condition, gojo } of g.courtSeats) {
      // Reset the entire void point, but charge only the caster and the
      // player who receives their shots. Losses stay in caster-first order.
      const loss = drain(condition, seat === from ? 0.5 : seat === target ? 1 : 0)
      if (seat === from || seat === target) losses[Number(seat === target)] = loss
      if (gojo && gojo !== caster) gojo.pending = gojo.field = null
    }
  } else {
    const from = mine ? 0 : 1
    losses = [drain(g.conditions[from], 0.5), drain(g.conditions[1 - from], 1)]
    const rival = mine ? g.rivalGojo : g.gojo
    if (rival) rival.pending = rival.field = null
  }
  if (g.manong) g.manong.shockNext = false
  // Reuse the let path: no normal point events, service change, CPU
  // timeout, series result, passive trigger or between-point recovery.
  g.phase = 'point'
  g.warning = true
  g.winner = 0
  g.clock = 0
  g.cause = '虚式「茈」 · 本分无效，重新发球'
  g.reviewQueued = false
  g.landing = g.plan = null
  g.stopInput()
  for (const p of [g.human, g.ai]) {
    p.vx = p.vz = p.wind = 0
    p.emote = null
  }
  return losses
}

function announce(g, s, kind, mine) {
  const event = { mine, kind }
  if (g.courtSeats) event.seat = g.courtSeats.findIndex(p => p.gojo === s)
  g.event('gojo', event)
}

function cast(g, s, kind, mine) {
  const purple = kind === 'purple'
  const skill = purple ? purpleSkill : kind === 'blue' ? blueSkill : redSkill
  // A fast return can reach the racket before the chord window closes.
  // Start red and spend it now, even if this point ends inside the window.
  // Only its single-cast event waits to see if the player adds blue.
  const chord = kind === 'red' && !s.blue
  for (const component of [blueSkill, redSkill]) {
    if (s[component.kind] || (!purple && kind !== component.kind)) continue
    s[component.kind] = component.cooldown
    s.used.push(component.kind)
  }
  s.pending = chord ? { kind, age: 0 } : null
  s.field = { kind, age: 0, duration: skill.duration }
  if (purple) s.field.losses = voidRally(g, mine, s)
  if (!chord) announce(g, s, kind, mine)
}

export function requestCast(g, kind, mine = true, s = mine ? g.gojo : g.rivalGojo) {
  if (!canCast(g, kind, mine, s)) return false
  if (kind === 'purple' || s.pending) cast(g, s, 'purple', mine)
  else if (kind === 'red' || s.red) cast(g, s, kind, mine)
  else s.pending = { kind, age: 0 }
  return true
}

// Input and VFX use elapsed wall time, independent of difficulty. Advance
// each seat exactly once from the authoritative ball's simulation step.
export function advanceGojo(g, seconds) {
  const seats = g.courtSeats ?? [g, { gojo: g.rivalGojo }]
  for (const { gojo: s } of seats) {
    if (!s) continue
    if (s.field) {
      s.field.age += seconds
      if (s.field.age >= s.field.duration) s.field = null
    }
    if (s.pending) {
      s.pending.age += seconds
      if (s.pending.age >= purpleSkill.window) {
        if (s.pending.kind === 'blue') cast(g, s, 'blue', s === g.gojo)
        else {
          s.pending = null
          announce(g, s, 'red', s === g.gojo)
        }
      }
    }
  }
}

function intensity(field, distance) {
  if (!field || field.kind === 'purple') return 0
  const pull = field.kind === 'blue'
  const radius = pull ? blueSkill.radius : redSkill.radius
  const near = clamp((radius - distance) / (radius - 1.05), 0, 1)
  const falloff = near * near * (3 - 2 * near)
  const envelope = Math.min(1, field.age / (pull ? 0.035 : 0.012), (field.duration - field.age) / 0.11)
  const speed = pull ? 3.8 : -4.95 - 1.25 * Math.max(0, 1 - field.age / 0.14)
  return speed * falloff * envelope
}

// Feed a radial velocity into the same response filter as footwork. This
// keeps the field strong against CPU braking and bounds momentum in the
// air, while directional input can still counteract it. Only the ball
// coordinates rotate on the opposite PvP seat.
export function fieldForce(g, p, response, mirror = 1) {
  if (g.courtSeats ? !g.courtSeats.some(seat => seat.gojo?.field) : !g.gojo?.field && !g.rivalGojo?.field) return
  const dx = mirror * g.ball.x - p.x, dz = mirror * g.ball.z - p.z
  const height = Math.max(0, g.ball.y - 1.8)
  const distance = Math.hypot(dx, dz, height)
  const speed = g.courtSeats
    ? g.courtSeats.reduce((sum, seat) => sum + intensity(seat.gojo?.field, distance), 0)
    : intensity(g.gojo?.field, distance) + intensity(g.rivalGojo?.field, distance)
  if (!speed) return
  // A straight retreat can line up the next contact farther down the same
  // path. Bias red away from the side of the ball without inventing a
  // direction on centre shots, or changing the radius or speed limit.
  const lateral = speed < 0 ? dx * 1.6 : dx
  const length = speed < 0 ? Math.hypot(lateral, dz, height) : distance
  const impulse = clamp(speed, -6.2, 5.1) * response / Math.max(length, 0.35)
  p.vx += lateral * impulse
  p.vz += dz * impulse
  const velocity = Math.hypot(p.vx, p.vz)
  if (velocity > 5.8) {
    p.vx *= 5.8 / velocity
    p.vz *= 5.8 / velocity
  }
}
