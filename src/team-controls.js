import { isMoveKey } from './game.js'
import { neutral, ViewMotion } from './motion.js'
import { padAim, PadReader, standardPad } from './gamepad.js'
import { stickMotion } from './touch-steps.js'

// Only the two tutorial page shortcuts can be shared during a doubles game.
// Assign the remaining keys once, preserving every custom action for 1P.
const keys = {
  KeyI: 'KeyW',
  KeyJ: 'KeyA',
  KeyK: 'KeyS',
  KeyL: 'KeyD',
  ArrowLeft: 'Forehand',
  ArrowRight: 'Backhand',
  ArrowUp: 'Space',
  ArrowDown: 'KeyC',
  KeyU: 'KeyQ',
  KeyO: 'KeyE',
  KeyP: 'ShiftLeft',
  KeyN: 'KeyB',
  Semicolon: 'KeyT',
}
const choices = [
  'Comma',
  'Period',
  'Slash',
  'Quote',
  'BracketLeft',
  'BracketRight',
  'Backslash',
  'KeyG',
  'KeyY',
  'KeyZ',
  'KeyX',
  'KeyB',
  'KeyH',
  'KeyM',
  'KeyV',
  'KeyR',
  'KeyT',
  ...Array.from({ length: 10 }, (_, i) => 'Digit' + i),
  ...Array.from({ length: 10 }, (_, i) => 'Numpad' + i),
]

export function secondBindings(first = () => {}) {
  const available = (key) => !first(key) || ['ArrowLeft', 'ArrowRight'].includes(first(key))
  const spare = choices.filter(available)
  return new Map(
    Object.entries(keys).map(([code, action]) => [available(code) ? code : spare.shift(), action]),
  )
}

const seat = 2
const isRacket = (key) => key === 'Forehand' || key === 'Backhand'

// One keyboard or one controller owns the second racket. Do not emulate
// DOM events or change the camera, score, or current seat on its behalf.
export class SecondPlayer {
  constructor(table, index, bindings) {
    this.table = table
    this.match = table.match
    this.player = this.match.games[seat]
    this.bindings = bindings ?? secondBindings()
    this.padIndex = Number.isSafeInteger(index) && index >= 0 ? index : null
    this.look = new ViewMotion()
    this.reader = new PadReader()
    this.held = new Set()
    this.reset()
  }
  setDevice({ padIndex, bindings }) {
    this.reset()
    this.padIndex = padIndex
    this.bindings = bindings
    this.disconnected = false
  }
  reset() {
    this.held.clear()
    this.reader.block()
    this.look.center()
    this.steer = stickMotion((code, down, now, walk, outer) => {
      this.send(down ? 'down' : 'up', code, { ...this.motion, touch: true, walk, outer })
    })
    this.motion = { ...neutral }
    this.send('pause', true)
  }
  send(op, v, m = this.motion) {
    this.match.input(seat, { op, v, m, yaw: 0 })
  }
  motionKeys() {
    const key = (k) => Number(this.held.has(k))
    const x = key('KeyD') - key('KeyA')
    const y = key('KeyW') - key('KeyS')
    const brush = key('Forehand') || key('Backhand')
    const up = brush * y * 0.54,
      across = brush * x * 0.23
    this.motion = { aim: x * 0.73, pitch: y * 0.38, up, across, speed: Math.hypot(up, across) }
  }
  advance(now = performance.now()) {
    if (this.table.paused || this.match.current.phase === 'over') return
    if (this.padIndex != null) this.motion = this.look.read(now / 1000)
    this.send('motion')
  }
  key(code, down, now) {
    const action = this.bindings.get(code)
    if (!action || this.padIndex != null) return false
    if (this.table.paused || this.held.has(action) === down) return true
    if (down) this.held.add(action)
    // Release carries the last directional stroke. A footwork-only sample
    // on the following tick must not add spin to a later unbrushed tap.
    this.motionKeys()
    this.button(action, down, now)
    if (!down) {
      this.held.delete(action)
      this.motionKeys()
      this.advance(now)
    }
    return true
  }
  pad(device, now) {
    if (this.padIndex == null) return
    if (!standardPad(device) || device.index !== this.padIndex) {
      this.reset()
      this.padIndex = null
      this.disconnected = true
      return 'lost'
    }
    if (this.table.paused) return
    const input = this.reader.sample(device, now, this.match)
    if (input.blocked) return
    if (input.down.includes('Escape')) return 'pause'
    const g = this.match.current
    if (g.review || this.match.timeout || g.phase === 'over') this.steer(0, 0, now, null, true)
    else {
      if (input.aim) padAim(this.look, input.aim)
      this.motion = this.look.read(now / 1000)
      this.steer(input.x, input.y, now, this.player.dash?.code)
    }
    for (const key of input.up) this.button(key, false, now)
    for (const key of input.down) this.button(key, true, now)
    this.advance(now)
  }
  button(code, down) {
    const m = this.match,
      g = m.current,
      p = this.player
    if (g.phase === 'over' || this.table.paused) return
    if (isMoveKey(code)) return this.send(down ? 'down' : 'up', code)
    if (isRacket(code)) return this.send(down ? 'press' : 'release', code === 'Forehand' ? 1 : -1)
    const serves = m.server === seat && ['ready', 'toss'].includes(g.phase)
    if (code === 'Space') {
      if (!down) {
        if (serves && p.charging != null) this.send('toss')
      } else if (
        g.review ||
        (m.next(m.server) === seat && (g.phase === 'toss' || (g.phase === 'play' && g.rally === 1)))
      ) {
        this.send('challenge')
      } else if (g.phase === 'play') this.send('jump')
      else if (serves && g.phase === 'ready') this.send('charge')
      return
    }
    if (!down) return
    if (code === 'KeyR') this.look.center()
    if (code === 'KeyB') this.send('conceal', !p.hideServe)
    if (code === 'KeyT') this.send('timeout')
    if (code === 'KeyC') {
      if (p.striker) this.send('armShot', 'fire')
      else this.send('skill')
    }
    if (code === 'KeyQ' || code === 'KeyE') {
      const left = code === 'KeyQ'
      if (p.striker && (g.phase === 'play' || (p.striker.curse && !serves)))
        this.send('armShot', left ? 'slice' : 'drive')
      else if (p.gojo && g.phase === 'play') this.send('gojo', left ? 'blue' : 'red')
      else this.send('cycle', left ? -1 : 1)
    }
  }
}
