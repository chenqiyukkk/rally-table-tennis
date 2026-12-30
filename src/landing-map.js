import { L, W, R } from './physics.js'
import { landingZone } from './court-zones.js'

const kinds = ['table', 'edge', 'out', 'net']
export const maxLandings = 10000
export function validLanding(mark, previous = 0, end = Infinity) {
  if (!Array.isArray(mark) || mark.length !== 5) return false
  const [time, x, z, shot, kind] = mark
  if (
    !Number.isFinite(time) ||
    time < previous ||
    time > end ||
    !Number.isFinite(x) ||
    !Number.isFinite(z) ||
    Math.max(Math.abs(x), Math.abs(z)) > 30 ||
    !Number.isInteger(shot) ||
    shot < 1 ||
    shot > 65536 ||
    !kinds.includes(kind)
  )
    return false
  if (kind === 'net') return z === 0 && Math.abs(x) <= W + 0.1525 + R + 0.0001
  if (kind === 'out') return Math.abs(x) >= W || Math.abs(z) >= L
  return Math.abs(x) <= W + R && Math.abs(z) <= L + R
}

// Replay coordinates are in the recorder's frame. Rotate into the shooter's
// frame for comparisons, leaving all four physical seats distinct.
export function landingIndex(tape, report) {
  const result = []
  const seats = tape.players.length
  let i = 0,
    last = 0
  for (const [time, rawX, rawZ, shot, kind] of tape.placements) {
    while (i < report.points.length && report.points[i].scored < time) {
      i++
      last = 0
    }
    const p = report.points[i]
    if (!p) break
    if (time < p.from || shot <= last || shot > p.hits || !Number.isInteger(p.first)) continue
    const seat = (p.first + shot - 1) % seats
    const side = seat % 2 === 0 ? 1 : -1
    const x = rawX * side,
      z = -rawZ * side
    if (z < 0) continue
    const zone = kind === 'table' || kind === 'edge' ? landingZone({ x, z }) : -1
    result.push({ x, z, time, shot, seat, kind, zone, point: i, number: p.number })
    last = shot
  }
  return result
}

export function placementSummary(marks, who, phase) {
  const items = marks.filter(
    ({ seat, shot }) =>
      (who === 'home' ? seat % 2 === 0 : who === 'away' ? seat % 2 === 1 : String(seat) === who) &&
      (phase === 'serve' ? shot === 1 : phase === 'rally' ? shot > 1 : true),
  )
  const zones = Array(9).fill(0)
  const summary = { items, zones, on: 0, edge: 0, out: 0, net: 0 }
  for (const item of items) {
    if (item.zone >= 0) {
      summary.on++
      zones[item.zone]++
    }
    if (item.kind !== 'table') summary[item.kind]++
  }
  return summary
}

export function distanceLabel({ x, z, kind }) {
  if (kind === 'net') return '未过网'
  const lateral = W - Math.abs(x),
    end = L - z
  const margin = Math.min(lateral, end)
  const line = end <= lateral ? '端线' : x > 0 ? '右边线' : '左边线'
  return (margin < 0 ? '球心越过' : '球心距') + line + ' ' + (Math.abs(margin) * 100).toFixed(1) + ' cm'
}
