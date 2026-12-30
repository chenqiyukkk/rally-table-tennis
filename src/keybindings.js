// Keep movement and action codes canonical at the gameplay/network boundary.
// A physical key can move to another action without changing game rules.
const groups = [
  ['击球与发球', [
    ['Forehand', '正手击球', 'Mouse0'], ['Backhand', '反手击球', 'Mouse2'],
    ['KeyF', '反手备用键'], ['Space', '发球 / 接发 / 跳跃 / 质疑'],
    ['KeyQ', '上一种发球 / 苍 / 解'], ['KeyE', '下一种发球 / 赫 / 捌'], ['KeyB', '勾手遮挡'],
  ]],
  ['移动与技能', [
    ['KeyW', '上步'], ['KeyS', '退台'], ['KeyA', '向左移动'], ['KeyD', '向右移动'],
    ['ShiftLeft', '按住下蹲'], ['KeyC', '发动技能 / 開'], ['KeyR', '回正视角 / 长按动作轮盘'],
  ]],
  ['对局操作', [
    ['KeyT', '战术暂停 / 训练设置'], ['KeyV', '切换视角'], ['KeyM', '切换声音'],
  ]],
  ['教学与帮助', [
    ['ArrowLeft', '上一课'], ['ArrowRight', '下一课'], ['KeyH', '操作指南'],
  ]],
]
const rows = groups.flatMap(([, options]) => options)
const names = Object.fromEntries(rows.map(([id, title]) => [id, title]))
export const defaultBindings = Object.freeze(Object.fromEntries(rows.map(([id, , code = id]) => [id, code])))
const storageKey = 'rally.bindings.v1'
const label = {
  Mouse0: '左键', Mouse1: '中键', Mouse2: '右键', Mouse3: '侧键 1', Mouse4: '侧键 2',
  Space: '空格', ShiftLeft: 'Shift', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Backquote: '`', Minus: '−', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: '；', Quote: "'", Comma: ',', Period: '.', Slash: '/', Enter: '回车', Backspace: '退格',
  Home: 'Home', End: 'End', PageUp: 'PgUp', PageDown: 'PgDn', Insert: 'Ins', Delete: 'Del',
  NumpadAdd: '数字 +', NumpadSubtract: '数字 −', NumpadMultiply: '数字 ×', NumpadDivide: '数字 ÷',
  NumpadEnter: '数字 ↵', NumpadDecimal: '数字 .',
}
for (let n = 0; n <= 9; n++) {
  label['Digit' + n] = String(n)
  label['Numpad' + n] = '数字 ' + n
}
for (const key of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') label['Key' + key] = key

export function normalizeBindings(saved) {
  const out = { ...defaultBindings }
  for (const id of Object.keys(out)) {
    const code = saved?.[id]
    if (typeof code === 'string' && Object.hasOwn(label, code)) out[id] = code
  }
  // Reject partial/edited storage that would make an action unreachable.
  return new Set(Object.values(out)).size === rows.length ? out : { ...defaultBindings }
}

export function assignBinding(current, id, code) {
  if (!Object.hasOwn(defaultBindings, id) || !Object.hasOwn(label, code)) return current
  const other = Object.keys(current).find(action => current[action] === code)
  const next = { ...current }
  if (other) next[other] = next[id]
  next[id] = code
  return next
}

let bindings, assigned, custom
export let bindingVersion = 0
function apply(bind) {
  bindings = bind
  assigned = new Map(rows.map(([id]) => [bindings[id], id]))
  custom = rows.some(([id]) => bindings[id] !== defaultBindings[id])
  bindingVersion++
}
try { apply(normalizeBindings(JSON.parse(localStorage.getItem(storageKey)))) }
catch { apply(defaultBindings) }

export const physicalLabel = code => label[code] ?? code
const canonicalKey = code => code === 'ShiftRight' ? 'ShiftLeft' : code
export function actionFor(code) {
  if (code === 'Escape' || code === 'AltLeft' || code === 'AltRight') return code
  const action = assigned.get(canonicalKey(code))
  return action === 'ShiftLeft' && code === 'ShiftRight' ? 'ShiftRight' : action
}
const padLabels = {
  Forehand:'RT', Backhand:'LT', KeyF:'LT', Space:'A', KeyQ:'LB', KeyE:'RB', KeyB:'↑',
  KeyW:'摇杆↑', KeyA:'摇杆←', KeyS:'摇杆↓', KeyD:'摇杆→', ShiftLeft:'B',
  KeyC:'Y', KeyR:'X', KeyT:'↓', KeyV:'View', ArrowLeft:'←', ArrowRight:'→',
}
let usingPad=false, refreshPad
export function setPadLabels(active) {
  if(active===usingPad)return
  usingPad=active
  bindingVersion++
  refreshPad?.()
}
export const bindingLabel = id => usingPad && padLabels[id] || label[bindings[id]]

const tokens = { '鼠标左键': 'Forehand', '左键': 'Forehand', '右键': 'Backhand', '空格': 'Space', Shift: 'ShiftLeft' }
for (const [id] of rows) if (id.startsWith('Key')) tokens[id.slice(3)] = id
export function bindingText(text) {
  if (!custom && !usingPad) return text
  if (usingPad) text=text.replace(/右键或 F|右键 或 F/g,'右键').replace(/鼠标左键/g,'左键')
  return text.replace(/鼠标左键|左键|右键|空格|Shift|\b[WASDFQEBCRTVMH]\b/g,
    token => bindingLabel(tokens[token]))
}
const fields = new Set(['stage', 'brush', 'hint', 'powerText', 'smashAction', 'skillStatus', 'campTask',
  'outcome', 'pointReason', 'timeoutReason', 'reason', 'lessonFeed', 'lessonCue', 'lessonStatus', 'callInfo'])
export function bindingHint(id, value) {
  if ((!custom && !usingPad) || typeof value !== 'string' || !fields.has(id)) return value
  if (value === '左正手 · 右反手') return bindingLabel('Forehand') + '正手 · ' + bindingLabel('Backhand') + '反手'
  return bindingText(value)
}

// Cache the original text nodes so swapping keys never replaces the result
// twice. Do not walk arbitrary DOM or rewrite nicknames, scores or room names.
function watchLabels() {
  if (document.documentElement.classList.contains('touch-play')) return () => {}
  const parts = []
  const targets = '#guide dl, #serviceOptions, #lessonPanel > small, #campEdit kbd, #view kbd, #timeoutButton kbd, ' +
    '#feet .sub, #force .sub, #prev, #next, #hookOption, #start kbd, #challengeServe kbd, #emoteMenu > p, .emote-prompt'
  for (const target of document.querySelectorAll(targets)) {
    const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT)
    while (walker.nextNode()) {
      if(!walker.currentNode.parentElement.closest('[data-pad-guide]'))
        parts.push([walker.currentNode, walker.currentNode.data])
    }
  }
  const titles = ['campEdit', 'sound', 'help'].map(id => document.getElementById(id)).filter(Boolean)
    .map(button => [button, button.title])
  return () => {
    for (const [node, text] of parts) {
      let result = bindingText(text)
      if (usingPad && text.includes('← → 切课')) result = result.replace('Alt 鼠标','Start 暂停')
      if (custom && text.includes('← → 切课')) result = result.replace('← →', bindingLabel('ArrowLeft') + ' ' + bindingLabel('ArrowRight'))
      if (custom && text === '左右键击球') result = '正手与反手'
      if (node.data !== result) node.data = result
    }
    for (const [button, title] of titles) button.title = bindingText(title)
    for (const icon of document.querySelectorAll('#force .mouse'))
      icon.hidden = usingPad || bindings.Forehand !== 'Mouse0' || bindings.Backhand !== 'Mouse2'
    const skill = document.getElementById('skillKey')
    if (skill) skill.textContent = bindingLabel('KeyC')
    for (const [id, code] of [['challengeServe', 'Space'], ['skillButton', 'KeyC'], ['view', 'KeyV']]) {
      const button = document.getElementById(id)
      if (!button || button.classList.contains('passive')) continue
      const key = bindings[code]
      if (key.startsWith('Mouse')) button.removeAttribute('aria-keyshortcuts')
      else button.setAttribute('aria-keyshortcuts', key.replace(/^(Key|Digit)/, ''))
    }
  }
}

