import { athlete, heartSkill } from './characters.js'
import { breakSeconds, canTakeTimeout, nextLoopSurcharge } from './condition.js'

const $ = (id) => document.getElementById(id)
const bonus = (n) => (n > 0 ? '+' + n : String(n))
const pointTotal = (c) => bonus(c.moraleDelta + (c.lastPoint?.rallyMorale ?? 0))
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
function change(value) {
  const amount = Math.round(Math.abs(value) * 10) / 10
  return amount ? (value > 0 ? '+' : '−') + amount : '0'
}

function createMeters(prefix) {
  const resources = $(prefix + 'Resources')
  const meters = ['体力', '士气'].map((label) => {
    const row = document.createElement('div')
    row.innerHTML = '<span>' + label + '</span><i><em></em></i><b></b><output></output>'
    row.setAttribute('role', 'meter')
    row.setAttribute('aria-label', label)
    row.setAttribute('aria-valuemin', '0')
    resources.append(row)
    const fill = row.querySelector('em')
    const number = row.querySelector('b')
    const pop = row.querySelector('output')
    let last, previous, start
    return (target, max, low, state, progress, delta, gain, from, inverse = false) => {
      if (state !== 'live' || delta || gain) pop.getAnimations().forEach((a) => a.cancel())
      if ((delta || gain) && state !== 'reset') {
        pop.replaceChildren()
        for (const value of [delta, gain]) {
          if (!value) continue
          const badge = document.createElement('span')
          badge.textContent = change(value)
          badge.classList.toggle('positive', inverse ? value < 0 : value > 0)
          pop.append(badge)
        }
        pop.animate([{ opacity: 1 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }], {
          duration: state === 'rest' || state === 'timeout' ? 1700 : 1050,
        })
      }
      if (state === 'reset') previous = last = undefined
      // Interpolate the number and bar together on the match clock. Skipping
      // a break reveals the settled value without changing the simulation.
      if (state !== 'live') start = from ?? previous ?? target
      const refill = !reduced.matches && progress < 1 && target > start
      const value = refill ? start + (target - start) * progress : target
      const current = Math.round(value)
      const key = Math.round(value * 10) + '/' + max + '/' + refill + '/' + current
      if (key === last) return
      last = key
      fill.style.transitionDuration = previous !== undefined && value < previous ? '.13s' : '0s'
      fill.classList.toggle('refill', refill || value > previous)
      previous = value
      row.setAttribute('aria-valuenow', current)
      row.setAttribute('aria-valuemax', max)
      row.title = label + ' ' + current + '/' + max + (inverse ? ' · 大心脏，士气越低越稳' : '')
      row.classList.toggle('low', inverse ? current >= 80 : current / max <= low)
      row.classList.toggle('clutch', inverse && current <= 35)
      fill.style.transform = 'scaleX(' + value / max + ')'
      number.textContent = current
    }
  })
  const summary = document.createElement('p')
  summary.className = 'resource-summary'
  summary.hidden = true
  resources.append(summary)
  let lastGame, lastID, lastScore, lastContact, lastMood, breakSeat, resting
  return (g, c, swing, set) => {
    const score = g.score[0] + g.score[1]
    const reset = g !== lastGame || lastID !== c.id || score < lastScore
    const scored = !reset && score > lastScore && !!c.lastPoint
    const struck = !reset && swing?.cost > 0 && swing.time !== lastContact
    const seat = prefix === 'my' ? 0 : 1
    const gain = g.timeout && g.timeout.seat !== breakSeat && g.timeout.gains[seat]
    const state = reset ? 'reset' : gain ? 'timeout' : scored ? 'rest' : 'live'
    if (scored) resting = true
    if (g.timeout || reset || g.phase !== 'point') resting = false
    const progress = g.timeout
      ? (breakSeconds - g.timeout.remaining) / (breakSeconds - 0.3)
      : resting
        ? g.clock / (g.rate * 1.1)
        : 1
    // A net fault can settle within one frame of contact. Keep the last
    // stroke and the subsequent recovery visible together in that case.
    const quickEnd = scored && swing?.cost && g.time - g.clock - swing.time < 0.45 * g.rate
    const cost = struck || quickEnd ? -swing.cost : 0
    const rest = scored && c.lastPoint.rest >= 0.05 ? c.lastPoint.rest : 0
    const mood = Math.round(c.morale)
    const live = !reset && (g.phase === 'toss' || g.phase === 'play')
    const morale = scored ? c.moraleDelta : live ? mood - lastMood : 0
    meters[0](
      c.stamina,
      athlete(c.id).stamina,
      0.3,
      state,
      progress,
      cost,
      gain?.stamina || rest,
      scored && !gain ? c.stamina - rest : undefined,
    )
    // The CPU can call time immediately after losing the point.
    meters[1](
      c.morale,
      100,
      0.35,
      state,
      progress,
      morale,
      gain?.morale,
      scored && gain?.morale ? Math.max(0, c.morale - gain.morale) : undefined,
      athlete(c.id).skill === heartSkill,
    )
    if (scored) {
      const { spent, recovered, rest, rallyMorale } = c.lastPoint
      summary.textContent = `本分体力 ${change(-spent)}　恢复 ${change(recovered + rest)}　士气 ${pointTotal(c)}`
      if (rallyMorale) {
        const detail = document.createElement('span')
        const rally = rallyMorale > 0 ? '连救扣杀' : '连扣受阻'
        const result = g.winner === (seat === 0 ? 1 : -1) ? '得分' : '失分'
        detail.textContent = `${rally} ${bonus(rallyMorale)}　·　${result} ${bonus(c.moraleDelta)}`
        summary.append(detail)
      }
    }
    summary.hidden = reset || !c.lastPoint || g.warning || !['point', 'over'].includes(g.phase)
    lastGame = g
    lastID = c.id
    lastScore = score
    lastContact = swing?.time
    lastMood = mood
    breakSeat = g.timeout?.seat
    set(prefix + 'Reserve', c.timeoutUsed ? '暂停 0' : '暂停 1')
    $(prefix + 'Reserve').classList.toggle('used', c.timeoutUsed)
  }
}

