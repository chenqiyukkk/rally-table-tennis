import { clamp } from './physics.js'
import { athlete, chopSkill, curseSkill, heartSkill, reachSkill, shoutSkill } from './characters.js'

export const breakSeconds = 6
export const longRally = 6

// Use the post-point score for both the celebration and the morale award.
export function isKeyPoint([a, b]) {
  return Math.max(a, b) >= 10 || (Math.min(a, b) >= 8 && Math.abs(a - b) <= 1)
}

// This state belongs to a seat for a whole game, independent of the player
// pose that is recreated on each serve. The two PvP views share these objects.
export function freshCondition(profile) {
  return {
    id: profile.id,
    ...(profile.id === 'career' && { ratings: profile }),
    // Only equipment that changes the ratings needs to travel with the seat.
    ...(profile.blade && { blade: profile.blade }),
    stamina: profile.stamina,
    morale: profile.morale,
    loops: 0,
    streak: 0,
    smashes: 0,
    stalled: 0,
    rallyMorale: 0,
    shoutMorale: 0,
    moraleDelta: 0,
    spent: 0,
    recovered: 0,
    lastPoint: null,
    timeoutUsed: false,
  }
}

const curseProfiles = Array.from({ length: curseSkill.maxStacks + 1 }, (_, n) => {
  const profile = { ...athlete('sukuna') }
  for (const key of ['forehand', 'backhand', 'power', 'speed', 'stamina', 'morale'])
    profile[key] *= 1 + n * curseSkill.step
  return profile
})
export const conditionProfile = c => c.curse ? curseProfiles[c.curse] : c.ratings ?? athlete(c.id, c)

// Temporary resource bonuses must disappear before the normal point award.
// Fire consumes the temporary morale too, so it cannot be deducted twice.
export function setCurse(c, n) {
  if (c.id !== 'sukuna' || n === (c.curse || 0)) return
  const before = conditionProfile(c), next = curseProfiles[n]
  c.stamina = clamp(c.stamina + next.stamina - before.stamina, 0, next.stamina)
  if (n) {
    const gain = Math.min(100 - c.morale, next.morale - before.morale)
    c.morale += gain
    c.curseMood = (c.curseMood || 0) + gain
    c.curse = n
  } else {
    c.morale = Math.max(0, c.morale - c.curseMood)
    delete c.curseMood
    delete c.curse
  }
}

const neutral = { speed: 1, response: 1, spread: 1, strength: 1, quality: 0, cost: 1 }
export function form(c, power = 0) {
  if (!c) return neutral // repeatable tutorial and machine feeds
  const a = conditionProfile(c)
  const energy = c.stamina / a.stamina
  // Smooth fatigue, no sudden penalty at a colour threshold.
  const fatigue = (1 - energy) ** 2
  // Invert the control curve, never the stored score or point awards.
  // The shifted reciprocal stays finite at zero and crosses neutral at 55.
  const mood = a.skill === heartSkill
    ? (55 - c.morale) / (55 * (1 + c.morale / 100))
    : (c.morale - 55) / (c.morale > 55 ? 45 : 80)
  const control = mood * a.sensitivity
  const drive = c.id === 'captain' ? mood : 0
  const burst = c.id === 'fan' ? clamp((energy - 0.45) / 0.45, 0, 1) * power ** 2 : 0
  return {
    speed: (1 + (a.speed - 82) * 0.006) * (1 - 0.31 * fatigue) * (1 + 0.15 * drive),
    response: 1 + 0.26 * control,
    spread: 1 - 0.36 * control,
    strength: (1 - 0.21 * fatigue) * (1 + 0.12 * drive + 0.105 * burst),
    quality: 0.075 * drive - 0.18 * fatigue,
    cost: a.cost * (1 - 0.18 * drive) * (c.curse === curseSkill.maxStacks ? curseSkill.costScale : 1),
  }
}