export function mountBindings(container) {
  const refreshLabels = watchLabels()
  refreshPad=refreshLabels
  refreshLabels()
  container.innerHTML =
    '<div class="bind-toolbar"><p id="bindingStatus" role="status"></p>' +
    '<button type="button" id="swapBinding" hidden>交换按键</button>' +
    '<button type="button" id="cancelBinding" hidden>取消</button>' +
    '<button type="button" id="resetBindings">恢复默认</button></div>' +
    '<div class="bind-grid"></div>' +
    '<p class="bind-note">同方向轻点后再按住可快移。按住 Alt 显示鼠标，Esc 暂停或返回。</p>'
  const find = selector => container.querySelector(selector)
  const status = find('#bindingStatus'), swap = find('#swapBinding')
  const clear = find('#cancelBinding'), reset = find('#resetBindings')
  const buttons = new Map()
  const guide = '点选操作，再按键盘或鼠标键。支持中键和侧键，改动自动保存。'
  let editing, candidate, suppressClick = false
  for (const [title, actions] of groups) {
    const section = document.createElement('section')
    const heading = document.createElement('h3')
    heading.textContent = title
    section.append(heading)
    for (const [id, name] of actions) {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.binding = id
      button.append(name, document.createElement('kbd'))
      button.onclick = () => {
        editing = id
        candidate = null
        render('请按下「' + name + '」的新按键，Esc 取消。')
      }
      section.append(button)
      buttons.set(id, button)
    }
    find('.bind-grid').append(section)
  }
  function render(message) {
    status.textContent = message
    clear.hidden = !editing
    swap.hidden = !candidate
    reset.hidden = !!editing
    for (const [id, button] of buttons) {
      button.classList.toggle('changed', bindings[id] !== defaultBindings[id])
      button.setAttribute('aria-pressed', editing === id)
      button.lastChild.textContent = editing === id ? (candidate ? label[candidate] : '请按键') : label[bindings[id]]
    }
  }
  function cancel(message = guide) {
    editing = candidate = null
    render(message)
  }
  function save(next, message) {
    apply(next)
    try { localStorage.setItem(storageKey, JSON.stringify(next)) }
    catch { message = '浏览器无法保存，改动仅在本页生效。' }
    refreshLabels()
    cancel(message)
  }
  function confirm(code) {
    const button = buttons.get(editing)
    save(assignBinding(bindings, editing, code), '已保存 · ' + names[editing] + '　' + label[code])
    button.focus({ preventScroll: true })
  }
  function capture(e) {
    if (e.type === 'mousedown') suppressClick = false
    if (!editing) return
    if (!container.getClientRects().length) return cancel()
    const mouse = e.type === 'mousedown'
    if (mouse && e.button === 0) {
      if (!container.contains(e.target)) return cancel()
      if (e.target === clear || e.target === swap) return
      suppressClick = true
    }
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.repeat || e.isComposing) return
    if (e.code === 'Escape') return cancel()
    const code = mouse ? 'Mouse' + e.button : canonicalKey(e.code)
    candidate = null
    if (e.ctrlKey || e.altKey || e.metaKey || !Object.hasOwn(label, code))
      return render('此键为系统或浏览器保留，请换一个键。')
    const other = assigned.get(code)
    if (other && other !== editing) {
      candidate = code
      return render(label[code] + ' 已用于「' + names[other] + '」，可交换或重选。')
    }
    confirm(code)
  }
  clear.onclick = () => cancel()
  swap.onclick = () => confirm(candidate)
  reset.onclick = () => save(defaultBindings, '已恢复默认键位')
  window.addEventListener('keydown', capture, true)
  window.addEventListener('mousedown', capture, true)
  // Mouse capture may produce a click after mousedown even if it was cancelled.
  container.addEventListener('click', e => {
    if (suppressClick && e.detail) {
      suppressClick = false
      e.stopImmediatePropagation()
    }
  }, true)
  for (const type of ['contextmenu', 'auxclick']) container.addEventListener(type, e => e.preventDefault())
  window.addEventListener('blur', () => { if (editing) cancel() })
  container.closest('dialog')?.addEventListener('close', () => cancel())
  cancel()
  return { cancel }
}
