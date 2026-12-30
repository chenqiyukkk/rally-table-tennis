import { athlete } from './characters.js'
import { setCard } from './card-art.js'
import { seatCode } from './doubles.js'

const $ = (id) => document.getElementById(id)
const ratio = (stat) => (stat.total ? stat.won + '/' + stat.total : '—')
const keyPoint = (p) =>
  p.swapped
    ? (p.won ? '我方' : '对方') + '得分 · 乾坤换分'
    : p.gamePoint
      ? p.gamePoint === 1
        ? p.won
          ? '兑现局点'
          : '错过局点'
        : p.won
          ? '挽救局点'
          : '对方拿下'
      : p.won
        ? '我方得分'
        : '对方得分'

export function pointLabel(p) {
  return (
    '第 ' +
    p.number +
    ' 分　' +
    p.score.join('∶') +
    (p.swapped ? ' ↔' : '') +
    '　' +
    (p.hits ? p.hits + ' 拍' : '未击球')
  )
}

function drawBars(points, longest) {
  const canvas = $('pointBars')
  const ctx = canvas.getContext('2d')
  const w = canvas.width,
    center = canvas.height / 2,
    step = w / points.length
  const max = points[longest]?.hits || 1
  const gap = Math.min(9, step * 0.22)
  ctx.clearRect(0, 0, w, canvas.height)
  ctx.fillStyle = '#627f9e'
  ctx.fillRect(0, center - 1, w, 2)
  for (const [i, p] of points.entries()) {
    const h = 10 + ((center - 18) * p.hits) / max
    ctx.fillStyle = p.won ? '#63dbff' : '#ffac79'
    ctx.fillRect(i * step + gap / 2, p.won ? center - 6 - h : center + 6, step - gap, h)
  }
}

export function recapPanel(watch) {
  const chart = $('pointChart'),
    panel = $('recap')
  let report, selected
  const toggle = $('togglePlayers')
  const rows = $('racketRows')
  function compare(show) {
    $('racketStats').hidden = !show
    $('recapOverview').hidden = show
    toggle.setAttribute('aria-expanded', String(show))
    toggle.textContent = show ? '逐分数据' : '球员数据'
    if (!show || rows.children.length) return
    const four = report.rackets.length === 4
    rows.classList.toggle('pairs', four)
    const order = four ? [0, 2, 1, 3] : [0, 1]
    for (const i of order) {
      const { id, hits, serves, kmh, fastest } = report.rackets[i]
      const profile = athlete(id)
      const node = document.createElement('button')
      node.className = 'racket-strip'
      node.type = 'button'
      node.dataset.team = i % 2 === 0 ? 'home' : 'away'
      const who = i === 0 ? '你' : i === 2 ? '搭档' : '对手'
      const role = four ? seatCode(((report.seat ?? 0) + i) % 4) + ' · ' + who : who
      node.innerHTML =
        '<span><img alt=""><span><small></small><b></b></span></span><span></span><span></span><strong></strong>'
      setCard(node.querySelector('img'), profile.id)
      node.querySelector('small').textContent = role
      node.querySelector('b').textContent = profile.name
      node.children[1].textContent = hits
      node.children[2].textContent = ratio(serves)
      node.lastElementChild.textContent = fastest < 0 ? '—' : kmh + ' km/h'
      node.disabled = fastest < 0
      if (!node.disabled) {
        node.title = '回看第 ' + report.points[fastest].number + ' 分'
        node.onclick = () => watch(fastest)
      }
      rows.append(node)
    }
  }
  toggle.onclick = () => compare($('racketStats').hidden)
  function select(index) {
    if (selected === index || !report?.points[index]) return
    selected = index
    const p = report.points[index]
    chart.style.setProperty('--pick', ((index + 0.5) * 100) / report.points.length + '%')
    chart.setAttribute('aria-label', '回看第 ' + p.number + ' 分，左右方向键选分，回车播放')
    $('pointReadout').textContent = pointLabel(p) + '　' + keyPoint(p)
  }
  function pointer(event) {
    const r = chart.getBoundingClientRect()
    const i = Math.floor(((event.clientX - r.left) * report.points.length) / r.width)
    select(Math.max(0, Math.min(report.points.length - 1, i)))
  }
  chart.onpointermove = (e) => {
    if (report && e.pointerType !== 'touch') pointer(e)
  }
  chart.onkeydown = (e) => {
    if (!report) return
    const actions = {
      ArrowLeft: selected - 1,
      ArrowRight: selected + 1,
      Home: 0,
      End: report.points.length - 1,
    }
    if (!Object.hasOwn(actions, e.key)) return
    e.preventDefault()
    select(actions[e.key])
  }
  chart.onclick = (e) => {
    if (!report) return
    if (e.detail) pointer(e)
    watch(selected)
  }
  $('watchLongest').onclick = () => watch(report.longest)
  $('watchDecider').onclick = () => watch(report.points.length - 1)
  $('watchFastest').onclick = () => watch(report.fastest)
  return (value) => {
    report = value
    selected = -1
    rows.replaceChildren()
    compare(false)
    toggle.hidden = !value?.rackets?.length
    panel.hidden = !value?.points.length
    if (panel.hidden) return
    const { points, complete, serve, receive, streak, longest, fastest } = report
    $('recapTotal').textContent =
      (report.endgame ? '本关 ' : complete ? '全局 ' : '录像片段 ') + points.length + ' 分'
    $('recapServe').textContent = ratio(serve)
    $('recapReceive').textContent = ratio(receive)
    $('recapRun').textContent = streak + ' 分'
    $('recapSpeed').textContent = fastest < 0 ? '—' : points[fastest].kmh + ' km/h'
    $('watchFastest').disabled = fastest < 0
    $('watchLongest').hidden = longest < 0
    $('watchLongest').textContent = longest < 0 ? '' : '最长回合 · ' + points[longest].hits + ' 拍'
    $('watchDecider').textContent = complete ? '最后一分' : '片段末分'
    drawBars(points, longest)
    chart.style.setProperty('--bar', 100 / points.length + '%')
    select(longest < 0 ? points.length - 1 : longest)
  }
}