// Use the hand that actually met the ball, including a late grip change.
// Technique affects placement and spin. Power adds pace only to attacks
// and scales with the player's input, leaving touch shots predictable.
export function returnForm(c, hand, power, label) {
  const base = form(c, power)
  if (!c) return { ...base, spin: 1 }
  const a = conditionProfile(c)
  const technique = (hand === 1 ? a.forehand : a.backhand) - 85
  const attack = !/摆短|劈长|搓球|削球|挡球|推挡|放高球/.test(label)
  const pace = attack ? (a.power - 85) * 0.0045 * power ** 2 : 0
  return {
    quality: base.quality + 0.002 * technique + (a.skill === reachSkill ? reachSkill.quality : 0),
    spread: base.spread * (1 - 0.0075 * technique),
    spin: base.strength * (1 + 0.003 * technique),
    strength: base.strength * (1 + pace),
  }
}

// Only live play advances the resource clock. Aiming before a toss and
// delaying the next serve cannot farm stamina or exhaust the other player.
export function exert(c, dt, speed, cost, seconds = dt) {
  const a = conditionProfile(c)
  const missing = 1 - c.stamina / a.stamina
  const recovery = (0.32 + 3.6 * missing ** 1.6) * clamp(1 - speed / 2.2, 0, 1)
  const running = speed * (0.74 + 0.4 * speed) * cost * 0.65
  const before = c.stamina
  c.stamina = clamp(before + (recovery - running) * dt, 0, a.stamina)
  // Running and passive recovery can overlap. Only count energy really paid
  // or restored, even at zero and at the stamina cap.
  const paid = Math.min(before, running * dt)
  c.spent += paid
  c.recovered += Math.max(0, c.stamina - before + paid)
  if (c.curse === curseSkill.maxStacks) shiftMorale(c, curseSkill.regen * seconds)
  else c.morale = Math.max(0, c.morale - a.decay * dt)
}

export const nextLoopSurcharge = (c) => 0.22 * c.loops

export function spendJump(c) {
  const paid = Math.min(c.stamina, 1.35 * form(c).cost)
  c.stamina -= paid
  c.spent += paid
}

export function spendStroke(c, label, power, quality, service = false) {
  const loop = /弧圈|拉下旋|反拉|抢拉|拧拉|爆冲|扑正手/.test(label)
  const strong = loop && power >= 0.65 && quality >= 0.65
  let effort
  if (service) effort = 1.8 + power * 1.4
  else if (label === '摆短') effort = 1
  else if (/搓球|挡球|推挡/.test(label)) effort = 1.6 + power
  else if (/削球|劈长|放高球/.test(label)) effort = 2.4 + 1.8 * power
  else if (loop) {
    effort = 4.4 + power * (3 + 2.8 * quality)
    if (strong) effort *= 1 + nextLoopSurcharge(c)
    if (label === '倒地爆冲') effort += 5
  } else if (label.includes('扣杀')) effort = 5 + 5 * power
  else effort = 2.6 + 3.4 * power
  if (!service && label === '削球' && conditionProfile(c).skill === chopSkill) effort *= chopSkill.costScale
  c.loops = strong ? Math.min(3, c.loops + 1) : 0
  const paid = Math.min(c.stamina, effort * 0.6 * form(c).cost)
  c.stamina -= paid
  c.spent += paid
  return paid
}

export function shiftMorale(c, amount) {
  const before = c.morale
  c.morale = clamp(before + amount, 0, 100)
  return Math.round(c.morale) - Math.round(before)
}

// Both the skill preview and the server read the gap before either player
// changes morale. The bonus only applies to the player who is behind.
export function shoutBoost([me, rival]) {
  const deficit = Math.max(0, rival.morale - me.morale)
  return shoutSkill.gain + Math.round(deficit * shoutSkill.catchUpRate)
}

export function applyShout(conditions) {
  const [me, rival] = conditions
  const gain = shiftMorale(me, shoutBoost(conditions))
  const loss = shiftMorale(rival, -shoutSkill.loss)
  me.shoutMorale += gain
  rival.shoutMorale += loss
  const before = me.stamina
  me.stamina = Math.min(conditionProfile(me).stamina, before + shoutSkill.stamina)
  const stamina = me.stamina - before
  me.recovered += stamina
  return { gain, loss, stamina }
}

// Called once per legal return, on the opponent's half of the table.
// Mere contact, a return into the net or a smash winner cannot count as a save.
export function landedReturn(striker, receiver, label) {
  striker.smashes = label.includes('扣杀') ? striker.smashes + 1 : 0
  if (receiver.smashes < 2 || receiver.stalled >= 3) return
  const pressure = ++receiver.stalled
  receiver.rallyMorale += shiftMorale(receiver, -(2 + pressure))
  striker.rallyMorale += shiftMorale(striker, 1 + pressure)
}

