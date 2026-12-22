import { isKeyPoint, longRally } from './condition.js'

// The score here includes the point that just ended. A saved game point
// is just as important as earning one. Decide once for both viewpoints.
export function pointReaction(g) {
  if (g.training || g.warning || !['point', 'over'].includes(g.phase)) return null
  const key = isKeyPoint(g.score)
  const long = g.rally >= longRally
  const kind =
    g.phase === 'over' ? (g.hasNextGame ? 'game' : 'match') : key ? 'key' : long ? 'rally' : 'point'
  const title = { point: '得分', key: '拿下关键分', rally: '赢下相持', game: '拿下本局', match: '赢得比赛' }[
    kind
  ]
  const duration = { point: 0.88, key: 1.28, rally: 1.3, game: 1.55, match: 1.8 }[kind]
  const winner = g.winner === 1 ? g.human : g.ai
  return { kind, title, duration, side: g.winner, cameraSide: winner.x < 0 ? -1 : 1, age: 0 }
}

// Shoulder-space targets go through the same arm, torso and leg solvers as
// a stroke. Load the knees, then lift the chest before the fist accelerates.
const ease = (x, a, b) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
export function celebrationPose(reaction) {
  if (!reaction || reaction.age >= reaction.duration) return null
  const u = reaction.age / reaction.duration
  const big = reaction.kind === 'match' || reaction.kind === 'game'
  const key = reaction.kind === 'key'
  const rally = reaction.kind === 'rally'
  const weight = ease(u, 0, 0.2) * (1 - ease(u, 0.78, 1))
  const load = ease(u, 0, 0.16) * (1 - ease(u, 0.16, 0.33))
  const up = ease(u, 0.14, 0.38) * (1 - ease(u, 0.73, 0.97))
  const pull = ease(u, 0.32, 0.48) * (1 - ease(u, 0.48, 0.62))
  const second = ease(u, 0.55, 0.68) * (1 - ease(u, 0.68, 0.83))
  const pump = key ? pull + 0.87 * second : rally ? 1.02 * pull : big ? 0.2 * pull : 0.55 * pull
  const height = (big ? 0.475 : key ? 0.31 : rally ? 0.215 : 0.14) * up
  return {
    weight,
    up,
    load,
    pump,
    big,
    lean: -0.16 - 0.24 * load + 0.21 * up - 0.12 * pump,
    twist: (key ? 0.38 : 0.23) * (up - 1.22 * pump) - 0.16 * load,
    lift: 0.073 * up - 0.054 * load - 0.037 * pump,
    fist: [-0.09 - 0.125 * up + 0.055 * pump, -0.065 + height - 0.235 * pump, -0.36 + 0.2 * up + 0.05 * pump],
    grip: [0.155 + 0.115 * up, -0.3 + (big ? 0.68 : rally ? 0.35 : 0.12) * up, -0.235 + 0.105 * up],
  }
}
