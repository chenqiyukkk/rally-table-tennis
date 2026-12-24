import { curseSkill, strikerShots, techniques } from './characters.js'
import { conditionProfile, shiftMorale } from './condition.js'

// Only the game that owns the ball may commit a hit. Both PvP views address
// the same seat objects, so a handoff cannot spend an ability twice.
const shots = new Map(strikerShots.map(skill => [skill.kind, skill]))
const losses = new WeakMap()

export function newStriker(id) {
  return id === 'striker' || id === 'sukuna'
    ? { stacks: 0, maxStacks: id === 'sukuna' ? curseSkill.maxStacks : 3, armed: null, slice: 0, drive: 0, fire: 0, used: 0 }
    : null
}

export function cleavesSpin(game, side = 1) {
  if (game.training) return false
  return side === 1
    ? game.athleteId === 'sukuna' && game.striker?.armed === 'drive'
    : game.rivalId === 'sukuna' && game.rivalStriker?.armed === 'drive'
}

export function canArm(game, state, kind) {
  return !!state && shots.has(kind) && !state[kind] && !game.training &&
    game.phase === 'play' && !game.review && !game.timeout && game.diveCut == null &&
    !game.waiting && !game.spectating
}

export function armShot(game, kind, state = game.striker) {
  if (!canArm(game, state, kind)) return false
  state.armed = kind
  return true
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
  if (!g.striker && !g.rivalStriker) return
  finishShots(g.striker, g.conditions[0], false)
  finishShots(g.rivalStriker, g.conditions[1], false)
}

// Modify the target pace before the existing net-clearance solver. No
// changes to time scale, contact eligibility, aim, or the other seat's input.
export function boostReturn(state, outgoing, time) {
  const bonus = 0.04 * Math.min(state.maxStacks, state.stacks + 1)
  const active = state.armed === 'fire' ? 0.35 : state.armed === 'drive' ? 0.2 : 0
  outgoing.top *= 1 + bonus
  outgoing.side *= 1 + bonus
  // Keep the old combined skill cap, but never reduce a stronger passive.
  return time / (1 + Math.max(bonus, Math.min(0.35, bonus + active)))
}

export function commitReturn(g, side, hand, incoming) {
  const ball = g.ball
  // The flight solver spreads its input. Do not inherit a previous shot's tags.
  delete ball.slash
  delete ball.attack
  delete ball.fireReply
  if (incoming?.attack === 'fire') ball.fireReply = true
  const state = side === 1 ? g.striker : g.rivalStriker
  if (!state) return
  state.stacks = Math.min(state.maxStacks, state.stacks + 1)
  const id = side === 1 ? g.athleteId : g.rivalId
  const skill = id === 'sukuna' ? techniques.find(s => s.kind === state.armed) : shots.get(state.armed)
  if (!skill) return
  const { kind, cooldown, bit } = skill
  state.armed = null
  state[kind] = cooldown
  state.used |= bit
  ball.attack = kind
  if (kind === 'slice') ball.slash = side * hand
  if (kind === 'fire') debit(g.conditions[side === 1 ? 0 : 1], false)
  g.emitSkillCast(skill, side === 1)
}

export function settleFireReply(ball, striker) {
  if (!ball.fireReply) return
  delete ball.fireReply
  debit(striker, true)
}
