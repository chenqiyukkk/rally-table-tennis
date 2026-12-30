import { Game, isMoveKey } from '../src/game.js'
import { judgeServe } from '../src/review.js'
import { recordServeView } from '../src/serve-visibility.js'
import { dt, clamp } from '../src/physics.js'
import { neutral } from '../src/motion.js'
import { normalizeEquipment } from '../src/equipment.js'
import { canTakeTimeout, takeTimeout, settlePoint } from '../src/condition.js'
import { shoutSkill } from '../src/characters.js'
import { advanceActions, canEmote, normalizeWheel } from '../src/emotes.js'
import { advanceGojo, requestCast } from '../src/gojo.js'
import { armShot, tickCurse } from '../src/striker.js'

// Seats are in hitting order. Even seats play against odd seats, so a
// stroke always rotates the court 180 degrees even when partners alternate.
const team = i => i % 2
function turn(p) {
  if (!p) return null
  const q = { ...p, x: -p.x, z: -p.z }
  for (const k of ['vx', 'vz', 'originX', 'originZ', 'slash']) if (k in p) q[k] = -p[k]
  return q
}
function opponentPose(game) {
  return { ...turn(game.human), swing: turn(game.human.swing), tossPower: game.tossPower }
}
export class Match {
  constructor(athleteIds = ['ma', 'fan'], first = 0, equipment = [], wheels = []) {
    this.doubles = athleteIds.length === 4
    this.games = Array.from({ length: this.doubles ? 4 : 2 }, () => new Game())
    this.wheels = this.games.map((_, i) => normalizeWheel(wheels[i]))
    this.emoteSeq = 0
    // Lock only the blade and rubber choices. Never copy speed, spin or
    // character abilities from a packet, even when both seats pick the same player.
    this.games.forEach((g, i) => {
      g.online = true
      g.doubles = this.doubles
      g.pvpHooks = true
      g.athleteId = athleteIds[i]
      g.equipment = normalizeEquipment(equipment[i])
    })
    this.resetConditions()
    this.votes = this.games.map(() => false)
    this.events = []
    this.audioSeq = 0
    this.score = [0, 0]
    this.acc = 0
    this.first = first
    this.ready()
  }
  resetConditions() {
    this.timeout = null
    const seats = this.games.map((g, seat) => {
      g.resetConditions()
      return { seat, condition: g.conditions[0], gojo: g.gojo, striker: g.striker }
    })
    // A seat always receives from its predecessor. Link their resources
    // by reference so ball ownership never transfers a player's stats.
    this.games.forEach((g, i) => {
      const incoming = this.games[this.previous(i)]
      g.resetReviews(incoming.athleteId)
      // The ball changes owner every stroke. Timed effects and refunds
      // must still reach the same four players, even away from the ball.
      if (this.doubles) {
        g.seat = i
        g.courtSeats = seats
      }
      g.rivalEquipment = incoming.equipment
      g.conditions[1] = incoming.conditions[0]
      g.rivalGojo = incoming.gojo
      g.rivalStriker = incoming.striker
    })
  }
  next(i) {
    return (i + 1) % this.games.length
  }
  previous(i) {
    return (i + this.games.length - 1) % this.games.length
  }
  // Stable A/B pairs for settling morale and the one timeout per team.
  // The live receiver instead sees the opponent who actually hit the ball.
  pairConditions(start) {
    return [this.games[start].conditions[0], this.games[start + 1].conditions[0]]
  }
  ready() {
    const keepShots = this.current?.phase === 'point'
    this.pointSettled = false
    this.receiveHand = null
    const total = this.score[0] + this.score[1]
    // At 10–10 ten service turns have elapsed. Continue that rotation
    // one point at a time, without skipping the other pair.
    const turns = total >= 20 ? total - 10 : Math.floor(total / 2)
    this.active = this.server = (this.first + turns) % this.games.length
    // Each player's own balance is permanent. The second slot is the
    // other participant in this service, including the umpire appeal.
    const server = this.games[this.server], receiver = this.games[this.next(this.server)]
    server.credits[1] = receiver.credits[0]
    receiver.credits[1] = server.credits[0]
    this.games.forEach((g, i) => {
      g.score = [0, 0]
      g.level = 0
      g.server = this.active === i ? 1 : -1
      g.stopInput()
      g.ready(keepShots)
      if (this.doubles) {
        const receiving = i === this.next(this.server)
        const starting = i === this.server || receiving
        g.benchX = starting ? 0.82 : -0.82
        if (receiving) g.human.x = 0.45 - 0.23 * g.direction
        else if (!starting) g.human.x = g.benchX
        g.rotationX = i === this.server ? null : g.human.x
      }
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
      const winner = g.winner === 1 ? team(this.active) : 1 - team(this.active)
      this.score[winner]++
      if (this.score[winner] >= 11 && this.score[winner] - this.score[1 - winner] >= 2) g.phase = 'over'
      this.winner = winner
      for (let i = 0; i < this.games.length; i += 2)
        settlePoint(this.pairConditions(i), winner, g.rally, g.phase === 'over', this.score)
      this.games.forEach((p) => {
        p.finishSkillPoint()
        p.stopInput()
      })
    } else if (g.phase === 'play' && g.receiver === -1) {
      if (this.doubles) {
        const partner = this.games[this.active ^ 2]
        g.rotationX = g.benchX
        if (partner.rotationX != null) partner.rotationX = -0.23 * partner.direction
        if (g.rally === 1) for (const seat of this.games) seat.phase = 'play'
      }
      this.active = this.next(this.active)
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
      if (p.rally === 1 && p.hookRules) {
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
    if (!p) return
    // A player can open settings while a review or cutscene is running.
    // Release that seat even during input locks. Only a tactical timeout
    // stops the shared clock.
    const receiving = i === this.next(this.active)
    if (op === 'pause') {
      if (v === true) {
        p.stopInput()
        if (receiving) this.receiveHand = null
      }
      return
    }
    if (receiving && op === 'cancel') this.receiveHand = null
    if (op === 'armShot' && p.striker?.curse) return armShot(this.current, v, p.striker, p)
    // Inspect the shared phase here. The inactive seat can still be in the
    // previous shot's phase, including when a point has just been awarded.
    if (op === 'skill' && p.skill === shoutSkill && this.current.phase !== 'over') {
      if (p.useSkill(this.games[this.next(i)].conditions[0]) && i === this.next(this.active)) this.receiveHand = null
      return
    }
    if (this.timeout) return
    if (op === 'challenge') {
      if (i !== this.server && i !== this.next(this.server)) return
      return this.current.challenge(i === this.active ? 1 : -1)
    }
    if (this.current.review) {
      if (op === 'up' && isMoveKey(v)) p.keyUp(v)
      return
    }
    if (op === 'timeout') {
      const side = team(i)
      if (!canTakeTimeout(this.current, team(this.active) ^ side, this.score)) return
      this.timeout = takeTimeout(this.pairConditions(0), side)
      if (this.doubles) this.timeout.gains.push(...takeTimeout(this.pairConditions(2), side).gains)
      for (const game of this.games) game.stopInput()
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
        this.first = this.next(this.first)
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
          (receiving && this.receiveHand != null) || p.human.emote?.age < 0.2) return
      p.human.emote = { id: v, age: 0, seq: ++this.emoteSeq }
      return
    }
    if (this.current.phase === 'point') return
    if (op === 'armShot') return armShot(this.current, v, p.striker)
    if (op === 'gojo') {
      // The inactive player's ball and phase may be a full stroke behind.
      // The authoritative court owns the decision for either caster.
      const g = this.current
      if (!requestCast(g, v, i === this.active, p.gojo)) return
      if (g.purpleActive) {
        for (const other of this.games) if (other !== g) {
          other.stopInput()
          other.human.emote = null
          other.human.vx = other.human.vz = other.human.wind = 0
        }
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
    if (op === 'skill') return i === this.active && p.useSkill()
    if (p.shouting && ['charge', 'toss', 'press', 'release'].includes(op)) return
    if (this.active !== i) {
      if (this.current.phase === 'play' && op === 'press' && (v === 1 || v === -1)) p.airSwing(v)
      if (receiving && this.current.phase === 'toss' && (v === 1 || v === -1)) {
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
      const g = this.current
      if (g.review) {
        const other = this.games[this.server]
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
        // All pose clocks must continue through the point break.
        for (const player of this.games) player.time += dt
        if (g.purpleActive) {
          advanceGojo(g, dt / g.rate)
          if (!g.purpleActive) this.ready()
        } else if (g.clock > 0.92 && !this.games.some(player => player.recovering)) this.ready()
        continue
      }
      if (g.phase === 'over') break
      for (const other of this.games) if (other !== g) {
        other.time += dt
        other.move(dt, g.phase, g.rate, g)
      }
      g.tick(dt)
      this.settle()
    }
  }
  state(i) {
    const g = this.current, p = this.games[i]
    const mine = team(i)
    const side = mine === team(this.active) ? 1 : -1
    const opponent = side === -1 ? this.active : g.rally ? this.previous(this.active) : this.next(this.active)
    const rival = this.games[opponent]
    const ended = ['over', 'point'].includes(g.phase)
    const { phase, time, clock, launch, rally, last, spin, remaining, elapsed, cause } = g
    const { held, queue, pendingServe, charging, kind, human, step, special } = p
    const ai = opponentPose(rival)
    // A quick tap has zero charge. Mirror the start time as well as the
    // grip so that both seats can show the draw while the ball slows.
    const draw = rival.queue || rival.held
    if (phase === 'play' && side === -1 && rival.gojo && draw)
      ai.windup = { hand: draw.hand, start: draw.start, power: rival.power, released: !!rival.queue }
    const state = {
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
      pvpHooks: p.pvpHooks,
      athleteId: p.athleteId,
      rivalId: rival.athleteId,
      equipment: p.equipment,
      rivalEquipment: rival.equipment,
      credits: this.doubles ? [p.credits[0], rival.credits[0]] : p.credits,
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
      receiveHand: i === this.next(this.active) ? this.receiveHand : null,
      queue,
      pendingServe,
      charging,
      kind,
      human,
      dash: p.dash,
      chain: p.chain,
      step,
      special,
      cpuStyle: rival.kind,
      ai,
      ball: side === 1 ? g.ball : turn(g.ball),
      landing: side === 1 ? g.landing : turn(g.landing),
      score: [this.score[mine], this.score[1 - mine]],
      winner: g.purpleActive ? 0 : this.winner === mine ? 1 : -1,
      server: team(this.server) === mine ? 1 : -1,
      receiver: g.receiver * side,
      feedback: p.feedback,
      note: i === this.active || (g.challenged && rally === 1) ? g.note : '',
      conditions: [p.conditions[0], rival.conditions[0]],
      serverCharging: g.charging !== null,
      serveTime: phase === 'ready' && this.serveTime != null ? Math.ceil(this.serveTime) : null,
      timeout: this.timeout && {
        seat: this.timeout.seat ^ mine,
        remaining: this.timeout.remaining,
        gains: [this.timeout.gains[i], this.timeout.gains[opponent]],
      },
      voted: this.votes[i],
      requested: this.votes.some((v, j) => v && i !== j),
      // Side channel for action IDs keeps legacy [name, value] tuples intact.
      eventIds: this.events.filter(([name,,seat])=>name!=='reset'||seat===i).map(e=>e[3]?.seq??null),
      events: this.events
        .filter(([name, , seat]) => name !== 'reset' || seat === i)
        .map(([name, v, seat, sound]) => {
          if (this.doubles && (name === 'gojo' || name === 'shout' || name === 'skillCast')) {
            const caster = v.seat ?? seat
            v = { ...v, seat: caster, mine: team(caster) === mine }
          } else if (name === 'gojo') v = { ...v, mine: v.mine === (seat === i) }
          else if (name === 'shout' || name === 'skillCast') v = { ...v, mine: seat === i }
          if (this.doubles && name === 'bat') sound = { ...sound, seat }
          const event = [name, name === 'point' && ended ? (this.winner === mine ? 1 : -1) : v]
          if (sound && (sound.x != null || name === 'point')) event.push(team(seat) !== mine && sound.x != null ? turn(sound) : sound)
          return event
        }),
    }
    if (this.doubles) {
      const partner = this.games[i ^ 2], other = this.games[opponent ^ 2]
      state.partner = { ...partner.human, kind: partner.kind, tossPower: partner.tossPower }
      state.rivalPartner = { ...opponentPose(other), kind: other.kind }
      const windup = partner.queue || partner.held
      if (phase === 'play' && partner === g && partner.gojo && windup)
        state.partner.windup = { hand: windup.hand, start: windup.start, power: partner.power, released: !!partner.queue }
      state.partnerGojo = partner.gojo
      state.rivalPartnerGojo = other.gojo
      state.partnerStriker = partner.striker
      state.rivalPartnerStriker = other.striker
      state.partnerCondition = partner.conditions[0]
      state.rivalPartnerCondition = other.conditions[0]
      state.reviewCredits = this.games.map(game => game.credits[0])
      state.doubles = {
        seat: i, active: this.active, server: this.server, rival: opponent,
        athleteIds: this.games.map(game => game.athleteId),
        equipment: this.games.map(game => game.equipment),
      }
    }
    return state
  }
}
