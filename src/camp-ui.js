import { spins, zones } from './camp.js'
import { styles } from './motion.js'
import { localDay, precisionRoute, readBest, keepBest, perfectScore } from './precision.js'
import { placementChart } from './placement-chart.js'

const $ = (id) => document.getElementById(id)
const percent = (value, total) => Math.round((100 * value) / total) + '%'
const zoneName = (machine, zone) =>
  zones[zone]?.name ?? (zone === -2 ? '两角交替' : machine ? '全台随机' : '不限落点')

function option(parent, value, label, symbol) {
  const button = document.createElement('button')
  button.dataset.value = value
  if (symbol) {
    const icon = document.createElement('i')
    icon.setAttribute('aria-hidden', 'true')
    icon.textContent = symbol
    button.append(icon)
  }
  button.append(label)
  $(parent).append(button)
  return button
}

export function campMenu(start, back) {
  const menu = $('campMenu')
  const count = $('campCount')
  const settings = { mode: 'machine', spin: 0, speed: 1, interval: 1.2, kind: 0, course: 'tour' }
  const selected = { machine: 8, serve: -1 }
  const cells = zones.map((zone, i) => option('campGrid', i, zone.name))
  spins.forEach(({ label, top, side }, i) => {
    const arrow = [
      ['↖', '↑', '↗'],
      ['←', '○', '→'],
      ['↙', '↓', '↘'],
    ][1 - Math.sign(top)][1 + Math.sign(side)]
    option('campSpins', i, label, arrow)
  })
  option('campSpins', -1, '随机', '⇄')
  styles.forEach(({ name }, i) => option('campKind', i, name))
  const groups = {
    campModes: 'mode',
    campGrid: 'zone',
    campPatterns: 'zone',
    campKind: 'kind',
    campSpins: 'spin',
    campSpeed: 'speed',
    campInterval: 'interval',
    campAmounts: 'count',
    precisionCourses: 'course',
  }
  function render() {
    const machine = settings.mode === 'machine'
    const precision = settings.mode === 'precision'
    const zone = selected[settings.mode]
    menu.classList.toggle('serving', !machine)
    menu.classList.toggle('precision', precision)
    $('machineOptions').hidden = !machine
    $('serviceOptions').hidden = machine || precision
    for (const id of ['precisionOptions', 'precisionGrid', 'precisionRouteHint']) $(id).hidden = !precision
    for (const id of ['campCountLabel', 'campAmounts', 'campGrid', 'campPatterns']) $(id).hidden = precision
    count.disabled = precision
    $('zoneLabel').textContent = precision
      ? '发球顺序 · 对方半台'
      : machine
        ? '来球落点 · 我方半台'
        : '发球目标 · 对方半台'
    $('campAlternate').hidden = !machine
    $('campAny').textContent = zoneName(machine, -1)
    // Keep tab navigation in the same order as the table from the player's view.
    const order = machine ? cells : [...cells.slice(6), ...cells.slice(3, 6), ...cells.slice(0, 3)]
    if ($('campGrid').firstChild !== order[0]) $('campGrid').replaceChildren(...order)
    const values = { ...settings, zone, count: count.valueAsNumber }
    for (const [id, name] of Object.entries(groups)) {
      for (const b of $(id).querySelectorAll('button')) {
        const active = b.dataset.value === String(values[name])
        b.setAttribute('aria-pressed', String(active))
        if (id === 'campGrid') {
          b.classList.toggle('alternate', zone === -2 && [6, 8].includes(Number(b.dataset.value)))
        }
      }
    }
    $('campStart').firstChild.textContent = precision ? '开始挑战 ' : restarting ? '重新开始 ' : '开始训练 '
    if (precision) {
      settings.day = localDay()
      const daily = settings.course === 'daily'
      const route = precisionRoute(settings.course, settings.day)
      $('precisionGrid').replaceChildren(
        ...route.map((id, i) => {
          const cell = document.createElement('li')
          const title = document.createElement('b')
          title.textContent = i + 1
          cell.append(title, zones[id].name)
          cell.style.gridColumn = String((id % 3) + 1)
          cell.style.gridRow = String(3 - zones[id].row)
          return cell
        }),
      )
      const score = readBest(settings)
      $('precisionBest').textContent =
        (daily ? '今日最佳' : '个人最佳') + '　' + (score ? score + ' 分' : '暂无纪录')
      $('precisionDate').textContent = daily ? settings.day : '由半长到长球，再到短球'
      $('campSummary').textContent = '9 球　·　满分 ' + perfectScore
      return
    }
    const type = machine
      ? (settings.speed === 3 ? '高球 · ' : '') + (spins[settings.spin]?.label ?? '随机旋转')
      : styles[settings.kind].name
    $('campSummary').textContent = [
      zoneName(machine, zone),
      type,
      count.validity.valid ? count.valueAsNumber + ' 球' : '请输入 1–999 的整数',
    ].join('　·　')
  }
  for (const [id, name] of Object.entries(groups)) {
    for (const button of $(id).querySelectorAll('button')) {
      button.onclick = () => {
        const value = button.dataset.value
        if (name === 'mode' || name === 'course') settings[name] = value
        else if (name === 'zone') selected[settings.mode] = Number(value)
        else if (name === 'count') count.value = value
        else settings[name] = Number(value)
        render()
      }
    }
  }
  count.oninput = render
  let restarting = false
  $('campForm').onsubmit = (e) => {
    e.preventDefault()
    if (settings.mode === 'precision') {
      delete $('precisionTrack').dataset.count
      $('precisionTrack').replaceChildren(...Array.from({ length: 9 }, () => document.createElement('i')))
      start({ ...settings, zone: -1, count: 9 })
      return
    }
    start({ ...settings, zone: selected[settings.mode], count: count.valueAsNumber })
  }
  $('campBack').onclick = back
  menu.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  return (current) => {
    restarting = current && !current.done
    if (current) {
      const { mode, spin, speed, interval, kind, zone } = current.settings
      Object.assign(settings, { mode, spin, speed, interval, kind })
      if (current.precision) settings.course = current.settings.course
      else {
        selected[mode] = zone
        count.value = current.settings.count
      }
    }
    $('campBack').textContent = restarting ? '← 返回训练' : '← 主菜单'
    render()
    menu.showModal()
    menu.scrollTop = 0
  }
}

