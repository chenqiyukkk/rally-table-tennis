import * as T from 'three'
import { inkMode, inkAthlete } from './cel.js'
import { createGrip } from './details.js'
import { jpenSkill } from './characters.js'
import { bladeNames, normalizeEquipment, rubberNames } from './equipment.js'

const $ = id => document.getElementById(id)
const palette = [
  ['红', '#d82e3f'], ['黑', '#22252b'], ['蓝', '#2876ed'], ['绿', '#16ac74'],
  ['紫', '#8955d5'], ['粉', '#ff69ae'], ['橙', '#f88831'],
]
const rubberHints = {
  inverted: '摩擦强，容易主动制造旋转，也更吃来球的旋转。适合拉弧圈、发转球。',
  short: '出球快，弧线低。近台迎前快攻、推挡有优势，主动摩擦比反胶弱。',
  medium: '弹击后球速快，回球偏沉、旋转较弱。适合抢上升期，借力快拨。',
  long: '触球时卸掉全部来球旋转，可化解勾手遮挡和「藏锋」的弹飞。轻挡出不转球，主动造转弱。',
}

// Share the court geometry, but keep the camera and in-progress changes private.
// The preview renders only for an edit, a resize or a turn of the racket.
function racketPreview(dialog, flipTo) {
  const canvas = $('racketModel')
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  const scene = new T.Scene()
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 3)
  camera.position.z = -1
  camera.lookAt(0, 0, 0)
  const light = new T.PointLight(0xfff8f1, 0.115)
  light.position.set(-0.14, 0.14, -0.21)
  const rim = new T.DirectionalLight(0xb5dbff, 3.1)
  rim.position.set(-3, 2, 3)
  const pivot = new T.Group()
  const bat = new T.Group()
  const grip = createGrip(bat, null)
  const paintBat = inkAthlete(bat)
  pivot.add(bat)
  scene.add(pivot, light, rim, new T.HemisphereLight(0xffffff, 0xc7ddff, 1.82))

  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const front = 0.42
  let angle = front, frame, startX, startAngle
  function render() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!dialog.open || !w || !h) return
    const ratio = T.MathUtils.clamp(devicePixelRatio, 1.5, 2)
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio))
      renderer.setSize(w * ratio, h * ratio, false)
    camera.top = Math.max(0.157, 0.122 * h / w)
    camera.bottom = -camera.top
    camera.right = camera.top * w / h
    camera.left = -camera.right
    camera.updateProjectionMatrix()
    pivot.rotation.set(-0.09, angle, 0.48, 'ZXY')
    paintBat(inkMode())
    renderer.render(scene, camera)
  }
  new ResizeObserver(render).observe(canvas)
  canvas.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return
    cancelAnimationFrame(frame)
    canvas.setPointerCapture(e.pointerId)
    startX = e.clientX
    startAngle = angle
  }
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    angle = startAngle - (e.clientX - startX) * 6 / canvas.clientWidth
    render()
  }
  canvas.onlostpointercapture = () => flipTo(Math.cos(angle) < 0)
  canvas.onkeydown = e => {
    if (!['ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(e.key)) return
    e.preventDefault()
    $('flipRacket').click()
  }
  return (equipment, back, immediate) => {
    cancelAnimationFrame(frame)
    grip.equip(equipment)
    bat.position.y = equipment.blade === 'jpen' ? -0.082 : -0.076
    const target = front + (back ? Math.PI : 0)
    const from = angle, start = performance.now()
    const travel = Math.atan2(Math.sin(target - from), Math.cos(target - from))
    function turn(now) {
      const t = Math.min(1, (now - start) / 300)
      if (t < 1 && dialog.open && !immediate && !reduced.matches && Math.abs(travel) > 0.01) {
        angle = from + travel * (1 - (1 - t) ** 3)
        frame = requestAnimationFrame(turn)
      } else angle = target
      render()
    }
    turn(start)
  }
}

export function setupEquipment({ getEquipment, getProfile, onSave }) {
  const dialog = $('equipmentMenu')
  const home = $('homeEquipment')
  const picker = $('customRubberColor')
  const blades = dialog.querySelectorAll('[data-blade]')
  const faces = dialog.querySelectorAll('[data-face]')
  const rubbers = dialog.querySelectorAll('[data-rubber]')
  const tabs = [...$('kitTabs').querySelectorAll('[role=tab]')]
  const confirm = $('saveEquipment')
  const defaultHint = $('bladeHint').textContent
  let draft, preview, back, tab, pick, beforeReset, profile

  function updateHome(current) {
    $('homeBlade').textContent = bladeNames[current.blade]
    home.classList.toggle('penhold', current.blade === 'jpen')
    home.style.setProperty('--rubber', current.forehand.color)
    home.title = [bladeNames[current.blade], '正手 ' + rubberNames[current.forehand.type],
      current.backhand ? '反手 ' + rubberNames[current.backhand.type] : '反手同面'].join(' · ')
  }
  function activeRubber() {
    return tab === 'backhand' ? draft.backhand : draft.forehand
  }
  function render(immediate = false) {
    const single = draft.blade === 'jpen'
    const active = activeRubber()
    const blade = tab === 'blade'
    const visibleFace = back ? draft.backhand : draft.forehand
    $('racketName').textContent = bladeNames[draft.blade]
    $('racketFace').textContent = single && back ? '背面 · 不贴胶' :
      (back ? '反手' : '正手') + ' · ' + rubberNames[visibleFace.type]
    $('bladeValue').textContent = bladeNames[draft.blade]
    $('bladePane').hidden = !blade
    $('rubberPane').hidden = blade
    $('rubberPane').setAttribute('aria-labelledby', tab === 'backhand' ? 'backTab' : 'frontTab')
    for (const b of tabs) {
      const selected = (b.dataset.face ?? 'blade') === tab
      b.tabIndex = selected ? 0 : -1
      b.setAttribute('aria-selected', selected)
    }
    for (const b of blades) b.setAttribute('aria-pressed', b.dataset.blade === draft.blade)
    for (const b of faces) {
      b.disabled = single && b.dataset.face === 'backhand'
      const rubber = b.disabled ? draft.forehand : draft[b.dataset.face]
      b.querySelector('i').style.background = rubber.color
      b.querySelector('span').textContent = b.disabled ?
        (profile.jpenBackhandAttack ? '同面攻挡' : '同面推挡') : rubberNames[rubber.type]
    }
    for (const b of rubbers) b.setAttribute('aria-pressed', b.dataset.rubber === active.type)
    $('rubberHint').textContent = rubberHints[active.type]
    for (const b of swatches) b.setAttribute('aria-pressed', b.dataset.color === active.color)
    picker.parentElement.classList.toggle('selected', !swatches.some(b => b.dataset.color === active.color))
    picker.value = active.color
    $('rubberHex').textContent = active.color.toUpperCase()
    $('swapRubbers').hidden = single
    $('editNextFace').textContent = single ? '返回底板' : tab === 'backhand' ? '配置正手胶皮 →' : '配置反手胶皮 →'
    $('resetEquipment').textContent = beforeReset ? '撤销重置' : '恢复默认'
    preview(normalizeEquipment(draft), back, immediate)
  }
  function selectTab(value, focus = false) {
    tab = value
    if (tab !== 'blade') back = tab === 'backhand'
    render()
    if (focus) $('kitTabs').querySelector('[aria-selected=true]').focus({ preventScroll: true })
  }
  function flip(toBack) {
    if (!dialog.open) return
    const changed = back !== toBack
    back = toBack
    if (changed && draft.blade === 'shake' && tab !== 'blade') tab = back ? 'backhand' : 'forehand'
    render()
  }
  function change() {
    beforeReset = null
    back = tab === 'backhand'
    render()
  }
  const swatches = palette.map(([name, value]) => {
    const b = document.createElement('button')
    b.title = name + '色'
    b.setAttribute('aria-label', b.title)
    b.dataset.color = value
    b.style.background = value
    b.onclick = () => { activeRubber().color = value; change() }
    picker.parentElement.before(b)
    return b
  })
  for (const b of tabs) b.onclick = () => selectTab(b.dataset.face ?? 'blade')
  for (const b of blades) b.onclick = () => { draft.blade = b.dataset.blade; change() }
  for (const b of rubbers) b.onclick = () => { activeRubber().type = b.dataset.rubber; change() }
  $('editFront').onclick = () => selectTab('forehand', true)
  $('editNextFace').onclick = () => selectTab(
    draft.blade === 'jpen' ? 'blade' : tab === 'forehand' ? 'backhand' : 'forehand', true)
  $('swapRubbers').onclick = () => {
    if (draft.blade !== 'shake') return
    const old = draft.forehand
    draft.forehand = draft.backhand
    draft.backhand = old
    change()
  }
  picker.oninput = () => { activeRubber().color = picker.value; change() }
  $('flipRacket').onclick = () => flip(!back)
  $('resetEquipment').onclick = () => {
    if (beforeReset) {
      draft = beforeReset
      beforeReset = null
      if (draft.blade === 'jpen' && tab === 'backhand') tab = 'forehand'
    } else {
      beforeReset = draft
      draft = normalizeEquipment()
    }
    back = tab === 'backhand'
    render()
  }

  function close() {
    pick = null
    dialog.close()
  }
  $('closeEquipment').onclick = close
  dialog.oncancel = () => { pick = null }
  confirm.onclick = () => {
    const commit = pick
    close()
    if (commit) {
      // Keep the spare reverse sheet local to the pre-match editor.
      commit({ ...normalizeEquipment(draft), savedBackhand: draft.backhand })
    } else {
      onSave(draft)
      updateHome(normalizeEquipment(draft))
    }
  }
  function open(current, onConfirm = null, player = getProfile(), ranked = false) {
    if (dialog.open) return
    pick = onConfirm
    profile = player
    $('bladeHint').textContent = player.skill === jpenSkill
      ? '柳哥六维各 +' + jpenSkill.bonus + '，解锁反手攻，不能拧拉' : defaultHint
    tab = 'blade'
    back = false
    beforeReset = null
    draft = normalizeEquipment({
      blade: 'shake',
      forehand: current.forehand,
      backhand: current.backhand ?? current.savedBackhand ?? getEquipment().savedBackhand,
    })
    draft.blade = current.blade === 'jpen' ? 'jpen' : 'shake'
    $('equipmentHeading').textContent = pick ? '选择出场装备' : '球拍装备'
    $('kitScope').hidden = !pick
    $('kitScope').textContent = ranked ? '开局后记住' : '仅本局生效'
    confirm.querySelector('span').textContent = pick ? '确认本局装备' : '保存装备'
    dialog.showModal()
    dialog.scrollTop = 0
    preview ??= racketPreview(dialog, flip)
    render(true)
    $('bladeTab').focus({ preventScroll: true })
  }
  home.onclick = () => open(getEquipment())
  dialog.onkeydown = e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key) || !e.target.matches('button')) return
    const group = e.target.closest('[role=group],[role=tablist]')
    if (!group) return
    e.preventDefault()
    const buttons = [...group.querySelectorAll('button:enabled')]
    const i = buttons.indexOf(e.target) + (e.key === 'ArrowRight' ? 1 : -1)
    const next = e.key === 'Home' ? buttons[0] : e.key === 'End' ? buttons.at(-1) :
      buttons[(i + buttons.length) % buttons.length]
    next.focus()
    next.click()
  }
  updateHome(normalizeEquipment(getEquipment()))
  return {
    openPick: open,
    closePick() { if (pick) close() },
  }
}
