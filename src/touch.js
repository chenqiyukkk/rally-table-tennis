// A narrow desktop window still uses the mouse. The URL override also lets a
// player with both a touchscreen and a trackpad choose the input they want.
export function touchEnabled() {
  const mode = new URLSearchParams(location.search).get('touch')
  if (mode === '1' || mode === '0') return mode === '1'
  return matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches)
}

// Broad cardinal sectors and a little hysteresis avoid repeating key-downs
// (which would arm a dash) as a thumb wanders along a diagonal boundary.
export function stickKeys(x, y, previous = []) {
  const length = Math.hypot(x, y)
  if (length < (previous.length ? 0.15 : 0.24)) return []
  const keys = []
  const horizontal = x > 0 ? 'KeyD' : 'KeyA'
  const vertical = y > 0 ? 'KeyS' : 'KeyW'
  if (Math.abs(x) > length * (previous.includes(horizontal) ? 0.31 : 0.45)) keys.push(horizontal)
  if (Math.abs(y) > length * (previous.includes(vertical) ? 0.31 : 0.45)) keys.push(vertical)
  return keys
}

// The outer ring is a shortcut for the same tap + hold as the keyboard.
// Only the simulation can confirm a dash, after its usual 120 ms hold.
export function stickMotion(move) {
  let keys = [], outer = null, tap = null
  return (x, y, time, dash, cancelled = false) => {
    const next = stickKeys(x, y, keys)
    const single = next.length === 1 ? next[0] : null
    const sideways = single === 'KeyA' || single === 'KeyD'
    const edge = sideways && Math.abs(x) >= (single === outer ? .66 : .92) ? single : null
    // A genuine second push starts in neutral. Rolling through diagonals
    // or returning from the outer ring must not count as a second tap.
    const twice = !keys.length && single && tap === single
    if (!keys.length && next.length) tap = single
    if (cancelled || edge || (next.length && tap !== single)) tap = null
    const restart = code => edge !== outer && (code === outer || (code === edge && dash !== edge))
    for (const code of keys) {
      if (!next.includes(code) || restart(code)) move(code, false, time)
    }
    for (const code of next) {
      if (keys.includes(code) && !restart(code)) continue
      if (code === edge) {
        // Make a fresh tap even when a long parallel step preceded this push.
        move(code, true, time, true)
        move(code, false, time)
      }
      move(code, true, time, code !== edge && !twice)
    }
    keys = next
    outer = edge
    return !!edge
  }
}

