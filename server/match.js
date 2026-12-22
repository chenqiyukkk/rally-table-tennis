import { Game, isMoveKey } from '../src/game.js'
import { dt, clamp } from '../src/physics.js'
import { neutral } from '../src/motion.js'
import { athlete } from '../src/characters.js'
import { canTakeTimeout, takeTimeout, settlePoint } from '../src/condition.js'

// Only the server or current receiver advances the ball. Rotate the court
// 180 degrees at each stroke so both seats use the same right-handed controls.
function turn(p) {
  if (!p) return null
  const q = { ...p, x: -p.x, z: -p.z }
  for (const k of ['vx', 'vz', 'originX', 'originZ']) if (k in p) q[k] = -p[k]
  return q
}
export class Match {
  constructor(athleteIds = ['ma', 'fan']) {
    this.games = [new Game(), new Game()]
    this.games.forEach((g, i) => {
      g.online = g.pvpHooks = true
      g.athleteId = athlete(athleteIds[i]).id
    })
    this.resetConditions()
    this.votes = [false, false]
    this.events = []
    this.score = [0, 0]
    this.acc = 0
    this.first = 0
    this.ready()
  }
  resetConditions() {
    this.timeout = null
    // Both local views hold the same seat objects in reverse order. Moving
    // the ball to the receiver must never transfer the striker's resources.
    const [a, b] = this.games
    for (const g of this.games) g.resetConditions()
    a.conditions[1] = b.conditions[0]
    b.conditions[1] = a.conditions[0]
  }
  ready() {
    const total = this.score[0] + this.score[1]
    this.active = this.first ^ (total >= 20 ? total : Math.floor(total / 2)) % 2
    this.games.forEach((g, i) => {
      g.score = [0, 0]
      g.level = 0
      g.server = this.active === i ? 1 : -1
      g.stopInput()
      g.ready()
      g.event = (name, value) => this.events.push([name, value, i])
    })
  }
  get current() {
    return this.games[this.active]
  }
  settle() {
    const g = this.current
    if (g.phase === 'point') {
      if (g.warning) return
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
      p.ball = turn(g.ball)
      p.samples = g.samples.map(turn)
      p.landing = turn(g.landing)
      p.note = p.feedback = ''
    }
  }
  input(i, msg) {
    const { op, v, m, yaw } = msg
    const p = this.games[i]
    if (this.timeout) return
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
    if (['over', 'point'].includes(this.current.phase)) return
    if (Number.isFinite(yaw)) p.moveYaw = clamp(yaw, -Math.PI, Math.PI)
    if (m && typeof m === 'object')
      for (const k of Object.keys(neutral))
        if (Number.isFinite(m[k])) p.motion[k] = clamp(m[k], k === 'speed' ? 0 : -1, 1)
    if (isMoveKey(v)) {
      if (op === 'down') p.keyDown(v, performance.now())
      if (op === 'up') p.keyUp(v)
    }
    if (op === 'jump' && this.current.phase === 'play') p.jump()
    if (this.active !== i) return
    if (op === 'skill') p.useSkill()
    if (op === 'conceal') p.setConcealment(v)
    // After service the receiver owns the simulation. Only that seat can
    // challenge, once before returning the first ball.
    if (op === 'challenge' && p.challenge(-1)) {
      this.games[1 - i].cards[0] = p.cards[1]
    }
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
    if (this.timeout) {
      this.timeout.remaining -= seconds
      if (this.timeout.remaining <= 0) this.timeout = null
      return
    }
    if (this.current.phase === 'over') return
    this.acc += Math.min(seconds, 0.1) * this.current.rate
    while (this.acc >= dt) {
      this.acc -= dt
      const g = this.current,
        other = this.games[1 - this.active]
      if (g.phase === 'point') {
        g.clock += dt
        // Both players' pose clocks must continue through the point break.
        for (const player of this.games) player.time += dt
        if (g.clock > 0.92 && !this.games.some(player => player.recovering)) this.ready()
        continue
      }
      if (g.phase === 'over') break
      other.time += dt
      other.move(dt, g.phase)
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
    return {
      phase,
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
      cards: p.cards,
      hideServe: p.hideServe,
      challenged: g.challenged,
      skillActive: p.skillActive,
      skillCooldown: p.skillCooldown,
      held,
      queue,
      pendingServe,
      charging,
      kind,
      human,
      step,
      special,
      cpuStyle: rival.kind,
      ai: { ...turn(rival.human), swing: turn(rival.human.swing), tossPower: rival.tossPower },
      ball: side === 1 ? g.ball : turn(g.ball),
      landing: side === 1 ? g.landing : turn(g.landing),
      score: [this.score[i], this.score[1 - i]],
      winner: this.winner === i ? 1 : -1,
      server: p.server,
      receiver: g.receiver * side,
      feedback: p.feedback,
      note: side === 1 || (g.challenged && rally === 1) ? g.note : '',
      conditions: p.conditions,
      serverCharging: g.charging !== null,
      timeout: this.timeout && {
        seat: this.timeout.seat ^ i,
        remaining: this.timeout.remaining,
        gains: [this.timeout.gains[i], this.timeout.gains[1 - i]],
      },
      voted: this.votes[i],
      requested: this.votes[1 - i],
      events: this.events
        .filter(([name, , seat]) => name !== 'reset' || seat === i)
        .map(([name, v]) => [name, name === 'point' && ended ? (this.winner === i ? 1 : -1) : v]),
    }
  }
}
