import { PadReader, standardPad } from './gamepad.js'
import { stickMotion } from './touch-steps.js'

// The game uses native dialogs. Keep their normal handlers (including
// confirmation, disabled states and validation) as the only way in.
const defaults = {
  homeMenu: 'homeQuick',
  soloMenu: 'soloPractice',
  campMenu: 'campStart',
  menu: 'resume',
  matchResult: 'rematch',
  updateDialog: 'acceptUpdate',
  replayDialog: 'replayPlay',
  teamSetup: 'teamStart',
  careerVault: 'closeCareerFiles',
  careerMenu: 'careerPlay',
  partnerSetup: 'partnerStart',
  audioSettings: 'volume-master',
  replayLibrary: 'libraryRecent',
  libraryDelete: 'cancelDelete',
  landingDialog: 'playLanding',
  qualityPanel: 'qualityDone',
}
const targets =
  'button:enabled:not(.bind-key),input[type=checkbox]:enabled,input[type=range]:enabled:not([step=any]),summary,select:enabled'
function shown(node) {
  return !!node?.getClientRects().length && !node.disabled && !node.closest('[inert]')
}
function first(dialog) {
  const id = defaults[dialog.id]
  const preferred = id && document.getElementById(id)
  if (preferred && dialog.contains(preferred) && shown(preferred)) return preferred
  return [...dialog.querySelectorAll(targets)].find(shown)
}
function focus(el) {
  el?.focus({ preventScroll: true })
  el?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
}

function stepMenu(dialog, current, horizontal, vertical) {
  if (current.matches('input[type=range]')) {
    if (horizontal) {
      const before = current.value
      current.stepUp(horizontal * Math.max(1, Math.round(5 / (Number(current.step) || 1))))
      if (before !== current.value)
        for (const type of ['input', 'change']) current.dispatchEvent(new Event(type, { bubbles: true }))
      return
    }
    // A compact landscape mixer has two columns. Traverse in reading
    // order so both columns stay reachable without leaving edit mode.
    if (dialog.id === 'audioSettings') {
      const ranges = [...dialog.querySelectorAll('input[type=range]:enabled')]
      const next = ranges[ranges.indexOf(current) + vertical]
      if (next) return focus(next)
    }
  }
  const rect = current.getBoundingClientRect()
  const x = rect.left + rect.width / 2,
    y = rect.top + rect.height / 2
  let best = Infinity,
    choice
  for (const node of dialog.querySelectorAll(targets)) {
    if (node === current || !shown(node)) continue
    const box = node.getBoundingClientRect()
    const dx = box.left + box.width / 2 - x,
      dy = box.top + box.height / 2 - y
    const along = dx * horizontal + dy * vertical
    if (along < 5) continue
    const across = Math.abs(dx * vertical + dy * horizontal)
    const separate = horizontal
      ? Math.max(0, rect.top - box.bottom, box.top - rect.bottom)
      : Math.max(0, rect.left - box.right, box.left - rect.right)
    const score = along + across * 0.42 + separate * 3
    if (score < best) {
      best = score
      choice = node
    }
  }
  if (choice) focus(choice)
}

