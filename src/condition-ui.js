import { heartSkill } from './characters.js'
import { breakSeconds, canTakeTimeout, conditionProfile, nextLoopSurcharge } from './condition.js'
import { createMeterMotion, createPopAnimator } from './meter-motion.js'

const $ = (id) => document.getElementById(id)
const bonus = (n) => (n > 0 ? '+' + n : String(n))
const pointTotal = (c) => bonus(c.moraleDelta + (c.lastPoint?.rallyMorale ?? 0) + (c.lastPoint?.shoutMorale ?? 0))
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
    const slide = createMeterMotion()
    const popAnim = createPopAnimator(pop)
    let previous, lastNumber, ratio
    return (target, max, low, state, elapsed, clock, delta, gain, from, inverse = false) => {
      if (state !== 'live' || delta || gain) popAnim.cancel()
      if ((delta || gain) && state !== 'reset') {
        pop.replaceChildren()
        for (const value of [delta, gain]) {
          if (!value) continue
          const badge = document.createElement('span')
          badge.textContent = change(value)
          badge.classList.toggle('positive', inverse ? value < 0 : value > 0)
          pop.append(badge)
        }
        popAnim.play(state === 'rest' || state === 'timeout' ? 1700 : 1050)
      }
      if (state === 'reset') previous = lastNumber = undefined
      const value = slide(target, elapsed, state, clock, from, reduced.matches)
      if (value === previous) return
      fill.classList.toggle('refill', value < target && value > previous)
      // Avoid sub-pixel DOM churn during passive recovery. Always paint
      // the exact endpoint, including a change of player or equipment.
      const next = value / max
      if (ratio == null || value === target || Math.abs(next-ratio) >= 1/512) {
        ratio = next
        fill.style.transform = 'scaleX(' + ratio + ')'
      }
      previous = value
      const current = Math.round(value)
      if (current === lastNumber) return
      lastNumber = current
      row.setAttribute('aria-valuenow', current)
      if (row.getAttribute('aria-valuemax') !== String(max)) row.setAttribute('aria-valuemax', max)
      row.title = label + ' ' + current + '/' + max + (inverse ? ' · 大心脏，士气越低越稳' : '')
      row.classList.toggle('low', inverse ? current >= 80 : current / max <= low)
      row.classList.toggle('clutch', inverse && current <= 35)
      number.textContent = current
    }
  })
  const summary = document.createElement('p')
  summary.className = 'resource-summary'
  summary.toggleAttribute('hidden', true)
  resources.append(summary)
  let lastGame, lastCondition, lastScore, lastContact, lastMood, lastSeat, breakSeat, resting, lastFire = 0
  return (g, c, swing, set, elapsed) => {
    const score = g.score[0] + g.score[1]
    // Restarting a 0:0 solo game replaces the conditions. Network snapshots
    // also replace them, so only use identity to detect local restarts.
    const playerSeat = prefix === 'my' ? g.doubles?.seat : g.doubles?.rival
    const reset = g !== lastGame || playerSeat !== lastSeat || lastCondition?.id !== c.id || lastCondition?.blade !== c.blade ||
      score < lastScore || (!g.online && c !== lastCondition)
    const scored = !reset && score > lastScore && !!c.lastPoint
    const struck = !reset && swing?.cost > 0 && swing.time !== lastContact
    const seat = prefix === 'my' ? 0 : 1
    const gain = g.timeout && g.timeout.seat !== breakSeat && g.timeout.gains[seat]
    const state = reset ? 'reset' : gain ? 'timeout' : scored ? 'rest' : 'live'
    if (scored) resting = true
    if (g.timeout || reset || (g.phase !== 'point' && g.phase !== 'over')) resting = false
    const clock = g.timeout ? breakSeconds - g.timeout.remaining : resting ? g.clock / g.rate : null
    // A net fault can settle within one frame of contact. Keep the last
    // stroke and the subsequent recovery visible together in that case.
    const quickEnd = scored && swing?.cost && g.time - g.clock - swing.time < 0.45 * g.rate
    const fire = (scored ? c.lastPoint.fireCost : c.fireCost) || 0
    const extra = reset ? 0 : Math.max(0, fire - lastFire)
    lastFire = c.fireCost || 0
    const cost = (struck || quickEnd ? -swing.cost : 0) - extra
    const rest = scored && c.lastPoint.rest >= 0.05 ? c.lastPoint.rest : 0
    const mood = Math.round(c.morale)
    const live = !reset && !gain && (g.phase === 'ready' || g.phase === 'toss' || g.phase === 'play')
    const morale = scored ? c.moraleDelta : live ? mood - lastMood : 0
    meters[0](
      c.stamina,
      conditionProfile(c).stamina,
      0.3,
      state,
      elapsed,
      clock,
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
      elapsed,
      clock,
      morale,
      gain?.morale,
      scored && gain?.morale ? Math.max(0, c.morale - gain.morale) : undefined,
      conditionProfile(c).skill === heartSkill,
    )
    if (scored) {
      const { spent, recovered, rest, fireMorale = 0, shoutMorale } = c.lastPoint
      const rallyMorale = c.lastPoint.rallyMorale - fireMorale
      summary.textContent = `本分体力 ${change(-spent)}　恢复 ${change(recovered + rest)}　士气 ${pointTotal(c)}`
      if (rallyMorale || shoutMorale || fireMorale) {
        const detail = document.createElement('span')
        const rally = rallyMorale > 0 ? '连救扣杀' : '连扣受阻'
        const result = g.winner === (seat === 0 ? 1 : -1) ? '得分' : '失分'
        detail.textContent = [
          shoutMorale && '哟西！' + bonus(shoutMorale),
          fireMorale && (c.id === 'sukuna' ? '「開」 ' : '接「開」 ') + bonus(fireMorale),
          rallyMorale && rally + ' ' + bonus(rallyMorale),
          result + ' ' + bonus(c.moraleDelta),
        ].filter(Boolean).join('　·　')
        summary.append(detail)
      }
    }
    summary.toggleAttribute('hidden', reset || !c.lastPoint || g.warning || !['point', 'over'].includes(g.phase))
    lastGame = g
    lastSeat = playerSeat
    lastCondition = c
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
  if (c.stamina / conditionProfile(c).stamina <= 0.3) return '体力偏低　·　站稳后轻挡省力'
  if (conditionProfile(c).skill === heartSkill) {
    if (c.morale <= 35) return '大心脏　·　换向更快，落点更稳'
    return c.morale >= 80 ? '高士气　·　偏差增大，瞄准台内' : ''
  }
  if (rival.morale - c.morale >= 25) return '士气落后　·　赢下关键分可加速追赶'
  return c.morale <= 35 ? '士气偏低　·　提前站位，瞄准台内' : ''
}

