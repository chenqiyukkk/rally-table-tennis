import { Game } from '../src/game.js'
import { dt, clamp } from '../src/physics.js'
import { neutral } from '../src/motion.js'

// Only the server or current receiver advances the ball. Rotate the court
// 180 degrees at each stroke so both seats use the same right-handed controls.
function turn(p) {
  if (!p) return null
  const q = { ...p, x: -p.x, z: -p.z }
  for (const k of ['vx', 'vz', 'originX', 'originZ']) if (k in p) q[k] = -p[k]
  return q
}
export class Match {
  constructor() {
    this.games = [new Game(), new Game()]
    this.paused = [false, false]
    this.votes = [false, false]
    this.events = []
    this.score = [0, 0]
    this.acc = 0
    this.first = 0
    this.ready()
  }
  ready() {
    const total = this.score[0] + this.score[1]
    this.active = this.first ^ (total >= 20 ? total : Math.floor(total / 2)) % 2
    this.games.forEach((g, i) => {
      g.online = true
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
      this.games.forEach((p) => {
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
    const { op, v, m } = msg
    const p = this.games[i]
    if (op === 'pause') {
      this.paused[i] = v === true
      p.stopInput()
      p.charging = null
      p.queue = null
      return
    }
    if (this.paused.some(Boolean)) return
    if (this.current.phase === 'over' && op === 'charge') {
      this.votes[i] = true
      if (this.votes.every(Boolean)) {
        this.score = [0, 0]
        this.votes.fill(false)
        this.first = 1 - this.first
        this.ready()
      }
      return
    }
    if (['over', 'point'].includes(this.current.phase)) return
    if (m && typeof m === 'object')
      for (const k of Object.keys(neutral))
        if (Number.isFinite(m[k])) p.motion[k] = clamp(m[k], k === 'speed' ? 0 : -1, 1)
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(v)) {
      if (op === 'down') p.keyDown(v, performance.now())
      if (op === 'up') p.keyUp(v)
    }
    if (this.active !== i) return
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
    if (this.paused.some(Boolean) || this.current.phase === 'over') return
    this.acc += Math.min(seconds, 0.1) * this.current.rate
    while (this.acc >= dt) {
      this.acc -= dt
      const g = this.current,
        other = this.games[1 - this.active]
      if (g.phase === 'point') {
        g.clock += dt
        if (g.clock > 0.92) this.ready()
        continue
      }
      if (g.phase === 'over') break
      other.time += dt
      other.move(dt)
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
      note: side === 1 ? p.note : '',
      waiting: this.paused[1 - i],
      voted: this.votes[i],
      requested: this.votes[1 - i],
      events: this.events
        .filter(([name, , seat]) => name !== 'reset' || seat === i)
        .map(([name, v]) => [name, name === 'point' && ended ? (this.winner === i ? 1 : -1) : v]),
    }
  }
}
