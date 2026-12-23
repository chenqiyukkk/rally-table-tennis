// Each publication gets its own date and sequence, including same-day fixes.
export const release = {
  id: '2026-12-23.5',
  title: '藏锋特效与技能栏',
  art: 'assets/captain.webp',
  notes: [
    ['技能栏', '左下角可查看技能图标、发动条件和冷却回合。主动技能就绪后，按 C 或点击图标即可发动。'],
    ['藏锋', '队长发动技能时，两道赤色弧光绕身掠过。联机双方都能看到施放者和技能名，接发前仍隐藏旋转方向。'],
    ['动作轮盘', '联机大厅新增 10 个带语音的动作，可预览并装入 4 个。长按 R 用鼠标或方向键选择，松开释放。相持中引拍或挥拍会立即打断动作。'],
    ['大左三连喊', '技能就绪时，局内随时按 C 连喊三声「哟西！」。双方都能听到，振臂的 2.05 秒内无法击球。'],
    ['地狱挑战', '六项能力全满的「码农」只在人机对战的地狱难度出场。可在角色页查看他的三项技能。'],
    ['双重被动', '「泣血」每 2 分吸取你 3 点体力和 3 点士气。「会心」有 15% 概率打出红金拖尾球，接回后下一分视线会震荡。'],
    ['乾坤', '码农落后 1～5 分时，可消耗当前体力和士气各一半，交换双方比分。每局限用一次。'],
    ['人机排位', '高级榜保留，新增独立的地狱榜。中级仍可自由练习，停止排名。'],
    ['联机排位', '从 1500 分起步，赢下强敌加分更多。完成一局即可登上积分榜。普通匹配和好友局不计分。'],
    ['赛前亮相', '双方锁定装备后进入 VS 画面，查看对手的角色、技能、球拍和胶皮。'],
    ['移动救球', '扩大跑动范围，跳起后也能挥拍。按住 Shift 蹲下救低球，松开后需要时间起身。双击 W、A、S 或 D 快移。'],
    ['接发变旋', '联机时，遮挡发球和队长的「藏锋」会在接发触球前瞬间变旋。裁判判罚减少，仍可按空格质疑。'],
    ['中心球场', '换上深蓝球台和深红地胶，新增弧形台架、场边挡板和分层看台。'],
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
