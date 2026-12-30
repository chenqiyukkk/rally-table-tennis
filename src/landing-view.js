import { W, L, clamp } from './physics.js'
import { zones } from './court-zones.js'
import { athlete } from './characters.js'
import { landingIndex, placementSummary, distanceLabel } from './landing-map.js'

const $ = (id) => document.getElementById(id)
const verdict = { table: '上台', edge: '擦边', out: '出界', net: '下网' }
const palette = { table: '#7beeff', edge: '#d3ff70', out: '#ff9677', net: '#ffca72' }
const unit = 644 / (2 * W),
  baseline = 634
const cx = (x) => 400 + x * unit
const cy = (z) => baseline - z * unit
const xOf = (m) => clamp(cx(m.x), 24, 776)
const yOf = (m) => clamp(cy(m.z), 22, baseline)

function paint(canvas, summary, selected) {
  const { items, zones: counts } = summary
  const g = canvas.getContext('2d')
  g.clearRect(0, 0, 800, 720)
  const gradient = g.createLinearGradient(0, cy(L), 0, baseline)
  gradient.addColorStop(0, '#1b4c70')
  gradient.addColorStop(1, '#0b304e')
  g.fillStyle = gradient
  g.fillRect(cx(-W), cy(L), 644, unit * L)
  const peak = Math.max(1, ...counts)
  for (const [i, { x, z, width, depth }] of zones.entries()) {
    const left = cx(x - width / 2),
      top = cy(z + depth / 2)
    g.fillStyle = 'rgba(0,216,235,' + (0.33 * counts[i]) / peak + ')'
    g.fillRect(left, top, width * unit, depth * unit)
    g.strokeStyle = '#d0edff70'
    g.lineWidth = 2
    g.setLineDash([8, 10])
    g.strokeRect(left, top, width * unit, depth * unit)
    if (counts[i]) {
      g.fillStyle = '#ddf9ff78'
      g.font = 'bold 56px system-ui'
      g.textAlign = 'center'
      g.fillText(counts[i], cx(x), cy(z) + 19)
    }
  }
  g.setLineDash([])
  g.lineWidth = 5
  g.strokeStyle = '#e7f6ff'
  g.strokeRect(cx(-W), cy(L), 644, unit * L)
  g.fillStyle = '#accce4'
  g.fillRect(16, baseline - 4, 768, 9)
  g.fillStyle = '#091a2b'
  for (let x = 26; x <= 774; x += 14) g.fillRect(x, baseline + 5, 11, 10)
  g.font = 'bold 24px system-ui'
  g.textAlign = 'center'
  g.fillStyle = '#afd7f2'
  g.fillText('球   网', 400, 690)
  const radius = items.length > 250 ? 6 : items.length > 80 ? 8 : 11
  const dot = (m, r) => {
    const x = xOf(m),
      y = yOf(m)
    g.fillStyle = palette[m.kind]
    g.lineWidth = 3
    g.strokeStyle = '#053049'
    if (m.kind === 'out' || m.kind === 'net') {
      g.beginPath()
      g.moveTo(x - r, y - r)
      g.lineTo(x + r, y + r)
      g.moveTo(x - r, y + r)
      g.lineTo(x + r, y - r)
      g.lineWidth = 12
      g.stroke()
      g.lineWidth = 6
      g.strokeStyle = palette[m.kind]
      g.stroke()
    } else {
      g.beginPath()
      g.arc(x, y, r, 0, 2 * Math.PI)
      g.fill()
      g.stroke()
    }
  }
  for (const m of items) if (m !== selected) dot(m, radius)
  if (!selected) return
  dot(selected, 12)
  g.beginPath()
  g.arc(xOf(selected), yOf(selected), 21, 0, 2 * Math.PI)
  g.lineWidth = 7
  g.strokeStyle = '#031a2c'
  g.stroke()
  g.lineWidth = 4
  g.strokeStyle = 'white'
  g.stroke()
}

