import { stickMotion } from './touch-steps.js'
import { touchStrokeScale } from './motion.js'
import { myServe, myReturn } from './doubles.js'
import { setupTiltPanel } from './tilt-panel.js'
import { setTouchScheme } from './touch-copy.js'
import { swipeBoundary } from './touch-layout.js'
import { captureCourtPointer } from './pointer.js'
export { stickKeys, stickMotion } from './touch-steps.js'

// A narrow desktop window still uses the mouse. The URL override also lets a
// player with both a touchscreen and a trackpad choose the input they want.
export function touchEnabled() {
  const mode = new URLSearchParams(location.search).get('touch')
  if (mode === '1' || mode === '0') return mode === '1'
  return matchMedia('(pointer: coarse)').matches ||
    (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches)
}

const serveHold = 350
const flatHold = 120

// Touches are independent: the finger holding the serve is the only one
// allowed to toss, and a stroke keeps its hand even outside the button.
export function setupTouch({ playable, control, move, brush, cancel, center, sample, wheel, unlock, viewport }) {
  const $ = id => document.getElementById(id)
  const layer = $('touchControls'), court = $('court')
  const thumb = $('touchThumb'), arrow = $('touchFlick')
  const pad = $('touchStick'), step = $('touchStep')
  const moveLabel = pad.getAttribute('aria-label')
  const steer = stickMotion(move)
  const active = new Map()
  let game, quick, flick
  const tilt = setupTiltPanel((enabled, split) => {
    reset()
    center()
    setTouchScheme(enabled, split)
  })
  const hands = { touchForehand: 1, touchBackhand: -1 }
  const buttons = ['touchStick', 'touchForehand', 'touchBackhand', 'touchCrouch',
    'touchJump', 'touchCenter', 'start', 'lessonFeed']
  function stick(p, e) {
    const dx = e.clientX - p.x, dy = e.clientY - p.y
    if (p.aiming) {
      // The placement circuit needs no footwork. Keep aim independent of
      // the swipe that starts the toss and supplies spin with the other thumb.
      if (!game?.precision || (game.phase !== 'ready' && game.phase !== 'toss')) return
      const axis = n => Math.abs(n) < .12 ? 0 : Math.max(-1,Math.min(1,n))
      game.touchAim = { aim:axis(dx/(p.radius*.86)), pitch:axis(-dy/(p.radius*.74)) }
      // The thumb is 46% of the pad. A relative offset keeps the pin
      // on the same corner when phone orientation or control size changes.
      const size = 62 / Math.max(1,Math.hypot(game.touchAim.aim,game.touchAim.pitch))
      thumb.style.transform = `translate(${game.touchAim.aim * size}%,${-game.touchAim.pitch * size}%)`
      return
    }
    const scale = .66 * Math.min(1, p.radius / (Math.hypot(dx, dy) || 1))
    thumb.style.transform = `translate(${dx * scale}px,${dy * scale}px)`
    const edge = steer(dx / p.radius, dy / p.radius, e.timeStamp, game?.dash?.code)
    pad.classList.toggle('is-outer', edge)
  }
  function canServe(g) {
    // A serve lesson waits on its last result until the next attempt.
    return g && myServe(g) && !g.done && !g.shouting && (g.phase === 'ready' ||
      (g.phase === 'point' && g.currentLesson?.serve != null))
  }
  function press(p) {
    if (p.pressed || !playable() || wheel.active) return
    if (p.split && !p.quick && game.phase !== 'play' && game.phase !== 'toss') return
    p.pressed = true
    control('press', p.hand)
  }
  function toss(p) {
    if (!playable() || !canServe(game) || quick !== p || p.pressed) return
    control('toss')
    press(p)
  }
  // A swipe is one command. Keep its brush through the assisted toss or
  // queued contact, even when the sensor sends movement between packets.
  function retain(p, time) {
    if (!(p.split || p.quick)) return
    const serving = p.quick || (game.phase === 'toss' && myServe(game))
    if (!serving && (game.phase !== 'play' || !myReturn(game))) return
    const motion = sample(time)
    if (!motion.speed && !motion.up && !motion.across) return
    flick = { motion, serving, rally: game.rally, until: time + (serving ? 3 : 1.2) }
  }
  function sampleBrush(time) {
    if (flick) {
      const same = flick.serving ? myServe(game) && ['ready', 'toss'].includes(game.phase)
        : game.phase === 'play' && myReturn(game) && game.rally === flick.rally
      if (same && time < flick.until) return flick.motion
      flick = null
    }
    return sample(time)
  }
  function read(time) {
    const motion = sampleBrush(time)
    return game?.touchAim ? { ...motion, ...game.touchAim } : motion
  }
  function clearPin() {
    if (game?.precision) game.touchAim = null
    thumb.style.transform = ''
  }
  function start(e) {
    if (!playable() || e.button !== 0) return
    e.preventDefault()
    const button = e.currentTarget, id = button.id
    const split = tilt.split && id === 'court'
    // Only the starting point picks the zone. A stroke may continue over
    // the stick or past the centre line without changing hand or movement.
    if (split && (!tilt.active || game?.precision) && e.clientY >= viewport.height * swipeBoundary) return
    const hand = split ? (e.clientX < viewport.width / 2 ? -1 : 1) : hands[id]
    const feed = id === 'start' || id === 'lessonFeed'
    const serve = hand && canServe(game)
    if (split && (wheel.active || (!serve && game.phase !== 'toss' && game.phase !== 'play'))) return
    if ((feed || hand) && quick) return
    for (const p of active.values()) {
      if (p.id === id || (p.feed && (serve || feed))) return
    }
    if (serve && game.charging != null) return
    // The serve and lesson buttons disappear while charging. Capture on the
    // permanent canvas parent so hiding them cannot lose the eventual release.
    captureCourtPointer(court, e)
    const p = { id, button, x: e.clientX, y: e.clientY, hand, feed, split, since: e.timeStamp }
    if (split) {
      p.button = $(hand === 1 ? 'tiltRight' : 'tiltLeft')
      // Start each swing from neutral aim, without carrying the last cut.
      flick = null
      center()
    }
    active.set(e.pointerId, p)
    p.button.classList.add('is-pressed')
    unlock()
    if (id === 'touchStick') {
      const r = button.getBoundingClientRect()
      p.aiming = game?.precision
      p.radius = r.width / 2
      p.x = r.left + p.radius
      p.y = r.top + p.radius
      stick(p, e)
    } else if (id === 'touchCrouch') move('ShiftLeft', true, e.timeStamp)
    else if (id === 'touchJump') control('jump')
    else if (id === 'touchCenter') p.wheel = wheel.touchStart()
    else if (feed) control('charge')
    else if (serve) {
      quick = p
      p.quick = true
      flick = null
      control('charge')
      p.timer = setTimeout(() => toss(p), serveHold)
    } else if (split) {
      // A short tap is harmless. A deliberate stationary hold still
      // charges a flat drive, with no need to find a small button.
      p.timer = setTimeout(() => press(p), flatHold)
    } else if (hand) press(p)
  }
  function slide(p, e) {
    if (p.id === 'touchStick') return stick(p, e)
    if (p.wheel) return wheel.touchMove(e.clientX - p.x, e.clientY - p.y)
    if ((!p.hand && p.id !== 'court') || wheel.active) return
    if (p.quick && !p.pressed && e.timeStamp - p.since >= serveHold) toss(p)
    if (p.split && !p.quick && game.phase !== 'play' && game.phase !== 'toss') return
    if (p.quick && p.pressed && game.phase === 'play') return
    const samples = e.getCoalescedEvents?.()
    for (const point of samples?.length ? samples : [e]) {
      const dx = point.clientX - p.x, dy = point.clientY - p.y
      // Filter contact jitter, retaining small deltas until they add up.
      const threshold = p.moved ? 1 : (p.split || p.quick ? 8 : 3)
      if (Math.hypot(dx, dy) < threshold) continue
      p.moved = true
      p.x = point.clientX
      p.y = point.clientY
      // Equal distances produce equal spin on either axis, in both orientations.
      const scale = touchStrokeScale(viewport.width,viewport.height)
      const time = point.timeStamp / 1000
      brush(dx / scale, -dy / scale, time)
      retain(p, time)
      if (p.split && !p.quick) press(p)
    }
  }
  function finish(pointerId, aborted, time) {
    const p = active.get(pointerId)
    if (!p) return
    active.delete(pointerId)
    clearTimeout(p.timer)
    if (quick === p) quick = null
    p.button.classList.remove('is-pressed')
    if (court.hasPointerCapture?.(pointerId)) court.releasePointerCapture(pointerId)
    if (p.id === 'touchStick') {
      if (p.aiming) {
        if (aborted) clearPin()
        return
      }
      thumb.style.transform = ''
      pad.classList.remove('is-outer')
      steer(0, 0, time, null, aborted)
    } else if (p.id === 'touchCrouch') move('ShiftLeft', false, time)
    else if (p.id === 'touchCenter') {
      if (aborted) wheel.cancel()
      else if (p.wheel) wheel.touchEnd()
      else { flick = null; center(); tilt.recenter(); if (game?.precision) clearPin() }
    } else if (p.feed || (p.quick && !p.pressed)) {
      if (aborted || p.quick) {
        flick = null
        cancel()
      } else control('toss')
    } else if (p.pressed) {
      if (aborted) {
        flick = null
        cancel(p.hand)
      } else {
        control('release', p.hand, time / 1000)
      }
    }
  }
  function reset() {
    flick = null
    for (const id of active.keys()) finish(id, true, performance.now())
    steer(0, 0, performance.now(), null, true)
    pad.classList.remove('is-fast')
    step.textContent = game?.precision ? '落点瞄准' : '轻推并步'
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
    reset, read,
    recenter() { flick = null; tilt.recenter(); if (game?.precision) clearPin() },
    get tilt() { return tilt.active },
    get split() { return tilt.split },
    get quickHand() { return quick?.hand },
    input(g) {
      game = g
      if (!tilt.active || g.precision) return
      const now = performance.now()
      const { x, y } = tilt.read(now)
      if (!tilt.active) return
      if (!playable() || document.hidden) steer(0, 0, now, null, true)
      else steer(x, y, now, game.dash?.code, true)
    },
    update(g) {
      game = g
      const blocked = !playable()
      if (layer.hidden !== blocked) layer.hidden = blocked
      if (blocked) {
        if (active.size) reset()
        return
      }
      layer.classList.toggle('serving', canServe(g))
      if (!!g.precision !== pad.classList.contains('aim-pad')) {
        pad.classList.toggle('aim-pad', !!g.precision)
        pad.setAttribute('aria-label', g.precision ? '落点瞄准，左右控制方向，上长下短，松手锁定' : moveLabel)
        thumb.style.transform = ''
        if (tilt.active) document.dispatchEvent(new Event('touchpadchange'))
      }
      if (g.precision && !g.touchAim && thumb.style.transform) thumb.style.transform = ''
      // In PvP this is the server's step, including recovery and crouch.
      const label = g.precision ? '落点瞄准' : g.phase === 'point' || g.step === '准备姿势' ? '轻推并步' : g.step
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
