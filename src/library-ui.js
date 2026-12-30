import { athlete } from './characters.js'
import { setCard } from './card-art.js'
import { MatchTape } from './replay.js'
import { pointIndex } from './recap.js'
import { createLibrary, libraryCard } from './replay-library.js'
import { exampleAvailable, exampleFile } from './night-example.js'

const $ = (id) => document.getElementById(id)
const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const stamp = (date) => dateFormat.format(new Date(date))
const unavailable = '当前浏览器无法访问录像馆。仍可打开 .rally 文件，或在赛后手动下载。'
const outcomes = {
  saved: '已存本机 · 回看本局',
  off: '回放与保存本局录像',
  size: '超出容量 · 手动保存',
  failed: '未能自动保存 · 手动下载',
}
function child(root, tag, name, label) {
  const el = document.createElement(tag)
  el.className = name
  if (tag === 'button') el.type = 'button'
  if (label !== undefined) el.textContent = label
  root.append(el)
  return el
}
function summary(card) {
  const names = card.players.map((id) => athlete(id).name)
  return names.length === 4 ? [names[0] + ' / ' + names[2], names[1] + ' / ' + names[3]] : names
}

export function setupLibrary(play) {
  const dialog = $('replayLibrary'),
    list = $('libraryList'),
    note = $('libraryNote')
  const recent = $('libraryRecent'),
    pinned = $('libraryPinned'),
    auto = $('libraryAuto')
  const remove = $('libraryDelete')
  const example = $('libraryExample')
  example.hidden = !exampleAvailable()
  example.onclick = () => watch(null, false)
  const db = createLibrary()
  let favorites = false,
    generation = 0,
    pending = Promise.resolve(),
    focusId = null
  let waiting = false

  async function action(change, done) {
    if (waiting || !dialog.open) return
    const version = generation
    auto.disabled = true
    waiting = true
    try {
      const result = await change()
      if (version !== generation || !dialog.open) return
      await refresh(
        result === 'favorite'
          ? '收藏已满，请先取消一局收藏。'
          : result === 'missing'
            ? '该录像已在其他窗口删除。'
            : done,
      )
    } catch {
      if (dialog.open && version === generation) await refresh('本机存储操作失败，请稍后重试。')
    } finally {
      waiting = false
    }
  }
  async function watch(card, best) {
    if (waiting || !dialog.open) return
    const version = generation
    auto.disabled = true
    waiting = true
    if (!card) {
      example.disabled = true
      const highlight = $('libraryHighlight')
      if (highlight) highlight.disabled = true
      note.textContent = '正在准备双打回放…'
    }
    try {
      const file = card ? await db.get(card.id) : await exampleFile()
      const tape = await MatchTape.open(file)
      if (!dialog.open || version !== generation) return
      focusId = card?.id ?? null
      dialog.close()
      play(tape, best ? pointIndex(tape).longest : -1)
    } catch {
      if (dialog.open && version === generation) {
        const message = card
          ? '该录像已移除或无法读取。你仍可打开下载过的文件。'
          : '示范局未能载入，请重试或打开本机 .rally 文件。'
        await refresh(message)
      }
    } finally {
      example.disabled = false
      const highlight = $('libraryHighlight')
      if (highlight) highlight.disabled = false
      waiting = false
    }
  }
  function row(card) {
    const root = child(list, 'article', 'library-row')
    root.dataset.id = card.id
    root.dataset.result = card.winner === 1 ? 'won' : 'lost'
    const main = child(root, 'button', 'library-main')
    const portraits = child(main, 'span', 'library-pair')
    for (const id of card.players.slice(0, 2)) {
      const tile = child(portraits, 'span', 'library-avatar')
      const img = child(tile, 'img', '')
      img.alt = ''
      setCard(img, athlete(id).id)
    }
    const details = child(main, 'span', 'library-details')
    const names = summary(card)
    const match = names.join(' 对 ')
    const score = card.score.join('∶')
    child(details, 'b', '', match)
    child(details, 'span', 'library-mode', card.mode + (card.partial ? ' · 仅前段' : ''))
    child(
      details,
      'small',
      '',
      stamp(card.date) +
        ' · ' +
        Math.floor(card.duration / 60) +
        ':' +
        String(Math.floor(card.duration % 60)).padStart(2, '0'),
    )
    main.title = match + '　' + score + '　播放整局'
    main.setAttribute('aria-label', main.title)
    const result = child(main, 'span', 'library-score')
    child(result, 'b', '', score)
    child(result, 'small', '', card.winner === 1 ? '胜　▶' : '负　▶')
    main.onclick = () => watch(card, false)
    const side = child(root, 'div', 'library-actions')
    const best = child(
      side,
      'button',
      'library-best',
      card.high ? '最长 ' + card.high + ' 拍 ↗' : '整局回放 ↗',
    )
    best.title = card.fast ? '最快 ' + card.fast + ' km/h' : '播放整局'
    best.onclick = () => watch(card, !!card.high)
    const pin = child(side, 'button', 'library-pin', card.favorite ? '★' : '☆')
    pin.setAttribute('aria-pressed', String(card.favorite))
    pin.title = card.favorite ? '移回最近' : '收藏录像'
    pin.setAttribute('aria-label', pin.title + ' ' + score)
    pin.onclick = () =>
      action(
        () => db.favorite(card.id, !card.favorite),
        card.favorite ? '已移回最近。' : '已收藏，不会被新对局覆盖。',
      )
    const del = child(side, 'button', 'library-delete', '删除')
    del.setAttribute('aria-label', '删除录像 ' + score)
    del.onclick = () => {
      if (waiting) return
      $('deleteInfo').textContent = stamp(card.date) + '　' + match + '　' + score + '。已下载的文件会保留。'
      $('confirmDelete').onclick = () => {
        remove.close()
        action(() => db.remove(card.id), '已删除这局录像。')
      }
      remove.showModal()
    }
  }
  function highlight() {
    const button = child(list, 'button', 'library-empty')
    button.id = 'libraryHighlight'
    child(button, 'small', '', '双打示范　/　小蓝 × 两面宿傩')
    child(button, 'b', '', '看最长回合　18 拍 ›')
    child(button, 'span', '', '转动镜头，点「练这球」重接')
    button.onclick = () => watch(null, true)
  }
  function paint({ cards, auto: enabled }, message) {
    auto.checked = enabled
    auto.disabled = false
    const entries = cards.filter((item) => item.favorite === favorites)
    recent.dataset.count = cards.filter((c) => !c.favorite).length
    pinned.dataset.count = cards.filter((c) => c.favorite).length
    list.replaceChildren()
    for (const card of entries) row(card)
    if (!entries.length && !favorites && !example.hidden) {
      highlight()
    } else if (!entries.length) {
      child(
        list,
        'div',
        'library-empty',
        favorites
          ? '点击录像旁的 ☆，把想留下的对局放在这里。'
          : enabled
            ? '打完第一局，就能在这里回看。'
            : '自动保存已关闭，可打开下载过的 .rally 文件。',
      )
    }
    const size = (entries.reduce((n, c) => n + c.size, 0) / 1048576).toFixed(1)
    note.textContent =
      message ||
      (favorites ? '最多收藏 5 局，单独保留。' : '仅此浏览器 · 最多保留最近 5 局。') +
        '　' +
        size +
        ' / 24 MiB'
    if (focusId != null) {
      list.querySelector('[data-id="' + focusId + '"] .library-main')?.focus()
      focusId = null
    }
  }
  async function refresh(message) {
    const version = ++generation
    recent.setAttribute('aria-pressed', String(!favorites))
    pinned.setAttribute('aria-pressed', String(favorites))
    auto.disabled = true
    list.setAttribute('aria-busy', 'true')
    try {
      await pending
      const data = await db.list()
      if (dialog.open && version === generation) paint(data, message)
    } catch {
      if (!dialog.open || version !== generation) return
      list.replaceChildren()
      if (favorites || example.hidden) child(list, 'div', 'library-empty', '无法读取本机录像')
      else highlight()
      auto.checked = false
      auto.disabled = true
      note.textContent = message || unavailable
    } finally {
      if (version === generation) list.removeAttribute('aria-busy')
    }
  }
  function show(restore = false) {
    if (!restore) {
      favorites = false
      focusId = null
    }
    list.replaceChildren()
    note.textContent = '正在读取本机录像…'
    dialog.showModal()
    refresh()
  }
  $('homeReplay').onclick = (e) => (e.shiftKey ? $('replayFile').click() : show())
  $('openRecording').onclick = () => $('replayFile').click()
  $('closeLibrary').onclick = () => dialog.close()
  $('cancelDelete').onclick = () => remove.close()
  auto.onchange = () => {
    const value = auto.checked
    auto.disabled = true
    action(() => db.auto(value), value ? '已开启自动保存。' : '已关闭自动保存，已有录像会保留。')
  }
  for (const tab of [recent, pinned])
    tab.onclick = () => {
      if (waiting) return
      favorites = tab === pinned
      list.replaceChildren()
      refresh()
    }
  return {
    show,
    save(game, tape, report, current) {
      const card = libraryCard(game, tape, report)
      const button = $('saveReplay')
      button.dataset.store = 'writing'
      $('replayStore').textContent = '回放与保存本局录像'
      pending = pending
        .then(() => db.save(card, () => tape.file()))
        .catch(() => 'failed')
        .then((outcome) => {
          if (!current()) return
          button.dataset.store = outcome
          $('replayStore').textContent = outcomes[outcome]
          button.title = outcome === 'saved' ? '本机录像馆 · 最近 5 局自动保存' : '回看本局或下载录像'
        })
    },
  }
}
