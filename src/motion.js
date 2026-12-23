import { clamp, mix } from './physics.js'

// Keep the contact frames at real speed. Only the follow-through and
// recovery use the shorter clock, including on the other player's screen.
export function swingAge(swing, now) {
  const age = now - swing.time
  const impact = 0.04
  return !swing.recoveryScale || age <= impact ? age : impact + (age - impact) / swing.recoveryScale
}

// Stop at the absolute aim when returning slowly from a fast stroke.
function panToward(current, aim, step) {
  return current + clamp(aim - current, Math.min(step, 0), Math.max(step, 0))
}

// X and Y span [-1,1] across the window, positive Y is up. Times are real seconds.
// Camera tracking and the short stroke history are independent of simulation speed.
export class ViewMotion {
  constructor() {
    this.center()
  }
  center() {
    this.x = this.y = 0
    this.camera = { x: 0, y: 0 }
    this.pan = { x: 0, y: 0 }
    this.hand = { x: 0, y: 0 }
    this.anchor = this.previous ?? { x: 0, y: 0 }
    this.clearStroke()
  }
  clearStroke() {
    this.previous = null
    this.segments = []
  }
  sample(x, y, t) {
    const prev = this.previous
    this.x = clamp(x - this.anchor.x, -1, 1)
    this.y = clamp(y - this.anchor.y, -1, 1)
    if (prev && t >= prev.t) this.track(x - prev.x, y - prev.y, t, t - prev.t)
    this.previous = { x, y, t }
  }
  relative(dx, dy, t) {
    // Only aim has bounds. Brush velocity remains live even at full reach.
    this.x = clamp(this.x + dx, -1, 1)
    this.y = clamp(this.y + dy, -1, 1)
    this.track(dx, dy, t, this.previous ? t - this.previous.t : 1 / 60)
    this.previous = { x: 0, y: 0, t }
  }
  track(dx, dy, t, elapsed) {
    const duration = clamp(elapsed, 0.001, 0.055)
    this.segments.push({ t, duration, dx, dy })
    // Filter before accumulating so the camera won't chase a finished flick.
    const rate = Math.hypot(dx, dy) / clamp(elapsed, 0.001, 0.1)
    const gain = 1 / (1 + (rate / 1.35) ** 2)
    this.pan.x = panToward(this.pan.x, this.x, dx * gain)
    this.pan.y = panToward(this.pan.y, this.y, dy * gain)
    this.prune(t)
  }
  animate(seconds, motion) {
    const slow = 1 - Math.exp(-seconds / 0.085)
    const fast = 1 - Math.exp(-seconds / 0.026)
    this.camera.x = mix(this.camera.x, this.pan.x, slow)
    this.camera.y = mix(this.camera.y, this.pan.y * 0.65, slow)
    this.hand.x = mix(this.hand.x, clamp(this.x * 0.48 + motion.across, -1, 1), fast)
    this.hand.y = mix(this.hand.y, clamp(this.y * 0.42 + motion.up, -1, 1), fast)
  }
  prune(now) {
    while (this.segments.length && this.segments[0].t < now - 0.19) this.segments.shift()
  }
  // Stop at a reversal so the last cut wins over the preceding backswing.
  brush(now) {
    let delta = 0
    for (let i = this.segments.length - 1; i >= 0; i--) {
      const m = this.segments[i]
      const age = Math.max(0, now - m.t)
      if (age > 0.105) break
      if (!m.dy) continue
      if (delta * m.dy < 0 && Math.abs(delta) > 0.008) break
      const span = Math.min(m.duration, 0.105 - age)
      const w = (Math.exp(-age / 0.052) * 0.052 * (1 - Math.exp(-span / 0.052))) / m.duration
      delta += m.dy * w
    }
    return Math.sign(delta) * clamp((Math.abs(delta) - 0.016) / 0.146, 0, 1)
  }
  read(now) {
    this.prune(now)
    let x = 0,
      y = 0,
      length = 0
    // Integrate a decaying velocity kernel over each sample interval. Fast reversals
    // cancel each other; idle periods and slow camera adjustments contribute little.
    for (const m of this.segments) {
      const decay = Math.exp(-Math.max(0, now - m.t) / 0.083)
      const w = (decay * (1 - Math.exp(-m.duration / 0.083)) * 0.083) / m.duration
      x += m.dx * w
      y += m.dy * w
      length += Math.hypot(m.dx, m.dy) * w
    }
    const net = Math.hypot(x, y)
    const coherence = net / (length + 0.0001)
    const speed = clamp((net - 0.018) / 0.255, 0, 1) * Math.sqrt(coherence)
    const scale = speed / (net || 1)
    return {
      aim: clamp(this.x * 1.28, -1, 1),
      pitch: this.y,
      speed,
      across: x * scale,
      up: this.brush(now),
    }
  }
}

