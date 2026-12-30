import { Game } from './game.js'
import { levelNames } from './difficulty.js'

export const endgames = [
  { id: 'hold', label: '守住赛点', score: [10, 8] },
  { id: 'deuce', label: '平分抢二', score: [10, 10] },
  { id: 'save', label: '绝境反击', score: [8, 10] },
]

// Challenge starts are independent BO1 practice courts. They never inherit
// rank flags, series scores, old gestures or the last opponent's effects.
export function createEndgame(id, options, event) {
  const stage = endgames.find((s) => s.id === id)
  const { level, athleteId, equipment, assist, easyServe } = options
  if (!stage || !Number.isInteger(level) || !levelNames[level]) throw new RangeError('Invalid endgame')
  const g = new Game(event)
  g.endgame = stage
  g.equipment = { ...equipment }
  g.athleteId = athleteId
  g.level = level
  g.assist = assist
  g.easyServe = easyServe
  g.reset()
  return g
}

const key = (level) => 'rally.endgames.v1.' + level
export function completedEndgames(level, storage) {
  try {
    const ids = JSON.parse((storage ?? localStorage).getItem(key(level)))
    if (Array.isArray(ids)) return endgames.map((s) => s.id).filter((id) => ids.includes(id))
  } catch {}
  return []
}

export function finishEndgame(g, storage) {
  if (!g.endgame || g.phase !== 'over' || g.winner !== 1) return
  const done = completedEndgames(g.level, storage)
  if (done.includes(g.endgame.id)) return
  try {
    const store = storage ?? localStorage
    store.setItem(key(g.level), JSON.stringify([...done, g.endgame.id]))
  } catch {}
}
