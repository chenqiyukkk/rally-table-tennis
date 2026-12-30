import { athlete } from './characters.js'
import { seasonStory } from './career-story.js'
import { equipmentName, normalizeEquipment } from './equipment.js'
import {
  assignRatings,
  attributes,
  autoAssign,
  careerProfile,
  ceiling,
  maxTotal,
  minimum,
  presets,
  rivalRatings,
  seasonTotals,
  startTotal,
  total,
} from './career-growth.js'
import {
  advanceSeason,
  currentMatch,
  decodeSeason,
  encodeSeason,
  entryName,
  groupName,
  groupPosition,
  leagues,
  matchId,
  myMatches,
  myScores,
  newSeason,
  nextEntry,
  other,
  outlook,
  recordGame,
  scoreline,
  seasonRecord,
  standings,
  summary,
  togglePractice,
  winner,
} from './career.js'

import { saveId as key, commitSeason, previousSeason } from './career-files.js'
import { setupCareerFiles } from './career-file-ui.js'
const $ = (id) => document.getElementById(id)
const text = (id, value) => {
  $(id).textContent = value
}
const signed = (n) => (n > 0 ? '+' + n : String(n))
const weekLabel = (s) =>
  s.rank ? '已收官' : s.week ? '第 ' + s.week + ' 周' : s.opening ? '季前赛' : '资格赛'
const eventName = (s) =>
  !s.week && s.opening ? (s.qualifiers.length ? '出征选拔' : '季前集训') : leagues[s.tier]