export function viewYaw(camera) {
  const forward = camera.getWorldDirection(camera.position.clone())
  return Math.atan2(-forward.x, -forward.z)
}

// Align just the base camera with nearby court axes. Preserve even small
// intentional turns, independently of camera shake or the receive cutaway.
export function movementYaw(camera, base = viewYaw(camera)) {
  const axis = Math.round(base / (Math.PI / 2)) * Math.PI / 2
  const u = clamp((Math.abs(base - axis) - 0.16) / 0.18, 0, 1)
  const yaw = viewYaw(camera) + (axis - base) * (1 - u * u * (3 - 2 * u))
  return Math.atan2(Math.sin(yaw), Math.cos(yaw))
}

export const diveTiming = { cut: 1.05, plant: 0.3, turn: 0.47, rise: 1.15, push: 1.22, ready: 1.42 }

// The cut shows contact through the palm plant. Continue from that pose
// without replaying the fall or shortening the striker's recovery penalty.
export function divePoseTime(player, now, cut) {
  const swing = player.swing
  if (swing?.label !== '倒地爆冲') return now
  const { turn, push } = diveTiming
  if (cut != null) return swing.time + turn * clamp(cut / diveTiming.cut, 0, 1) ** 1.35
  return now + turn * clamp(1 - (now - swing.time) / push, 0, 1)
}

// Integrate two overlapping angular velocities. The follow-through starts
// the turn on the way down. Pushing off the palm accelerates the same arc.
function diveAngle(age) {
  const ramp = (a, b) => {
    const t = clamp((age - a) / (b - a), 0, 1)
    return (b - a) * t * t * 0.5 + Math.max(0, age - b)
  }
  const arc = (a, b, c, d) => (ramp(a, b) - ramp(c, d)) / ((c + d - a - b) / 2)
  const carry = arc(0.036, 0.226, 0.414, 0.684)
  const sweep = arc(0.384, 0.672, 0.902, diveTiming.rise)
  // About 46 degrees from the forehand, the rest from the leg sweep.
  return age >= diveTiming.rise ? Math.PI * 2 : 0.8 * carry + (Math.PI * 2 - 0.8) * sweep
}

export function divePose(age) {
  const ease = (from, to) => {
    const u = clamp((age - from) / (to - from), 0, 1)
    return u * u * (3 - 2 * u)
  }
  const { plant, rise, ready } = diveTiming
  const spin = diveAngle(age)
  return {
    spin,
    palmTurn: diveAngle(plant + 0.048) - spin,
    drop: ease(0.015, plant + 0.052) * (1 - ease(rise - 0.04, ready)),
    brace: ease(0.06, plant) * (1 - ease(plant + 0.108, 0.615)),
    split: ease(0.012, plant + 0.006) * (1 - ease(rise, ready - 0.018)),
    tuck: ease(plant + 0.032, 0.673),
    gather: ease(plant + 0.042, 0.56),
    sweep: Math.sin(spin / 2),
    trailLift: Math.sin(Math.PI * ease(rise - 0.171, rise + 0.089)),
  }
}

