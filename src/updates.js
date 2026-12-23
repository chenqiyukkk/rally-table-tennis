// Each publication gets its own date and sequence, including same-day fixes.
export const release = {
  id: '2026-12-23.6',
  title: '小碎步与触拍弹飞',
  art: 'assets/captain.webp',
  notes: [
    ['步法调整', '连续轻点方向键可小步微调。想快移时，轻点一下同方向键，第二下按住约 0.12 秒，松开后减速。'],
    ['接发弹飞', '联机接发时，遮挡发球和队长的「藏锋」会让球在触拍后向随机方向弹出。叠加只触发一次，仍可按空格质疑遮挡。'],
    ['动作预览', '动作轮盘的 10 个动作都可悬停试看。点击图片用当前角色演示并试听，点名称装入。'],
    ['第一人称', '做动作时镜头跟随角色转身、俯身和侧倾。引拍或挥拍会立即回到击球视角。'],
    ['排位配置', '按昵称分别记住上次联机排位和人机排位的角色与装备。开局前仍可改选。'],
    ['对局流畅度', '减少球尾迹和界面的重复绘制，改善联机抖动时动作倒退的问题。'],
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
  if (location.protocol === 'file:') {
    document.title = 'RALLY · 本机版 ' + release.id
    document.querySelector('.home-rail strong span').textContent = '本机版 ' + release.id
    $('homeUpdates').title = release.title + ' · 查看更新公告'
  }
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
