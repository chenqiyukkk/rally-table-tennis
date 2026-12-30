import * as T from 'three'
import { clamp } from './physics.js'
import { actorKey } from './doubles.js'

const duration = 1.1
const hot = new T.Color(0xfff5d9)

// Across the blade: soft wake, coloured body, hot cutting edge and a fine
// detached filament. The same tapered helix is reused for both sweeps.
const bands = [
  // offset, white mix, alpha
  [-1.7, 0, 0], [-0.58, 0, 0.23], [-0.18, 0, 0.72],
  [0, 0.06, 0.96], [0.04, 1, 1], [0.15, 1, 0.93],
  [0.19, 0, 0.45], [0.38, 0, 0], [0.59, 0, 0],
  [0.61, 0.4, 0.7], [0.65, 0.22, 0.58], [0.67, 0, 0],
]

function bladeGeometry() {
  const geometry = new T.BufferGeometry()
  const pos = [], index = [], count = bands.length
  for (let i = 0; i <= 64; i++) {
    const t = i / 64
    const angle = 4.85 * (t - 0.5)
    const width = 0.16 * Math.sin(Math.PI * t) ** 0.75
    for (let j = 0; j < count; j++) {
      const d = width * bands[j][0]
      const radius = 0.64 + t * 0.21 + 0.8 * d
      pos.push(radius * Math.sin(angle), 0.41 * (t - 0.5) + d, radius * Math.cos(angle))
      if (i && j) {
        const k = i * count + j
        index.push(k - count - 1, k - 1, k, k, k - count, k - count - 1)
      }
    }
  }
  geometry.setIndex(index)
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('color', new T.BufferAttribute(new Float32Array(pos.length / 3 * 4), 4))
  return geometry
}

function caster(scene, mine) {
  const group = new T.Group()
  group.visible = false
  scene.add(group)
  const blade = bladeGeometry()
  const surface = new T.MeshBasicMaterial({
    transparent: true, vertexColors: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
  })
  const slash = new T.Mesh(blade, surface)
  const echo = new T.Mesh(blade, surface.clone())
  const sparks = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  }), 24)
  sparks.instanceMatrix.setUsage(T.DynamicDrawUsage)
  sparks.frustumCulled = false
  group.add(slash, echo, sparks)
  group.rotation.y = mine ? 0 : Math.PI
  const spark = new T.Object3D()
  const tint = new T.Color(), paint = new T.Color()
  let age = duration

  function sweep(mesh, t, offset, tilt, size) {
    mesh.visible = t > 0 && t < 1
    if (!mesh.visible) return
    const progress = 1 - (1 - t) ** 2
    mesh.rotation.set(tilt, offset + progress * 7.9, 0, 'XYZ')
    mesh.position.y = 0.44 + 0.7 * t
    mesh.scale.setScalar(size * (0.57 + 0.58 * progress))
    mesh.material.opacity = Math.min(1, t * 7, (1 - t) * 2.3)
  }

  return {
    start(color) {
      age = 0
      tint.set(color)
      const attr = blade.attributes.color
      for (let i = 0; i < attr.count; i++) {
        const [, heat, alpha] = bands[i % bands.length]
        paint.copy(tint).lerp(hot, heat)
        attr.setXYZW(i, paint.r, paint.g, paint.b, alpha)
      }
      attr.needsUpdate = true
      for (let i = 0; i < sparks.count; i++) sparks.setColorAt(i, i % 3 ? tint : hot)
      sparks.instanceColor.needsUpdate = true
    },
    clear() {
      age = duration
      group.visible = false
    },
    draw(player, seconds, hidden) {
      if (age >= duration) return
      age += seconds
      group.visible = !hidden && age < duration
      if (!group.visible) return
      group.position.set(player.x, 0, player.z)
      sweep(slash, age / 0.81, -3.07, 0.36, 1)
      sweep(echo, (age - 0.15) / 0.78, -2.45, -0.38, 0.79)
      // Stagger the release so the last embers outlive the edge.
      for (let i = 0; i < sparks.count; i++) {
        const t = clamp((age - (i % 8) * 0.05) / 0.75, 0, 1)
        const angle = 2.4 * i + 2.6 * t
        const radius = 0.44 + t * (0.33 + 0.09 * (i % 5))
        const size = Math.sin(Math.PI * t)
        spark.position.set(Math.sin(angle) * radius, 0.24 + 0.18 * (i % 4) + 1.38 * t, Math.cos(angle) * radius)
        spark.rotation.set(0, angle, -0.88, 'YXZ')
        spark.scale.set(size * 0.011, size * (0.035 + 0.012 * (i % 4)), size * 0.011)
        spark.updateMatrix()
        sparks.setMatrixAt(i, spark.matrix)
      }
      sparks.instanceMatrix.needsUpdate = true
    },
  }
}

export function skillBurst(scene) {
  // Keep transient effects anchored to the physical seat. The two far
  // models can swap ai/rivalPartner during a single effect.
  const effects = [caster(scene, true), caster(scene, false)]
  return {
    start(mine, color, slot = mine ? 0 : 1) {
      const effect = effects[slot] ??= caster(scene, mine)
      effect.start(color)
    },
    draw(game, elapsed, first, suppress) {
      const d = game.doubles
      effects.forEach((effect, slot) => {
        const key = d ? actorKey(d, (d.seat + slot) % 4) : slot ? 'ai' : 'human'
        effect.draw(game[key], elapsed, suppress || (first && !slot))
      })
    },
    clear() {
      effects.forEach(effect => effect.clear())
    },
  }
}