// Rotate locally so the old optical centre projects to (-x,-y).
export function turnView(camera, look, sensitivity = 1) {
  const scale = sensitivity * Math.tan((camera.fov * Math.PI) / 360)
  const dx = look.x * scale * camera.aspect,
    dy = look.y * scale
  camera.rotateY(-Math.atan2(dx, Math.hypot(1, dy)))
  camera.rotateX(Math.atan(dy))
}
export const neutral = { aim: 0, pitch: 0, speed: 0, across: 0, up: 0 }
export const styles = [
  { name: '侧身发球', hand: 1, offset: 0.445, yaw: -Math.PI / 2, start: -0.945 },
  { name: '反手发球', hand: -1, offset: -0.185, yaw: 0.33, start: 0.03 },
  { name: '勾手发球', hand: 1, offset: 0.255, yaw: -Math.PI / 2, start: -0.56 },
  { name: '砍式发球', hand: 1, offset: 0.31, yaw: -0.78, start: -0.57 },
]
export const tossHeight = (charge) => 0.22 + 1.42 * charge ** 1.45
export const zone = { min: 1.035, max: 1.355, ideal: 1.135 }

export const brushThreshold = 0.14
export function serviceStroke(kind, charge, height, y, motion = neutral, hand = styles[kind].hand, direction = 1) {
  const timing = clamp(1 - Math.abs(y - zone.ideal) * 2.35, 0.45, 1)
  const power = clamp(0.24 + 0.53 * charge + 0.48 * motion.speed, 0, 1)
  const friction = (65 + power * 93) * (1 + 0.34 * Math.sqrt(height / 1.64)) * (0.68 + 0.32 * timing)
  // A deliberate brush overrides the usual blade path of the chosen stance.
  // Soft saturation keeps high tosses distinguishable even on a fast swipe.
  const brush = (base, axis, knee) => {
    const raw = friction * mix(base, Math.sign(axis), Math.abs(axis))
    const excess = Math.max(0, Math.abs(raw) - knee)
    return raw - Math.sign(raw) * excess * 0.73
  }
  const top = brush(0, motion.up, 131)
  const side = brush(-direction * hand * 0.19, motion.across, 97)
  const depth = clamp(0.52 + 0.66 * power + 0.16 * motion.pitch + top * 0.00165, 0.42, 1.27)
  return { hand, top, side, power, depth, aim: motion.aim * 0.605, timing }
}

export function spinName(top, side) {
  const horizontal = Math.abs(side) > 23 ? (side > 0 ? '右侧' : '左侧') : ''
  const vertical = Math.abs(top) > 19 ? (top > 0 ? '上' : '下') : ''
  return horizontal || vertical ? horizontal + vertical + '旋' : '弱旋'
}

// Residual incoming rotation at the rubber after bounce. The lift used to
// absorb underspin depends on the player's action, contact quality and brush.
export function receiveEffect(b, power, motion, fit, s, randomSpin = false) {
  const down = Math.max(0, -b.top - 33)
  const up = Math.max(0, b.top - 40)
  if (randomSpin) {
    // A full charge alone cannot cancel a late spin change. Brush against
    // the vertical kick and aim against the lateral drift on the first return.
    const grip = 1 - 0.2 * fit - 0.12 * power
    const kick = clamp(up * 0.022 - down * 0.08, -2.2, 1.72)
    const counter = clamp(-Math.sign(kick) * motion.up / 0.75, -0.5, 1)
    return { dx: b.side * s * 0.029 * grip, dy: kick * grip * (1 - counter) }
  }
  const absorb = clamp(0.17 + 0.72 * power + 0.43 * motion.up + 0.23 * fit, 0, 1)
  const lift = Math.min(1.82, down * 0.14) * (1 - absorb)
  const rebound = up * 0.013 * (1 - clamp(0.36 + power * 0.55 - motion.up * 0.28, 0, 1))
  return { dy: rebound - lift, dx: b.side * s * 0.009 * (1 - absorb * 0.78) }
}
