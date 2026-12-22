import { Vector3, MathUtils } from 'three'
import { clamp } from './physics.js'

// Resting ankle locations in the player's court frame. Preserve the
// staggered hook stance while the support foot changes under the hips.
export function serviceFeet(kind, compact) {
  const angle = kind === 1 ? 0.16 : -0.52
  return [-1, 1].map((s) => {
    if (kind === 0) return new Vector3(s * 0.032, 0.108, s * 0.335)
    if (kind === 2) return s < 0
      ? new Vector3(0.025, 0.108, -0.302)
      : new Vector3(compact ? -0.406 : -0.386, 0.108, compact ? 0.212 : 0.193)
    return new Vector3(s * 0.334 * Math.cos(angle), 0.108, -s * 0.334 * Math.sin(angle))
  })
}

// Render-only footwork. During support store the shoe in court space:
// moving the hips must not drag a planted foot across the floor.
export function createFootwork() {
  const feet = [-1, 1].map((s) => ({
    s,
    local: new Vector3(),
    world: new Vector3(),
    start: new Vector3(),
    goal: new Vector3(),
    desired: new Vector3(),
    duration: 0,
    lift: 0,
  }))
  const origin = new Vector3()
  const velocity = new Vector3()
  const axis = new Vector3()
  let previousStance, previousTime,
    previousTrack,
    next = 0,
    moving = false
  return (player, side, time, track, width, depth, disabled, stance = null) => {
    const dt = time - previousTime
    const reset =
      disabled ||
      previousTrack !== track ||
      previousStance !== stance ||
      !(dt >= 0 && dt < 0.17) ||
      Math.hypot(player.x * side - origin.x, player.z * side - origin.z) > 0.59
    origin.set(player.x * side, 0, player.z * side)
    velocity.set(player.vx * side, 0, player.vz * side)
    const speed = velocity.length()
    if (stance) axis.subVectors(stance[1], stance[0]).normalize()
    const quick = !stance && player.cross && Math.abs(velocity.x) > 1.45
    const active = speed > 0.14
    const duration = clamp((track > 0 ? 0.198 : 0.179) - speed * 0.034, 0.085, 0.175)
    const lead = stance && Math.abs(axis.dot(velocity)) > 0.12
      ? Math.sign(axis.dot(velocity))
      : Math.abs(velocity.x) > 0.3 ? Math.sign(velocity.x) : -Math.sign(velocity.z)
    if (!moving && active) next = lead
    moving = active
    previousTime = disabled ? undefined : time
    previousTrack = track
    previousStance = stance
    let busy = false
    for (const f of feet) {
      if (stance) f.desired.copy(stance[f.s > 0 ? 1 : 0]).add(origin)
      else f.desired.set(f.s * width, 0.108, f.s * depth).add(origin)
      if (reset) {
        f.duration = 0
        f.world.copy(f.desired)
      }
      if (f.duration) {
        const u = clamp((time - f.begin) / f.duration, 0, 1)
        f.world.lerpVectors(f.start, f.goal, MathUtils.smoothstep(u, 0, 1))
        f.world.y += f.lift * Math.sin(Math.PI * u) ** 2
        if (u >= 1) f.duration = 0
        else busy = true
      }
    }
    if (!busy && !disabled) {
      const foot = active
        ? feet[next === 1 ? 1 : 0]
        : feet.reduce((a, b) =>
            a.world.distanceToSquared(a.desired) > b.world.distanceToSquared(b.desired) ? a : b,
          )
      if (active || foot.world.distanceTo(foot.desired) > 0.024) {
        foot.begin = time
        // On the first step the trailing shoe starts behind the pelvis.
        // Shorten liftoff before the hip can outrun a planted leg.
        const other = feet[foot.s > 0 ? 0 : 1]
        const room = stance ? 0.31 - other.world.distanceTo(other.desired)
          : 0.601 - Math.abs(other.world.x - origin.x)
        // A step can end only on a rendered frame. Reserve the extra
        // fraction of a frame before the trailing foot needs to lift.
        const frame = clamp(dt || 1 / 60, 1 / 144, 1 / 30)
        const remaining = room / Math.max(0.01, stance ? speed : Math.abs(velocity.x))
        foot.duration = Math.min(duration, Math.max(0.032, Math.floor(remaining / frame) * frame - 0.0001))
        foot.start.copy(foot.world)
        foot.goal.copy(foot.desired).addScaledVector(velocity, foot.duration + 0.36 * duration)
        if (stance) foot.goal.sub(foot.desired).clampLength(0, 0.235).add(foot.desired)
        const trailing = quick && foot.s !== lead
        if (trailing) {
          foot.goal.x += lead * 0.135
          foot.goal.z -= 0.125
        }
        foot.lift = trailing ? 0.116 : clamp(0.018 + 0.095 * foot.goal.distanceTo(foot.start), 0.023, 0.083)
        next = -foot.s
      }
    }
    for (const f of feet) {
      f.local.copy(f.world).sub(origin)
      if (stance) {
        const base = stance[f.s > 0 ? 1 : 0]
        const height = f.local.y
        f.local.sub(base).setY(0).clampLength(0, 0.255).add(base).setY(height)
        // Limit travel along the shoe-to-shoe axis, not the court X axis.
        const gap = f.s * f.local.dot(axis)
        if (gap < 0.095) f.local.addScaledVector(axis, f.s * (0.095 - gap))
        continue
      }
      // Shorten an unreachable stride at a reversal or network correction.
      f.local.x = f.s * clamp(f.s * f.local.x, quick ? 0.045 : 0.115, 0.602)
      f.local.z = clamp(f.local.z, -0.44, 0.45)
    }
    return feet
  }
}
