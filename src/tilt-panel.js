import { createTilt } from './tilt.js'

const messages = {
  off: '用平时打球的姿势握稳手机，再点开启。',
  permission: '请允许浏览器访问动作与方向。',
  calibrating: '正在校准，请握稳手机…',
  ready: '体感已开启。倾斜手机试试，圆点回中就停步。',
  denied: '未获得动作权限。请在浏览器设置中允许访问，当前使用摇杆。',
  unsupported: '浏览器不支持体感，已切回摇杆。',
  insecure: '请用 HTTPS 打开游戏以启用体感，当前使用摇杆。',
  timeout: '没读到稳定的方向数据，已切回摇杆。握稳后重试或换用系统浏览器。',
}
const key = 'rally.tilt.v1'

export function setupTiltPanel(onChange) {
  const $ = id => document.getElementById(id)
  const pane = $('tiltPane'), dot = $('tiltDot'), enable = $('enableTilt'), sensitivity = $('tiltSensitivity')
  let saved, active = false
  try { saved = JSON.parse(localStorage.getItem(key)) } catch {}
  const sensor = createTilt({ onStatus: show })
  function save() {
    try { localStorage.setItem(key, JSON.stringify({ active, sensitivity: sensitivity.valueAsNumber })) }
    catch { /* The controls still work for this session. */ }
  }
  function show(status) {
    const ready = status === 'ready'
    const pending = status === 'calibrating' || status === 'permission'
    const next = ready || (active && pending)
    if (active !== next) {
      active = next
      document.documentElement.classList.toggle('tilt-play', active)
      $('touchCenter').setAttribute('aria-label', active ? '回正视角并校准体感' : '回正视角')
      onChange(active)
      save()
    }
    pane.dataset.status = status
    $('tiltStatus').textContent = messages[status]
    enable.textContent = ready ? '重新校准' : pending ? '开启中…' : '开启体感'
    enable.disabled = pending
    $('useStick').disabled = !active && !pending
    $('editTilt').classList.toggle('enabled', active)
    $('touchCenter').classList.toggle('calibrating', status === 'calibrating')
  }
  enable.onclick = () => active ? sensor.recenter() : sensor.enable()
  $('useStick').onclick = () => sensor.disable()
  if (Number.isFinite(saved?.sensitivity)) sensitivity.value = saved.sensitivity
  function adjust() {
    $('tiltValue').value = sensitivity.value + '%'
    sensor.setSensitivity(sensitivity.valueAsNumber)
  }
  sensitivity.oninput = () => { adjust(); save() }
  adjust()
  show('off')
  if (saved?.active === true) sensor.enable({ restore: true })

  return {
    get active() { return active },
    recenter() { if (active) sensor.recenter() },
    read(now) {
      const vector = sensor.read(now)
      if (!pane.hidden && $('controlSettings').open) {
        dot.style.transform = 'translate(' + vector.x * 21 + 'px,' + vector.y * 21 + 'px)'
      }
      return vector
    },
  }
}
