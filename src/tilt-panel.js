import { createTilt } from './tilt.js'

const messages = {
  off: '选择后立即生效。可在「布局」调整按键。',
  permission: '请允许浏览器访问动作与方向。',
  calibrating: '正在校准，请握稳手机…',
  ready: '点场上准星或再点「体感滑屏」重新校准。',
  denied: '未获得动作权限。请在浏览器设置中允许访问，当前使用摇杆。',
  unsupported: '浏览器不支持体感，已切回摇杆。',
  insecure: '请用 HTTPS 打开游戏以启用体感，当前使用摇杆。',
  timeout: '没读到稳定的方向数据，已切回摇杆。握稳后重试或换用系统浏览器。',
}
const key = 'rally.tilt.v1'

export function setupTiltPanel(onChange) {
  const $ = id => document.getElementById(id)
  const pane = $('tiltPane'), dot = $('tiltDot'), enable = $('enableTilt'), sensitivity = $('tiltSensitivity')
  let saved, scheme
  try { saved = JSON.parse(localStorage.getItem(key)) } catch {}
  const sensor = createTilt({ onStatus: show })
  const modes = { swipe: $('useStick'), buttons: $('useButtons'), tilt: enable }
  function save() {
    try { localStorage.setItem(key, JSON.stringify({ scheme, active: scheme === 'tilt', sensitivity: sensitivity.valueAsNumber })) }
    catch { /* The controls still work for this session. */ }
  }
  function choose(next, persist = true) {
    if (scheme !== next) {
      scheme = next
      const tilt = scheme === 'tilt', swipe = scheme === 'swipe'
      const root = document.documentElement
      root.classList.toggle('tilt-play', tilt)
      root.classList.toggle('swipe-play', swipe)
      pane.dataset.scheme = scheme
      for (const [name, button] of Object.entries(modes)) {
        button.setAttribute('aria-pressed', String(scheme === name))
      }
      $('touchCenter').setAttribute('aria-label', tilt ? '回正视角并校准体感' : '回正视角')
      $('tiltAdjust').hidden = !tilt
      $('schemeHands').textContent = tilt ? '左半屏反手 · 右半屏正手' :
        swipe ? '左上反手 · 右上正手' : '右下双键选择正反手'
      $('schemeTitle').textContent = tilt ? '倾斜走位，滑屏挥拍' :
        swipe ? '左下走位，上方挥拍' : '左手走位，右手按键'
      $('schemeMove').textContent = tilt ? '轻倾手机走位，回正停步。大幅倾斜可八向快移。' :
        '轻推左下摇杆走位，推到外圈按住快移。'
      $('schemeSwing').textContent = swipe ? '上方长按发球，滑动回球。按住不滑可平击，越过中线不换手。' :
        tilt ? '长按发球，滑动回球。' : '长按正手或反手发球。回球时按住蓄力，在键上滑动加旋，松手挥拍。'
      onChange(tilt, tilt || swipe)
      document.dispatchEvent(new Event('touchschemechange'))
    }
    if (persist) save()
  }
  function show(status) {
    const pending = status === 'calibrating' || status === 'permission'
    if (status === 'ready') choose('tilt')
    else if (!pending && scheme === 'tilt') choose('swipe')
    pane.dataset.status = status
    $('tiltStatus').textContent = messages[status]
    enable.textContent = pending ? '开启中…' : '体感滑屏'
    enable.disabled = pending
    $('touchCenter').classList.toggle('calibrating', status === 'calibrating')
  }
  enable.onclick = () => scheme === 'tilt' ? sensor.recenter() : sensor.enable()
  for (const mode of ['swipe', 'buttons']) {
    modes[mode].onclick = () => { choose(mode); sensor.disable() }
  }
  if (Number.isFinite(saved?.sensitivity)) sensitivity.value = saved.sensitivity
  function adjust() {
    $('tiltValue').value = sensitivity.value + '%'
    sensor.setSensitivity(sensitivity.valueAsNumber)
  }
  sensitivity.oninput = () => { adjust(); save() }
  adjust()
  // Only restore an explicit choice in the three-mode selector. Previous
  // versions had no stick + swipe option, so start them on that layout.
  choose(saved?.scheme === 'buttons' ? 'buttons' : 'swipe', false)
  show('off')
  if (saved?.scheme === 'tilt') sensor.enable({ restore: true })

  return {
    get active() { return scheme === 'tilt' },
    get split() { return scheme !== 'buttons' },
    recenter() { if (scheme === 'tilt') sensor.recenter() },
    read(now) {
      const vector = sensor.read(now)
      if (!pane.hidden && $('controlSettings').open) {
        dot.style.transform = 'translate(' + vector.x * 21 + 'px,' + vector.y * 21 + 'px)'
      }
      return vector
    },
  }
}
