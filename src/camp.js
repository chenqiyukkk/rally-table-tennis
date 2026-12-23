import { Game } from './game.js'
import { blank, drive, predict, L, W } from './physics.js'
import { spinName } from './motion.js'
import { shortDepth, longDepth } from './tactics.js'

// Rows are measured from the net on either side. Left/right always refer to the player.
const edges = [0, shortDepth, longDepth, L]
export const zones = Array.from({ length: 9 }, (_, id) => {
  const row = Math.floor(id / 3),
    col = id % 3
  return {
    name: ['左', '中', '右'][col] + ['短', '半长', '长'][row],
    x: (col - 1) * ((2 * W) / 3),
    z: (edges[row] + edges[row + 1]) / 2,
    width: (2 * W) / 3,
    depth: edges[row + 1] - edges[row],
    row,
  }
})
export function landingZone({ x, z }) {
  const depth = Math.abs(z)
  return (depth < edges[1] ? 0 : depth < edges[2] ? 3 : 6) + (x < -W / 3 ? 0 : x > W / 3 ? 2 : 1)
}

export const spins = [
  { label: '不转', top: 0, side: 0 },
  { label: '上旋', top: 76, side: 0 },
  { label: '下旋', top: -89, side: 0 },
  { label: '左侧旋', top: 0, side: -48 },
  { label: '右侧旋', top: 0, side: 48 },
  { label: '左侧上旋', top: 58, side: -35 },
  { label: '右侧上旋', top: 58, side: 35 },
  { label: '左侧下旋', top: -64, side: -35 },
  { label: '右侧下旋', top: -64, side: 35 },
]
export const outlet = blank(0, 1.31, -L - 0.01)
export function machineBall(zone, spin, speed) {
  const { x, row } = zones[zone]
  const { top, side } = spins[spin]
  // Leave extra flight time for the rising force of backspin on a short ball.
  const time = speed === 3 ? 1.12 : top < 0 && row === 0 ? [0.67, 0.57, 0.42][speed] : [0.58, 0.455, 0.33][speed]
  return drive(outlet, x * 0.85, [0.33, 0.78, 1.14][row], time, top, side, 0.028)
}

export class Camp extends Game {
  constructor(settings, event) {
    super(event)
    this.training = true
    this.settings = { ...settings }
    this.machine = settings.mode === 'machine'
    this.server = this.machine ? -1 : 1
    this.kind = settings.kind
    this.attempts = this.valid = this.hits = this.streak = this.best = 0
    this.arm()
  }
  get baseRate() {
    return this.machine ? 0.72 : super.baseRate
  }
  get done() {
    return this.attempts >= this.settings.count
  }
  get targeted() {
    return !this.machine && this.settings.zone >= 0
  }
  arm() {
    const player = this.human
    this.ready()
    this.spot = null
    if (!this.machine) return
    // Keep footwork continuous, even when a new ball is loaded.
    if (this.attempts) this.human = player
    else this.human.z = 1.92
    this.human.jumpAt = null
    const { zone, spin, speed } = this.settings
    this.feedZone =
      zone === -2
        ? this.attempts % 2
          ? 6
          : 8
        : zone === -1
          ? Math.floor(Math.random() * zones.length)
          : zone
    this.feedSpin = spin === -1 ? Math.floor(Math.random() * spins.length) : spin
    this.loaded = machineBall(this.feedZone, this.feedSpin, speed)
    this.ball = { ...outlet }
  }
  beginToss() {
    if (this.done) return
    if (this.phase === 'point') this.arm()
    if (this.phase !== 'ready') return
    if (!this.machine) return super.beginToss()
    this.ball = { ...this.loaded }
    this.phase = 'play'
    this.clock = this.elapsed = 0
    this.receiver = this.remaining = this.rally = 1
    this.last = '发球机'
    this.spin = spins[this.feedSpin].label
    const path = predict(this.ball, 1, 1)
    this.landing = path.landing
    this.samples = path.samples
    this.event('feed')
  }
  point(winner, cause) {
    if (!this.machine && cause === '回球出界') cause = '发球出界'
    const valid = winner === 1 && this.receiver === -1 && this.remaining === 0
    this.attempts++
    this.spot = valid ? { x: this.ball.x, z: this.ball.z } : null
    const zone = valid ? landingZone(this.spot) : null
    const success = valid && (!this.targeted || zone === this.settings.zone)
    if (valid) this.valid++
    if (success) this.hits++
    this.streak = success ? this.streak + 1 : 0
    this.best = Math.max(this.best, this.streak)
    this.outcome = !valid
      ? cause
      : this.targeted
        ? success
          ? '命中目标'
          : '上台 · 未命中'
        : this.machine
          ? '回球上台'
          : '发球上台'
    const stroke = this.launch?.stroke
    const detail = stroke
      ? spinName(stroke.top, stroke.side) +
        ' · ' +
        Math.round(Math.hypot(stroke.top, stroke.side) / (2 * Math.PI)) +
        ' 转/秒'
      : this.machine
        ? this.last
        : '抛球后点击鼠标击球'
    this.cause = (valid ? zones[zone].name + ' · ' : '') + detail
    this.phase = 'point'
    this.clock = 0
    this.held = this.queue = this.pendingServe = this.landing = null
    this.human.wind = 0
    this.event('point', success ? 1 : -1)
  }
  tick(t) {
    if (this.phase === 'over') return
    if (this.phase === 'point') {
      this.time += t
      this.clock += t
      if (this.machine && !this.done) this.move(t)
      const auto = this.machine && this.settings.interval > 0
      const delay = this.done ? 1.1 : auto ? this.settings.interval : 1.35
      if (this.clock < delay * this.rate) return
      if (this.done) this.phase = 'over'
      else {
        this.arm()
        if (auto) this.beginToss()
      }
      return
    }
    if (this.machine && this.phase === 'ready') {
      this.time += t
      this.move(t)
      return
    }
    super.tick(t)
    // A valid serve needs both bounces. A let is a replay and costs no ball.
    if (this.phase === 'point' && this.warning) {
      this.outcome = '擦网重发'
      this.cause = '本球不计次数'
    }
    if (this.phase === 'play' && this.receiver === -1 && !this.remaining) this.point(1)
  }
}