const mine = createMeters('my'),
  rival = createMeters('their')

// Use the timeout button's space during the rally, when it is unavailable.
function effortTip([c, rival]) {
  if (c.smashes >= 2 && c.stalled) return '连扣受阻　·　试试变线或放短'
  if (rival.smashes >= 2 && rival.stalled) return '连救扣杀　·　稳住，伺机反攻'
  if (c.loops) return '下板强拉体耗 +' + Math.round(100 * nextLoopSurcharge(c)) + '%　·　轻挡可重置'
  if (c.stamina / athlete(c.id).stamina <= 0.3) return '体力偏低　·　站稳后轻挡省力'
  if (athlete(c.id).skill === heartSkill) {
    if (c.morale <= 35) return '大心脏　·　换向更快，落点更稳'
    return c.morale >= 80 ? '高士气　·　偏差增大，瞄准台内' : ''
  }
  if (rival.morale - c.morale >= 25) return '士气落后　·　赢下关键分可加速追赶'
  return c.morale <= 35 ? '士气偏低　·　提前站位，瞄准台内' : ''
}

export function conditionHud(g, set) {
  const panel = $('timeoutPanel')
  const active = g.timeout
  panel.hidden = !active || !!g.training
  const cue = !g.training && g.phase === 'play' ? effortTip(g.conditions) : ''
  $('effortCue').hidden = !cue
  if (cue) set('effortCue', cue)
  $('timeoutButton').hidden = !!g.training || !!cue || g.phase === 'over'
  $('moraleChange').hidden = !!g.training || g.warning || !['point', 'over'].includes(g.phase)
  if (g.training) return
  const [a, b] = g.conditions
  mine(g, a, g.human.swing, set)
  rival(g, b, g.ai.swing, set)
  const ok = canTakeTimeout(g, 0)
  $('timeoutButton').disabled = !ok
  set('timeoutStatus', a.timeoutUsed ? '本局已用' : active ? '暂停中' : ok ? '恢复状态' : '两分之间可用')
  if (!$('moraleChange').hidden) {
    const mineWon = g.winner === 1
    const point = (mineWon ? a : b).lastPoint
    const catchUp = point?.catchUp ? (mineWon ? '我方' : '对方') + '追赶 +' + point.catchUp : ''
    const context = [point?.reason, catchUp].filter(Boolean).join(' · ')
    set(
      'moraleChange',
      (context ? context + '\n' : '') + `士气　我方 ${pointTotal(a)}　对方 ${pointTotal(b)}`,
    )
  }
  if (!active) return
  const opponent = g.online && !g.ranked ? '对手' : '电脑'
  set('timeoutTitle', (active.seat === 0 ? '我方' : opponent) + '战术暂停')
  $('timeoutReason').hidden = g.phase !== 'point' || !!g.warning
  if (!$('timeoutReason').hidden)
    set(
      'timeoutReason',
      (g.winner === 1 ? '我方' : opponent) + '得分　·　' + (g.rally ? g.rally + ' 拍' : g.cause),
    )
  set('timeoutClock', Math.ceil(active.remaining))
  $('breakFill').style.transform = 'scaleX(' + active.remaining / breakSeconds + ')'
  const gain = (name, i) => {
    const { stamina, morale } = active.gains[i]
    const c = g.conditions[i]
    const full = Math.round(c.stamina) === athlete(c.id).stamina
    const energy = stamina ? '体力 +' + stamina : full ? '体力已满' : '体力恢复不足 1 点'
    const mood = morale ? '士气 +' + morale : '士气已满'
    return name + '　' + energy + (active.seat === i ? '　' + mood : '')
  }
  set('timeoutMine', gain('我方', 0))
  set('timeoutTheirs', gain(opponent, 1))
}