const line = (scores) => scoreline(scores).join(' ∶ ')
const label = (s) => '第 ' + s.season + ' 赛季'
function el(tag, content, className) {
  const node = document.createElement(tag)
  if (content != null) node.textContent = content
  if (className) node.className = className
  return node
}
function table(titles, rows) {
  const t = el('table')
  const head = t.createTHead().insertRow()
  for (const title of titles) head.append(el('th', title))
  const body = t.createTBody()
  for (const { cells, me } of rows) {
    const row = body.insertRow()
    if (me) row.className = 'is-me'
    for (const cell of cells) row.insertCell().textContent = cell
  }
  return t
}
function ranking(s, group, select) {
  const box = el('div')
  if (!s.week) {
    box.append(
      el(
        'p',
        s.opening
          ? '选拔赛结束后，按比赛结果公布首季联赛和小组签表。'
          : '资格赛结束后公布正赛签表。当前还需 ' + s.remaining + ' 胜。',
      ),
    )
    return box
  }
  const tabs = el('div', null, 'cr-groups')
  for (const [i, title] of ['A 组', 'B 组', s.rank ? '最终排名' : '淘汰赛'].entries()) {
    if (i === 2 && s.week < 6) continue
    const btn = el('button', title)
    btn.setAttribute('aria-pressed', String(i === group))
    btn.onclick = () => select(i)
    tabs.append(btn)
  }
  box.append(tabs)
  if (group < 2) {
    const rows = standings(s, group).map((r, i) => ({
      me: r.id === s.me,
      cells: [
        i + 1,
        s.players[r.id].name + (s.players[r.id].seeded ? ' ★' : ''),
        r.w,
        r.l,
        signed(r.sets),
        signed(r.points),
      ],
    }))
    box.append(
      table([s.week === 1 ? '签号' : '名次', '队伍', '胜', '负', '净局', '净分'], rows),
      el('p', '★ 种子　·　第 1 名直进四强，第 2–3 名打附加赛。', 'cr-note'),
    )
  } else if (s.rank) {
    const rows = []
    for (const m of s.matches.filter((m) => m.week === 8)) {
      const a = winner(m),
        b = other(m, a)
      for (const [i, id] of [a, b].entries())
        rows.push({
          me: id === s.me,
          cells: [m.place + i, s.players[id].name, entryName(nextEntry({ ...s, rank: m.place + i }))],
        })
    }
    box.append(table(['名次', '队伍', '下季资格'], rows))
  } else {
    for (let w = s.week; w >= 6; w--) {
      box.append(el('h4', '第 ' + w + ' 周'))
      for (const m of s.matches.filter((m) => m.week === w && m.kind !== 'practice')) {
        const row = el('div', null, 'cr-pair' + ([m.a, m.b].includes(s.me) ? ' is-me' : ''))
        row.append(
          el('span', m.title),
          el('b', s.players[m.a].name),
          el('span', m.scores ? line(m.scores) : 'VS'),
          el('b', s.players[m.b].name),
        )
        box.append(row)
      }
    }
  }
  return box
}
function calendar(s) {
  const box = el('div')
  const fixtures = myMatches(s)
  function add(w, m, active = false) {
    const row = el('div', null, 'cr-event' + (active ? ' is-me' : ''))
    const done = !!m?.scores
    const title = m
      ? m.title
      : w === 6 && s.week >= 6
        ? '本周轮空'
        : w === 6
          ? '交叉附加赛'
          : w === 7
            ? '半决赛或排位赛'
            : '决赛日'
    const desc = m ? s.players[other(m, s.me)].name : s.week >= 6 && w === 6 ? '无需出赛' : '待定'
    const note = el('span', title)
    if (done)
      note.append(
        el(
          'small',
          myScores(s, m)
            .map((pair) => pair.join('–'))
            .join('　'),
        ),
      )
    const result = done
      ? line(myScores(s, m))
      : active
        ? s.checkpoint
          ? line(s.checkpoint.scores)
          : '本周'
        : '—'
    row.append(
      el('b', w ? 'W' + w : s.opening ? '季前' : '资格'),
      note,
      el('span', desc),
      el('strong', result, done ? (winner(m) === s.me ? 'cr-win' : 'cr-loss') : ''),
    )
    box.append(row)
  }
  for (const m of s.qualifiers) add(0, m)
  if (!s.week) {
    add(0, currentMatch(s), true)
    if (s.opening) {
      if (!s.qualifiers.length) add(0, { a: s.me, b: 13, title: '出征选拔赛' })
      const path = el('div', null, 'cr-path')
      for (const [stage, title, description] of [
        ['01', '出征名单', '选拔赛胜者参加城市联赛，负者转战地区挑战赛。'],
        ['02', '小组突围', '五轮单循环，每组前三名保留争冠资格。'],
        ['03', '大赛淘汰赛', '交叉附加赛决出最后两个四强席位，半决赛胜者争冠。'],
      ]) {
        const row = el('div')
        row.append(el('b', stage), el('strong', title), el('p', description))
        path.append(row)
      }
      box.append(path)
    }
  } else
    for (let w = 1; w <= 8; w++)
      add(
        w,
        fixtures.find((m) => m.week === w),
        w === s.week,
      )
  return box
}
function records(s) {
  const history = s.rank ? [...s.history, summary(s)] : s.history.slice()
  if (!history.length)
    return el('p', '首个赛季结束后，这里会保留每季的赛事、名次、正赛战绩和总属性。', 'cr-note')
  const totals = seasonTotals(history)
  return table(
    ['赛季', '赛事', '名次', '胜 / 负', '总属性'],
    history.reverse().map((h) => ({
      me: h.season === s.season,
      cells: [
        'S' + h.season,
        leagues[h.tier],
        h.rank === 1 ? '冠军' : '第 ' + h.rank + ' 名',
        h.wins + ' / ' + h.losses,
        Math.min(maxTotal, totals[h.season - 1]),
      ],
    })),
  )
}
function rules(s) {
  const box = el('div', null, 'cr-rules')
  for (const [title, copy] of [
    [
      '首季 · 出征选拔',
      '先与蓝队打队内训练赛，再和红队争夺城市联赛名额。两战全胜成为城市联赛种子。只赢选拔赛则以普通席位参赛，选拔落败从地区挑战赛起步。两场均获得成长点，不计入正赛战绩。',
    ],
    [
      '高级对战',
      '全程使用高级人机和高级比赛节奏。双方按相同的六项属性计算表现，保留外观、持拍手与球拍效果，关闭角色技能和额外加成。',
    ],
    [
      '开局与成长',
      '六项属性各有 60 点基础值，开局再分配 60 点。整场胜利 +3，失利 +2，资格赛同样计入。系统先补弱项，你可以在下场前重新分配本场所得。轮空无奖励，换季保留属性。',
    ],
    [
      '实力对比',
      '总属性上限 500。每成长 5 点，单项上限从 84 提高 1 点，最高 100。对手强度取决于赛事级别、轮次和签位，双方总属性差不超过 12 点，比赛中保持不变。',
    ],
    [
      '赛历与抽签',
      '十二支队伍分两组，每组一支种子。每周一场，三局两胜，每局 11 分，10 平后领先两分获胜。其余场次自动模拟。',
    ],
    [
      '第 1–5 周 · 小组赛',
      '组内单循环。按胜场、同分队相互胜场、相互净胜局和净胜分、全组净胜局和净胜分排序，仍相同按初始签号排序。',
    ],
    [
      '第 6 周 · 交叉附加赛',
      '各组第一直进四强，第二与另一组第三交叉争夺两张四强门票。附加赛失利者与小组第四争第 5–8 名，小组第五、六争第 9–12 名。轮空可加练一场队内训练赛，正常成长，不影响正赛排名。',
    ],
    [
      '第 7–8 周 · 最终排位',
      '每四支队伍分成两场对决，胜者争前两名，负者争后两名。资格赛负者转入低一级联赛。',
    ],
    [
      '下季去向',
      [1, 2, 3, 4, 5, 7, 9, 11]
        .map(
          (rank, i) =>
            ['冠军', '亚军', '季军', '第四', '5–6 名', '7–8 名', '9–10 名', '11–12 名'][i] +
            '　' +
            entryName(nextEntry({ ...s, rank })),
        )
        .join('\n'),
    ],
    ['赛事等级', leagues.join(' → ') + '。各级沿用八周赛制。世界总决赛冠军可继续卫冕。'],
    [
      '本机存档',
      '每局完赛保存，未完成的一局重新开打。在主菜单选择角色和装备，局间续赛沿用上一局配置。生涯成绩不计入排行榜。',
    ],
  ])
    box.append(el('h4', title), el('p', copy))
  return box
}

