// World coordinates are metres. The player looks down -Z. Spin is in rad/s.
export const H = 0.76,
  L = 1.37,
  W = 0.7625,
  R = 0.02,
  NET = H + 0.1525
export const dt = 1 / 240
// The displayed ball is slightly enlarged for readability at match distance.
export const visualRadius = 0.025
export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export const mix = (a, b, k) => a + (b - a) * k
export const blank = (x = 0, y = 1, z = 0) => ({ x, y, z, vx: 0, vy: 0, vz: 0, top: 0, side: 0 })

export function fly(b, t) {
  const { vx, vy, vz, top, side } = b
  const d = 0.113 * Math.hypot(vx, vy, vz)
  const ax = -d * vx + 0.018 * side * vz,
    ay = -9.81 - d * vy - 0.019 * top * Math.hypot(vx, vz)
  const az = -d * vz - 0.018 * side * vx
  b.x += t * (vx + 0.5 * t * ax)
  b.y += t * (vy + 0.5 * t * ay)
  b.z += t * (vz + 0.5 * t * az)
  b.vx += t * ax
  b.vy += t * ay
  b.vz += t * az
  b.top *= 1 - 0.34 * t
  b.side *= 1 - 0.34 * t
}
function bounce(b) {
  b.y = H + R
  b.vy *= -0.872
  const grip = clamp(0.889 + 0.00105 * b.top, 0.68, 1.035)
  b.vz *= grip
  b.vx = b.vx * grip + 0.002 * b.side * Math.sign(b.vz)
  b.top = 0.72 * b.top + Math.abs(b.vz) * 4
  b.side *= 0.82
}
// Integrate up to the exact crossing, including the small remainder after a bounce.
export function advance(b, t, impact) {
  const y = b.y,
    z = b.z,
    x = b.x,
    vx = b.vx, vy = b.vy, vz = b.vz
  fly(b, t)
  // A scoop from below the table must lift past the apron before
  // crossing the edge. The ball cannot rise through the playing surface.
  if (y < H + R && b.y < H + R && b.vy > 0 &&
      (Math.abs(x) > W || Math.abs(z) > L) && Math.abs(b.x) <= W && Math.abs(b.z) <= L) {
    if (impact) impact.y = null
    return 'long'
  }
  if (z * b.z <= 0 && z !== 0) {
    const f = z / (z - b.z)
    const crossing = mix(y, b.y, f)
    const px = mix(x, b.x, f)
    if (Math.abs(px) < W + 0.1525 + R && crossing < NET + R) {
      // Only travel at full speed up to the net. At high shot speeds even
      // one 240 Hz step can otherwise freeze the ball far behind the mesh.
      b.x = px
      b.y = crossing
      b.z = 0
      b.vx = mix(vx, b.vx, f)
      b.vy = mix(vy, b.vy, f)
      b.vz = mix(vz, b.vz, f)
      if (impact) {
        impact.x = px
        impact.y = crossing
        impact.z = 0
        impact.vz = b.vz
      }
      if (crossing < NET - R * 0.45) return 'net'
      b.vz *= 0.52 + 0.35 * clamp((crossing - NET) / R, 0, 1)
      b.vx *= 0.76
      b.vy = Math.max(0.18, b.vy * 0.32 + 0.45)
      b.y = NET + R
      const before = (1 - .34 * t * f) / (1 - .34 * t)
      b.top *= before
      b.side *= before
      fly(b,t*(1-f))
      return 'clipnet'
    }
  }
  if (b.y <= H + R && y > H + R) {
    const f = (y - H - R) / (y - b.y)
    const px = mix(x, b.x, f),
      pz = mix(z, b.z, f)
    // Preserve the real crossing for both out balls and service rulings.
    // Even one step's remainder can carry the ball across the centre line.
    if (impact) { impact.x = px; impact.y = H + R; impact.z = pz }
    const edge = Math.max(Math.abs(px) - W, Math.abs(pz) - L)
    if (edge <= R * 0.40) {
      b.x = px
      b.z = pz
      bounce(b)
      if (b.serveKick && pz * b.vz > 0) {
        const scale = b.serveKick / Math.max(.01, Math.hypot(b.vx, b.vz))
        b.vx *= scale
        b.vz *= scale
        delete b.serveKick
      }
      // The same one-shot impulse drives live physics, prediction and playback.
      // Leave the longitudinal velocity intact. Never teleport the ball.
      if (b.slash && pz * b.vz > 0) {
        b.vx += b.slash * Math.min(1.65, Math.abs(b.vz) * 0.23)
        delete b.slash
      }
      if (edge > -R) {
        b.vy *= 0.68
        if (Math.abs(px) > W - R) b.vx += Math.sign(px) * 0.75
        if (Math.abs(pz) > L - R) b.vz += Math.sign(pz) * 0.65
      }
      fly(b, t * (1 - f))
      return edge > -R ? 'edge' : 'table'
    }
    return 'long'
  }
  return ''
}

