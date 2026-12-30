import { Match } from '../server/match.js'
import { SecondPlayer } from './team-controls.js'
import { athlete, captainSkill, playableId, shoutSkill } from './characters.js'
import { rallyChargeSeconds } from './game.js'
import { neutral, styles } from './motion.js'
import { clamp } from './physics.js'
import { timeToSample } from './gojo.js'
import { smashHeight } from './tactics.js'

const defaults = ['ma', 'fan', 'waixie', 'dazuo']
const rnd = () => Math.random() * 2 - 1
export const partnerLevels = ['轻松', '标准', '进阶']

export function practiceSettings(value, me = value?.lineup?.[0]) {
  const lineup = defaults.map((fallback, i) => {
    if (i === 0) return playableId(me)
    const id = value?.lineup?.[i]
    return typeof id === 'string' && playableId(id) === id ? id : fallback
  })
  const level = [0, 1, 2].includes(value?.level) ? value.level : 1
  const first = [0, 1, 2, 3].includes(value?.first) ? value.first : 2
  return { lineup, level, first }
}

export function sparringSettings(value, me = value?.lineup?.[0]) {
  const { lineup, level, first } = practiceSettings(value, me)
  return { lineup: lineup.slice(0, 2), level, first: first === 0 ? 0 : 1, singles: true }
}

export function practiceTitle(g) {
  return g.sharedCourt ? '同屏双打' : g.practiceSingles ? '自选对手' : '搭档练习'
}

export function practiceLabel(g) {
  return practiceTitle(g) + ' · ' + partnerLevels[(g.practiceSingles || g.practiceDoubles).level]
}

// Find a reachable post-bounce sample. Rate both hands against footwork
// distance and available flight time, without moving the player or ball.
function planReturn(m, g, level) {
  const p = g.human
  const incoming = m.games[m.previous(m.active)].striker
  const readDelay =
    [0.225, 0.16, 0.1][level] +
    Math.random() * 0.06 +
    (incoming?.veil > 0 ? 0.16 : incoming?.shock ? 0.07 : 0)
  const service = g.rally === 1
  const deep = service && g.landing?.z > 0.94
  let best,
    score = -Infinity
  for (const k of g.samples) {
    if (k.t < g.elapsed || k.y < 0.13) continue
    const z = clamp(k.z + 0.43, deep ? 1.94 : 1.51, 3.25)
    if (k.z > z + 0.08) break
    const gap = Math.abs(z - p.z)
    for (const hand of [1, -1]) {
      const x = k.x - (hand === 1 ? 0.397 : -0.152) * g.direction
      const travel = Math.hypot(x - p.x, gap)
      const late = Math.max(0, travel - Math.max(0, k.t - readDelay - 0.05) * 1.72)
      const quality =
        Math.min(1.52, k.y) -
        0.62 * travel -
        1.35 * late -
        1.66 * Math.abs(z - k.z - 0.43) -
        0.26 * Math.abs(k.z - (deep ? 1.58 : 1.45)) -
        (hand < 0 && g.equipment.blade === 'jpen' ? 0.18 : 0)
      if (quality > score) {
        score = quality
        best = { k, hand, x, z }
      }
    }
  }
  if (!best) return null
  const { k, hand } = best
  const pressure = clamp((Math.hypot(g.ball.vx, g.ball.vz) - 6) / 6, 0, 1)
  const late = Math.max(0, 0.52 - k.t)
  const blind = g.hideServeSpin || incoming?.veil > 0
  const misread =
    Math.random() < [0.26, 0.14, 0.065][level] + 0.13 * pressure + 0.21 * late + (blind ? 0.16 : 0)
  const error = [0.24, 0.16, 0.09][level] + pressure * 0.1
  best.x += rnd() * error
  best.z += rnd() * error * 0.52
  if (misread) {
    best.x += rnd() * 0.34
    best.z += rnd() * 0.17
    if (Math.random() < 0.47) best.hand *= -1
  }
  const opponent = m.games[m.next(m.active)]
  const open = Math.abs(opponent.human.x) > 0.32 ? Math.sign(opponent.human.x) : Math.sign(rnd())
  // The relaxed side plays more forgiving balls toward the other player's
  // forehand. A higher level attacks the space left by the rotation.
  const aim =
    level === 0
      ? clamp(-opponent.human.x - opponent.direction * 0.32 + rnd() * 0.32, -0.55, 0.55)
      : level === 2 && Math.random() < 0.61
        ? open * (0.54 + Math.random() * 0.29)
        : rnd() * 0.76
  const near = k.z < 1.24
  const high = !near && hand === 1 && k.y >= smashHeight
  const lift = !blind && !misread && k.top < -23
  const chop = !lift && !high && Math.random() < (g.athleteId === 'xiaozhan' ? 0.57 : 0.16)
  const soft = near && !lift && Math.random() < 0.28
  const charge = soft ? 0.18 : high ? 0.84 : [0.33, 0.47, 0.57][level] + rnd() * 0.12
  best.motion = {
    ...neutral,
    aim,
    pitch: soft ? -0.34 : 0.04,
    up: soft ? -0.25 : lift ? 0.82 : chop ? -0.65 : high ? 0 : misread ? rnd() * 0.7 : 0.16 + level * 0.09,
    across: level * 0.11 * Math.sign(aim),
    speed: lift ? 0.45 : soft ? 0.02 : 0.05 * level,
  }
  best.delay = readDelay
  best.charge = charge
  best.jump = high && k.y > 1.48 && Math.random() < level * 0.35
  return best
}

