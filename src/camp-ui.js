import { spins, zones } from './camp.js'
import { styles } from './motion.js'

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
  const settings = { mode: 'machine', spin: 0, speed: 1, interval: 1.2, kind: 0 }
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
  }
  function render() {
    const machine = settings.mode === 'machine'
    const zone = selected[settings.mode]
    menu.classList.toggle('serving', !machine)
    $('machineOptions').hidden = !machine
    $('serviceOptions').hidden = machine
    $('zoneLabel').textContent = machine ? '来球落点 · 我方半台' : '发球目标 · 对方半台'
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
    const type = machine ? (settings.speed === 3 ? '高球 · ' : '') + (spins[settings.spin]?.label ?? '随机旋转') : styles[settings.kind].name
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
        if (name === 'mode') settings.mode = value
        else if (name === 'zone') selected[settings.mode] = Number(value)
        else if (name === 'count') count.value = value
        else settings[name] = Number(value)
        render()
      }
    }
  }
  count.oninput = render
  $('campForm').onsubmit = (e) => {
    e.preventDefault()
    start({ ...settings, zone: selected[settings.mode], count: count.valueAsNumber })
  }
  $('campBack').onclick = back
  menu.oncancel = (e) => {
    e.preventDefault()
    back()
  }
  return (current) => {
    const inProgress = current && !current.done
    if (current) {
      const { mode, spin, speed, interval, kind, zone } = current.settings
      Object.assign(settings, { mode, spin, speed, interval, kind })
      selected[mode] = zone
      count.value = current.settings.count
    }
    $('campBack').textContent = inProgress ? '← 返回训练' : '← 主菜单'
    $('campStart').firstChild.textContent = inProgress ? '重新开始 ' : '开始训练 '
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
  set('campName', g.machine ? '发球机' : '发球练习')
  set('campProgress', progress + ' / ' + count)
  set('campRecord', '上台 ' + g.valid + (g.targeted ? '　命中 ' + g.hits : '　连中 ' + g.streak))
  $('campFill').style.width = percent(g.attempts, count)
  const goal = zoneName(g.machine, zone)
  const spin = spins[g.settings.spin]?.label ?? '随机旋转'
  let task = g.machine
    ? [goal, spin, interval ? '间隔 ' + interval + ' 秒' : '手动'].join(' · ')
    : '目标 · ' + goal
  if (incoming && g.assist) task = zones[g.feedZone].name + ' · ' + spins[g.feedSpin].label
  if (g.machine && g.settings.speed === 3 && ready) task = '高球练习 · 看提示起跳，左键扣杀或右键拉弧圈'
  if (next) task = '下一球　' + Math.max(0, interval - g.clock / g.rate).toFixed(1) + ' 秒'
  set('campTask', task)
  if (g.machine && ready) set('action', interval ? '开始送球' : '送一球')
  if (between) {
    set('outcome', g.outcome)
    set('pointReason', g.cause)
  }
}

export function campReport(g, set) {
  set('campResultTitle', g.machine ? '发球机训练完成' : '发球练习完成')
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
  set('campExtra', g.targeted ? percent(g.hits, g.attempts) : g.best + ' 球')
  set('campExtraLabel', g.targeted ? zones[g.settings.zone].name + '命中率' : '最长连续上台')
  $('campResult').showModal()
}
