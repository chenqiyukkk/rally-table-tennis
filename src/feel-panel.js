import { ViewMotion, normalizeFeel, touchStrokeScale, brushThreshold } from './motion.js'

const storage = 'rally.feel.v1'
const $ = (id) => document.getElementById(id)
const profiles = {
  normal: normalizeFeel(),
  precise: normalizeFeel({ aim: 75, brush: 100, steady: 75 }),
  light: normalizeFeel({ aim: 110, brush: 145, steady: 20 }),
}
const sample = Array.from({ length: 6 }, (_, i) => ({ dx: 0.039, dy: 0.021, t: (i + 1) * 0.009 }))

// This pad exercises the actual stroke filters without issuing a shot or
// moving the camera. Keep one local swipe so comparisons are repeatable.
function paint(canvas, stroke, profile) {
  const look = new ViewMotion(profile)
  for (const { dx, dy, t } of stroke) look.relative(dx, dy, t, false)
  const { aim, pitch, across, up } = look.read(stroke.at(-1)?.t ?? 0)
  const horizontal = Math.round(Math.abs(aim) * 100)
  $('feelDirection').textContent = horizontal ? (aim < 0 ? '偏左 ' : '偏右 ') + horizontal + '%' : '居中'
  const power = Math.round(Math.min(1, Math.hypot(across, up)) * 100)
  const vertical = Math.abs(up) >= brushThreshold
  const side = Math.abs(across) >= brushThreshold
  const label =
    (side ? (across > 0 ? '右' : '左') : '') +
    (vertical ? (up > 0 ? '上刷' : '下切') : side ? '侧扫' : '轻触')
  $('feelEffort').textContent = power ? label + ' ' + power + '%' : '无摩擦'
  const c = canvas.getContext('2d')
  if (!c) return
  const bg = c.createLinearGradient(0, 0, 720, 476)
  bg.addColorStop(0, '#123c58')
  bg.addColorStop(1, '#081827')
  c.fillStyle = bg
  c.fillRect(0, 0, 720, 476)
  const line = (x0, y0, x1, y1, color, width) => {
    c.beginPath()
    c.moveTo(x0, y0)
    c.lineTo(x1, y1)
    c.strokeStyle = color
    c.lineWidth = width
    c.stroke()
  }
  const circle = (x, y, r, color, width) => {
    c.beginPath()
    c.arc(x, y, r, 0, 2 * Math.PI)
    if (width) {
      c.strokeStyle = color
      c.lineWidth = width
      c.stroke()
    } else {
      c.fillStyle = color
      c.fill()
    }
  }
  const left = 42,
    right = 678,
    top = 40,
    bottom = 432
  c.fillStyle = '#124877'
  c.fillRect(left, top, right - left, bottom - top)
  c.strokeStyle = '#91bdd7'
  c.lineWidth = 4
  c.strokeRect(left, top, right - left, bottom - top)
  c.setLineDash([7, 12])
  for (const d of [1, 2]) {
    const x = left + ((right - left) * d) / 3,
      y = top + ((bottom - top) * d) / 3
    line(x, top, x, bottom, '#a4dfeb7a', 2)
    line(left, y, right, y, '#a4dfeb7a', 2)
  }
  c.setLineDash([])
  line(360, top, 360, bottom, '#90c6df99', 3)
  line(24, bottom, 696, bottom, '#dcf6ff', 7)
  const x = 360 + aim * 276,
    y = 236 - pitch * 152
  line(360, 236, x, y, '#e7ffff91', 3)
  circle(360, 236, 9, '#98c4e7')
  const len = Math.hypot(up, across)
  if (len > 0.035) {
    const angle = Math.atan2(-up, across)
    const distance = Math.min(
      138 * len,
      Math.abs((across > 0 ? 701 - x : 19 - x) / Math.cos(angle)),
      Math.abs((up > 0 ? 18 - y : 458 - y) / Math.sin(angle)),
    )
    const endX = x + Math.cos(angle) * distance,
      endY = y + Math.sin(angle) * distance
    const color = up < -0.13 ? '#ffa86f' : '#a7ff69'
    c.lineCap = 'round'
    line(x, y, endX, endY, color, 9)
    if (distance > 36)
      for (const a of [-0.61, 0.61])
        line(endX, endY, endX - 21 * Math.cos(angle + a), endY - 21 * Math.sin(angle + a), color, 8)
    c.lineCap = 'butt'
  }
  circle(x, y, 28, '#00152b8a')
  circle(x, y, 25, '#fff', 5)
  circle(x, y, 10, '#e1ff52')
  if (!stroke.length) {
    c.font = 'bold 27px system-ui'
    c.fillStyle = '#d8f1ff'
    c.textAlign = 'center'
    c.fillText('按住划动，试一拍', 360, 311)
  }
}

export function setupFeel(look, touch) {
  const inputs = { aim: $('feelAim'), brush: $('feelBrush'), steady: $('feelSteady') }
  const presets = [...document.querySelectorAll('#feelPane [data-feel]')]
  const pad = $('feelPad')
  let raw,
    profile,
    drag,
    stroke = []
  try {
    raw = JSON.parse(localStorage.getItem(storage))
  } catch {}
  function render() {
    paint(pad, stroke, profile)
  }
  function apply(value, save = true) {
    profile = normalizeFeel(value)
    look.setFeel(profile)
    for (const [key, input] of Object.entries(inputs)) {
      input.value = profile[key]
      $(input.id + 'Value').value = profile[key] + '%'
    }
    for (const button of presets) {
      const target = profiles[button.dataset.feel]
      button.setAttribute('aria-pressed', String(Object.keys(inputs).every((k) => target[k] === profile[k])))
    }
    if (!save) return
    try {
      localStorage.setItem(storage, JSON.stringify(profile))
      $('feelSaved').textContent = '已保存到本机'
    } catch {
      $('feelSaved').textContent = '仅本次生效'
    }
    render()
  }
  apply(raw, false)
  for (const [key, input] of Object.entries(inputs))
    input.oninput = () => apply({ ...profile, [key]: input.valueAsNumber })
  for (const button of presets) button.onclick = () => apply(profiles[button.dataset.feel])
  $('feelTry').onclick = () => {
    drag = null
    stroke = sample
    render()
  }
  pad.onpointerdown = (e) => {
    if (e.button !== 0 || drag) return
    e.preventDefault()
    const scale = touchStrokeScale(innerWidth, innerHeight)
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      begin: e.timeStamp,
      sx: touch ? scale : innerWidth / 2,
      sy: touch ? scale : innerHeight / 2,
    }
    stroke = []
    pad.setPointerCapture(e.pointerId)
    render()
  }
  pad.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return
    const batch = e.getCoalescedEvents?.()
    for (const pt of batch?.length ? batch : [e]) {
      const dx = pt.clientX - drag.x,
        dy = drag.y - pt.clientY
      if (touch && Math.hypot(dx, dy) < (stroke.length ? 1 : 8)) continue
      if (!dx && !dy) continue
      drag.x = pt.clientX
      drag.y = pt.clientY
      const t = (pt.timeStamp - drag.begin) / 1000
      if (stroke.length < 1024) stroke.push({ dx: dx / drag.sx, dy: dy / drag.sy, t })
    }
    render()
  }
  pad.onpointercancel =
    pad.onpointerup =
    pad.onlostpointercapture =
      (e) => {
        if (e.pointerId === drag?.id) drag = null
      }
  return render
}
