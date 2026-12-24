import { handedness } from './characters.js'
import { clamp, mix, visualRadius } from './physics.js'
import { zone } from './motion.js'
import { receiveEye } from './receive-view.js'

// Approximate silhouette at ball height, including the visor / glasses.
// Keep the server independent of Three.js and the availability of the model.
const radii = {
  ma: 0.094, fan: 0.101, captain: 0.098, gibbon: 0.095, liuge: 0.109, striker: 0.103, sukuna: 0.103,
  waixie: 0.099, manong: 0.113, dazuo: 0.098, xiaozhan: 0.106, heart: 0.097, gojo: 0.099,
}
const centreEye = receiveEye({ x: 0, z: 2.04 }, 0)

// Sample once at release, in the right-handed rig's local coordinates.
// Aim the lean at the centre receiving stance. The head does not chase a
// moving receiver, who can change the sightline before contact.
export function hookOffset(ball, side, id, conceal, random = Math.random, skills = true) {
  const radius = radii[id] ?? radii.ma
  const u = random()
  // Leave room above the temple for the high curls on the open stance.
  const openMargin = id === 'waixie' ? 0.061 : 0.036
  const deceptive = skills && id === 'captain'
  // Both captain serves approach the same tangent. Only the last 12 mm
  // to either side of that path depend on the concealment choice.
  const margin = deceptive ? mix(0.017, 0.033, u)
    : conceal ? mix(-0.077, 0.016, 1 - (1 - u) ** 1.55) : mix(openMargin, 0.152, u)
  const depth = 0.146 + 0.03 * random()
  const fraction = depth / (side * ball.z + centreEye.z)
  const x = -(radius + margin) - ball.x * side * handedness(id) * fraction
  return {
    x: deceptive ? x + (conceal ? 0.012 : -0.012) : x,
    ...(deceptive && { approachX: x }),
    y: (centreEye.y - zone.ideal) * fraction + mix(0.002, 0.025, random()),
    z: -depth,
  }
}

// Project the visible ball onto the plane through the head perpendicular
// to the eye-to-ball ray. A positive overlap of any part of its diameter
// counts, even when the centre of the ball is still visible.
export function recordServeView(g, id) {
  const { ball, launch, server } = g
  const eye = receiveEye(server === 1 ? g.ai : g.human, g.time, -server)
  // Store the eye in the server's court so either seat can replay the shot.
  launch.eye = { x: eye.x * server, y: eye.y, z: eye.z * server }
  // In PvP this runs on the receiving seat, with the actual server's ID.
  if (!g.career && id === 'captain' && launch.kind === 2) launch.captainHook = true
  if (!launch.hook) return
  const { x, y, z } = launch.hook
  const dx = (ball.x - eye.x) * server * handedness(id)
  const dy = ball.y - eye.y
  const dz = (ball.z - eye.z) * server
  const distance = Math.hypot(dx, dy, dz)
  const along = (x * dx + y * dy + z * dz) / distance
  const gap = Math.hypot(x - dx * along / distance, y - dy * along / distance, z - dz * along / distance)
  const ballRadius = visualRadius * (1 + along / distance)
  const radius = radii[id] ?? radii.ma
  launch.headGap = gap
  launch.coverage = along < 0 ? clamp((radius + ballRadius - gap) / (2 * ballRadius), 0, 1) : 0
  launch.hidden = launch.coverage > 0
}
