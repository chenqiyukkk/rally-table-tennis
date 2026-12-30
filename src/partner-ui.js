import { athletes, athlete } from './characters.js'
import { setCard } from './card-art.js'
import { seatCode } from './doubles.js'
import { practiceSettings, sparringSettings, partnerLevels } from './partner-practice.js'

const key = 'rally.partners.v1'
const rivalKey = 'rally.sparring.v1'
const $ = (id) => document.getElementById(id)
const available = Object.values(athletes).filter((p) => !p.cpuOnly)
const roles = ['你', '对手', '搭档', '对手']

function item(root, attr, value, text, click) {
  const node = document.createElement('button')
  node.type = 'button'
  node.dataset[attr] = value
  node.textContent = text
  node.onclick = click
  root.append(node)
  return node
}
function mark(root, field, value) {
  for (const node of root.children)
    node.setAttribute('aria-pressed', String(node.dataset[field] === String(value)))
}

export function setupPartners(me, start, configureTeam) {
  const panel = $('partnerSetup')
  const row = $('partnerLineup')
  const roster = $('partnerRoster')
  const pace = $('partnerLevels')
  const first = $('partnerFirst')
  let settings, target
  let recent, rival
  try {
    rival = JSON.parse(localStorage.getItem(rivalKey))
  } catch {}
  try {
    recent = JSON.parse(localStorage.getItem(key))
  } catch {}

  for (const seat of [0, 2, 1, 3]) {
    const node = item(row, 'slot', seat, '', () => {
      target = seat
      repaint()
    })
    node.disabled = !seat
    node.innerHTML = '<img alt=""><span><small></small><b></b></span>'
    if (!seat) node.title = '在上一级人机菜单更换自己的角色'
  }
  for (const p of available) {
    const node = item(roster, 'pick', p.id, '', () => {
      settings.lineup[target] = p.id
      repaint()
    })
    const img = document.createElement('img')
    img.alt = ''
    setCard(img, p.id)
    const text = document.createElement('span')
    text.textContent = p.name
    node.append(img, text)
    node.style.setProperty('--tone', p.color)
    node.title = p.style
  }
  const randomPick = item(roster, 'pick', 'random', '', () => {
    const rest = available.filter((p) => !settings.lineup.includes(p.id))
    settings.lineup[target] = rest[Math.floor(Math.random() * rest.length)].id
    repaint()
  })
  randomPick.innerHTML =
    '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 8h4c7 0 9 16 16 16h4m-5-5 5 5-5 5M4 24h4c3 0 4-2 6-5m4-7c2-3 4-4 6-4h4m-5-5 5 5-5 5"/></svg><span>随机</span>'
  partnerLevels.forEach((label, i) =>
    item(pace, 'pace', i, label, () => {
      settings.level = i
      repaint()
    }),
  )
  for (let i = 0; i < 4; i++) {
    item(first, 'first', i, seatCode(i), () => {
      settings.first = i
      repaint()
    })
  }
  function repaint() {
    for (const node of row.children) {
      const seat = Number(node.dataset.slot)
      node.hidden = seat >= settings.lineup.length
      if (node.hidden) continue
      const p = athlete(settings.lineup[seat])
      node.querySelector('small').textContent = settings.singles
        ? seat
          ? '电脑对手'
          : '你'
        : seatCode(seat) + ' · ' + roles[seat]
      setCard(node.querySelector('img'), p.id)
      node.querySelector('b').textContent = p.name
      node.style.setProperty('--tone', p.color)
    }
    const current = athlete(settings.lineup[target])
    $('partnerPickTitle').textContent = settings.singles
      ? '选择对手'
      : '更换' + roles[target] + ' · ' + seatCode(target)
    $('partnerStyle').textContent = current.style.replace('限定 · ', '')
    $('partnerOrder').textContent = settings.singles
      ? '每两球换发，10 平后每球换发'
      : '轮次 ' + Array.from({ length: 4 }, (_, i) => seatCode((i + settings.first) % 4)).join(' → ')
    mark(row, 'slot', target)
    mark(roster, 'pick', current.id)
    mark(pace, 'pace', settings.level)
    mark(first, 'first', settings.first)
  }
  $('partnerShuffle').onclick = () => {
    const rest = available.filter((p) => p.id !== me())
    for (let i = 1; i < settings.lineup.length; i++) {
      const [p] = rest.splice(Math.floor(Math.random() * rest.length), 1)
      settings.lineup[i] = p.id
    }
    repaint()
  }
  $('partnerBack').onclick = () => panel.close()
  function launch(shared) {
    const choice = settings.singles ? sparringSettings(settings, me()) : practiceSettings(settings, me())
    if (choice.singles) rival = choice
    else recent = choice
    try {
      localStorage.setItem(choice.singles ? rivalKey : key, JSON.stringify(choice))
    } catch {}
    panel.close()
    // Always reopen the normal CPU practice button as a solo entry. A human
    // partner needs to opt in and choose an input device on each new setup.
    start({ ...choice, ...shared })
  }
  $('partnerShared').onclick = () => configureTeam(settings, null, launch)
  $('partnerStart').onclick = () => launch()
  function show(singles = false, preset) {
    target = singles ? 1 : 2
    settings = singles ? sparringSettings(rival, me()) : practiceSettings(preset ?? recent, me())
    panel.toggleAttribute('data-singles', singles)
    $('partnerHeading').textContent = singles ? '自选对手' : '搭档练习'
    panel.querySelector('.pair-top span').textContent = singles ? 'SINGLES　/　1 × 1' : 'DOUBLES　/　2 × 2'
    $('partnerShared').hidden = singles
    $('partnerShuffle').hidden = singles
    for (const node of first.children) {
      const seat = Number(node.dataset.first)
      node.hidden = seat >= settings.lineup.length
      node.textContent = singles ? (seat ? '对手' : '我方') : seatCode(seat)
      node.setAttribute(
        'aria-label',
        (singles ? node.textContent : seatCode(seat) + ' ' + roles[seat]) + '先发',
      )
    }
    repaint()
    panel.showModal()
  }
  $('soloPartners').onclick = () => show()
  $('soloRival').onclick = () => show(true)
  return show
}