function pointContext(score, winner, shots, streak) {
  const other = score[1 - winner]
  if (other >= 10 && other >= score[winner]) return { reason: '挽救局点', extra: 4, rate: 0.4 }
  if (isKeyPoint(score)) return { reason: '关键分', extra: 3, rate: 0.32 }
  if (streak >= 3) return { reason: '终结对手连得' + streak + '分', extra: 3, rate: 0.22 }
  if (shots >= longRally) return { reason: '多拍相持', extra: 0, rate: 0.16 }
  return { reason: '', extra: 0, rate: 0.08 }
}

// Settle once when the score changes. Read both players before mutating
// either one, including when the server's active PvP seat changes.
export function settlePoint(conditions, winner, shots, finished, score) {
  for (const c of conditions) if (c.curse) setCurse(c, 0)
  const swing = shots >= longRally ? Math.min(24, 13 + 2 * (shots - longRally)) : shots >= 4 ? 7 : 4
  const won = conditions[winner],
    lost = conditions[1 - winner]
  const { reason, extra, rate } = pointContext(score, winner, shots, lost.streak)
  const gap = lost.morale - won.morale
  const lead = clamp(-gap / 80, 0, 1)
  const gain = Math.round(swing * (1 - 0.5 * lead)) + extra
  const loss = swing * (1 - 0.65 * lead) * (lost.id === 'ma' ? 0.8 : 1)
  // Only the earned portion that fits below 100 is shown as catch-up.
  const catchUp = Math.max(0, Math.min(Math.round(gap * rate), 100 - Math.round(won.morale) - gain))
  conditions.forEach((c, i) => {
    const a = conditionProfile(c)
    const win = i === winner
    c.streak = win ? c.streak + 1 : 0
    c.moraleDelta = shiftMorale(c, win ? gain + catchUp : -loss)
    const energy = c.stamina
    if (!finished) {
      const missing = 1 - c.stamina / a.stamina
      c.stamina = Math.min(a.stamina, c.stamina + 3.2 + 12 * missing ** 1.5)
    }
    c.lastPoint = {
      spent: c.spent,
      recovered: c.recovered,
      rest: c.stamina - energy,
      rallyMorale: c.rallyMorale,
      shoutMorale: c.shoutMorale,
      catchUp: win ? catchUp : 0,
      reason: win ? reason : '',
    }
    if (c.fireCost != null) {
      c.lastPoint.fireCost = c.fireCost
      c.lastPoint.fireMorale = c.fireMorale
      delete c.fireCost
      delete c.fireMorale
    }
    c.loops = c.smashes = c.stalled = c.rallyMorale = c.shoutMorale = 0
    c.spent = c.recovered = 0
  })
}

export function canTakeTimeout(game, seat, score = game.score) {
  return (
    !game.training &&
    !game.purpleActive &&
    !game.timeout &&
    !game.conditions[seat].timeoutUsed &&
    score[0] + score[1] > 0 &&
    (game.phase === 'point' || (game.phase === 'ready' && game.charging === null && !game.serverCharging))
  )
}

export function takeTimeout(conditions, seat) {
  conditions[seat].timeoutUsed = true
  const gains = conditions.map((c, i) => {
    const caller = i === seat
    const energy = c.stamina,
      mood = c.morale
    c.stamina += (conditionProfile(c).stamina - energy) * (caller ? 0.45 : 0.2)
    if (caller) c.morale = Math.min(100, mood + 14)
    return {
      stamina: Math.round(c.stamina) - Math.round(energy),
      morale: Math.round(c.morale) - Math.round(mood),
    }
  })
  return { seat, remaining: breakSeconds, gains }
}

export function cpuNeedsTimeout(game) {
  const c = game.conditions[1]
  const [human, cpu] = game.score
  const energy = c.stamina / conditionProfile(c).stamina
  return (
    canTakeTimeout(game, 1) &&
    (energy < 0.32 ||
      (human >= 5 && human > cpu && c.morale < 44) ||
      (Math.max(human, cpu) >= 9 && (energy < 0.58 || c.morale < 50)))
  )
}
