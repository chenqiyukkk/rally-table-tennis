import { actionFor, bindingLabel } from './keybindings.js'

// Pointer lock and OS gestures can revoke a pointer in the middle of a
// trusted event. The window-level up/cancel listeners still work without
// capture, so a rejected capture should never abort the input handler.
export function captureCourtPointer(court, event) {
  if (!event.isTrusted) return
  try {
    court.setPointerCapture?.(event.pointerId)
  } catch (error) {
    if (error.name !== 'InvalidStateError' && error.name !== 'NotFoundError') throw error
  }
}

// Pointer lock is asynchronous. Keep the desired state separate from the actual
// lock so a late grant cannot recapture the mouse over a menu or after Alt+Tab.
export function courtPointer(court, look, { onAim, onEscape, touchMode, playable, onPress, onRelease, onCancel, onDown, onUp }) {
  const hint = document.getElementById('pointerHint')
  const reticle = document.getElementById('reticle')
  const locked = () => document.pointerLockElement === court
  let active = false,
    alt = false,
    pending = false,
    observedLock = false,
    exiting = false
  let fallback = !court.requestPointerLock
  const mouse = new Map()
  const strokes = new Map()

  function enter() {
    if (active && (locked() || pending)) return
    active = true
    sync()
  }
  // A primary and alternate binding share one stroke. Only the source
  // starting it can release it, even with two buttons down simultaneously.
  function press(source) {
    const hand = source === 'Forehand' ? 1 : -1
    if (strokes.has(hand)) return
    strokes.set(hand, source)
    enter()
    onPress(hand)
  }
  function release(source, time) {
    const hand = source === 'Forehand' ? 1 : -1
    if (strokes.get(hand) !== source) return
    strokes.delete(hand)
    if (playable() && !alt) onRelease(hand, time / 1000)
  }

  // Shield the court from page-level gesture handlers. Browser-native
  // gestures may run outside the page, so F never synthesizes a mouse event.
  function consume(e) {
    e.preventDefault()
    e.stopPropagation()
  }
  function abortMouse(e) {
    if (!mouse.size) return
    look.clearStroke()
    for (const code of mouse.values()) {
      const hand = code === 'Forehand' ? 1 : -1
      if (strokes.get(hand) === code) {
        strokes.delete(hand)
        onCancel(hand)
      } else onUp(e, code, true)
    }
    mouse.clear()
  }
  for (const type of ['contextmenu', 'auxclick']) {
    window.addEventListener(type, e => {
      if (!alt && e.composedPath().includes(court) && (type === 'contextmenu' || actionFor('Mouse' + e.button))) consume(e)
    }, true)
  }
  if (!touchMode) {
    window.addEventListener('pointerdown', e => {
      if ((e.button !== 2 && !actionFor('Mouse' + e.button)) || alt || !playable() || !e.composedPath().includes(court)) return
      // Cancelling pointerdown would suppress mouse events needed for
      // relative motion and simultaneous left/right button changes.
      e.stopPropagation()
      // Chrome can reject capture after a serve requests pointer lock but
      // before pointerlockchange exposes the new lock to the document.
      if (!pending && !exiting && !document.pointerLockElement) captureCourtPointer(court, e)
    }, true)
    window.addEventListener('mousedown', e => {
      if (alt || !playable() || !e.composedPath().includes(court)) return
      const code = actionFor('Mouse' + e.button)
      if (!code || mouse.has(e.button)) return
      if (e.button !== 0) consume(e)
      else e.preventDefault()
      mouse.set(e.button, code)
      onDown(e, code)
    }, true)
    // A multi-button drag may only emit mouseup for the first button
    // released. A normal drag can deliver both events, but releases once.
    for (const type of ['pointerup', 'mouseup']) {
      window.addEventListener(type, e => {
        const code = mouse.get(e.button)
        if (e.button === 2 && !alt && e.composedPath().includes(court)) consume(e)
        if (!code) return
        if (e.button !== 0) consume(e)
        mouse.delete(e.button)
        onUp(e, code)
      }, true)
    }
    court.addEventListener('pointercancel', e => {
      if (e.pointerType !== 'touch') abortMouse(e)
    })
    court.addEventListener('lostpointercapture', e => {
      if (e.pointerType !== 'touch' && fallback && !pending && !locked()) abortMouse(e)
    })
  }

  function display() {
    reticle.hidden = !locked() || alt || !active
    court.classList.toggle('free', alt)
    hint.textContent = alt
      ? '松开 Alt 返回比赛'
      : !reticle.hidden
        ? '按住 Alt 显示鼠标'
        : fallback
          ? '普通鼠标模式 · 点击场地重试锁定'
          : '点击场地或按' + bindingLabel('Space') + '锁定鼠标'
  }
  function denied() {
    if (!pending) return
    pending = false
    // A retry while already unlocked must keep the absolute start
    // position, or a one-event flick is mistaken for a stationary shot.
    if (!fallback) look.clearStroke()
    fallback = true
    display()
  }
  function sync() {
    if (touchMode) return
    if (!active || alt) {
      if (locked() && !exiting) {
        exiting = true
        document.exitPointerLock()
      }
    } else if (!locked() && !pending && !exiting && court.requestPointerLock) {
      pending = true
      try {
        court.requestPointerLock()?.catch(denied)
      } catch {
        denied()
      }
    }
    display()
  }
  document.addEventListener('pointerlockerror', denied)
  document.addEventListener('pointerlockchange', () => {
    // Both a grant and a rapid Alt release can be queued before either
    // notification runs. Both report the current lock. Do not interpret
    // the same unlock as Escape a second time
    // or forget the replacement request made during the first callback.
    if (locked()) {
      if (!observedLock) look.clearStroke()
      observedLock = true
      pending = false
      fallback = false
    } else {
      if (!observedLock && !exiting) return
      const escaped = observedLock && active && !alt && !exiting
      observedLock = exiting = pending = false
      look.clearStroke()
      if (escaped) onEscape()
    }
    sync()
  })
  court.addEventListener('mousemove', (e) => {
    if (active && !alt && (e.buttons & 2)) consume(e)
    if (!active || alt || !locked() || (!e.movementX && !e.movementY)) return
    look.relative((2 * e.movementX) / innerWidth, (-2 * e.movementY) / innerHeight, e.timeStamp / 1000)
    onAim()
  })
  court.addEventListener('pointerleave', () => {
    if (!touchMode && !locked()) look.clearStroke()
  })
  court.addEventListener('pointermove', (e) => {
    if (active && !alt && (e.buttons & 2)) consume(e)
    if (touchMode || !active || alt || locked() || !fallback) return
    const batch = e.getCoalescedEvents?.() || []
    for (const pt of batch.length ? batch : [e])
      look.sample((pt.clientX * 2) / innerWidth - 1, 1 - (pt.clientY * 2) / innerHeight, pt.timeStamp / 1000)
    onAim()
  })
  display()
  return {
    get free() {
      return alt
    },
    enter, press, release,
    holdAlt(held, event) {
      if (alt === held) return
      if (held) abortMouse(event)
      alt = held
      strokes.clear()
      look.clearStroke()
      sync()
    },
    leave() {
      active = alt = false
      strokes.clear()
      mouse.clear()
      look.clearStroke()
      sync()
    },
  }
}
