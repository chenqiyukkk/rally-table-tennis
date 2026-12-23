import * as T from 'three'
import { heartSkill } from './characters.js'
import { conditionProfile } from './condition.js'
import { clamp } from './physics.js'

// A thin court-level pulse keeps the flight path unobstructed. All geometry
// is created once. Nothing in this module changes contact or ball physics.
export function playerEffects(scene) {
  const shape = new T.RingGeometry(0.955, 1, 56)
  const shard = new T.OctahedronGeometry(1)
  const material = (color) =>
    new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false, side: T.DoubleSide })
  const build = () => {
    const group = new T.Group()
    scene.add(group)
    const ring = new T.Mesh(shape, material(0xffffff))
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.011
    group.add(ring)
    // Two expanding bands follow the two beats of the fist pump. The
    // narrow arcs stay below the racket, with sparks rising on the flanks.
    const bands = [0, 1].map(i => {
      const band = new T.Mesh(shape, material(i ? 0xffd85b : 0xfff2ad))
      band.rotation.x = -Math.PI / 2
      group.add(band)
      return band
    })
    const spark = material(0xffd959)
    const particles = Array.from({ length: 18 }, () => {
      const obj = new T.Mesh(shard, spark)
      group.add(obj)
      return obj
    })
    let lastHit,
      pulse = 0,
      time = 0
    return (g, side, reaction, elapsed, hide, shout) => {
      group.visible = !hide && !g.training
      if (!group.visible) return
      const p = side === 1 ? g.human : g.ai
      const c = g.conditions[side === 1 ? 0 : 1]
      const profile = conditionProfile(c)
      const tired = c.stamina <= 0.3 * profile.stamina
      const inverse = profile.skill === heartSkill
      const high = inverse ? c.morale <= 35 : c.morale >= 80
      const low = inverse ? c.morale >= 80 : c.morale <= 35
      const win = reaction?.side === side && reaction.age < reaction.duration
      const t = win ? reaction.age / reaction.duration : 0
      const restoring =
        !!g.timeout || (g.phase === 'point' && !g.warning && g.clock < 0.8 && c.lastPoint?.rest > 0)
      time += elapsed
      if (p.swing && p.swing.time !== lastHit && g.phase === 'play' && p.swing.cost) {
        pulse = Math.min(1, 0.32 + p.swing.cost / 15)
      }
      lastHit = p.swing?.time
      pulse = Math.max(0, pulse - elapsed * 1.85)
      group.position.set(p.x, 0, p.z)
      for (let i = 0; i < bands.length; i++) {
        const band = bands[i]
        const u = shout == null ? 0 : clamp((shout - 0.16 - i * 0.26) / 0.66, 0, 1)
        band.visible = u > 0 && u < 1
        if (!band.visible) continue
        band.position.y = 0.035 + 0.70 * u
        band.scale.setScalar(0.22 + 0.58 * (1 - (1 - u) ** 2))
        band.material.opacity = Math.sin(Math.PI * u) * 0.83
        band.rotation.y = 0.12 * (i ? -1 : 1)
      }
      if (shout != null) {
        const wave = clamp((shout - 0.06) / 1.14, 0, 1)
        ring.visible = true
        ring.material.color.set(0xffc635)
        ring.material.opacity = Math.sin(Math.PI * wave)
        ring.scale.setScalar(0.25 + 0.78 * Math.sqrt(wave))
        spark.color.set(0xffd450)
        spark.opacity = 0.95
        for (let i = 0; i < particles.length; i++) {
          const obj = particles[i]
          const u = clamp((shout - (i % 6) * 0.075) / 0.85, 0, 1)
          obj.visible = u > 0 && u < 1
          const angle = i * 2.39996
          const radius = 0.23 + 0.45 * Math.sqrt(u)
          const size = Math.sin(Math.PI * u)
          const lift = 0.10 + 0.31 * (i % 3) + (1.28 + (i % 4) * 0.12) * u
          obj.position.set(Math.sin(angle) * radius, lift, Math.cos(angle) * radius)
          obj.scale.set(0.015 * size, (0.055 + 0.021 * (i % 3)) * size, 0.015 * size)
          obj.rotation.z = -0.3 * Math.sin(angle)
        }
        return
      }
      const rhythm = 0.5 + 0.5 * Math.sin(time * (tired ? 8.5 : 4.3))
      const hue = win
        ? 0xffde68
        : restoring
          ? 0x69ffcd
          : tired
            ? 0xff785d
            : high
              ? inverse ? 0xff5138 : 0xffce54
              : low
                ? 0x91afff
                : profile.color
      ring.material.color.set(hue)
      ring.visible = !!(win || restoring || tired || high || low || pulse > 0)
      ring.material.opacity = win
        ? 0.8 * Math.sin(Math.PI * t)
        : Math.min(0.85, 0.2 + rhythm * 0.34 + pulse * 0.44)
      const radius = win ? 0.34 + 0.42 * Math.sin(Math.PI * t) : 0.405 + 0.03 * rhythm + 0.12 * pulse
      ring.scale.setScalar(radius)
      spark.color.set(hue)
      const count = win ? (reaction.kind === 'point' ? 6 : 18) : restoring || high ? 6 : low || tired ? 4 : 0
      spark.opacity = win ? Math.sin(Math.PI * t) : 0.63
      for (let i = 0; i < particles.length; i++) {
        const obj = particles[i]
        obj.visible = i < count
        if (!obj.visible) continue
        const angle = i * 2.39996 + 0.3
        const u = win ? clamp((t - 0.13 - (i % 3) * 0.04) / 0.75, 0, 1) : (time * 0.81 + i * 0.38) % 1
        const r = win ? 0.2 + u * (0.55 + (i % 4) * 0.08) : 0.31 + 0.1 * u
        const y = win
          ? 1.22 + (3.55 + (i % 5) * 0.29) * u - 4.25 * u * u
          : (low || tired) && !restoring
            ? 1.62 - 0.6 * u
            : 0.035 + u * (restoring ? 1.42 : 0.86)
        obj.position.set(Math.sin(angle) * r, y, Math.cos(angle) * r)
        const size = (win ? 0.023 : 0.013) * Math.sin(Math.PI * u)
        obj.scale.set(size, size * 2.6, size)
        obj.rotation.z = win ? Math.cos(angle) * u * 4 : Math.sin(angle) * 0.22
      }
    }
  }
  const me = build(),
    them = build()
  return (g, reaction, elapsed, first, reduced, shoutAges) => {
    me(g, 1, reaction, elapsed, reduced || first, shoutAges[0])
    them(g, -1, reaction, elapsed, reduced, shoutAges[1])
  }
}
