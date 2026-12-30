import { advance, clamp, dt, H, R, predict } from './physics.js'
import { spinName } from './motion.js'
import { landingZone } from './court-zones.js'

// Only the ball and initial stance carry over. No commands, scores, timers,
// special moves, equipment settings or network state come from a replay.
function route({ ball, rally, doubles }) {
  if (
    !Number.isInteger(rally) ||
    rally < 1 ||
    rally > 65536 ||
    !Object.values(ball).every(Number.isFinite) ||
    Math.abs(ball.x) > 5 ||
    ball.z >= 0 ||
    ball.z < -6 ||
    ball.y <= R ||
    ball.y > 7 ||
    ball.vz <= 0.1 ||
    Math.hypot(ball.vx, ball.vy, ball.vz) > 65 ||
    Math.hypot(ball.top, ball.side) > 1800
  )
    return null
  const b = { ...ball },
    impact = {}
  const trail = [{ ...b }]
  let remaining = 1
  for (let step = 1; step <= 540; step++) {
    const e = advance(b, dt, impact)
    if (e === 'net' || e === 'long' || b.y <= R || (e === 'clipnet' && rally === 1)) return null
    if (step % 6 === 0) trail.push({ x: b.x, y: b.y, z: b.z })
    if (e !== 'table' && e !== 'edge') continue
    if (impact.z < 0) {
      if (rally !== 1 || remaining === 2 || (doubles && impact.x > 0.0015)) return null
      remaining = 2
      continue
    }
    if (rally === 1 && doubles && impact.x < -0.0015) return null
    const { landing, samples } = predict(ball, 1, remaining)
    if (!landing || !samples.length) return null
    trail.push({ x: impact.x, y: H + R, z: impact.z })
    return { remaining, landing, trail }
  }
  return null
}

export function replayDrill(tape, point) {
  if (!tape?.count || !point || !(point.from < point.scored)) return null
  let checked = 0
  for (const shot of tape.incoming(point)) {
    if (++checked > 12) break
    const path = route(shot)
    if (!path) continue
    const { ball, rally, last, x, z } = shot
    return {
      ...path,
      ball,
      rally,
      last,
      number: point.number,
      zone: landingZone(path.landing),
      stance: { x: clamp(x, -2.85, 2.85), z: clamp(z, 1.47, 3.6) },
      spin: spinName(ball.top, ball.side),
      speed: Math.round(Math.hypot(ball.vx, ball.vy, ball.vz) * 3.6),
    }
  }
  return null
}

// Only include a ball that ended the point on our turn, or the ball just
// before our own failed return. Never attach a partner's miss to our seat.
export function lostReturns(tape, report) {
  const series = []
  if (!tape?.count || !report?.points?.length) return series
  const points = report.points
  const seats = tape.players?.length
  for (let i = points.length - 1; i >= 0 && series.length < 5; i--) {
    const point = points[i]
    if (point.won || point.hits < 1) continue
    if (seats && (point.first + point.hits) % seats > 1) continue
    const shot = replayDrill(tape, point)
    if (shot && (shot.rally === point.hits || shot.rally + 1 === point.hits)) series.push(shot)
  }
  return series.reverse()
}
