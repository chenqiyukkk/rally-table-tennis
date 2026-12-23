import { emotes, normalizeWheel } from './emotes.js'

const $ = id => document.getElementById(id)
const storageKey = 'rally.emotes.v1'
const arrows = ['↑', '→', '↓', '←']
const directions = ['上', '右', '下', '左']
const arrowKeys = ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft']
const holdTime = 220

// Single-stroke symbols keep the same silhouette on the loadout and in play.
const icons = {
  beckon: 'M8 27C5 24 4 19 3 16q0-3 3-2l5 5V7a2 2 0 0 1 4 0v8-3a2 2 0 0 1 4 0v4-2a2 2 0 0 1 4 0v3-1a2 2 0 0 1 4 0v3q0 6-5 9H11M20 4q7-3 9 5m-5-1 5 1 1-5',
  groove: 'M13 23V7l14-3v16M13 12l14-3M13 23a5 4-18 1 1-10 2 5 4-18 1 1 10-2M27 20a5 4-18 1 1-10 2 5 4-18 1 1 10-2M3 9h5M5.5 6.5v5',
  crown: 'M6 22 3 9l8 6 5-10 5 10 8-6-3 13zM7 26h18M16 16v2M2 5h.1M30 5h.1M16 1h.1',
  spin: 'M24 10a10 10 0 0 0-18 4m2 8a10 10 0 0 0 18-4M24 4v6h-6m-4 12H8v6M3 18q13 2 26-4M16 13v.1',
  flex: 'M4 22 7 8l5-4 5 3-2 5-4-1 1 7c2-4 8-4 10 0 5-2 8 1 7 5q-3 5-10 4H9q-5 0-5-5M23 10l4-4m-7 2 1-5m4 10 5-1',
  listen: 'M12 11C12 1 28 1 28 12c0 7-7 7-7 12a5 5 0 0 1-10 0M16 12c0-6 8-5 8 0 0 4-6 4-6 8M8 11q-4 4 0 8M4 7q-7 8 0 16',
  bow: 'M4 22q11 3 25-8M8 21 3 10l16-6 5 13M7 18q9 0 15-5M16 25l-5-2v6l5-2 5 2v-6zM26 3v6m-3-3h6',
  dab: 'M17 3 5 18h9l-2 11 15-17H17l3-9zM3 5l4 4m18 14 4 4M3 25l3-2m19-15 4-3',
  cheer: 'M5 13h6L24 6v19l-13-6H5a3 3 0 0 1 0-6M11 13v6M6 19l3 9h5l-3-9M28 12q4 3 0 7M13 8l-2-5m-2 7L5 7',
  heart: 'M16 28 5 17C-3 8 9-2 16 9c7-11 19-1 11 8zM8 13q0-2 2-2M24 23l3 3m0-6 3 1M3 20l-1 2',
  empty: 'M7 16h18M16 7v18',
}

// Representative frame of each row rendered by tools/emote-poses.mjs.
const still = { beckon: 6, groove: 9, crown: 12, spin: 6, flex: 6, listen: 10, bow: 10, dab: 10, cheer: 13, heart: 11 }

function icon(id) {
  return `<svg aria-hidden="true" viewBox="0 0 32 32"><path d="${icons[id]}"/></svg>`
}

function savedSlots() {
  try {
    return normalizeWheel(JSON.parse(localStorage.getItem(storageKey)))
  } catch {
    return normalizeWheel()
  }
}

function createDial(dial, editable) {
  const sectors = directions.map((_, i) => {
    const el = document.createElement(editable ? 'button' : 'div')
    el.className = 'emote-sector'
    el.dataset.slot = i
    if (editable) el.type = 'button'
    dial.append(el)
    return el
  })
  const hub = document.createElement('div')
  hub.className = 'emote-hub'
  dial.append(hub)
  return {
    fill(slots) {
      sectors.forEach((el, i) => {
        const action = emotes[slots[i]]
        const name = action?.name ?? '空位'
        el.classList.toggle('empty', !action)
        el.innerHTML = icon(action?.id ?? 'empty') + name
        el.setAttribute('aria-label', directions[i] + '方，' + name)
      })
    },
    select(i, title, subtitle) {
      dial.dataset.direction = i
      sectors.forEach((el, n) => {
        el.classList.toggle('chosen', i === n)
        if (editable) el.setAttribute('aria-pressed', i === n)
      })
      hub.innerHTML = `<b>${title}</b><span>${subtitle}</span>`
    },
  }
}

function sector(x, y, radius) {
  if (Math.hypot(x, y) < radius) return -1
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 1 : 3
  return y > 0 ? 2 : 0
}

