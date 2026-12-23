// All six ratings are on the same scale as the roster. The two seats use
// identical conversion curves and neither seat inherits character bonuses.
export const attributes = [
  ['forehand', '正手', '正手精度与旋转'],
  ['backhand', '反手', '反手精度与旋转'],
  ['power', '力量', '进攻球速'],
  ['speed', '速度', '跑动与追球'],
  ['stamina', '体力', '体力上限'],
  ['morale', '士气', '开局反应与控球'],
]
export const presets = [
  ['均衡', [70, 70, 70, 70, 70, 70]],
  ['强攻', [81, 65, 78, 69, 64, 63]],
  ['快攻', [67, 79, 70, 79, 62, 63]],
  ['防守', [65, 74, 60, 72, 78, 71]],
]
export const minimum = 60
export const startTotal = 420
export const maxTotal = 500
export const total = (values) => values.reduce((sum, v) => sum + v, 0)
export const ceiling = (budget) => 84 + Math.floor((budget - startTotal) / 5)

// Distribute integers in order of largest shortfall from the intended style.
// This also works near the cap where several stats can no longer be raised.
function distribute(values, budget, target, limit) {
  const result = [...values]
  for (let n = total(result); n < budget; n++) {
    let best = -1
    for (let i = 0; i < result.length; i++) {
      if (result[i] >= limit) continue
      if (best < 0 || target[i] - result[i] > target[best] - result[best]) best = i
    }
    if (best < 0) throw Error('属性超出上限')
    result[best]++
  }
  return result
}

export function autoAssign(values, budget) {
  return distribute(values, budget, presets[0][1], ceiling(budget))
}

const award = (won) => (won ? 3 : 2)

// Keep uncapped totals so a partially capped final award can be reconstructed.
export function seasonTotals(history) {
  let running = startTotal
  return history.map((item) => {
    running += award(true) * item.wins + award(false) * item.losses
    for (const won of item.qualifiers ?? []) running += award(won)
    if (item.practice !== undefined) running += award(item.practice)
    return running
  })
}

export function initialBuild(history = []) {
  const opening = [...presets[0][1]]
  if (!history.length) return { ratings: opening, floor: attributes.map(() => minimum), configured: false }
  const budget = seasonTotals(history).at(-1)
  // The winner of each placement match gets the odd place in its pair.
  const last = award(history.at(-1).rank % 2 === 1)
  const floor = autoAssign(opening, Math.min(maxTotal, budget - last))
  return { ratings: autoAssign(floor, Math.min(maxTotal, budget)), floor, configured: true }
}

// A completed fixture unlocks a small, immediately playable allocation.
// Its points may be redirected before the next match without a full respec.
export function grow(build, won) {
  const old = total(build.ratings)
  const budget = Math.min(maxTotal, old + award(won))
  build.floor = [...build.ratings]
  build.ratings = autoAssign(build.floor, budget)
  build.configured = true
  return budget - old
}

function validRatings(ratings, budget, floor) {
  return (
    Array.isArray(ratings) &&
    ratings.length === attributes.length &&
    total(ratings) === budget &&
    ratings.every((n, i) => Number.isInteger(n) && n >= (floor?.[i] ?? minimum) && n <= ceiling(budget))
  )
}

export function assignRatings(s, values) {
  if (s.checkpoint || !validRatings(values, total(s.build.ratings), s.build.floor)) return false
  s.build.ratings = [...values]
  s.build.configured = true
  return true
}

export function restoreBuild(s, saved) {
  const budget = total(s.build.ratings)
  const previous = total(s.build.floor)
  if (
    !saved ||
    typeof saved.configured !== 'boolean' ||
    (!saved.configured && (budget !== startTotal || s.checkpoint)) ||
    !validRatings(saved.floor, previous) ||
    !validRatings(saved.ratings, budget, saved.floor)
  )
    throw Error('无效的生涯属性')
  s.build = saved
}

// Strength is drawn once for each club. Neither the score nor the player's
// choice of individual attributes enters the opponent calculation.
export function rivalRatings(s, rival) {
  const budget = total(s.build.ratings)
  const league = [403, 414, 436, 458, 480, 496][s.tier]
  const stage = s.week === 0 ? -2 : (s.week - 1) * 2
  const target =
    s.opening && !s.week
      ? (s.qualifiers.length ? 420 : 412) + Math.round((rival.strength - 0.5) * 6)
      : league + stage + Math.round((rival.strength - 0.5) * 12) + (rival.seeded ? 3 : 0)
  const strength = Math.min(maxTotal, budget + 12, Math.max(budget - 12, target))
  const style = presets[Math.floor(rival.strength * 1000) % presets.length][1]
  return distribute(
    attributes.map(() => minimum),
    strength,
    style,
    ceiling(budget),
  )
}

export function careerProfile(values) {
  return {
    id: 'career',
    cost: 1,
    decay: 0.6,
    sensitivity: 1,
    ...Object.fromEntries(attributes.map(([key], i) => [key, values[i]])),
  }
}
