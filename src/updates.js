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

export function setupUpdates(home, showPartners) {
  const $ = id => document.getElementById(id)
  const dialog = $('updateDialog')
  const list = $('updateList')
  const mute = $('muteUpdates')
  const latest = $('latestUpdate')
  const preview = document.createElement('button')
  const local = location.protocol === 'file:' || !!document.querySelector('meta[name="rally-desktop-preview"],meta[name="rally-phone-preview"]')
  const history = $('updateHistory')
  const archive = releases.slice(1)
  const seen = readSeen()
  const version = 'v' + release.version
  dialog.dataset.release = release.id
  $('homeUpdates').title = '更新公告 · ' + version
  if (local) {
    document.title = 'RALLY · 滨江夜场 · 本机版'
    document.querySelector('.home-rail strong span').textContent = '本机版 · 夜场试玩'
    $('homeUpdates').title = '夜场试玩与更新公告'
    $('homeUpdates').setAttribute('aria-label', $('homeUpdates').title)
    $('homeUpdates').querySelector('span').textContent = '试玩指南'
    latest.textContent = '版本公告'
    mute.parentElement.hidden = true
    preview.id = 'previewUpdate'
    preview.type = 'button'
    preview.textContent = '夜场试玩'
    preview.setAttribute('aria-controls','updateList')
    latest.before(preview)
    dialog.classList.add('local-guide')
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
    history.setAttribute('aria-pressed', String(view === 'history' || view === 'past'))
    preview.setAttribute('aria-pressed', String(view === 'preview'))
    dialog.classList.toggle('show-preview',view==='preview')
    $('updateTitle').textContent = title
    $('updateDate').hidden = view === 'history' || view === 'preview'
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

  // The guide and direct links share the same setup dialogs.
  function tryMode(target) {
    if (target === 'precision') {
      $('homeCamp').click()
      $('campModes').querySelector('[data-value="precision"]').click()
    } else if (target === 'feel') {
      $('homeSettings').click()
      $('editFeel').click()
    } else if (target === 'library') {
      $('homeReplay').click()
    } else {
      $('homeSolo').click()
      if (target === 'rival') $('soloRival').click()
      else if (target === 'partners') $('soloPartners').click()
      else if (target === 'duo') {
        // Show the illustrated lineup. A1 keeps the player's current pick.
        // Only starting a game commits this selection to local storage.
        showPartners(false, { lineup: [null, 'fan', 'sukuna', 'dazuo'], first: 2, level: 1 })
      } else $('endgameList').querySelector('button').focus()
    }
  }

  function showPreview() {
    setView('preview','滨江夜场')
    delete list.dataset.notice
    $('updateVersion').textContent = '本机试玩 · 12.30'
    $('updateArt').src = 'assets/rally-night.webp'
    const entries = [
      ['rival','自选对手','在人机对战点「选对手」，指定球员、难度和先发方。也能跟同角色过招。'],
      ['partners','搭档练习','自选双打阵容。点「同屏双打」，两人共用键盘或接手柄，在同一台电脑组队。'],
      ['pressure','决胜时刻','从 10∶8、10∶10 或 8∶10 开局。先选难度，再试试连救两个赛点。'],
      ['precision','九宫挑战','发九球，逐格瞄准。靶心和连续命中都有加分，每天还有一条新路线。'],
      ['','合作双打','开双打房间，邀请一位好友。两人到齐后，房主可以选择难度，组队挑战电脑。'],
      ['library','来球加练','在录像馆选一局，再选一分点「练这球」，重接五次。整局回放还可以点「练失分」。'],
      ['feel','击球手感','操作设置可以试挥和调灵敏度。暂停时可调画质，在音量设置里开启震动。'],
    ]
    for (const [target,title,copy] of entries) {
      const row = document.createElement(target ? 'button' : 'div')
      row.className = 'preview-entry'
      if (target) {
        row.type = 'button'
        row.dataset.try = target
        row.onclick = () => {
          dialog.close()
          tryMode(target)
        }
      }
      const heading = document.createElement('b')
      heading.textContent = title
      const text = document.createElement('p')
      text.textContent = copy
      row.append(heading,text)
      list.append(row)
    }
  }
  preview.onclick = showPreview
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
    if (local) showPreview()
    else showNotice(release)
    dialog.showModal()
  }
  $('homeUpdates').onclick = show
  $('acceptUpdate').onclick = $('closeUpdate').onclick = () => dialog.close()
  // Invitations have already opened the lobby. A direct guide link only
  // opens a setup screen and never commits a lineup, joins or starts a game.
  if (!home.open) return
  const target = location.hash.match(/^#try=(duo|rival|pressure|precision|feel|library)$/)
  if (target) tryMode(target[1])
  else if (!local && /^https?:$/.test(location.protocol) && !muted()) show()
}
