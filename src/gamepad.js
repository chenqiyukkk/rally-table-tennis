import { clamp } from './physics.js'

// Only use the browser's standard mapping. Unknown HID layouts can put a
// trigger on an axis that sits at -1, which could move a player on its own.
export function standardPad(pad) {
  return (
    !!pad &&
    pad.connected !== false &&
    pad.mapping === 'standard' &&
    pad.axes?.length >= 4 &&
    pad.buttons?.length >= 16
  )
}

const codes = [
  'Space',
  'ShiftLeft',
  'KeyR',
  'KeyC',
  'KeyQ',
  'KeyE',
  'Backhand',
  'Forehand',
  'KeyV',
  'Escape',
  null,
  null,
  'KeyB',
  'KeyT',
  'ArrowLeft',
  'ArrowRight',
]
const axis = (value) => (Number.isFinite(value) ? clamp(value, -1, 1) : 0)
const dead = 0.19

function buttons(pad, previous) {
  let bits = 0
  for (let i = 0; i < codes.length; i++) {
    const button = pad.buttons[i],
      mask = 1 << i
    if (!codes[i] || !button) continue
    const threshold = previous & mask ? 0.18 : 0.43
    if (button.pressed || button.value >= threshold) bits |= mask
  }
  return bits
}

// Remove the radial dead zone and allow the full square of table targets
// on controllers with a circular stick gate.
function aimXY(x, y) {
  const radius = Math.hypot(x, y)
  if (radius < dead) return { x: 0, y: 0, r: 0 }
  const r = clamp((radius - dead) / (0.96 - dead), 0, 1)
  const edge = Math.max(Math.abs(x), Math.abs(y))
  return { x: (x / edge) * r, y: (y / edge) * r, r }
}

// A stick snapping back is not an opposite stroke. The last placement
// stays pinned until the player aims again or presses X to center.
function brushSample(state, next, now) {
  const prev = state.right
  const span = clamp((now - state.time) / 1000, 1 / 240, 0.08)
  state.time = now
  state.right = next
  if (!next.r) {
    state.recoil = false
    return null
  }
  const reverse = prev.x * next.x + prev.y * next.y < 0
  if (reverse) state.recoil = false
  else if ((prev.r - next.r) / span > 1.65) state.recoil = true
  if (state.recoil) {
    if (next.r <= prev.r + 0.045) return null
    state.recoil = false
  }
  const dx = next.x - prev.x,
    dy = next.y - prev.y
  const speed = Math.hypot(dx, dy) / span
  if (speed < 0.01) return null
  const k = 0.39 * clamp((speed - 1) / 2, 0, 1)
  return { x: next.x, y: next.y, dx: dx * k, dy: dy * k, t: now / 1000, span }
}

export function padAim(look, a) {
  look.x = a.x / 1.28
  look.y = a.y
  look.pan.x = 0.48 * a.x
  look.pan.y = 0.4 * a.y
  if (a.dx || a.dy) look.track(a.dx, a.dy, a.t, a.span, false)
}

export class PadReader {
  constructor() {
    this.block()
  }
  block() {
    this.blocked = true
    this.held = 0
    this.right = { x: 0, y: 0, r: 0 }
    this.recoil = false
  }
  sample(pad, now, screen) {
    if (!standardPad(pad)) {
      const lost = this.device != null
      this.device = null
      this.block()
      return { lost, active: false, blocked: true, down: [], up: [], aim: null }
    }
    if (this.device !== pad.index || this.screen !== screen) {
      this.block()
      this.device = pad.index
      this.screen = screen
    }
    const x = axis(pad.axes[0]),
      y = axis(pad.axes[1])
    const right = aimXY(axis(pad.axes[2]), -axis(pad.axes[3]))
    const current = buttons(pad, this.held)
    const active = !!current || Math.hypot(x, y) > 0.22 || right.r > 0
    const down = [],
      up = []
    if (this.blocked) {
      this.blocked = active
      this.time = now
      return { active, blocked: active, down, up, x: 0, y: 0, aim: null }
    }
    const change = current ^ this.held
    for (let i = 0; i < codes.length; i++) {
      if (change & (1 << i)) (current & (1 << i) ? down : up).push(codes[i])
    }
    this.held = current
    return { active, blocked: false, down, up, x, y, aim: brushSample(this, right, now) }
  }
}