function setupMenu() {
  let previous,
    direction = '',
    repeatAt = 0
  return (dialog, input, now) => {
    if (dialog !== previous) {
      previous = dialog
      direction = ''
      if (dialog) focus(first(dialog))
    }
    if (!dialog || input.blocked) return
    const { down, x, y } = input
    const actual = document.activeElement
    if (actual?.matches('textarea,input:not([type=checkbox]):not([type=range])')) return
    if (down.includes('ShiftLeft')) {
      if (dialog.id === 'menu') document.getElementById('resume').click()
      else if (dialog.id !== 'homeMenu') {
        if (dialog.requestClose) dialog.requestClose()
        else if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close()
      }
      return
    }
    if (down.includes('Escape') && dialog.id === 'audioSettings') {
      document.getElementById('audioDone').click()
      return
    }
    if (down.includes('Escape') && defaults[dialog.id]) {
      first(dialog)?.click()
      return
    }
    let item = actual
    if (!dialog.contains(item) || !item.matches(targets) || !shown(item)) {
      item = first(dialog)
      if (!item) return
      focus(item)
    }
    if (down.includes('Space')) {
      if (item.tagName === 'SELECT') {
        const options = [...item.options].filter((o) => !o.disabled)
        const next = options[(options.indexOf(item.selectedOptions[0]) + 1) % options.length]
        if (next) {
          item.value = next.value
          item.dispatchEvent(new Event('change', { bubbles: true }))
        }
      } else item.click()
      return
    }
    const up = down.includes('KeyB'),
      right = down.includes('ArrowRight')
    const dx = Number(right) - Number(down.includes('ArrowLeft'))
    const dy = Number(down.includes('KeyT')) - Number(up)
    if (dx || dy) return stepMenu(dialog, item, dx, dy)
    const horizontal = Math.abs(x) >= Math.abs(y)
    const axis = horizontal ? x : y
    const vector = Math.abs(axis) > 0.59 ? (horizontal ? 'x' : 'y') + Math.sign(axis) : ''
    if (vector && (direction !== vector || now >= repeatAt)) {
      repeatAt = now + (vector !== direction ? 390 : 165)
      stepMenu(dialog, item, horizontal ? Math.sign(axis) : 0, horizontal ? 0 : Math.sign(axis))
    }
    direction = vector
  }
}

// Never turn a held menu button into gameplay input. The reader first
// requires a neutral sample when focus or game state changes.
export function setupGamepad({ mode, move, onAim, onButton, cancel, enter, second }) {
  const reader = new PadReader()
  let controller
  let active = false,
    steer = stickMotion(move),
    blockedUntil = 0,
    menu = setupMenu()
  function reset() {
    reader.block()
    steer = stickMotion(move)
    menu = setupMenu()
  }
  function switchDevice(enabled) {
    if (enabled === active) return
    if (active) {
      reset()
      cancel()
    }
    active = enabled
    mode(active)
    if (active) enter()
  }
  const manual = () => switchDevice(false)
  window.addEventListener(
    'keydown',
    (e) => {
      const other = second?.()
      if (other?.padIndex == null && other?.bindings.has(e.code)) return
      manual()
    },
    true,
  )
  window.addEventListener('pointerdown', manual, true)
  window.addEventListener('blur', reset)
  return {
    get active() {
      return active
    },
    get controller() {
      return controller?.connected === false ? null : controller
    },
    reset,
    poll(now, g, paused) {
      if (document.hidden || !document.hasFocus() || now < blockedUntil) return
      let pad
      try {
        const devices = navigator.getGamepads?.()
        if (devices) {
          const current = devices[reader.device]
          const reserved = second?.()?.padIndex
          const available = (p) => standardPad(p) && p.index !== reserved
          pad = available(current) ? current : Array.prototype.find.call(devices, available)
        }
      } catch {
        // Embedding sites may disable the Gamepad API entirely.
        blockedUntil = now + 5000
      }
      controller = pad
      if (!pad && reader.device == null) return
      if (reader.device != null && pad?.index !== reader.device) {
        switchDevice(false)
        reader.sample(null, now, null)
        if (!pad) return
      }
      const dialog = document.activeElement?.closest('dialog[open]') ?? document.querySelector('dialog[open]')
      const scope = dialog || (paused || g.spectating ? null : g)
      const changed = scope !== reader.screen
      const input = reader.sample(pad, now, scope)
      if (changed) steer = stickMotion(move)
      if (!active && input.active && !input.blocked) switchDevice(true)
      if (!active) return
      menu(dialog, input, now)
      if (dialog || !scope || input.blocked) return
      if (input.down.includes('Escape')) {
        onButton('Escape', true, now)
        return
      }
      if (!g.review && !g.timeout && g.diveCut == null && g.phase !== 'over') {
        steer(input.x, input.y, now, g.dash?.code)
        if (input.aim) onAim(input.aim)
      } else steer(0, 0, now, null, true)
      for (const code of input.up) onButton(code, false, now)
      for (const code of input.down) onButton(code, true, now)
    },
  }
}