function openBuild(s, play, onConfirm) {
  const dialog = $('careerBuild')
  const { ratings, floor } = s.build
  const budget = total(ratings)
  const earned = budget - total(floor)
  const initial = budget === startTotal
  const locked = !!s.checkpoint || earned === 0
  const limit = ceiling(budget)
  const match = currentMatch(s)
  const rival = match && s.players[other(match, s.me)]
  const cpu = rival && rivalRatings(s, rival)
  let draft = [...ratings]
  text('buildStage', eventName(s) + '　/　高级 · 三局两胜')
  text('buildTitle', locked ? '实力对比' : initial ? '开局配点' : '赛后成长')
  $('buildRival').hidden = !cpu
  text('buildOther', cpu ? total(cpu) : '')
  text('buildClub', rival?.name ?? '')
  text('buildBalance', cpu ? 'VS' : '总属性上限 ' + maxTotal)
  text('buildSave', locked ? '返回赛季' : play ? '确认配点并开赛' : '保存配点')
  $('buildClose').onclick = () => dialog.close()
  $('buildTools').hidden = locked
  $('buildPresets').hidden = locked || !initial
  text('buildClear', initial ? '清空配点' : '收回 ' + earned + ' 点')
  text(
    'buildHint',
    s.checkpoint
      ? '本场属性已锁定，完赛后可以继续成长。'
      : locked
        ? '总属性已达到 500 上限。'
        : initial
          ? '每项 ' + minimum + '–' + limit + '。可选打法，也可先减再加，自由分配 60 点。'
          : '上场获得 ' + earned + ' 点，已优先补足弱项。可重新分配本场所得，单项上限 ' + limit + '。',
  )

  function change(values) {
    draft = [...values]
    refresh()
  }
  const presetButtons = presets.map(([title, values]) => {
    const b = el('button', title)
    b.onclick = () => change(values)
    return b
  })
  $('buildPresets').replaceChildren(...presetButtons)
  const rows = attributes.map(([key, name, description], i) => {
    const row = el('div', null, 'cb-row')
    row.dataset.stat = key
    const label = el('div', name, 'cb-label')
    label.append(el('small', description))
    const minus = el('button', '−')
    const add = el('button', '+')
    for (const [delta, button] of [
      [-1, minus],
      [1, add],
    ]) {
      button.setAttribute('aria-label', (delta > 0 ? '增加' : '减少') + name)
      button.onclick = () => {
        draft[i] += delta
        refresh()
      }
      button.hidden = locked
    }
    const value = el('b')
    const gain = el('small')
    const stepper = el('div', null, 'cb-stepper')
    stepper.append(minus, value, add)
    const bars = el('div', null, 'cb-bars')
    const mine = el('i')
    bars.append(mine)
    if (cpu) {
      const theirs = el('i')
      theirs.style.width = cpu[i] + '%'
      bars.append(theirs)
    }
    row.append(label, stepper, gain, bars, el('b', cpu?.[i], 'cb-cpu'))
    return { row, minus, add, value, gain, mine }
  })
  $('buildRows').replaceChildren(...rows.map((r) => r.row))
  function refresh() {
    const spent = total(draft)
    const left = budget - spent
    text('buildTotal', spent)
    text('buildLeft', '剩余 ' + left + ' 点')
    $('buildSave').disabled = !!left
    $('buildAuto').disabled = !left
    $('buildClear').disabled = left === earned
    presetButtons.forEach((b, i) =>
      b.setAttribute('aria-pressed', String(presets[i][1].every((v, k) => v === draft[k]))),
    )
    rows.forEach(({ minus, add, value, gain, mine }, i) => {
      minus.disabled = draft[i] <= floor[i]
      add.disabled = !left || draft[i] >= limit
      value.textContent = draft[i]
      gain.textContent = !locked && !initial && draft[i] > floor[i] ? '+' + (draft[i] - floor[i]) : ''
      mine.style.width = draft[i] + '%'
    })
  }
  $('buildClear').onclick = () => change(floor)
  $('buildAuto').onclick = () => change(autoAssign(draft, budget))
  $('buildSave').onclick = () => {
    if (locked) return dialog.close()
    if (!assignRatings(s, draft)) return
    dialog.close()
    onConfirm()
  }
  refresh()
  dialog.showModal()
  dialog.scrollTop = 0
}