export function conditionHud(g, set, elapsed = 0) {
  const panel = $('timeoutPanel')
  const active = g.timeout
  panel.toggleAttribute('hidden', !active || !!g.training)
  const cue = !g.training && g.phase === 'play' ? effortTip(g.conditions) : ''
  $('effortCue').toggleAttribute('hidden', !cue)
  if (cue) set('effortCue', cue)
  $('timeoutButton').toggleAttribute('hidden', !!g.training || !!cue || g.phase === 'over')
  $('moraleChange').toggleAttribute('hidden', !!g.training || g.warning || !['point', 'over'].includes(g.phase))
  if (g.training) return
  const [a, b] = g.conditions
  mine(g, a, g.human.swing, set, elapsed)
  rival(g, b, g.ai.swing, set, elapsed)
  const ok = canTakeTimeout(g, 0)
  $('timeoutButton').toggleAttribute('disabled', !ok)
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
  const opponent = g.isPvp ? '对手' : g.hell ? '码农' : '电脑'
  set('timeoutTitle', (active.seat === 0 ? '我方' : opponent) + '战术暂停')
  $('timeoutReason').toggleAttribute('hidden', g.phase !== 'point' || !!g.warning)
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
    const full = Math.round(c.stamina) === conditionProfile(c).stamina
    const energy = stamina ? '体力 +' + stamina : full ? '体力已满' : '体力恢复不足 1 点'
    const mood = morale ? '士气 +' + morale : '士气已满'
    return name + '　' + energy + (active.seat === i ? '　' + mood : '')
  }
  set('timeoutMine', gain('我方', 0))
  set('timeoutTheirs', gain(opponent, 1))
}