function setupEditor(slots, onPreview) {
  const menu = $('emoteMenu')
  const dial = $('emoteSlots')
  const editor = createDial(dial, true)
  const library = $('emoteLibrary')
  const preview = $('emotePreview')
  let playing
  let selected = 0
  const actions = Object.values(emotes)
  for (const [row, { id, name, line, duration }] of actions.entries()) {
    const item = document.createElement('div')
    item.innerHTML = `
      <button type="button" data-preview="${id}" title="实机预览并试听 · ${name}" aria-label="实机预览并试听${name}"
        aria-controls="emotePreview" aria-expanded="false">
        <span class="emote-sample" aria-hidden="true"
          style="--row:${100 * row / (actions.length - 1)}%;--still:${100 * still[id] / 19}%;--duration:${duration}s"></span>
        <span class="emote-play" aria-hidden="true">预览</span>
      </button>
      <button type="button" data-emote="${id}">
        <span><b>${name}</b><i></i><small>${line}</small></span>
      </button>`
    library.append(item)
  }
  function endPreview() {
    if (!playing) return
    const { button, stop, timer, bar } = playing
    playing = null
    clearTimeout(timer)
    bar.cancel()
    button.setAttribute('aria-expanded', 'false')
    if (menu.open && document.activeElement === preview) button.focus({ preventScroll: true })
    preview.hidden = true
    dial.hidden = false
    stop?.()
  }
  function showPreview(button) {
    endPreview()
    const action = emotes[button.dataset.preview]
    const duration = action.duration * 1000
    $('emoteName').textContent = action.name
    button.setAttribute('aria-expanded', 'true')
    dial.hidden = true
    preview.hidden = false
    const bounds = preview.getBoundingClientRect()
    if (bounds.top < 0 || bounds.bottom > innerHeight) preview.scrollIntoView({ block: 'nearest' })
    const stop = onPreview(action.id, $('emoteCanvas'))
    const bar = preview.querySelector('i').animate(
      [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration, fill: 'forwards' },
    )
    playing = { button, stop, timer: setTimeout(endPreview, duration), bar }
  }
  preview.onclick = endPreview
  menu.addEventListener('close', endPreview)
  function select(index) {
    selected = index
    editor.select(index, arrows[index], directions[index] + '方')
    $('clearEmote').disabled = !slots[index]
    for (const button of library.querySelectorAll('[data-emote]')) {
      const i = slots.indexOf(button.dataset.emote)
      button.querySelector('i').textContent = arrows[i] ?? ''
      button.setAttribute('aria-pressed', i === index)
      button.title = i < 0 ? '装入' + directions[index] + '方' :
        i === index ? '已装入' + directions[index] + '方' : '与' + directions[index] + '方交换'
    }
  }
  function render() {
    $('emoteCount').textContent = slots.filter(Boolean).length + '/4'
    editor.fill(slots)
    select(selected)
  }
  function save(message) {
    endPreview()
    render()
    try {
      localStorage.setItem(storageKey, JSON.stringify(slots))
      $('emoteStatus').textContent = message
    } catch {
      $('emoteStatus').textContent = '仅本次有效'
    }
  }
  dial.onclick = e => {
    const button = e.target.closest('[data-slot]')
    if (button) return select(Number(button.dataset.slot))
    const rect = dial.getBoundingClientRect()
    const i = sector(e.clientX - rect.left - rect.width / 2, e.clientY - rect.top - rect.height / 2, rect.width * .17)
    if (i !== -1) select(i)
  }
  menu.onkeydown = e => {
    const i = arrowKeys.indexOf(e.code)
    if (i >= 0) {
      e.preventDefault()
      endPreview()
      select(i)
      dial.children[i].focus()
    }
  }
  library.onclick = e => {
    const button = e.target.closest('button')
    if (!button) return
    if (button.dataset.preview) return showPreview(button)
    const id = button.dataset.emote
    const other = slots.indexOf(id)
    if (other === selected) return endPreview()
    if (other >= 0) slots[other] = slots[selected]
    slots[selected] = id
    save(other >= 0 && slots[other] ? '已交换位置' : '已装入' + directions[selected] + '方')
  }
  $('clearEmote').onclick = () => {
    slots[selected] = null
    save('已卸下' + directions[selected] + '方动作')
  }
  $('resetEmotes').onclick = () => {
    slots.splice(0, 4, ...normalizeWheel())
    save('已恢复默认')
  }
  $('roomEmotes').onclick = () => {
    $('emoteStatus').textContent = '点图预览 · 点名称装入'
    menu.showModal()
    dial.children[selected].focus({ preventScroll: true })
  }
  $('finishEmotes').onclick = () => menu.close()
  $('lobby').addEventListener('close', () => menu.close())
  render()
}