// Shooting method: correct the launch velocity to meet the target under drag and spin.
function solve(p, x, z, time, top, side) {
  const k = 1 + 0.06 * Math.hypot(x - p.x, z - p.z)
  const b = {
    ...p,
    vx: ((x - p.x) * k) / time,
    vy: (H + R - p.y) / time + 4.9 * time,
    vz: ((z - p.z) * k) / time,
    top,
    side,
  }
  const n = Math.ceil(time * 120)
  for (let j = 0; j < 5; j++) {
    const q = { ...b }
    for (let i = 0; i < n; i++) fly(q, time / n)
    const c = k / time
    b.vx += (x - q.x) * c
    b.vy += (H + R - q.y) * c
    b.vz += (z - q.z) * c
  }
  return b
}
export function drive(p, x, z, time, top = 0, side = 0, clearance = 0.046) {
  let b
  for (let j = 0; j < 7; j++) {
    b = solve(p, x, z, time, top, side)
    const q = { ...b }
    let edgeDeficit = 0
    for (let i = 0; i < time * 240 && q.z * p.z > 0 && q.y > R; i++) {
      fly(q, 1 / 240)
      if (p.y < H + R && Math.abs(q.x) <= W && Math.abs(q.z) <= L)
        edgeDeficit = Math.max(edgeDeficit, H + R + clearance - q.y)
      if (Math.abs(q.vz) < 0.05) break
    }
    const deficit = Math.max(edgeDeficit, NET + R + clearance - q.y)
    if (deficit <= 0.004) break
    time += Math.min(0.18, deficit * 1.12)
  }
  return b
}

export function placeServe(p, x, stroke) {
  const s = Math.sign(p.z),
    { top, side, depth: target, power } = stroke
  const short = target < 0.72
  // Fit the two bounces together. Match net height and the final lateral
  // displacement as well as depth, even on a curving sidespin serve.
  let first,
    t = 0.34 - 0.147 * power - 0.00029 * top + 0.17 * (p.y - 1.13),
    offset = side * 0.0021 * s
  function trial(first, t, offset) {
    const f = (Math.abs(p.z) - first) / (Math.abs(p.z) + target)
    const b = solve(p, mix(p.x, x, f) + offset, s * first, t, top, side)
    const q = { ...b },
      n = Math.ceil(t / dt)
    for (let i = 0; i < n; i++) fly(q, t / n)
    bounce(q)
    let y = 0
    for (let i = 0; i < 300; i++) {
      const z = q.z,
        prev = q.y
      fly(q, dt)
      if (s * q.z < 0 && s * z >= 0) y = mix(prev, q.y, z / (z - q.z))
      if (q.y < H + R) break
    }
    return { b, depth: -s * q.z - target, height: y - (short ? 1.004 : 0.986), error: q.x - x }
  }
  let best = null
  const times = [1, 0.87, 1.18, 0.74, 1.41, 0.62, 1.62, 0.51, 1.83]
  const base = t
  for (const factor of times) {
    t = clamp(base * factor, 0.085, 0.68)
    offset = side * 0.0021 * s
    let lo = 0.08,
      hi = 1.3
    for (let i = 0; i < 10; i++) {
      first = (lo + hi) / 2
      const r = trial(first, t, offset)
      if (r.depth > 0) lo = first
      else hi = first
      if (i >= 5) offset -= r.error * 0.43
    }
    const r = trial(first, t, offset)
    const outside = Math.max(
      0,
      Math.abs(mix(p.x, x, (Math.abs(p.z) - first) / (Math.abs(p.z) + target)) + offset) - W + 0.002,
    )
    const cost =
      outside * 4 +
      Math.abs(r.depth) +
      Math.abs(r.error) +
      Math.max(0, -r.height - 0.012) * 5 +
      Math.abs(first - 0.64) * 0.01
    if (!best || cost < best.cost) best = { cost, b: r.b }
    if (!outside && r.height > -0.018 && Math.abs(r.depth) < 0.055 && Math.abs(r.error) < 0.05) return r.b
  }
  return best.b
}

export function predict(ball, receiver, remaining) {
  const b = { ...ball }
  const impact = {}
  let landing = null,
    samples = [],
    event = ''
  for (let i = 1; i <= 540; i++) {
    event = advance(b, dt, impact)
    if (event === 'net') break
    if (event === 'table' || event === 'edge') {
      if (--remaining < 0) break
      if (!remaining) landing = { ...b, x:impact.x, y:impact.y, z:impact.z }
    }
    if (b.y <= R || (remaining && event === 'long')) break
    if (!remaining && b.z * receiver > 0 && i % 3 === 0) samples.push({ ...b, t: i * dt })
  }
  return { landing, samples, event }
}