export function campHud(g, set) {
  const { count, interval, zone } = g.settings
  const ready = g.phase === 'ready'
  const between = g.phase === 'point'
  const incoming = g.machine && g.receiver === 1 && g.phase === 'play'
  const next = g.machine && interval && between && !g.done
  const progress = g.attempts + Number(['toss', 'play'].includes(g.phase))
  set('campName', g.sequence ? '失分加练' : g.drill ? '来球加练' : g.precision ? '九宫挑战' : g.machine ? '发球机' : '发球练习')
  set('campProgress', progress + ' / ' + count)
  set(
    'campRecord',
    g.precision
      ? g.total + ' 分 · ' + g.streak + ' 连中'
      : '上台 ' + g.valid + (g.targeted ? '　命中 ' + g.hits : '　连中 ' + g.streak),
  )
  $('campFill').style.width = percent(g.attempts, count)
  $('campFill').parentElement.toggleAttribute('hidden', g.precision)
  $('precisionTrack').toggleAttribute('hidden', !g.precision)
  const goal = zoneName(g.machine, zone)
  const spin = spins[g.settings.spin]?.label ?? '随机旋转'
  let task = g.machine
    ? [goal, spin, interval ? '间隔 ' + interval + ' 秒' : '手动'].join(' · ')
    : '目标 · ' + goal
  if (g.drill) {
    task = '第 ' + g.drill.number + ' 分 · ' + (g.assist
      ? zones[g.feedZone].name + ' · ' + g.drill.spin
      : '第 ' + g.drill.rally + ' 拍')
  } else if (incoming && g.assist) task = zones[g.feedZone].name + ' · ' + spins[g.feedSpin].label
  if (g.machine && g.settings.speed === 3 && ready) task = '高球练习 · 看提示起跳，左键扣杀或右键拉弧圈'
  if (next) task = '下一球　' + Math.max(0, interval - g.clock / g.rate).toFixed(1) + ' 秒'
  if (g.precision) {
    const area = zones[g.targetZone]
    task = '目标 · ' + area.name + (g.assist && !between ? '　' + ['轻点下压', '轻发', '蓄力'][area.row] : '')
    if (between && !g.done) task = '下一球 · ' + zones[g.route[g.attempts]].name
    const track = $('precisionTrack')
    if (track.dataset.count !== String(g.attempts)) {
      track.dataset.count = g.attempts
      for (const [i, node] of [...track.children].entries()) {
        const shot = g.shots[i]
        node.className = shot
          ? shot.core
            ? 'core'
            : shot.hit
              ? 'hit'
              : 'miss'
          : i === g.attempts
            ? 'next'
            : ''
      }
    }
  }
  set('campTask', task)
  if (g.machine && ready) set('action', interval ? '开始送球' : '送一球')
  if (between) {
    set('outcome', g.outcome)
    set('pointReason', g.cause)
  }
}