export function setupEmotes({ canOpen, onPlay, onPreview, onTap, onToggle }) {
  const slots = savedSlots()
  setupEditor(slots, onPreview)
  const wheel = $('emoteWheel')
  const dial = $('emoteDial')
  const game = createDial(dial, false)
  const prompt = wheel.querySelector('.emote-prompt')
  const mousePrompt = [...prompt.childNodes]
  const cursor = document.createElement('i')
  cursor.className = 'emote-cursor'
  dial.append(cursor)
  let timer, x, y, radius, selected, renderedSlots, touch

  function cancel() {
    if (timer) clearTimeout(timer)
    timer = null
    touch = null
    if (wheel.hidden) return
    wheel.hidden = true
    onToggle?.()
  }
  function select(i) {
    if (selected === i) return
    selected = i
    const action = emotes[slots[i]]
    if (i < 0) game.select(i, '选择动作', touch ? '滑动选择' : '鼠标或方向键')
    else game.select(i, arrows[i], action?.line ?? '空位 · 取消')
  }
  function open() {
    timer = null
    if (!canOpen()) return cancel()
    onToggle?.()
    if (!renderedSlots || slots.some((id, i) => id !== renderedSlots[i])) {
      game.fill(slots)
      renderedSlots = [...slots]
    }
    selected = null
    select(touch ? touch.direction : -1)
    if (touch) prompt.textContent = '松手释放　·　滑回起点取消'
    else prompt.replaceChildren(...mousePrompt)
    wheel.hidden = false
    x = y = 0
    radius = dial.offsetWidth / 2
    cursor.hidden = true
    function check() {
      if (wheel.hidden) return
      if (!canOpen()) return cancel()
      requestAnimationFrame(check)
    }
    requestAnimationFrame(check)
  }
  function finish() {
    const tap = !!timer
    const id = slots[selected]
    cancel()
    if (!canOpen()) return
    if (tap) onTap?.()
    else if (id) onPlay(id)
  }
  function capture(e) {
    e.preventDefault()
    e.stopImmediatePropagation()
  }
  // Keep the browser's pointer lock. Capture both mouse APIs so neither aim
  // nor spin reacts to wheel gestures, including in unlocked fallback mode.
  window.addEventListener('pointermove', e => {
    // The wheel only owns its own finger. Keep the movement stick live.
    if (!wheel.hidden && !touch) e.stopImmediatePropagation()
  }, true)
  window.addEventListener('mousemove', e => {
    if (wheel.hidden) return
    e.stopImmediatePropagation()
    if (touch) return
    if (document.pointerLockElement) {
      x += e.movementX
      y += e.movementY
      const scale = Math.max(1, Math.hypot(x, y) / radius)
      x /= scale
      y /= scale
      cursor.hidden = false
      cursor.style.transform = `translate(${x}px,${y}px)`
    } else {
      x = e.clientX - innerWidth / 2
      y = e.clientY - innerHeight / 2
    }
    select(sector(x, y, radius * .32))
  }, true)
  function keyDown(e, code) {
    if (code === 'KeyR' && !e.ctrlKey && !e.metaKey && !e.altKey && canOpen()) {
      capture(e)
      if (!e.repeat && !timer && wheel.hidden) timer = setTimeout(open, holdTime)
      return true
    }
    if (!timer && wheel.hidden) return
    if (code === 'Escape') {
      capture(e)
      cancel()
      return true
    } else if (e.key === 'Alt' || ['KeyC', 'KeyH', 'Space', 'Forehand', 'Backhand', 'KeyF'].includes(code)) {
      cancel()
    } else if (!touch && !wheel.hidden && arrowKeys.includes(e.code)) {
      capture(e)
      cursor.hidden = true
      x = y = 0
      select(arrowKeys.indexOf(e.code))
      return true
    }
  }
  function keyUp(e, code) {
    if (code !== 'KeyR' || touch || (!timer && wheel.hidden)) return
    capture(e)
    finish()
    return true
  }
  for (const event of ['blur', 'resize']) window.addEventListener(event, cancel, true)
  document.addEventListener('pointerlockchange', cancel)
  document.addEventListener('visibilitychange', cancel)
  return {
    cancel,
    keyDown,
    keyUp,
    touchStart() {
      if (timer || !wheel.hidden || !canOpen()) return false
      touch = { direction: -1 }
      timer = setTimeout(open, holdTime)
      return true
    },
    touchMove(dx, dy) {
      if (!touch) return
      // A thumb may already have slid before the long press opens the dial.
      touch.direction = sector(dx, dy, 16)
      if (!wheel.hidden) select(touch.direction)
    },
    touchEnd() {
      if (touch) finish()
    },
    get active() { return !wheel.hidden },
    get slots() { return [...slots] },
  }
}