export function setupLandingMap() {
  const dialog = $('landingDialog'),
    canvas = $('mapCanvas'),
    who = $('mapWho'),
    phase = $('mapPhase')
  const prev = $('mapPrev'),
    next = $('mapNext'),
    replay = $('playLanding')
  let marks, summary, cursor, watch, labels
  const current = () => summary.items[cursor]
  function select(i) {
    const n = summary.items.length
    cursor = n ? (n + i) % n : -1
    const m = current()
    prev.disabled = next.disabled = n < 2
    replay.disabled = !m
    $('mapRole').textContent = m ? labels[m.seat] + ' · ' + (cursor + 1) + ' / ' + n : '本组暂无记录'
    $('mapHit').textContent = m ? '第 ' + m.number + ' 分 · 第 ' + m.shot + ' 拍' : '换个筛选条件试试'
    $('mapDistance').textContent = m
      ? (m.zone < 0 ? '' : zones[m.zone].name + ' · ') +
        verdict[m.kind] +
        (m.kind === 'net' ? '' : ' · ' + distanceLabel(m))
      : ''
    $('mapDistance').style.color = palette[m?.kind] || ''
    paint(canvas, summary, m)
  }
  function filter(mark) {
    summary = placementSummary(marks, who.value, phase.value)
    const { on, edge, out, net, items, zones: counts } = summary
    $('mapCount').textContent = items.length
    $('mapOn').textContent = on
    $('mapEdge').textContent = edge
    $('mapOut').textContent = out
    $('mapNet').textContent = net
    const peak = Math.max(...counts)
    const top = zones.filter((_, i) => counts[i] === peak)
    $('mapZone').textContent = !on
      ? '—'
      : top.length === 1
        ? '最常打' + top[0].name + ' · ' + peak + ' 球'
        : '上台 ' + Math.round((100 * on) / items.length) + '%'
    select(Math.max(0, items.indexOf(mark)))
  }
  who.onchange = phase.onchange = () => filter(current())
  prev.onclick = () => select(cursor - 1)
  next.onclick = () => select(cursor + 1)
  canvas.onclick = (e) => {
    if (!summary.items.length) return
    const r = canvas.getBoundingClientRect()
    const x = ((e.clientX - r.left) * canvas.width) / r.width,
      y = ((e.clientY - r.top) * canvas.height) / r.height
    let closest = Infinity,
      target = cursor
    for (let i = 1; i <= summary.items.length; i++) {
      const index = (cursor + i) % summary.items.length
      const m = summary.items[index]
      const distance = (xOf(m) - x) ** 2 + (yOf(m) - y) ** 2
      if (distance < closest) {
        target = index
        closest = distance
      }
    }
    select(target)
  }
  dialog.onkeydown = (e) => {
    if (e.target.tagName === 'SELECT' || e.altKey || e.metaKey || e.ctrlKey) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      select(cursor + (e.key === 'ArrowRight' ? 1 : -1))
    }
  }
  function close() {
    dialog.close()
    watch = summary = marks = labels = null
  }
  dialog.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  $('mapClose').onclick = close
  replay.onclick = () => {
    const callback = watch,
      mark = current()
    close()
    callback(mark)
  }
  return {
    close,
    prepare(tape, report, button) {
      if (report) report.landings ??= landingIndex(tape, report)
      button.hidden = !report?.landings.length
    },
    open(report, callback, point = -1, bookmark) {
      if (!report?.landings.length) return
      marks = report.landings
      watch = callback
      const four = report.rackets.length === 4
      const roles = four ? ['你', '对手 1', '搭档', '对手 2'] : ['你', '对手']
      labels = report.rackets.map(({ id }, i) => roles[i] + ' · ' + athlete(id).name)
      who.replaceChildren()
      if (four) who.append(new Option('我方双人', 'home'), new Option('对方双人', 'away'))
      for (const i of four ? [0, 2, 1, 3] : [0, 1]) who.append(new Option(labels[i], String(i)))
      const mark =
        bookmark?.point === point
          ? bookmark
          : (marks.find((m) => m.point === point && !(m.seat % 2)) ??
            marks.find((m) => m.point === point) ??
            marks.find((m) => !(m.seat % 2)) ??
            marks[0])
      who.value = four ? (mark.seat % 2 ? 'away' : 'home') : String(mark.seat)
      phase.value = 'all'
      filter(mark)
      dialog.showModal()
    },
  }
}
