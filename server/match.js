import { Game, isMoveKey } from '../src/game.js'
import { judgeServe } from '../src/review.js'
import { recordServeView } from '../src/serve-visibility.js'
import { dt, clamp } from '../src/physics.js'
import { neutral } from '../src/motion.js'
import { normalizeEquipment } from '../src/equipment.js'
import { canTakeTimeout, takeTimeout, settlePoint } from '../src/condition.js'
import { shoutSkill } from '../src/characters.js'
import { advanceActions, canEmote, normalizeWheel } from '../src/emotes.js'
import { advanceGojo } from '../src/gojo.js'
import { armShot, tickCurse } from '../src/striker.js'

// Only the server or current receiver advances the ball. Rotate the court
// 180 degrees at each stroke so both seats use the same court-relative controls.
function turn(p) {
  if (!p) return null
  const q = { ...p, x: -p.x, z: -p.z }
  for (const k of ['vx', 'vz', 'originX', 'originZ', 'slash']) if (k in p) q[k] = -p[k]
  return q
}
export class Match {
  constructor(athleteIds = ['ma', 'fan'], first = 0, equipment = [], wheels = []) {
    this.games = [new Game(), new Game()]
    this.wheels = this.games.map((_, i) => normalizeWheel(wheels[i]))
    this.emoteSeq = 0
    // Lock only the blade and rubber choices. Never copy speed, spin or
    // character abilities from a packet, even when both seats pick the same player.
    const rackets = [normalizeEquipment(equipment[0]), normalizeEquipment(equipment[1])]
    this.games.forEach((g, i) => {
      g.online = g.pvpHooks = true
      g.athleteId = athleteIds[i]
      g.equipment = rackets[i]
      g.rivalEquipment = rackets[1 - i]
    })
    this.resetConditions()
    this.votes = [false, false]
    this.events = []
    this.audioSeq = 0
    this.score = [0, 0]
    this.acc = 0
    this.first = first
    this.ready()
  }
  resetConditions() {
    this.timeout = null
    // Both local views hold the same seat objects in reverse order. Moving
    // the ball to the receiver must never transfer the striker's resources.
    const [a, b] = this.games
    a.resetReviews(b.athleteId)
    b.resetReviews(a.athleteId)
    for (const g of this.games) g.resetConditions()
    a.conditions[1] = b.conditions[0]
    b.conditions[1] = a.conditions[0]
    a.rivalGojo = b.gojo
    b.rivalGojo = a.gojo
    a.rivalStriker = b.striker
    b.rivalStriker = a.striker
  }
  ready() {
    const keepShots = this.current?.phase === 'point'
    this.pointSettled = false
    this.receiveHand = null
    const total = this.score[0] + this.score[1]
    this.active = this.first ^ (total >= 20 ? total : Math.floor(total / 2)) % 2
    this.games.forEach((g, i) => {
      g.score = [0, 0]
      g.level = 0
      g.server = this.active === i ? 1 : -1
      g.stopInput()
      g.ready(keepShots)
      g.event = (name, value, contact) => {
        const sound = { ...contact, seq: ++this.audioSeq }
        this.events.push([name, value, i, sound])
      }
    })
  }
  get current() {
    return this.games[this.active]
  }
  settle() {
    const g = this.current
    if (g.phase === 'point') {
      this.receiveHand = null
      if (g.warning || this.pointSettled) return
      this.pointSettled = true
      const winner = g.winner === 1 ? this.active : 1 - this.active
      this.score[winner]++
      if (this.score[winner] >= 11 && this.score[winner] - this.score[1 - winner] >= 2) g.phase = 'over'
      this.winner = winner
      settlePoint(this.games[0].conditions, winner, g.rally, g.phase === 'over', this.score)
      this.games.forEach((p) => {
        p.finishSkillPoint()
        p.stopInput()
        p.queue = null
      })
    } else if (g.phase === 'play' && g.receiver === -1) {
      this.active = 1 - this.active
      const p = this.current
      for (const key of [
        'reviewQueued',
        'challenged',
        'phase',
        'launch',
        'clock',
        'elapsed',
        'remaining',
        'last',
        'rally',
        'spin',
        'spinFault',
        'letServe',
      ])
        p[key] = g[key]
      p.receiver = 1
      // The shared cut follows the ball to its new owner. The attacker's
      // swing stays on their own seat, including throughout recovery.
      p.diveCut = g.diveCut
      g.diveCut = null
      p.ball = turn(g.ball)
      p.samples = g.samples.map(turn)
      p.landing = turn(g.landing)
      p.note = p.feedback = ''
      if (p.rally === 1) {
        recordServeView(p, g.athleteId)
        judgeServe(p)
      }
      if (p.review) this.receiveHand = null
      // A held receive button only starts charging after the server strikes.
      if (this.receiveHand !== null) {
        p.press(this.receiveHand)
        this.receiveHand = null
      }
    }
  }
  input(i, msg) {
    const { op, v, m, yaw } = msg
    const p = this.games[i]
    if (op === 'armShot' && p.striker?.curse) return armShot(this.current, v, p.striker, p)
    // Inspect the shared phase here. The inactive seat can still be in the
    // previous shot's phase, including when a point has just been awarded.
    if (op === 'skill' && p.skill === shoutSkill && this.current.phase !== 'over') {
      if (p.useSkill() && i !== this.active) this.receiveHand = null
      return
    }
    if (this.timeout) return
    if (op === 'challenge') return this.current.challenge(i === this.active ? 1 : -1)
    if (this.current.review) {
      if (op === 'up' && isMoveKey(v)) p.keyUp(v)
      return
    }
    if (i !== this.active && (op === 'cancel' || (op === 'pause' && v))) this.receiveHand = null
    if (op === 'timeout') {
      if (!canTakeTimeout(this.current, this.active ^ i, this.score)) return
      this.timeout = takeTimeout(this.games[0].conditions, i)
      for (const game of this.games) game.stopInput()
      return
    }
    // Settings release the local controls. Only a tactical timeout can
    // stop the other player's clock in a friend match.
    if (op === 'pause') {
      if (!v) return
      p.stopInput()
      p.charging = null
      p.queue = null
      return
    }
    if (this.current.diveCut != null) {
      if (op === 'up' && isMoveKey(v)) p.keyUp(v)
      return
    }
    if (this.current.phase === 'over' && op === 'charge') {
      this.votes[i] = true
      if (this.votes.every(Boolean)) {
        this.score = [0, 0]
        this.votes.fill(false)
        this.first = 1 - this.first
        for (const game of this.games) game.resetAbilities()
        this.resetConditions()
        this.ready()
      }
      return
    }
    if (this.current.phase === 'over') return
    if (op === 'press' && (v === 1 || v === -1)) p.human.emote = null
    if (op === 'emote') {
      if (typeof v !== 'string' || !this.wheels[i].includes(v) || !canEmote(p) ||
          (i !== this.active && this.receiveHand != null) || p.human.emote?.age < 0.2) return
      p.human.emote = { id: v, age: 0, seq: ++this.emoteSeq }
      return
    }
    if (this.current.phase === 'point') return
    if (op === 'armShot') return armShot(this.current, v, p.striker)
    if (op === 'gojo') {
      // The inactive player's ball and phase may be a full stroke behind.
      // The authoritative court owns the decision for either caster.
      const g = this.current
      if (!g.useGojo(v, i === this.active)) return
      if (g.purpleActive) {
        const other = this.games[1 - this.active]
        other.stopInput()
        other.queue = other.human.emote = null
        other.human.vx = other.human.vz = other.human.wind = 0
        this.receiveHand = null
      }
      return
    }
    if (Number.isFinite(yaw)) p.moveYaw = clamp(yaw, -Math.PI, Math.PI)
    if (m && typeof m === 'object')
      for (const k of Object.keys(neutral))
        if (Number.isFinite(m[k])) p.motion[k] = clamp(m[k], k === 'speed' ? 0 : -1, 1)
    if (isMoveKey(v)) {
      if (op === 'down') p.keyDown(v, performance.now(), m)
      if (op === 'up') p.keyUp(v)
    }
    if (op === 'jump' && this.current.phase === 'play') p.jump()
    if (op === 'skill') return p.useSkill()
    if (p.shouting && ['charge', 'toss', 'press', 'release'].includes(op)) return
    if (this.active !== i) {
      if (this.current.phase === 'play' && op === 'press' && (v === 1 || v === -1)) p.airSwing(v)
      if (this.current.phase === 'toss' && (v === 1 || v === -1)) {
        if (op === 'press') this.receiveHand = v
        if (op === 'release' && this.receiveHand === v) this.receiveHand = null
      }
      return
    }
    if (op === 'conceal') p.setConcealment(v)
    if (op === 'charge' && p.phase === 'ready') p.beginToss()
    if (op === 'toss') p.releaseToss()
    if (op === 'cancel') {
      p.held = null
      p.charging = null
    }
    if (v === 1 || v === -1) {
      if (op === 'cycle') p.cycle(v)
      if (op === 'press') p.press(v)
      if (op === 'release') p.release(v)
    }
    this.settle()
  }
  update(seconds) {
    for (const game of this.games) advanceActions(game.human, seconds)
    if (this.timeout) {
      tickCurse(this.current, seconds)
      this.timeout.remaining -= seconds
      if (this.timeout.remaining <= 0) this.timeout = null
      return
    }
    if (this.current.phase === 'over') return
    // Keep the remainder in wall seconds so a frame spanning contact
    // cannot run its first part of the rally at toss speed.
    this.acc += Math.min(seconds, 0.1)
    while (this.acc >= dt / this.current.rate) {
      this.acc -= dt / this.current.rate
      const g = this.current,
        other = this.games[1 - this.active]
      if (g.review) {
        g.tick(dt)
        other.credits[0] = g.credits[1]
        other.credits[1] = g.credits[0]
        if (!g.review) this.settle()
        continue
      }
      if (g.diveCut != null) {
        tickCurse(g, dt / g.rate)
        g.advanceDiveCut(dt / g.rate)
        continue
      }
      if (g.phase === 'point') {
        tickCurse(g, dt / g.rate)
        g.clock += dt
        // Both players' pose clocks must continue through the point break.
        for (const player of this.games) player.time += dt
        if (g.purpleActive) {
          advanceGojo(g, dt / g.rate)
          if (!g.purpleActive) this.ready()
        } else if (g.clock > 0.92 && !this.games.some(player => player.recovering)) this.ready()
        continue
      }
      if (g.phase === 'over') break
      other.time += dt
      other.move(dt, g.phase, g.rate, g)
      g.tick(dt)
      this.settle()
    }
  }
  state(i) {
    const g = this.current,
      p = this.games[i],
      rival = this.games[1 - i]
    const side = i === this.active ? 1 : -1
    const ended = ['over', 'point'].includes(g.phase)
    const { phase, time, clock, launch, rally, last, spin, remaining, elapsed, cause } = g
    const { held, queue, pendingServe, charging, kind, human, step, special } = p
    const ai = { ...turn(rival.human), swing: turn(rival.human.swing), tossPower: rival.tossPower }
    // A quick tap has zero charge. Mirror the start time as well as the
    // grip so that both seats can show the draw while the ball slows.
    const draw = rival.queue || rival.held
    if (phase === 'play' && side === -1 && rival.gojo && draw)
      ai.windup = { hand: draw.hand, start: draw.start, power: rival.power, released: !!rival.queue }
    return {
      phase,
      diveCut: g.diveCut,
      time,
      clock,
      launch,
      rally,
      last,
      spin,
      remaining,
      elapsed,
      cause,
      warning: g.warning,
      pvpHooks: true,
      athleteId: p.athleteId,
      rivalId: rival.athleteId,
      equipment: p.equipment,
      rivalEquipment: rival.equipment,
      credits: p.credits,
      review: g.review,
      reviewQueued: g.reviewQueued,
      hideServe: p.hideServe,
      challenged: g.challenged,
      skillActive: p.skillActive,
      skillCooldown: p.skillCooldown,
      gojo: p.gojo,
      rivalGojo: rival.gojo,
      striker: p.striker,
      rivalStriker: rival.striker,
      held,
      receiveHand: side === -1 ? this.receiveHand : null,
      queue,
      pendingServe,
      charging,
      kind,
      human,
      dash: p.dash,
      step,
      special,
      cpuStyle: rival.kind,
      ai,
      ball: side === 1 ? g.ball : turn(g.ball),
      landing: side === 1 ? g.landing : turn(g.landing),
      score: [this.score[i], this.score[1 - i]],
      winner: g.purpleActive ? 0 : this.winner === i ? 1 : -1,
      server: p.server,
      receiver: g.receiver * side,
      feedback: p.feedback,
      note: side === 1 || (g.challenged && rally === 1) ? g.note : '',
      conditions: p.conditions,
      serverCharging: g.charging !== null,
      serveTime: phase === 'ready' && this.serveTime != null ? Math.ceil(this.serveTime) : null,
      timeout: this.timeout && {
        seat: this.timeout.seat ^ i,
        remaining: this.timeout.remaining,
        gains: [this.timeout.gains[i], this.timeout.gains[1 - i]],
      },
      voted: this.votes[i],
      requested: this.votes[1 - i],
      // Side channel for action IDs keeps legacy [name, value] tuples intact.
      eventIds: this.events.filter(([name,,seat])=>name!=='reset'||seat===i).map(e=>e[3]?.seq??null),
      events: this.events
        .filter(([name, , seat]) => name !== 'reset' || seat === i)
        .map(([name, v, seat, sound]) => {
          if (name === 'gojo') v = { ...v, mine: v.mine === (seat === i) }
          if (name === 'shout' || name === 'skillCast') v = { ...v, mine: seat === i }
          const event = [name, name === 'point' && ended ? (this.winner === i ? 1 : -1) : v]
          if (sound && (sound.x != null || name === 'point')) event.push(seat !== i && sound.x != null ? turn(sound) : sound)
          return event
        }),
    }
  }
}