// The bots only send ordinary seat commands. Match is the single owner of
// movement, collisions, turn changes, skills, rulings, score and cooldowns.
export class SeatBot {
  constructor(match, seat, level) {
    this.m = match
    this.seat = seat
    this.level = level
    this.g = match.games[seat]
  }
  send(op, v, motion) {
    this.m.input(this.seat, { op, v, m: motion })
  }
  key(code, down) {
    if (this.g.keys.has(code) !== down) this.send(down ? 'down' : 'up', code, { walk: true })
  }
  walk(x, z, crouch) {
    this.key('KeyA', x < -0.041)
    this.key('KeyD', x > 0.041)
    this.key('KeyW', z < -0.052)
    this.key('KeyS', z > 0.052)
    this.key('ShiftLeft', crouch)
  }
  serve() {
    const g = this.g
    if (!this.servePlan) {
      const kind =
        g.skill === captainSkill && g.canUseSkill ? 2 : Math.floor(Math.random() * (this.level ? 4 : 2))
      this.servePlan = {
        start: g.time + 0.36 + Math.random() * 0.16,
        kind,
        height: 0.12 + Math.random() * 0.38,
        charge: 0.24 + Math.random() * 0.4,
        motion: {
          ...neutral,
          aim: rnd() * 0.45,
          up: rnd() * (0.12 + 0.18 * this.level),
          across: rnd() * 0.25,
        },
      }
      for (let n = 0; g.kind !== kind && n < styles.length; n++) this.send('cycle', 1)
      if (g.skill === captainSkill && g.canUseSkill) this.send('skill')
      if (g.striker?.curse && !g.striker.fire) this.send('armShot', 'fire')
    }
    const plan = this.servePlan
    if (g.phase === 'ready') {
      if (g.time < plan.start) return
      if (g.charging === null) this.send('charge', null, neutral)
      if (g.tossPower >= plan.height) this.send('toss')
    } else if (g.phase === 'toss' && !g.pendingServe) {
      if (!g.held) this.send('press', styles[plan.kind].hand, plan.motion)
      if (g.held && g.power >= plan.charge && !g.canServe) this.send('release', g.held.hand, plan.motion)
    }
  }
  think() {
    const m = this.m,
      g = this.g
    if (g.human !== this.player) {
      this.player = g.human
      this.servePlan = this.path = this.samples = null
      this.usedShout = false
    }
    if (m.timeout || m.current.review || m.current.diveCut != null) return
    if (m.active !== this.seat) {
      if (g.keys.size) this.walk(0, 0, false)
      if (
        !this.usedShout &&
        g.skill === shoutSkill &&
        g.canUseSkill &&
        m.current.phase === 'point' &&
        g.conditions[0].stamina < 60
      ) {
        this.usedShout = true
        this.send('skill')
      }
      return
    }
    if (g.shouting || g.recovering) return
    if (g.phase === 'ready' || g.phase === 'toss') return this.serve()
    if (g.phase !== 'play' || g.receiver !== 1) return
    if (this.samples !== g.samples) {
      this.samples = g.samples
      this.path = planReturn(m, g, this.level)
    }
    const path = this.path
    if (!path || g.elapsed < path.delay) return
    const p = g.human
    const left = timeToSample(g, path.k)
    if (!path.moved) {
      path.moved = true
      if (g.striker && !g.striker.armed) {
        if (!g.striker.drive) this.send('armShot', 'drive')
        else if (!g.striker.slice) this.send('armShot', 'slice')
      }
      if (g.gojo && this.level && Math.random() < this.level * 0.31)
        this.send('gojo', g.gojo.blue ? 'red' : 'blue')
    }
    this.walk(path.x - p.x - p.vx * 0.052, path.z - p.z - p.vz * 0.052, path.k.y < 0.54 && left < 0.21)
    if (path.jump && left < 0.29 && left > 0.1) {
      this.send('jump')
      path.jump = false
    }
    if (!g.held && !g.queue && left < path.charge * g.pace * rallyChargeSeconds + 0.046)
      this.send('press', path.hand, path.motion)
    if (g.held && (left < 0.03 || (g.power >= path.charge && left < 0.19)))
      this.send('release', g.held.hand, path.motion)
  }
}

// Run the controllers between simulation steps, even on slower file hosts.
export function advanceBots(match, bots, seconds) {
  for (let t = Math.min(0.1, seconds); t > 1e-8; t -= 1 / 60) {
    for (const bot of bots) bot.think()
    match.update(Math.min(t, 1 / 60))
  }
}

export class PracticeTable {
  constructor(options = {}) {
    this.settings = options.singles === true ? sparringSettings(options) : practiceSettings(options)
    const { lineup, first, level } = this.settings
    const equipment = lineup.map((id, i) => (i ? { blade: athlete(id).blade } : options.equipment))
    this.match = new Match(lineup, first, equipment, [options.wheel])
    this.paused = false
    if (this.match.doubles && options.shared === true)
      this.friend = new SecondPlayer(this, options.padIndex, options.bindings)
    const seats = !this.match.doubles ? [1] : this.friend ? [1, 3] : [1, 2, 3]
    this.bots = seats.map((i) => new SeatBot(this.match, i, i === 2 ? 1 : level))
  }
  input(op, v, m, yaw) {
    if (op === 'pause') {
      this.paused = v === true
      if (this.paused) this.friend?.reset()
    }
    if (this.paused && op !== 'pause') return
    this.match.input(0, { op, v, m, yaw })
  }
  advance(seconds) {
    if (this.paused) return
    this.friend?.advance()
    advanceBots(this.match, this.bots, seconds)
  }
  read() {
    const state = structuredClone(this.match.state(0))
    state.simRate = this.match.current.rate
    this.match.events.length = 0
    return state
  }
  rematch() {
    if (this.match.current.phase !== 'over') return
    this.paused = false
    this.friend?.reset()
    for (let i = 0; i < this.match.games.length; i++) this.match.input(i, { op: 'charge' })
  }
}