// Touches are independent: the finger holding the serve is the only one
// allowed to toss, and a stroke keeps its hand even outside the button.
export function setupTouch({ playable, control, move, brush, cancel, center, wheel, unlock }) {
  const $ = id => document.getElementById(id)
  const layer = $('touchControls'), court = $('court')
  const thumb = $('touchThumb'), arrow = $('touchFlick')
  const pad = $('touchStick'), step = $('touchStep')
  const steer = stickMotion(move)
  let game
  const active = new Map()
  const hands = { touchForehand: 1, touchBackhand: -1 }
  const buttons = ['touchStick', 'touchForehand', 'touchBackhand', 'touchCrouch',
    'touchJump', 'touchCenter', 'start', 'lessonFeed']
  function stick(p, e) {
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    const scale = .66 * Math.min(1, p.radius / (Math.hypot(dx, dy) || 1))
    thumb.style.transform = `translate(${dx * scale}px,${dy * scale}px)`
    const edge = steer(dx / p.radius, dy / p.radius, e.timeStamp, game?.dash?.code)
    pad.classList.toggle('is-outer', edge)
  }
  function start(e) {
    if (!playable() || e.button !== 0) return
    e.preventDefault()
    const button = e.currentTarget, id = button.id
    for (const p of active.values()) if (p.id === id) return
    // The serve and lesson buttons disappear while charging. Capture on the
    // permanent canvas parent so hiding them cannot lose the eventual release.
    if (e.isTrusted) court.setPointerCapture(e.pointerId)
    const p = { id, button, x: e.clientX, y: e.clientY, hand: hands[id] }
    active.set(e.pointerId, p)
    button.classList.add('is-pressed')
    unlock()
    if (id === 'touchStick') {
      const r = button.getBoundingClientRect()
      p.radius = r.width / 2
      p.x = r.left + p.radius
      p.y = r.top + p.radius
      stick(p, e)
    } else if (id === 'touchCrouch') move('ShiftLeft', true, e.timeStamp)
    else if (id === 'touchJump') control('jump')
    else if (id === 'touchCenter') p.wheel = wheel.touchStart()
    else if (id === 'start' || id === 'lessonFeed') control('charge')
    else if (p.hand) control('press', p.hand)
  }
  function slide(p, e) {
    if (p.id === 'touchStick') return stick(p, e)
    if (p.wheel) return wheel.touchMove(e.clientX - p.x, e.clientY - p.y)
    if ((!p.hand && p.id !== 'court') || wheel.active) return
    const samples = e.getCoalescedEvents?.()
    for (const point of samples?.length ? samples : [e]) {
      const dx = point.clientX - p.x, dy = point.clientY - p.y
      // Filter contact jitter, retaining small deltas until they add up.
      if (Math.hypot(dx, dy) < (p.moved ? 1 : 3)) continue
      p.moved = true
      p.x = point.clientX
      p.y = point.clientY
      // Equal distances produce equal spin on either axis, in both orientations.
      const scale = Math.max(164, Math.min(260, Math.min(innerWidth, innerHeight) * 0.48))
      brush(dx / scale, -dy / scale, point.timeStamp / 1000)
    }
  }
  function finish(pointerId, aborted, time) {
    const p = active.get(pointerId)
    if (!p) return
    active.delete(pointerId)
    p.button.classList.remove('is-pressed')
    if (court.hasPointerCapture(pointerId)) court.releasePointerCapture(pointerId)
    if (p.id === 'touchStick') {
      thumb.style.transform = ''
      pad.classList.remove('is-outer')
      steer(0, 0, time, null, aborted)
    } else if (p.id === 'touchCrouch') move('ShiftLeft', false, time)
    else if (p.id === 'touchCenter') {
      if (aborted) wheel.cancel()
      else if (p.wheel) wheel.touchEnd()
      else center()
    } else if (p.id === 'start' || p.id === 'lessonFeed' || p.hand) {
      if (aborted) cancel(p.hand)
      else if (p.hand) control('release', p.hand, time / 1000)
      else control('toss')
    }
  }
  function reset() {
    for (const id of active.keys()) finish(id, true, performance.now())
    steer(0, 0, performance.now(), null, true)
    pad.classList.remove('is-fast')
    step.textContent = '轻推并步'
    arrow.hidden = true
  }
  for (const id of [...buttons, 'court']) {
    const surface = $(id)
    surface.addEventListener('pointerdown', start)
    // Pointer events own these surfaces. Suppress the compatibility tap: a
    // modal can open under a held thumb and receive a click on "restart".
    surface.addEventListener('touchstart', e => e.preventDefault(), { passive: false })
  }
  // Browsers often omit a secondary finger's click while a stick or a
  // stroke is held. Keep the normal click handlers as the single action path.
  for (const id of ['skillButton', 'challengeServe', 'timeoutButton', 'prev', 'next',
    'pause', 'sound', 'view', 'help', 'campEdit', 'hookOption']) {
    const button = $(id)
    button.addEventListener('touchstart', e => {
      if (e.touches.length < 2 || !active.size) return
      e.preventDefault()
      button.click()
    }, { passive: false })
  }
  window.addEventListener('pointermove', e => {
    const p = active.get(e.pointerId)
    if (p && playable()) slide(p, e)
  })
  window.addEventListener('pointerup', e => {
    const p = active.get(e.pointerId)
    if (!p) return
    const live = playable()
    if (live && p.id !== 'touchStick') slide(p, e)
    finish(e.pointerId, !live, e.timeStamp)
  })
  for (const type of ['pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, e => finish(e.pointerId, true, e.timeStamp))
  }
  window.addEventListener('blur', reset)
  window.addEventListener('pagehide', reset)
  window.addEventListener('resize', reset)
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset() })
  return {
    reset,
    update(g) {
      game = g
      const blocked = !playable()
      if (layer.hidden !== blocked) layer.hidden = blocked
      if (blocked) {
        if (active.size) reset()
        return
      }
      // In PvP this is the server's step, including recovery and crouch.
      const label = g.phase === 'point' || g.step === '准备姿势' ? '轻推并步' : g.step
      if (step.textContent !== label) {
        step.textContent = label
        pad.classList.toggle('is-fast', label === '交叉步' || label === '快速退台' || label === '上步抢攻')
      }
      const { up, across } = g.motion
      const force = Math.hypot(up, across)
      const show = force > 0.12
      if (arrow.hidden === show) arrow.hidden = !show
      if (show) {
        arrow.style.transform = `rotate(${Math.atan2(across, up)}rad)`
        arrow.style.opacity = Math.min(1, 0.45 + force)
      }
    },
  }
}
