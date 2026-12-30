import { zones, landingZone } from './court-zones.js'

const recordKey = 'rally.precision.v1'
export const coreRadius = 0.1
export const perfectScore = 1610
export const tour = [4, 3, 5, 8, 6, 7, 1, 0, 2]

export function localDay(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
}

export function precisionRoute(course, day = localDay()) {
  const route = tour.slice()
  if (course !== 'daily') return route
  // Fixed local calendar day, independent of Math.random and game sessions.
  let state = Number(day.replaceAll('-', '')) || 1
  for (let i = route.length - 1; i > 0; i--) {
    state = (state * 48271) % 2147483647
    const j = Math.floor((state / 2147483647) * (i + 1))
    const swap = route[i]
    route[i] = route[j]
    route[j] = swap
  }
  return route
}

// The nominal short rectangle reaches the net. Centre its ring on the
// playable part of that rectangle, within reach of a short legal serve.
export function bullseye(target) {
  const zone = zones[target]
  return { x: zone.x, z: -(zone.row === 0 ? 0.49 : zone.z) }
}

export function precisionScore(target, spot, streak) {
  const hit = !!spot && landingZone(spot) === target
  const center = bullseye(target)
  const core = hit && Math.hypot(spot.x - center.x, spot.z - center.z) <= coreRadius
  const bonus = hit ? Math.min(4, streak) * 10 : 0
  const points = hit ? (core ? 150 : 100) + bonus : spot ? 20 : 0
  return { hit, core, points, bonus }
}

export function precisionTip(goal, actual) {
  const a = zones[goal],
    b = zones[actual]
  if (a.x !== b.x) return a.x < b.x ? '向左调整' : '向右调整'
  if (a.row !== b.row) return a.row < b.row ? '减力发短' : '加力发长'
  return ''
}

const valid = (value) => Number.isInteger(value) && value >= 0 && value <= perfectScore
const isDay = (name) => /^\d{4}-\d\d-\d\d$/.test(name)
const keyFor = ({ course, day }) => (course === 'daily' ? day : 'tour')
function records(store) {
  try {
    const obj = JSON.parse((store ?? globalThis.localStorage).getItem(recordKey))
    return Object.fromEntries(
      Object.entries(obj).filter(([key, value]) => valid(value) && (key === 'tour' || isDay(key))),
    )
  } catch {
    return {}
  }
}
export function readBest(settings, storage) {
  return records(storage)[keyFor(settings)] ?? 0
}

export function keepBest(settings, score, storage) {
  const history = records(storage)
  const key = keyFor(settings)
  const best = history[key] ?? 0
  if (!valid(score) || score <= best) return { best, record: false, saved: true }
  history[key] = score
  // A retry just past midnight belongs to yesterday. Keep a small rolling
  // window so that replaying it cannot evict the new day's record.
  for (const day of Object.keys(history).filter(isDay).sort().slice(0, -7)) delete history[day]
  try {
    ;(storage ?? globalThis.localStorage).setItem(recordKey, JSON.stringify(history))
    return { best: score, record: true, saved: true }
  } catch {
    return { best, record: false, saved: false }
  }
}
