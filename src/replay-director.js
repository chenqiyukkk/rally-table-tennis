import { orbitStart, turnOrbit } from './replay-camera.js'

const $ = (id) => document.getElementById(id)

export function setupReplayDirector(canvas, { change, toggle, step, pause }) {
  const angle = $('replayAngle'),
    earlier = $('replayEarlier'),
    later = $('replayLater'),
    steps = $('replaySteps')
  let pose, drag, pending
  function cancelDrag() {
    if (pending != null) cancelAnimationFrame(pending)
    pending = null
    drag = null
  }
  function update() {
    pending = null
    change()
  }
  angle.onchange = () => {
    if (angle.disabled) return
    cancelDrag()
    pose = angle.value === 'court' ? undefined : orbitStart(angle.value)
    change()
  }
  earlier.onclick = () => step(-1)
  later.onclick = () => step(1)
  canvas.onkeydown = (e) => {
    if (angle.disabled || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') step(e.code === 'ArrowLeft' ? -1 : 1)
    else if (e.code === 'Space' || e.code === 'Enter') {
      if (!e.repeat) toggle()
    } else return
    e.preventDefault()
    e.stopPropagation()
  }
  // Pointer capture already handles taps and orbiting. If the browser also
  // treats the drag as a native swipe, it may discard the next toolbar tap.
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
  canvas.onpointerdown = (e) => {
    if (e.button !== 0 || drag || angle.disabled || !e.isPrimary) return
    const { width, height } = canvas.getBoundingClientRect()
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, width, height, origin: pose ?? orbitStart('court') }
    canvas.setPointerCapture(e.pointerId)
  }
  canvas.onpointermove = (e) => {
    if (drag?.id !== e.pointerId || angle.disabled) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    if (!drag.moved) {
      if (Math.hypot(dx, dy) < 5) return
      drag.moved = true
      pause()
    }
    pose = turnOrbit(drag.origin, dx / drag.width, dy / drag.height)
    angle.value = 'free'
    if (pending == null) pending = requestAnimationFrame(update)
  }
  function finish(e, activate) {
    if (drag?.id !== e.pointerId) return
    const tap = !drag.moved
    const refresh = pending != null
    cancelDrag()
    if (refresh) change()
    if (activate && tap && !angle.disabled) toggle()
  }
  canvas.onpointerup = (e) => finish(e, true)
  canvas.onpointercancel = canvas.onlostpointercapture = (e) => finish(e, false)
  return {
    get pose() {
      return pose
    },
    reset() {
      cancelDrag()
      pose = undefined
      angle.value = 'court'
      steps.hidden = true
    },
    busy(state) {
      cancelDrag()
      angle.disabled = state
      if (state) steps.hidden = true
    },
    playing() {
      steps.hidden = true
    },
    paused(t, range) {
      if (angle.disabled || !range) return
      steps.hidden = false
      $('replayStamp').textContent = (t - range.from).toFixed(3) + 's'
      earlier.disabled = t <= range.from + 1e-6
      later.disabled = t >= range.to - 1e-6
    },
  }
}
