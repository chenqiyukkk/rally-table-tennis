// Each publication gets its own date and sequence, including same-day fixes.
export const release = {
  id: '2026-12-23.1',
  title: '柳哥登场，日直开打',
  art: 'assets/liuge-shot.webp',
  notes: [
    ['新角色', '柳哥装备日式直板后六项能力各加 3 点。接出台球时，右键蓄力到 55% 就能打出直板反手攻。'],
    ['新技能', '长臂猿的接球范围扩大 14 厘米。左手将大左按 C 发动「哟西！」，补 5 点体力，士气落后越多，恢复越多。'],
    ['球拍装备', '主菜单可选底板和四种胶皮。联机先锁定角色，再选球拍。双方都锁定装备后开赛。'],
    ['鹰眼回放', '对手抛球后、你回击前按空格质疑遮挡。被判遮挡也能按空格申诉。每人每场 2 次，失败才扣。'],
    ['倒地爆冲', '向反手侧快速移动时打正手爆冲即可触发。球速更快、上旋更强，联机双方同步观看特写。'],
  ],
}

const storageKey = 'rally.updates.muted'

// Use the player's calendar day, not a rolling 24 hours or UTC midnight.
export function muteStamp(id, date = new Date()) {
  return [id, date.getFullYear(), date.getMonth() + 1, date.getDate()].join('/')
}

export function setupUpdates(home) {
  const $ = id => document.getElementById(id)
  const dialog = $('updateDialog')
  const list = $('updateList')
  const mute = $('muteUpdates')
  const date = release.id.split('.')[0]
  dialog.dataset.release = release.id
  $('updateDate').dateTime = date
  $('updateDate').textContent = date.replaceAll('-', '.')
  $('updateTitle').textContent = release.title
  for (const [label, copy] of release.notes) {
    const row = document.createElement('div')
    const title = document.createElement('b')
    const text = document.createElement('p')
    title.textContent = label
    text.textContent = copy
    row.append(title, text)
    list.append(row)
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
    $('updateArt').src = release.art
    dialog.showModal()
    list.scrollTop = 0
  }
  $('homeUpdates').onclick = show
  $('acceptUpdate').onclick = $('closeUpdate').onclick = () => dialog.close()
  // Invitation links have already opened the lobby. Never interrupt a match
  // or show a second modal when the player returns to the menu.
  if (home.open && /^https?:$/.test(location.protocol) && !muted()) show()
}
