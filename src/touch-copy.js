// The game and the server share notes about misses, rally outcomes and movement.
// Adapt only the on-screen instructions. In particular, never rewrite names,
// room captions, announcements or leaderboard data.
const hintFields = new Set([
  'hint', 'stage', 'brush', 'powerText', 'smashAction', 'skillStatus', 'callInfo',
  'campTask', 'lessonStatus', 'outcome', 'pointReason', 'reason', 'timeoutReason',
])
const gestures = {
  '左正手 · 右反手': '选择正手或反手',
  '左键 正手': '正手',
  '右键 反手': '反手',
  '右键反手弧圈': '反手弧圈',
  '右键换反手': '可切换反手',
  '左键换正手': '可切换正手',
  '右键': '反手',
  '左键': '正手',
  '按住 Shift 下蹲': '按住「蹲」',
  '松开空格': '松手',
  '准备按空格': '准备起跳',
  '空格起跳': '点「跳」',
  '按空格申请鹰眼复核': '点「提出异议」申请鹰眼',
  '空格': '跳',
  '点击鼠标': '点正手或反手',
  'W ': '↑ ',
  'A ': '← ',
  'S ': '↓ ',
  'D ': '→ ',
  '按 W 上步': '摇杆前推上步',
  '按 A 左移': '摇杆向左推',
  '按 D 右移': '摇杆向右推',
}
const instruction = new RegExp(Object.keys(gestures).join('|'), 'g')

export function touchHint(id, value) {
  if (typeof value !== 'string' || !hintFields.has(id)) return value
  return value.replace(instruction, key => gestures[key])
}

const wheel = '联机时长按准星，滑向想做的动作，松手释放。滑回中心取消，引拍或挥拍会打断动作。'

// Keep the shared rules and character descriptions in the main guide.
// Only replace entries that discuss input, independent of their order.
const guide = {
  '五条先生 · 术式': ['五条先生 · 术式', '发球离拍后点「苍」吸近球员，点「赫」推开球员，双方都会受影响。两式就绪时，直接点「茈」或快速连点「苍」「赫」。本分重发，双方损失体力和士气，两式同时进入冷却。'],
  '锁定鼠标': ['双手操作', '左手推摇杆走位，右手按住「正手」或「反手」蓄力。触球前在按键上直接滑动加旋，上滑加上旋，下滑加下旋，横扫加侧旋。松手击球，持续按住也能自动挥拍。'],
  '发球与接发': ['发球与接发', '点左右箭头换站姿。按住引拍，松手抛球，再按正手或反手。想抛得更高，同时按住「蹲」和「引拍」，先松开「蹲」，起身到一半再松开「引拍」。发球辅助开启时可以提前按，关闭时要在绿色区间松手。接人机发球先点「准备接发」。联机时，对方抛球后可提前按住击球键，触拍前松手可取消。'],
  '战术暂停 · T': ['战术暂停', '每局一次，两分之间点「战术暂停」休息 6 秒。叫停方恢复已损体力的 45% 和 14 点士气，对方恢复已损体力的 20%。设置菜单没有恢复效果，联机时比赛继续。'],
  '联机动作轮盘': ['联机动作轮盘', '在大厅的「动作轮盘」里点图预览，点名称装入，最多 4 个。' + wheel],
  '鹰眼回放': ['鹰眼回放', '对方抛球后、你回击前点「质疑发球遮挡」。自己被判遮挡时，3 秒内点「提出异议」。每场通常有 2 次机会，对阵队长时有 5 次（生涯模式除外），失败才扣次数。确认遮挡则发球方失分，质疑失败继续接发，申诉成功重发。'],
  '视角与摩擦': ['搓屏与瞄准', '慢拖场地空白处调整镜头和瞄准白圈，点准星回正。快滑也能搓屏加旋，斜滑可混合两种旋转。'],
  'W A S D': ['摇杆与步法', '左右轻推走并步，推到外圈按住 0.12 秒转为交叉步，收回内圈减速。触屏交叉步的跑动耗体比键盘高 35%，并步不加耗。前后推可上步或退步。四个方向都可以轻推、回中，再迅速同向推住来快移。按住「蹲」救低球，松手后需要时间起身。'],
  '倒地爆冲': ['倒地爆冲', '右手将向左推到外圈，左手将向右推。摇杆显示「交叉步」时，用正手打出力度超过 74% 的爆冲，不用额外上刷。起身前无法再次击球。'],
  '左右键击球': ['正手与反手', '球在持拍手一侧用正手。球在身前偏另一侧用反手。发球蓄力中，按另一键可换手。'],
  '台内短球': ['台内短球', '摇杆前推上步。反手上滑拧拉，日直用反手推挡。正手上滑挑打，下滑搓球。手指不滑，轻点摆短，中等力度劈长。'],
  '接长发球': ['接长发球', '来球落在端线附近时，贴台强拧容易冒高。摇杆后拉让出空间，等球出台再拉，或轻挡、下切。'],
  '空格 · 跳跃进攻': ['跳跃进攻', '接发后可点「跳」。提示「扣杀机会」时先调整站位，看到「现在起跳」再跳，接正手扣杀或横板反手弧圈。低球不能强扣，可在训练营选高球练习。'],
  '快捷键': ['比分与落点', '每两分换发，10 平后每分换发。先到 11 分且领先两分获胜。黄绿色圆点表示发球方，落台圆环提示来球落点。'],
}

export function installTouchCopy() {
  const find = selector => document.querySelector(selector)
  find('.home-foot > div').textContent = '左手走位 · 右手滑动加旋'
  find('#racketModel').setAttribute('aria-label', '球拍预览，左右拖动旋转，点「翻面」切换拍面')
  find('#serviceOptions h3 small').textContent = '练习中点箭头切换'
  find('.camp-instructions p').textContent = '慢拖场地瞄准。按住引拍，松手抛球，再按正手或反手。快触球时从按键上滑、下切或横扫来加旋。'
  find('#lessonPanel > small').textContent = '上滑上旋 · 下滑下旋 · 横扫侧旋'
  find('#emoteMenu > p').textContent = wheel
  find('#feet .sub').textContent = '轻推并步 · 横推到外圈交叉步'
  find('#force .sub').textContent = '按住蓄力 · 滑动加旋'
  find('#prev').textContent = '‹'
  find('#next').textContent = '›'
  for (const id of ['prev', 'next']) {
    const button = find('#' + id)
    button.setAttribute('aria-label', button.title)
  }
  find('#hideServe').nextSibling.textContent = ' 头部遮挡'
  for (const heading of document.querySelectorAll('#guide dt')) {
    const entry = guide[heading.textContent]
    if (entry) [heading.textContent, heading.nextElementSibling.textContent] = entry
  }
  for (const copy of document.querySelectorAll('#guide dd')) {
    copy.textContent = copy.textContent
      .replace('左键打身体左侧的正手，右键打反手', '在身体左侧打正手，右侧打反手')
      .replace('按 Q / E 选勾手，按 B 切换头部遮挡', '点箭头选勾手，勾选「头部遮挡」')
      .replace('按 C ', '点技能图标')
      .replace('右键', '反手')
  }
}