export function campReport(g, set) {
  set(
    'campResultTitle',
    g.sequence ? '失分加练完成' : g.drill ? '来球加练完成' : g.precision
      ? g.hits === 9
        ? '九球全中'
        : '九宫挑战完成'
      : g.machine
        ? '发球机训练完成'
        : '发球练习完成',
  )
  set(
    'campReport',
    '共 ' +
      g.attempts +
      ' 球　·　上台 ' +
      g.valid +
      ' 球' +
      (g.targeted ? '　·　命中 ' + g.hits + ' 球' : ''),
  )
  set('campRate', percent(g.valid, g.attempts))
  set('campExtra', g.precision ? g.total : g.targeted ? percent(g.hits, g.attempts) : g.best + ' 球')
  set(
    'campExtraLabel',
    g.precision ? '挑战得分' : g.targeted ? zones[g.settings.zone].name + '命中率' : '最长连续上台',
  )
  $('precisionRecord').hidden = $('precisionShots').hidden = !g.precision
  const { hotspot, most } = placementChart(
    $('campScatter'),
    g.shots,
    !g.precision && g.targeted ? g.targetZone : null,
  )
  set('campPlotTitle', g.valid ? '落点最多 · ' + hotspot + ' ' + most + ' 球' : '本组还没上台')
  const direction = g.machine ? '对准来球侧，提前按住挥拍。' : '先试轻发，等球下降再击球。'
  set(
    'campPlotNote',
    !g.valid ? direction : g.targeted ? '绿色命中，橙色偏出目标。' : '颜色越亮，上台的球越多。',
  )
  if (g.precision) {
    const { best, record, saved } = keepBest(g.settings, g.total)
    const label = g.settings.course === 'daily' ? g.settings.day + ' 最佳' : '个人最佳'
    set(
      'precisionRecord',
      saved ? (record ? '新纪录　' : '') + label + ' ' + best + ' 分' : '本机未能保存纪录',
    )
    set('campPlotNote', '靶心 ' + g.shots.filter((s) => s.core).length + ' 球　·　最长 ' + g.best + ' 连中')
    $('precisionShots').replaceChildren(
      ...g.shots.map((shot, i) => {
        const item = document.createElement('li')
        item.className = shot.core ? 'core' : shot.hit ? 'hit' : 'miss'
        item.textContent = shot.points
        item.title =
          '第 ' +
          (i + 1) +
          ' 球 · 目标' +
          zones[shot.target].name +
          ' · ' +
          (zones[shot.zone]?.name ?? '未上台')
        return item
      }),
    )
  }
  $('campResult').showModal()
}
