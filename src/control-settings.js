import { mountBindings } from './keybindings.js'
import { setupFeel } from './feel-panel.js'
import { controls, arrangeControls, buttonBox, fitBox, layoutBounds, readLayout, savePosition, swipeBoundary, techniqueBoxes } from './touch-layout.js'

const storage = 'rally.touchLayout.v1'
const $ = id => document.getElementById(id)

function previewButton(id) {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.control = id
  button.setAttribute('aria-label', controls[id])
  if (id === 'servePanel') {
    button.innerHTML = '<span>‹</span>侧身发球<span>›</span><b>按住引拍</b>'
  } else if (id === 'skillDock') {
    button.textContent = '技能'
  } else {
    for (const node of $(id).childNodes) {
      const copy = node.cloneNode(true)
      if (copy.id) {
        copy.className = copy.id
        copy.removeAttribute('id')
        copy.removeAttribute('style')
        if (copy.className === 'touchStep') copy.textContent = '轻推并步'
      }
      button.append(copy)
    }
  }
  $('layoutHandles').append(button)
  return button
}

export function setupControlSettings(touchMode, barMoved, look) {
  const dialog = $('controlSettings'), targets = $('layoutTarget'), hint = $('layoutHint')
  const size = $('layoutSize'), fade = $('layoutFade')
  const keyboard = mountBindings($('keyboardPane'))
  const feel = setupFeel(look, touchMode)
  let raw
  try { raw = localStorage.getItem(storage) } catch { /* Private browsing. */ }
  let saved = readLayout(raw), draft, frame, bounds, mode, drag, owner, boxes
  let width, height, scheme
  let selected = 'touchForehand'
  // Own drags from the first touch. Otherwise a swipe can suppress the next
  // native toolbar click, especially across an orientation change.
  $('layoutHandles').addEventListener('touchstart', e => e.preventDefault(), { passive: false })
  const handles = {}
  for (const id of Object.keys(controls)) {
    const el = handles[id] = previewButton(id)
    el.onpointerdown = e => {
      if (drag || e.button !== 0) return
      e.preventDefault()
      select(id)
      drag = { pointer: e.pointerId, x: e.clientX, y: e.clientY, start: boxes[id] }
      el.setPointerCapture(e.pointerId)
      dialog.classList.add('placing')
    }
    el.onpointermove = e => {
      if (e.pointerId !== drag?.pointer) return
      const { start, x, y } = drag
      const dx = e.clientX - x, dy = e.clientY - y
      if (!drag.moved && Math.hypot(dx, dy) < 3) return
      drag.moved = true
      const rect = { ...start, x: start.x + dx, y: start.y + dy }
      const fit = fitBox(bounds, rect, others())
      if (fit) {
        drag.fit = fit
        place(el, fit)
      }
    }
    el.onpointerup = e => {
      if (e.pointerId !== drag?.pointer) return
      if (drag.fit) commitPosition(drag.fit)
      endDrag()
    }
    el.onpointercancel = el.onlostpointercapture = e => {
      if (e.pointerId === drag?.pointer) endDrag()
    }
    el.onclick = () => { if (!drag) select(id) }
    el.onkeydown = e => {
      const delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.code]
      if (!delta || drag) return
      e.preventDefault()
      select(id)
      const rect = boxes[id], step = e.shiftKey ? 10 : 2
      const fit = fitBox(bounds, { ...rect, x: rect.x + delta[0] * step, y: rect.y + delta[1] * step }, others())
      if (fit) commitPosition(fit)
    }
  }

  function help() {
    return (mode === 'portrait' ? '竖屏' : '横屏') + ' · 拖动按键调整位置，横竖屏分别保存'
  }
  function endDrag() {
    if (!drag) return
    drag = null
    dialog.classList.remove('placing')
    place(handles[selected], boxes[selected])
  }
  function select(id) {
    endDrag()
    selected = id
    targets.value = id
    for (const [key, element] of Object.entries(handles)) {
      element.setAttribute('aria-pressed', String(key === id))
    }
    const entry = draft[mode][id]
    size.value = entry?.size ?? 100
    fade.value = entry?.fade ?? 0
    $('sizeReadout').value = size.value + '%'
    $('fadeReadout').value = fade.value + '%'
    hint.textContent = id === 'touchStick' ? '轻推走位 · 向任意方向推到底快移，交叉步多耗体 35%' : help()
  }
  function place(el, rect) {
    const style = el.style
    style.setProperty('--pad-x', (frame.left + rect.x) + 'px')
    style.setProperty('--pad-y', (frame.top + rect.y) + 'px')
    style.setProperty('--pad-w', rect.width + 'px')
    style.setProperty('--pad-h', rect.height + 'px')
    style.setProperty('--pad-opacity', 1 - rect.fade / 100)
  }
  function apply() {
    if (!touchMode) return
    // Tilt replaces footwork, but in the placement circuit the same pad
    // controls the landing point. Reserve space for it even after rotation.
    const liveScheme = scheme === 'tilt' && $('touchStick').classList.contains('aim-pad') ? 'swipe' : scheme
    const layout = arrangeControls(bounds, saved[mode], liveScheme)
    for (const [id, rect] of Object.entries(layout)) place($(id), rect)
    const techniques = techniqueBoxes(bounds, layout)
    for (const [kind, rect] of Object.entries(techniques)) {
      place($('cast-' + kind), rect)
      const slot = document.querySelector('[data-shot-slot="' + kind + '"]')
      if (slot) place(slot, rect)
    }
    // Keep the labels inside the matching swipe area. They don't catch taps.
    const occupied = [...Object.values(layout), techniques.red, techniques.purple]
    const swipe = liveScheme === 'swipe'
    const area = swipe ? { ...bounds, h: height * swipeBoundary - frame.top } : bounds
    for (const id of ['tiltLeft', 'tiltRight']) {
      const left = id === 'tiltLeft'
      const target = { x: bounds.w * (left ? .15 : .85) - 36,
        y: swipe ? area.h * .8 - 22 : area.h - 58, width: 72, height: 44, fade: 0 }
      const rect = fitBox(area, target, occupied)
      $(id).hidden = !rect || rect.y + rect.height > area.h || (rect.x + 36 < bounds.w / 2) !== left
      if (rect) place($(id), rect)
    }
    const bar = layout.servePanel
    barMoved?.(frame.top + bar.y)
    const style = document.documentElement.style
    style.setProperty('--feedback-x', (frame.left + bar.x + bar.width / 2) + 'px')
    style.setProperty('--feedback-b', (innerHeight - frame.top - bar.y - bar.height) + 'px')
    style.setProperty('--feedback-w', bar.width + 'px')
    const stick = layout.touchStick ?? buttonBox(bounds, 'touchStick')
    style.setProperty('--pad-size', stick.width + 'px')
    style.setProperty('--stick-b', (innerHeight - frame.top - stick.y - stick.height) + 'px')
  }
  function paint() {
    boxes = arrangeControls(bounds, draft[mode], scheme)
    targets.replaceChildren()
    for (const [id, el] of Object.entries(handles)) {
      el.hidden = !boxes[id]
      if (el.hidden) continue
      targets.add(new Option(controls[id], id))
      place(el, boxes[id])
    }
    if (!boxes[selected]) selected = targets.value
    select(selected)
  }
  function measure() {
    endDrag()
    width = innerWidth
    height = innerHeight
    scheme = $('tiltPane').dataset.scheme
    frame = $('controlBounds').getBoundingClientRect()
    bounds = layoutBounds(frame.width, frame.height)
    mode = width > height ? 'landscape' : 'portrait'
    $('layoutMode').textContent = mode === 'landscape' ? '横屏' : '竖屏'
    apply()
    if (dialog.open && draft) paint()
  }
  function others() {
    return Object.keys(boxes).filter(id => id !== selected).map(id => boxes[id])
  }
  function commitPosition(rect) {
    const entry = draft[mode][selected] ??= {}
    Object.assign(entry, savePosition(bounds, rect))
    boxes[selected] = rect
    place(handles[selected], rect)
  }
  targets.onchange = () => select(targets.value)
  size.oninput = () => {
    endDrag()
    const entry = draft[mode][selected] ??= {}
    const next = buttonBox(bounds, selected, { ...entry, size: size.valueAsNumber }, scheme)
    const old = boxes[selected]
    next.x = old.x + (old.width - next.width) / 2
    next.y = old.y + (old.height - next.height) / 2
    const fit = fitBox(bounds, next, others())
    if (!fit) {
      size.value = entry.size ?? 100
      hint.textContent = '空间不足，请先移开旁边的按键'
      return
    }
    entry.size = size.valueAsNumber
    $('sizeReadout').value = size.value + '%'
    commitPosition(fit)
  }
  fade.oninput = () => {
    endDrag()
    const entry = draft[mode][selected] ??= {}
    entry.fade = boxes[selected].fade = fade.valueAsNumber
    $('fadeReadout').value = fade.value + '%'
    place(handles[selected], boxes[selected])
  }
  $('resetLayout').onclick = () => {
    endDrag()
    for (const id of Object.keys(boxes)) delete draft[mode][id]
    paint()
    hint.textContent = '已恢复当前方向的默认布局，点保存生效'
  }
  function tab(pane) {
    const touch = pane === 'touch'
    endDrag()
    keyboard.cancel()
    dialog.dataset.pane = pane
    $('editTouch').setAttribute('aria-pressed', String(touch))
    $('editKeys').setAttribute('aria-pressed', String(pane === 'keys'))
    $('editFeel').setAttribute('aria-pressed', String(pane === 'feel'))
    $('editTilt').setAttribute('aria-pressed', String(pane === 'tilt'))
    $('tiltPane').hidden = pane !== 'tilt'
    $('touchPane').hidden = $('resetLayout').hidden = $('saveLayout').hidden = $('layoutMode').hidden = !touch
    $('keyboardPane').hidden = pane !== 'keys'
    $('feelPane').hidden = pane !== 'feel'
    if (pane === 'feel') feel()
    if (touch) paint()
  }
  function open(e) {
    if (dialog.open) return
    owner = e.currentTarget.closest('dialog')
    draft = readLayout(JSON.stringify(saved))
    measure()
    tab(touchMode ? 'tilt' : 'keys')
    dialog.showModal()
  }
  $('homeSettings').onclick = $('pauseSettings').onclick = open
  $('editTilt').hidden = !touchMode
  $('editTilt').onclick = () => tab('tilt')
  $('editTouch').onclick = () => tab('touch')
  $('editKeys').onclick = () => tab('keys')
  $('editFeel').onclick = () => tab('feel')
  $('saveLayout').onclick = () => {
    endDrag()
    saved = readLayout(JSON.stringify(draft))
    apply()
    try { localStorage.setItem(storage, JSON.stringify(saved)) }
    catch {
      hint.textContent = '浏览器禁用了存储，本次游戏已生效。点左上角返回。'
      return
    }
    dialog.close()
  }
  $('closeControls').onclick = () => dialog.close()
  dialog.onclose = () => { if (!dialog.open) { endDrag(); draft = null } }
  for (const parent of [$('homeMenu'), $('menu')]) {
    parent.addEventListener('close', () => { if (dialog.open && owner === parent && !parent.open) dialog.close() })
  }
  measure()
  document.addEventListener('touchschemechange', measure)
  document.addEventListener('touchpadchange', apply)
  // Safe-area insets can change without a change in window dimensions.
  new ResizeObserver(() => {
    const next = $('controlBounds').getBoundingClientRect()
    if (['width', 'height', 'left', 'top'].some(key => next[key] !== frame[key])) measure()
  }).observe($('controlBounds'))
  // A rotation can reach the game loop before the resize observer callback.
  return viewport => {
    if (width !== viewport.width || height !== viewport.height) measure()
  }
}
