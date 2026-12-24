const rad = Math.PI / 180
const idle = Object.freeze({ x: 0, y: 0 })
const difference = (a, b) => ((a - b + 540) % 360) - 180

// Project gravity onto screen axes before measuring tilt. Subtracting raw Euler
// angles breaks at vertical grips, and reverses the controls in one landscape.
function screenTilt(x, y, z, angle) {
  if (angle === 90) [x, y] = [y, -x]
  else if (angle === 270) [x, y] = [-y, x]
  else if (angle === 180) [x, y] = [-x, -y]
  return {
    x: Math.atan2(x, Math.hypot(y, z)) / rad,
    y: Math.atan2(y, z) / rad,
  }
}

export function createTilt({ onStatus, win = window }) {
  const clock = () => win.performance.now()
  const angle = () => ((win.screen?.orientation?.angle ?? win.orientation ?? 0) + 360) % 360
  const cleanup = []
  let status = 'off', session = 0, full = 18, suspended = false
  let rotation, neutral, point, lastSample, lastOrientation, lastRead
  let deadline, settling, gravitySign
  let x = 0, y = 0, moving = false

  function report(next) {
    if (status === next) return
    status = next
    onStatus(next)
  }
  function listen(target, type, handler) {
    target.addEventListener(type, handler)
    cleanup.push(() => target.removeEventListener(type, handler))
  }
  function reset() {
    clearTimeout(deadline)
    clearTimeout(settling)
    x = y = 0
    moving = false
    neutral = point = gravitySign = null
    lastOrientation = -Infinity
    rotation = angle()
  }
  function stop(reason) {
    session++
    for (const remove of cleanup.splice(0)) remove()
    reset()
    report(reason)
  }
  function recenter() {
    if (!cleanup.length) return
    reset()
    if (!suspended) deadline = setTimeout(() => stop('timeout'), 2600)
    report('calibrating')
  }
  function suspend(value) {
    if (value === suspended) return
    suspended = value
    recenter()
  }
  function checkRotation() {
    if (rotation !== angle()) recenter()
  }
  function sample(gx, gy, gz) {
    lastSample = clock()
    point = screenTilt(gx, gy, gz, rotation)
    if (status !== 'calibrating') return
    // A stationary phone may send just one event. Settle on a timer, and
    // restart the window if the player is still turning the phone.
    if (!neutral || Math.hypot(point.x - neutral.x, difference(point.y, neutral.y)) > 3) {
      neutral = { ...point }
      clearTimeout(settling)
      settling = setTimeout(() => {
        clearTimeout(deadline)
        lastRead = clock()
        report('ready')
      }, 150)
    } else {
      neutral.x += (point.x - neutral.x) * .25
      neutral.y += difference(point.y, neutral.y) * .25
    }
  }
  function orientation({ beta, gamma }) {
    if (suspended || !Number.isFinite(beta) || !Number.isFinite(gamma)) return
    checkRotation()
    const c = Math.cos(beta * rad)
    sample(c * Math.sin(gamma * rad), Math.sin(beta * rad), c * Math.cos(gamma * rad))
    lastOrientation = clock()
  }
  function motion({ accelerationIncludingGravity: g, acceleration: a }) {
    if (suspended || !g) return
    checkRotation()
    if (clock() - lastOrientation < 350) return
    if (![g.x, g.y, g.z].every(Number.isFinite)) return
    const gx = g.x - (a?.x ?? 0), gy = g.y - (a?.y ?? 0), gz = g.z - (a?.z ?? 0)
    if (!(Math.abs(Math.hypot(gx, gy, gz) - 9.81) < 2)) return
    // Gravity signs differ across engines. A natural grip is between a
    // face-up and an upright screen, where the z sign alone is ambiguous.
    if (gravitySign === null) {
      const pitch = screenTilt(-gx, gy, gz, rotation).y
      gravitySign = pitch < -45 || pitch > 135 ? -1 : 1
    }
    sample(-gx * gravitySign, gy * gravitySign, gz * gravitySign)
  }
  async function enable({ restore = false } = {}) {
    if (cleanup.length || status === 'permission') return
    const orientationAPI = win.DeviceOrientationEvent, motionAPI = win.DeviceMotionEvent
    const api = orientationAPI?.requestPermission ? orientationAPI : motionAPI
    if (restore && api?.requestPermission) return
    if (win.isSecureContext === false) return report('insecure')
    if (!orientationAPI && !motionAPI) return report('unsupported')
    if (api?.requestPermission) {
      const request = ++session
      report('permission')
      let result
      try {
        // This call must run in the original tap, before the first await.
        result = await api.requestPermission()
      } catch { result = 'denied' }
      if (request !== session) return
      if (result !== 'granted') return report('denied')
    }
    suspended = win.document.hidden
    listen(win, 'deviceorientation', orientation)
    listen(win, 'devicemotion', motion)
    listen(win, 'orientationchange', checkRotation)
    if (win.screen?.orientation?.addEventListener) listen(win.screen.orientation, 'change', checkRotation)
    for (const type of ['blur', 'pagehide']) listen(win, type, () => suspend(true))
    for (const type of ['focus', 'pageshow']) listen(win, type, () => suspend(win.document.hidden))
    listen(win.document, 'visibilitychange', () => suspend(win.document.hidden))
    recenter()
  }
  function read(now = clock()) {
    if (status !== 'ready') return idle
    checkRotation()
    if (!point) return idle
    if (now - lastSample > 500) {
      // A change-only sensor may be quiet indefinitely at rest. Always
      // release held movement, and fall back if a moving stream disappears.
      if (moving && now - lastSample > 2600) stop('timeout')
      x = y = 0
      return idle
    }
    const dx = point.x - neutral.x, dy = difference(point.y, neutral.y)
    const dt = Math.max(0, now - lastRead)
    lastRead = now
    const blend = 1 - Math.exp(-dt / 32)
    x += (dx - x) * blend
    y += (dy - y) * blend
    // Match the stick's engage/release thresholds, keeping the outer
    // ring available for a deliberate, sustained cross-step.
    moving = Math.hypot(x, y) >= full * (moving ? .15 : .24)
    if (!moving) return idle
    const scale = Math.max(full, Math.abs(x), Math.abs(y))
    return { x: x / scale, y: y / scale }
  }
  return {
    get status() { return status },
    enable, disable: () => stop('off'), recenter, read,
    setSensitivity(percent) {
      if (Number.isFinite(percent)) full = 1800 / Math.max(60, Math.min(160, percent))
    },
  }
}
