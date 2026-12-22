import { Vector3, MathUtils } from 'three'
import { clamp } from './physics.js'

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
  let previousTime,
    previousTrack,
    next = 0,
    moving = false
  return (player, side, time, track, width, depth, disabled) => {
    const dt = time - previousTime
    const reset =
      disabled ||
      previousTrack !== track ||
      !(dt >= 0 && dt < 0.17) ||
      Math.hypot(player.x * side - origin.x, player.z * side - origin.z) > 0.59
    origin.set(player.x * side, 0, player.z * side)
    velocity.set(player.vx * side, 0, player.vz * side)
    const speed = velocity.length()
    const quick = player.cross && Math.abs(velocity.x) > 1.45
    const active = speed > 0.14
    const duration = clamp((track > 0 ? 0.198 : 0.179) - speed * 0.034, 0.085, 0.175)
    const lead = Math.abs(velocity.x) > 0.3 ? Math.sign(velocity.x) : -Math.sign(velocity.z)
    if (!moving && active) next = lead
    moving = active
    previousTime = disabled ? undefined : time
    previousTrack = track
    let busy = false
    for (const f of feet) {
      f.desired.set(f.s * width, 0.108, f.s * depth).add(origin)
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
        const room = 0.601 - Math.abs(other.world.x - origin.x)
        // A step can end only on a rendered frame. Reserve the extra
        // fraction of a frame before the trailing foot needs to lift.
        const frame = clamp(dt || 1 / 60, 1 / 144, 1 / 30)
        const remaining = room / Math.max(0.01, Math.abs(velocity.x))
        foot.duration = Math.min(duration, Math.max(0.032, Math.floor(remaining / frame) * frame - 0.0001))
        foot.start.copy(foot.world)
        foot.goal.copy(foot.desired).addScaledVector(velocity, foot.duration + 0.36 * duration)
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
      // Shorten an unreachable stride at a reversal or network correction.
      f.local.x = f.s * clamp(f.s * f.local.x, quick ? 0.045 : 0.115, 0.602)
      f.local.z = clamp(f.local.z, -0.44, 0.45)
    }
    return feet
  }
}
