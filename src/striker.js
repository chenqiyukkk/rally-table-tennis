import { curseSkill, strikerShots, techniques } from './characters.js'
import { conditionProfile, setCurse, shiftMorale } from './condition.js'
import { myServe } from './doubles.js'

// Only the game that owns the ball may commit a hit. Both PvP views address
// the same seat objects, so a handoff cannot spend an ability twice.
const shots = new Map(strikerShots.map(skill => [skill.kind, skill]))
const losses = new WeakMap()

export function newStriker(id) {
  return id === 'striker' || id === 'sukuna'
    ? { stacks: 0, maxStacks: id === 'sukuna' ? curseSkill.maxStacks : 3, armed: null, slice: 0, drive: 0, fire: 0, used: 0,
        ...(id === 'sukuna' && { curse: true, veil: 0, flare: 0, shock: false, shockNext: false }) }
    : null
}

export function cleavesSpin(game, side = 1) {
  if (game.training) return false
  return side === 1
    ? game.athleteId === 'sukuna' && game.striker?.armed === 'drive'
    : game.rivalId === 'sukuna' && game.rivalStriker?.armed === 'drive'
}

export function canArm(game, state, kind) {
  if (!state || !shots.has(kind) || state[kind] || game.training || game.waiting || game.spectating) return false
  if (!state.curse) return game.phase === 'play' && !game.review && !game.timeout && game.diveCut == null
  const serving = (game.phase === 'ready' || game.phase === 'toss') &&
    (state === game.striker ? myServe(game) : game.server === -1)
  return ['ready','toss','play','point'].includes(game.phase) && (!serving || kind === 'fire')
}

export function armShot(game, kind, state = game.striker, caster = game) {
  if (!canArm(game, state, kind)) return false
  if (state.curse && kind === 'slice') {
    const skill = techniques.find(s => s.kind === kind)
    state.veil = skill.duration
    state.slice = skill.cooldown
    state.used |= skill.bit
    caster.emitSkillCast(skill)
  } else state.armed = kind
  return true
}

export function tickCurse(g, seconds) {
  if (g.courtSeats) {
    for (const seat of g.courtSeats) tickEffects(seat.striker, seconds)
  } else {
    tickEffects(g.striker, seconds)
    tickEffects(g.rivalStriker, seconds)
  }
}

function tickEffects(state, seconds) {
  if (!state?.curse) return
  if (state.veil) state.veil = Math.max(0, state.veil - seconds)
  if (state.flare) state.flare = Math.max(0, state.flare - seconds)
}

export function stackCurse(state, c) {
  state.stacks = Math.min(state.maxStacks, state.stacks + 1)
  setCurse(c, state.stacks)
}

// These debits are provisional until a point is awarded. Keep the accounting
// outside the network state, including when both players use fire in one rally.
function debit(condition, counter) {
  const paid = Math.min(condition.stamina, conditionProfile(condition).stamina * 0.15)
  const morale = counter ? Math.min(condition.morale, 10) : 0
  condition.stamina -= paid
  condition.spent += paid
  const change = shiftMorale(condition, -morale)
  condition.rallyMorale += change
  condition.fireMorale = (condition.fireMorale || 0) + change
  condition.fireCost = (condition.fireCost || 0) + paid
  const entry = losses.get(condition) ?? { stamina: 0, morale: 0 }
  entry.stamina += paid
  entry.morale += morale
  losses.set(condition, entry)
}

export function finishShots(state, condition, scored) {
  if (state) {
    if (state.curse) {
      setCurse(condition, 0)
      if (scored) state.shock = state.shockNext
      state.shockNext = false
      if (!scored) state.veil = state.flare = 0
    }
    for (const { kind, bit } of strikerShots) {
      if (state.used & bit) {
        if (!scored) state[kind] = 0
      } else if (scored && state[kind]) state[kind]--
    }
    state.used = state.stacks = 0
    state.armed = null
  }
  const spent = losses.get(condition)
  if (!spent) return
  if (!scored) {
    condition.stamina = Math.min(conditionProfile(condition).stamina, condition.stamina + spent.stamina)
    condition.spent = Math.max(0, condition.spent - spent.stamina)
    shiftMorale(condition, spent.morale)
    condition.rallyMorale -= condition.fireMorale
    delete condition.fireCost
    delete condition.fireMorale
  }
  losses.delete(condition)
}

export function voidShots(g) {
  if (g.courtSeats) {
    for (const p of g.courtSeats) finishShots(p.striker, p.condition, false)
    return
  }
  if (!g.striker && !g.rivalStriker) return
  finishShots(g.striker, g.conditions[0], false)
  finishShots(g.rivalStriker, g.conditions[1], false)
}

// Modify the target pace before the existing net-clearance solver. No
// changes to time scale, contact eligibility, aim, or the other seat's input.
export function boostReturn(state, outgoing, time) {
  const bonus = state.curse ? curseSkill.step * state.stacks : 0.04 * Math.min(state.maxStacks, state.stacks + 1)
  const active = state.armed === 'fire' ? 0.35 : state.armed === 'drive' ? 0.2 : 0
  outgoing.top *= 1 + bonus
  outgoing.side *= 1 + bonus
  return time / (1 + Math.min(0.35, bonus + active))
}

export function commitReturn(g, side, hand, incoming) {
  const ball = g.ball
  // The flight solver spreads its input. Do not inherit a previous shot's tags.
  delete ball.slash
  delete ball.attack
  delete ball.fireReply
  delete ball.critical
  delete ball.criticalReply
  if (incoming?.critical) ball.criticalReply = true
  else if (incoming?.attack === 'fire') ball.fireReply = true
  const state = side === 1 ? g.striker : g.rivalStriker
  if (!state) return
  if (!state.curse) state.stacks = Math.min(state.maxStacks, state.stacks + 1)
  const id = side === 1 ? g.athleteId : g.rivalId
  const skill = id === 'sukuna' ? techniques.find(s => s.kind === state.armed) : shots.get(state.armed)
  if (!skill) return
  const { kind, cooldown, bit } = skill
  state.armed = null
  state[kind] = cooldown
  state.used |= bit
  ball.attack = kind
  if (kind === 'slice') ball.slash = side * hand
  if (kind === 'fire') {
    const c = g.conditions[side === 1 ? 0 : 1]
    if (state.curse) {
      const morale = Math.max(0, c.morale - (c.curseMood || 0))
      c.morale = c.curseMood = 0
      c.fireCost = 0
      c.fireMorale = -Math.round(morale)
      c.rallyMorale += c.fireMorale
      losses.set(c, { stamina: 0, morale })
      ball.critical = true
      state.flare = .9
    } else debit(c, false)
  }
  g.emitSkillCast(skill, side === 1)
}

export function settleFireReply(ball, striker) {
  if (!ball.fireReply) return
  delete ball.fireReply
  debit(striker, true)
}
