import {
  currentMatch,
  groupName,
  groupPosition,
  leagues,
  myMatches,
  myScores,
  scoreline,
  winner,
} from './career.js'

// A chapter is read from the draw and completed games. Opening a screen
// never advances a match, rolls another result or changes the save.
function finishLine(s, m) {
  if (!m) return ''
  const games = myScores(s, m)
  const [ours, theirs] = games.at(-1)
  const won = ours > theirs
  if (Math.min(ours, theirs) >= 10)
    return '上一场最后一局打到 ' + ours + ' 比 ' + theirs + (won ? '，险胜。' : '，惜败。')
  const wonOpener = games[0][0] > games[0][1]
  if (games.length === 3 && wonOpener !== won)
    return won ? '先丢一局后连扳两局。' : '先赢一局，却被连追两局。'
  return ''
}

export function seasonStory(s) {
  const m = currentMatch(s)
  const past = myMatches(s).filter((match) => match.scores)
  const last = past.at(-1) ?? s.qualifiers.at(-1)
  const detail = finishLine(s, last)
  const league = leagues[s.tier]
  if (s.checkpoint) {
    const [ours, theirs] = scoreline(s.checkpoint.scores)
    return [
      '局间',
      m.title,
      ours === theirs
        ? '局分 1 比 1。擦干拍柄上的汗，决胜局从零开始。'
        : ours
          ? '首局拿下。换到球台另一侧，再赢一局就能结束这场比赛。'
          : '先丢一局。挡板外的比分牌已经翻回零，下一局必须拿下。',
    ]
  }
  if (m?.kind === 'training')
    return [
      '序章',
      '清晨的训练馆',
      '卷帘门刚升起，球台旁已经贴好了分组表。出征名单明晚截止，今天先跟蓝队打一场。',
    ]
  if (m?.kind === 'selection') {
    const won = winner(last) === s.me
    return [
      '选拔日',
      '最后一个出征名额',
      (detail || (won ? '训练赛拿下了。' : '训练赛没能取胜。')) +
        '红队已经在主台热身。选拔赛结束后，城市联赛的名单就要交到组委会。',
    ]
  }
  if (s.rank) {
    const repeat = s.history.at(-1)?.tier === s.tier && s.history.at(-1).rank === 1
    if (s.rank === 1)
      return [
        '终章',
        repeat ? '奖杯留了下来' : '最高领奖台',
        (detail || '最后一球落台，全场起立。') + s.report,
      ]
    if (s.rank === 2) return ['终章', '离奖杯只差一场', (detail || '决赛结束，银牌挂上胸前。') + s.report]
    if (s.rank === 3) return ['终章', '铜牌收官', (detail || '半决赛之后，你赢下了最后一战。') + s.report]
    return ['终章', '赛季成绩单', (detail || '灯光一排排熄灭，本季最后一张记分表已经签字。') + s.report]
  }
  if (!s.week) {
    const promotion = s.history.at(-1).tier < s.tier
    return [
      '资格赛',
      promotion ? '向上一级发起冲击' : '守住参赛席位',
      (detail || (s.qualifiers.length ? '首轮过关，已经来到最后一关。' : '正赛签表上还留着空位。')) +
        '还要赢下 ' +
        s.remaining +
        ' 场，才能留在' +
        league +
        '的签表上。',
    ]
  }
  if (s.week === 1) {
    const debut = s.opening && s.tier === 0
    const title = debut ? '从地区赛打起' : s.seeded ? '种子队登场' : '新赛季亮相'
    return ['揭幕战', title, s.report + '检录处发下号码布，' + groupName(s.me) + ' 组的首场比赛即将开始。']
  }
  if (s.week <= 5) {
    const pos = groupPosition(s)
    const wins = past.filter((match) => winner(match) === s.me).length
    if (s.week === 5)
      return [
        '小组赛',
        '末轮同时开球',
        '同组的三张球台同时开赛。' +
          (pos <= 3
            ? '暂列第 ' + pos + ' 名，终场后就要排出淘汰赛的对阵。'
            : '目前排在第 ' + pos + ' 名，每一局的净胜分都可能改变排位。'),
      ]
    if (wins === 0)
      return [
        '小组赛',
        '等待首胜',
        (detail || '训练馆的灯又亮到了晚上。') +
          '赛程表上还有 ' +
          (6 - s.week) +
          ' 场小组赛，下一场争取把胜场从零改成一。',
      ]
    if (wins === past.length)
      return [
        '小组赛',
        wins === 1 ? '开门红' : '连胜的考验',
        (detail || '成绩墙上又贴出一轮赛果。') + s.report,
      ]
    return ['小组赛', pos <= 3 ? '守住前三' : '追赶出线区', (detail || '小组排名又有变化。') + s.report]
  }
  if (s.week === 6) {
    if (m?.kind === 'practice')
      return [
        '队内训练',
        '空出来的一天',
        '隔壁场馆正在打交叉附加赛。陪练组把挡板拉到一旁，用一场实战为下轮热身。',
      ]
    if (!m)
      return [
        '轮空周',
        groupPosition(s) === 1 ? '直通四强' : '备战排位赛',
        s.report + '今天可以安排一场队内训练赛，也可以休整，等附加赛结束。',
      ]
    return [
      '大赛淘汰赛',
      '四强门票',
      '两个小组的第二、三名交叉对阵。四支队伍争最后两张四强门票，输球就退出冠军争夺。',
    ]
  }
  const practice = last?.kind === 'practice'
  const lastWin = last && winner(last) === s.me
  if (s.week === 7) {
    if (m.place === 1)
      return [
        '大赛淘汰赛',
        '半决赛之夜',
        (practice
          ? lastWin
            ? '带着训练赛的胜利回到主场馆。'
            : '训练赛暴露的问题，今晚就要面对。'
          : groupPosition(s) === 1
            ? '轮空一周，今天重回赛场。'
            : '闯过附加赛，终于站上半决赛的球台。') +
          '看台已经坐满，赢下今晚就能打进' +
          league +
          '决赛。',
      ]
    return [
      '排位赛',
      m.place === 5 ? '争取种子席位' : s.tier ? '保级的关键一战' : '为名次而战',
      (last?.week === 6 && !practice ? '附加赛失利，争冠的路到这里结束了。' : '排位赛的签表已经贴出。') +
        (m.place === 5
          ? '赢下这场，就能锁定下季的种子席位。'
          : s.tier
            ? '赢球能少打一轮下季保级资格赛。'
            : '最后两场仍有机会把名次向前推进。'),
    ]
  }
  if (m.place === 1) {
    const defending = s.history.at(-1)?.tier === s.tier && s.history.at(-1).rank === 1
    return [
      '大赛淘汰赛',
      defending ? '卫冕之战' : '冠军决赛',
      (detail || '半决赛结束，馆内只剩下中央球台。') +
        (defending
          ? '奖杯就在场边，再赢一次就能把它留下。'
          : league + '的奖杯已经摆上颁奖台。距离冠军只剩最后一场。'),
    ]
  }
  if (m.place === 3)
    return [
      '奖牌日',
      '最后一枚奖牌',
      (detail || '半决赛没能过关。') + '铜牌还在等它的归属，赛季最后一场重新上台。',
    ]
  return [
    '排位赛',
    '收官日',
    (detail || '最后一张记分表已经放在裁判席上。') +
      '这一场将决定你以第 ' +
      m.place +
      ' 名还是第 ' +
      (m.place + 1) +
      ' 名结束本季。',
  ]
}
