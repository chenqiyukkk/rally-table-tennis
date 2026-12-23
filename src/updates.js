import { release, releases } from './releases.js'

export { release, releases }

const storageKey = 'rally.updates.muted'
const seenKey = 'rally.updates.seen'
const kinds = { major: '大更新', minor: '小更新', patch: '修复' }

function versionLabel(item) {
  return item.version ? 'v' + item.version + ' · ' + kinds[item.kind] : '原公告 #' + item.id.split('.')[1]
}

function readSeen() {
  try {
    const ids = JSON.parse(localStorage.getItem(seenKey))
    if (Array.isArray(ids)) return new Set(ids)
  } catch { /* Storage may be blocked or contain invalid data. */ }
  return new Set()
}

// Use the player's calendar day, not a rolling 24 hours or UTC midnight.
export function muteStamp(id, date = new Date()) {
  return [id, date.getFullYear(), date.getMonth() + 1, date.getDate()].join('/')
}

export function setupUpdates(home) {
  const $ = id => document.getElementById(id)
  const dialog = $('updateDialog')
  const list = $('updateList')
  const mute = $('muteUpdates')
  const latest = $('latestUpdate')
  const history = $('updateHistory')
  const archive = releases.slice(1)
  const seen = readSeen()
  const version = 'v' + release.version
  dialog.dataset.release = release.id
  $('homeUpdates').title = '更新公告 · ' + version
  if (location.protocol === 'file:') {
    document.title = 'RALLY · 本机版 ' + version
    document.querySelector('.home-rail strong span').textContent = '本机版 ' + version
  }

  function remember(id) {
    if (seen.has(id)) return
    seen.add(id)
    try {
      // Merge visits from other tabs before saving.
      for (const other of readSeen()) seen.add(other)
      localStorage.setItem(seenKey, JSON.stringify([...seen]))
    } catch { /* Still track visits for this session. */ }
  }

  function setView(view, title) {
    const unread = archive.filter(item => !seen.has(item.id)).length
    $('unreadUpdates').hidden = !unread
    $('unreadUpdates').textContent = unread + ' 未读'
    $('historyLabel').textContent = view === 'past' ? '‹ 返回目录' : '历史公告'
    latest.setAttribute('aria-pressed', String(view === 'latest'))
    history.setAttribute('aria-pressed', String(view !== 'latest'))
    $('updateTitle').textContent = title
    $('updateDate').hidden = view === 'history'
    list.setAttribute('aria-label', title)
    list.replaceChildren()
    list.scrollTop = 0
  }

  function showNotice(item) {
    const date = item.id.split('.')[0]
    remember(item.id)
    setView(item === release ? 'latest' : 'past', item.title)
    $('updateVersion').textContent = versionLabel(item)
    $('updateDate').dateTime = date
    $('updateDate').textContent = date.replaceAll('-', '.')
    $('updateArt').src = item.art
    list.dataset.notice = item.id
    for (const [label, copy] of item.notes) {
      const row = document.createElement('div')
      const title = document.createElement('b')
      const text = document.createElement('p')
      title.textContent = label
      text.textContent = copy
      row.append(title, text)
      list.append(row)
    }
  }

  latest.onclick = () => showNotice(release)
  history.onclick = () => {
    const previous = list.dataset.notice
    setView('history', '历史公告')
    delete list.dataset.notice
    $('updateVersion').textContent = '共 ' + archive.length + ' 期'
    $('updateArt').src = release.art
    for (const item of archive) {
      const row = document.createElement('button')
      row.type = 'button'
      row.className = 'update-entry'
      row.dataset.id = item.id
      const title = document.createElement('strong')
      const meta = document.createElement('span')
      title.textContent = item.title
      meta.textContent = item.id.split('.')[0].replaceAll('-', '.') + '  ·  ' + versionLabel(item)
      row.append(title, meta)
      if (!seen.has(item.id)) {
        const badge = document.createElement('small')
        badge.textContent = '未读'
        row.append(badge)
      }
      row.onclick = () => {
        showNotice(item)
        list.focus({ preventScroll: true })
      }
      list.append(row)
    }
    // Return to the same row even when the archive spans several screens.
    if (previous && previous !== release.id) list.querySelector('[data-id="' + previous + '"]')?.focus()
  }

  function muted() {
    try { return localStorage.getItem(storageKey) === muteStamp(release.id) }
    catch { return false }
  }
  mute.onchange = () => {
    try {
      if (mute.checked) localStorage.setItem(storageKey, muteStamp(release.id))
      else if (muted()) localStorage.removeItem(storageKey)
    } catch {
      mute.checked = false
      mute.disabled = true
      mute.parentElement.lastChild.textContent = '浏览器未允许保存'
    }
  }
  function show() {
    mute.checked = muted()
    showNotice(release)
    dialog.showModal()
  }
  $('homeUpdates').onclick = show
  $('acceptUpdate').onclick = $('closeUpdate').onclick = () => dialog.close()
  // Invitation links have already opened the lobby. Never interrupt a match
  // or show a second modal when the player returns to the menu.
  if (home.open && /^https?:$/.test(location.protocol) && !muted()) show()
}
