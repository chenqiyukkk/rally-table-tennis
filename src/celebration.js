import { isKeyPoint, longRally } from './condition.js'
import { actorKey } from './doubles.js'

export const gojoCheers = [
  { kind: 'point', title: '得分', duration: 1.08 },
  { kind: 'rally', title: '赢下相持', duration: 1.3 },
  { kind: 'key', title: '拿下关键分', duration: 1.28 },
  { kind: 'game', title: '拿下本局', duration: 1.55 },
]

// The score here includes the point that just ended. A saved game point
// is just as important as earning one. Decide once for both viewpoints.
export function pointReaction(g) {
  if (g.training || g.warning || !['point', 'over'].includes(g.phase)) return null
  const key = isKeyPoint(g.score)
  const long = g.rally >= longRally
  const kind =
    g.phase === 'over' ? (g.hasNextGame ? 'game' : 'match') : key ? 'key' : long ? 'rally' : 'point'
  const clip = gojoCheers.find((clip) => clip.kind === kind)
  const title = clip?.title ?? '赢得比赛'
  // All four cameras follow the same scorer, even if that player's
  // partner happens to be the local character on this device.
  const d = g.doubles
  let actor = g.winner === 1 ? 'human' : 'ai'
  let athleteId = g.winner === 1 ? g.athleteId : g.rivalId
  if (d?.athleteIds) {
    const won = ((d.active ^ d.seat) & 1) === 0 ? 1 : -1
    const seat = won === g.winner ? d.active : (d.active + (g.rally ? 3 : 1)) % 4
    actor = actorKey(d, seat)
    athleteId = d.athleteIds[seat]
  }
  const gojo = kind !== 'match' && athleteId === 'gojo'
  const duration = !gojo && kind === 'point' ? 0.88 : (clip?.duration ?? 1.8)
  const winner = g[actor]
  const sukuna = kind === 'match' && athleteId === 'sukuna'
  return { kind, title, duration, actor, athleteId, side: g.winner, cameraSide: winner.x < 0 ? -1 : 1, age: 0, gojo, ...(sukuna && { sukuna }) }
}

// Shoulder-space targets go through the same arm, torso and leg solvers as
// a stroke. Load the knees, then lift the chest before the fist accelerates.
const ease = (x, a, b) => {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

// A loose, two-finger salute at the blindfold. After a rally he flicks the
// hand sideways, at a key point he points it at the opponent, and on taking
// a game he pivots and lifts his heel. Match wins use domain choreography.
export function gojoCelebration(reaction) {
  if (!reaction?.gojo || reaction.domain || reaction.age >= reaction.duration) return null
  const { kind, age, duration } = reaction
  const u = age / duration
  const rise = ease(u, 0.04, 0.34)
  const touch = rise * (1 - ease(u, 0.69, 0.97))
  const flourish = ease(u, 0.35, 0.57) * (1 - ease(u, 0.68, 0.93))
  const sweep = kind === 'rally' ? flourish : 0
  const point = kind === 'key' ? flourish : 0
  const turn = kind === 'game' ? ease(u, 0.08, 0.44) * (1 - ease(u, 0.72, 0.98)) : 0
  const kick = kind === 'game' ? ease(u, 0.21, 0.52) * (1 - ease(u, 0.69, 0.93)) : 0
  const nod = ease(u, 0.29, 0.42) - ease(u, 0.42, 0.63)
  return {
    celebrating: true,
    weight: ease(u, 0, 0.23) * (1 - ease(u, 0.78, 1)),
    shift: 0.027 * touch - 0.057 * sweep + 0.155 * turn,
    lean: -0.15 + 0.128 * touch - 0.09 * point + 0.034 * turn,
    tilt: 0.044 * touch - 0.12 * sweep + 0.09 * turn,
    twist: 0.24 - 0.46 * touch + 0.56 * sweep - 0.12 * point + 1.07 * turn,
    hips: -0.14 * touch + 0.29 * sweep + 0.56 * turn,
    lift: 0.022 + 0.072 * touch + 0.034 * kick,
    step: 1.28 * kick,
    head: [
      -0.05 + 0.09 * touch - 0.16 * nod + 0.04 * turn,
      0.18 * touch - 0.42 * sweep + 0.14 * turn,
      -0.18 * touch + 0.31 * point,
    ],
    free: [
      -0.071 + 0.128 * touch - 0.343 * sweep - 0.03 * point - 0.066 * turn,
      -0.235 + 0.342 * touch + 0.009 * sweep - 0.067 * point + 0.15 * turn,
      -0.315 + 0.136 * touch - 0.114 * sweep - 0.326 * point + 0.05 * turn,
    ],
    palm: [
      0.32 + 1.39 * touch - 0.59 * sweep - 0.76 * point + 0.46 * turn,
      0.47 - 0.16 * point + 0.68 * sweep - 1.05 * turn,
      -0.16 + 0.11 * touch + 0.76 * sweep - 0.96 * turn,
    ],
    freePole: [-0.58 - 0.44 * touch, -0.94, 0.11],
    grip: [0.044 + 0.081 * turn, -0.44 + 0.114 * turn + 0.2 * sweep, -0.072 - 0.08 * turn - 0.22 * sweep],
    gripPole: [0.73, -0.77, 0.34],
    blade: [0.12, 0.45 + sweep * 0.46, -2.85 + 0.88 * turn + 0.69 * sweep],
    seal: true,
  }
}

// Both peers see the same move from the front, including on a routine point.
// Frame the full span of the gesture and leave portrait HUD space below it.
export function gojoCheerCamera(camera, winner, reaction) {
  const { side, kind, age, duration } = reaction
  const move = ease(age / duration, 0, 0.72)
  const portrait = Math.max(0, 1 - camera.aspect)
  if (kind === 'game') {
    camera.position.set(winner.x - side * (2.56 - 0.26 * move), 1.42, winner.z - side * (0.83 - 0.44 * move))
    camera.lookAt(winner.x + side * 0.11, 1.06, winner.z)
    camera.fov = 49 + portrait * 14
  } else {
    const wide = kind === 'rally' ? 1 : 0
    const distance = 1.72 - 0.27 * move + 0.34 * wide + portrait * (0.42 + 0.62 * wide)
    camera.position.set(
      winner.x + side * (0.39 - 0.42 * move),
      1.56 - 0.11 * move,
      winner.z - side * distance,
    )
    camera.lookAt(winner.x - side * 0.18 * wide, 1.48 - 0.05 * wide, winner.z - side * 0.066)
    camera.fov = 40 + portrait * 29
  }
}

export function celebrationPose(reaction) {
  if (!reaction || reaction.age >= reaction.duration) return null
  if (reaction.wind) {
    const t = reaction.age
    if (reaction.sukuna) {
      const weight = ease(t,.04,.51)
      return {
        weight, big:true, up:weight, pump:0, load:0,
        lean:-.18, twist:.035, lift:.072,
        fist:[.17,-.07,-.28], grip:[-.17,-.07,-.28],
      }
    }
    const draw = ease(t, .16, .7)
    const reach = ease(t, .72, 1.27)
    const bow = ease(t, 1.25, 1.52) - ease(t, 1.52, 1.9)
    return {
      weight:ease(t,0,.39), big:true, up:draw, pump:bow, load:0,
      lean:-.24+.17*draw-.16*bow, twist:-.33+.56*reach, lift:.04+.035*reach,
      fist:[.14*draw-.08, -.25+.16*draw+.44*reach, -.28-.11*draw+.13*reach],
      grip:[.11-.33*draw+.52*reach, -.36+.25*draw-.20*reach, -.23-.14*draw+.25*reach],
    }
  }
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