export function setupCareer({ start, home, pick }) {
  let season = null,
    raw = null,
    warning = '',
    tab = 'ranking',
    group = 0,
    conflict = false,
    corrupt = false
  const dialog = $('careerMenu')
  let memory = null, priorMemory = null
  function describe(s) {
    const m = currentMatch(s)
    const stage = s.rank ? '第 ' + s.rank + ' 名' : m?.title ?? '轮空'
    const games = s.checkpoint ? '　局分 ' + line(s.checkpoint.scores) : ''
    return label(s) + ' · ' + eventName(s) + '\n' + weekLabel(s) + ' · ' + stage +
      '\n属性 ' + total(s.build.ratings) + games
  }
  const files = setupCareerFiles({
    current: () => corrupt ? null : season,
    previous() {
      if (priorMemory) return decodeSeason(priorMemory)
      try { return previousSeason(localStorage) } catch { return null }
    },
    describe,
    replace,
    temporary: () => !!memory && raw === null,
  })
  function caption() {
    if (season) text('careerCaption', eventName(season) + '　/　' + weekLabel(season))
  }
  function load() {
    let data
    try {
      data = localStorage.getItem(key)
    } catch {
      warning = '存储不可用 · 仅本次有效'
      return
    }
    if (data === raw && !conflict) return
    memory = priorMemory = null
    try {
      season = data ? decodeSeason(data) : null
      raw = data
      warning = ''
      corrupt = conflict = false
    } catch {
      raw = data
      season = null
      conflict = false
      corrupt = true
      warning = '存档异常 · 可尝试恢复'
    }
    caption()
  }
  // Compare the raw save even when no storage event has reached this tab yet.
  // A browser without storage can still play a session in memory.
  function isCurrent() {
    if (conflict || corrupt) return false
    try {
      if (localStorage.getItem(key) === raw) return true
    } catch {
      return true
    }
    return changed()
  }
  function changed() {
    conflict = true
    corrupt = false
    warning = '其他窗口已更新进度，请重新载入'
    return false
  }
  function write(s, replacing) {
    const data = encodeSeason(s)
    let result
    try { result = commitSeason(localStorage, raw, data, replacing) } catch { /* Private session. */ }
    if (result?.conflict) return changed()
    if (result?.ok) {
      raw = data
      memory = priorMemory = null
      warning = result.missedBackup ? '已保存 · 上一版未更新' : ''
      return true
    }
    if (replacing && (raw !== null || memory === null)) {
      warning = '存储不足 · 未替换进度'
      return false
    }
    if (memory !== data) priorMemory = memory
    memory = data
    warning = '无法写入存档 · 仅本次有效'
    return true
  }
  function save() {
    if (isCurrent() && write(season, false)) caption()
  }
  function replace(next) {
    if (conflict || !write(next, true)) {
      if (conflict) files.close()
      render()
      return false
    }
    files.close()
    season = next
    corrupt = false
    caption()
    open()
    return true
  }
  function renderDetail() {
    const s = season
    for (const b of dialog.querySelectorAll('[data-career-tab]'))
      b.setAttribute('aria-pressed', String(b.dataset.careerTab === tab))
    const panel = $('careerDetail')
    panel.replaceChildren(
      tab === 'ranking'
        ? ranking(s, group, (i) => {
            group = i
            renderDetail()
          })
        : tab === 'calendar'
          ? calendar(s)
          : tab === 'records'
            ? records(s)
            : rules(s),
    )
    panel.scrollTop = 0
  }
  function render() {
    const s = season,
      m = currentMatch(s)
    const [wins, losses] = seasonRecord(s)
    text('careerSave', warning || '本机自动存档')
    $('careerSave').classList.toggle('cr-loss', !!warning)
    text('careerSeason', label(s) + '　/　' + weekLabel(s))
    text('careerLeague', eventName(s))
    $('careerPoster').classList.toggle('is-training', (!s.week && s.opening) || m?.kind === 'practice')
    const pos = s.rank
      ? '最终第 ' + s.rank + ' 名'
      : s.week
        ? groupName(s.me) + ' 组' + (s.week === 1 ? '' : ' · 第 ' + groupPosition(s) + ' 名')
        : s.opening
          ? s.qualifiers.length
            ? '第二场　/　争夺出征名额'
            : '第一场　/　队内分组对抗'
          : '季前资格赛'
    text('careerRecord', pos + (s.week ? '　　' + wins + ' 胜 ' + losses + ' 负' : ''))
    const [chapter, title, copy] = seasonStory(s)
    text('careerChapter', chapter)
    text('careerHeadline', title)
    text('careerNews', copy)
    const weeks = $('careerWeeks')
    weeks.replaceChildren()
    if (!s.week && s.opening) {
      for (const [i, stage] of ['队内训练', '出征选拔', '小组赛', '淘汰赛'].entries()) {
        const mark = el('span', stage)
        if (i === s.qualifiers.length) mark.setAttribute('aria-current', 'step')
        if (i === 0 && s.qualifiers.length)
          mark.className = winner(s.qualifiers[0]) === s.me ? 'cr-win' : 'cr-loss'
        weeks.append(mark)
      }
    } else
      for (let w = 1; w <= 8; w++) {
        const played = myMatches(s).find((q) => q.week === w)
        const mark = el('span', 'W' + w)
        if (w === s.week) mark.setAttribute('aria-current', 'step')
        else if (w < s.week) {
          const win = played && winner(played) === s.me
          mark.textContent = played?.kind === 'practice' ? '加练' : played ? (win ? '胜' : '负') : '轮空'
          mark.className = played ? (win ? 'cr-win' : 'cr-loss') : ''
        }
        mark.title = '第 ' + w + ' 周'
        weeks.append(mark)
      }
    const pickNow = s.checkpoint || pick()
    text('careerRound', m ? m.title + '　/　高级 · 三局两胜' : s.rank ? '赛季结算' : '第 6 周　/　轮空')
    const rival = m ? s.players[other(m, s.me)] : null
    const budget = total(s.build.ratings)
    const gain = budget - total(s.build.floor)
    text(
      'careerCompare',
      '我方 ' + budget + (rival ? '　VS　' + total(rivalRatings(s, rival)) : ' / ' + maxTotal),
    )
    text(
      'careerEdit',
      (s.checkpoint || !gain ? '属性对比' : budget === startTotal ? '分配属性' : '成长 +' + gain) + '　›',
    )
    $('careerStats').disabled = conflict || corrupt
    text(
      'careerMatch',
      m
        ? '我方　VS　' + rival.name
        : s.rank
          ? s.rank === 1
            ? '赛季冠军'
            : '最终第 ' + s.rank + ' 名'
          : '本周无需出赛',
    )
    text('careerOutlook', outlook(s))
    $('careerLoadout').hidden = !m
    if (m) text('careerLoadout', athlete(pickNow.athleteId).name + '　' + equipmentName(pickNow.equipment))
    text(
      'careerPlay',
      s.rank
        ? '开启下一赛季'
        : !m
          ? '休整并查看附加赛结果'
          : s.checkpoint
            ? '继续比赛　' + line(s.checkpoint.scores)
            : !s.build.configured
              ? '配点并开赛　›'
              : m.kind === 'selection'
                ? '参加选拔赛　›'
                : m.kind === 'training' || m.kind === 'practice'
                  ? '开始训练赛　›'
                  : '开始比赛　›',
    )
    if (conflict) text('careerPlay', '重新载入赛季　›')
    $('careerPlay').disabled = corrupt
    $('careerReset').disabled = $('careerFiles').disabled = conflict
    $('careerPractice').hidden = s.week !== 6 || !!s.checkpoint || !!(m && m.kind !== 'practice')
    $('careerPractice').disabled = conflict || corrupt
    text('careerPractice', m ? '取消加练，保留轮空' : '安排队内训练赛　›')
    renderDetail()
  }
  function open() {
    load()
    if (!season) {
      season = newSeason()
      if (!corrupt) save()
    }
    tab = season.week ? 'ranking' : 'calendar'
    group = season.week >= 6 ? 2 : Math.floor(season.me / 6)
    render()
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    $('careerPlay').focus({ preventScroll: true })
  }
  function back() {
    dialog.close()
    home()
    $('homeCareer').focus()
  }
  $('careerBack').onclick = back
  dialog.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  for (const b of dialog.querySelectorAll('[data-career-tab]'))
    b.onclick = () => {
      tab = b.dataset.careerTab
      renderDetail()
    }
  function editBuild(play) {
    openBuild(season, play, () => {
      save()
      render()
      if (play && !conflict) $('careerPlay').click()
    })
  }
  $('careerStats').onclick = () => editBuild(false)
  window.addEventListener('storage', (event) => {
    if (event.key !== key && event.key !== null) return
    if (!season) return
    try { if (localStorage.getItem(key) === raw) return } catch { return }
    changed()
    if (dialog.open) {
      files.close()
      $('careerBuild').close()
      render()
    }
  })
  $('careerPractice').onclick = () => {
    if (!dialog.open || corrupt) return
    if (!isCurrent()) return render()
    if (!togglePractice(season)) return
    save()
    render()
  }
  $('careerReset').onclick = () => {
    if (!window.confirm('重置生涯属性、成绩和局间存档，从季前集训重新开始？建议先导出当前进度。')) return
    replace(newSeason())
  }
  $('careerPlay').onclick = () => {
    const s = season
    if (!dialog.open || corrupt) return
    if (conflict) return open()
    if (!isCurrent()) return render()
    if (s.rank) {
      season = newSeason(s)
      save()
      return open()
    }
    const m = currentMatch(s)
    if (!m) {
      if (advanceSeason(s)) save()
      return open()
    }
    if (!s.build.configured) return editBuild(true)
    const rival = s.players[other(m, s.me)]
    const loadout = s.checkpoint || pick()
    dialog.close()
    start({
      token: matchId(s),
      profiles: [careerProfile(s.build.ratings), careerProfile(rivalRatings(s, rival))],
      athleteId: loadout.athleteId,
      equipment: normalizeEquipment(loadout.equipment),
      rivalId: rival.id,
      rivalEquipment: normalizeEquipment({ backhand: { type: rival.rubber } }),
      club: rival.name,
      stage: s.week
        ? (m.place === 1 || (s.week === 6 && !m.kind) ? '淘汰赛' : weekLabel(s)) + ' · ' + m.title
        : m.title,
      credits: s.checkpoint?.credits ?? [2, 2],
      scores: s.checkpoint?.scores ?? [],
    })
  }
  load()
  return {
    open,
    isCurrent,
    get conflictMessage() {
      return conflict ? warning : ''
    },
    finish(g) {
      if (!isCurrent()) return
      const before = total(season.build.ratings)
      if (!recordGame(season, g.career.token, g.series.scores, g)) return
      save()
      const after = total(season.build.ratings)
      const growth = after > before ? '属性 +' + (after - before) + ' · 总计 ' + after : '属性已满'
      g.career.message = warning || (g.hasNextGame ? '局分已保存 · 下局继续' : growth + '　' + season.report)
    },
  }
}
