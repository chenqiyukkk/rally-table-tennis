import * as T from 'three'
import { mesh } from './arena.js'
import { jersey } from './jersey.js'

// The glove geometry already has a pale blue vertex tint. Multiplying the
// hands by the warm tint produces the same albedo as the exposed forearms.
export const handTint = 0xffb786
const skin = new T.Color(0xecf6ff).multiply(new T.Color(handTint))
const up = new T.Vector3(0, 1, 0)
const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.81 })

// Bake knuckle shadows in the hand's local frame, without moving the fingers
// or changing the pinch morph. Restore the original colours on costume swaps.
const grips = new WeakMap()
export function shadeGrip(bat, pen, ordinary) {
  const hand = bat.getObjectByName('Grip')
  if (!hand) return
  const g = hand.geometry
  if (ordinary && !grips.has(g)) {
    const { position, normal, color } = g.attributes
    const shaded = color.clone()
    for (let i = 0; i < position.count; i++) {
      if (color.getZ(i) < 0.6) {
        // The nail already has a skin tint in the original glove.
        shaded.setXYZ(i, 1.03, 1.09, 1.38)
        continue
      }
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      const contact = 1 - T.MathUtils.smoothstep(Math.abs(z), 0.009, 0.029)
      const crease = Math.abs(pen ? normal.getX(i) : normal.getY(i))
      const fingers = pen ? T.MathUtils.smoothstep(y, 0.05, 0.08)
        : T.MathUtils.smoothstep(x, -0.03, 0.006) * (1 - T.MathUtils.smoothstep(y, 0.024, 0.045))
      const shade = 1 - 0.18 * contact - 0.24 * crease ** 3 * fingers
      shaded.setXYZ(i, color.getX(i) * shade, color.getY(i) * shade ** 1.38, shade ** 1.52)
    }
    grips.set(g, { color, shaded })
  }
  const saved = grips.get(g)
  if (saved) g.setAttribute('color', ordinary ? saved.shaded : saved.color)
}

// Distance along the solved bone, radius in mm, dye and ambient occlusion.
// The second half of each profile starts at the elbow or knee.
const sleeve = [
  [-0.2, 0, 'team'], [-0.17, 38, 'team'], [-0.08, 59, 'team'], [0.025, 67, 'team'],
  [0.18, 68, 'team', 0.88], [0.27, 65, 'team'], [0.34, 65, 'team', 0.8],
  [0.35, 65, 'dark'], [0.39, 64, 'dark'], [0.395, 64, 'trim'], [0.417, 64, 'trim'],
  [0.42, 64, 'dark'], [0.44, 64, 'dark'], [0.44, 48, 'dark', 0.34],
  [0.443, 48, 'skin', 0.52], [0.51, 48, 'skin', 0.94], [0.61, 46, 'skin'],
  [0.79, 39, 'skin'], [0.86, 36, 'skin'], [0.93, 35, 'skin', 0.96], [1, 36, 'skin', 0.93],
]
const forearm = [
  [0.07, 37, 'skin', 0.96], [0.14, 40, 'skin'], [0.21, 41, 'skin'],
  [0.32, 40, 'skin'], [0.46, 37, 'skin'], [0.62, 32, 'skin'],
  [0.72, 29, 'skin', 0.77], [0.722, 29, 'band', 0.45], [0.726, 33, 'band', 0.68],
  [0.74, 34, 'band'], [0.762, 34, 'band'], [0.763, 34, 'stripe'],
  [0.78, 34, 'stripe'], [0.781, 34, 'band'], [0.865, 32, 'band'],
  [0.88, 31, 'band', 0.76], [0.885, 27, 'band', 0.56], [0.889, 27, 'skin', 0.81],
  [0.93, 27, 'skin'], [1, 28, 'skin'], [1.05, 25, 'skin'], [1.094, 16, 'skin'],
  [1.11, 0, 'skin'],
]
const shorts = [
  [-0.19, 0, 'dark'], [-0.14, 55, 'dark'], [-0.06, 80, 'dark'], [0.13, 86, 'dark'],
  [0.27, 83, 'dark', 0.77], [0.37, 83, 'dark'], [0.42, 82, 'dark', 0.83],
  [0.43, 82, 'team'], [0.459, 82, 'team'], [0.46, 82, 'trim'], [0.473, 82, 'trim'],
  [0.475, 82, 'dark'], [0.49, 82, 'dark'], [0.49, 62, 'dark', 0.45],
  [0.493, 62, 'skin', 0.56], [0.55, 61, 'skin', 0.93], [0.69, 57, 'skin'],
  [0.8, 51, 'skin'], [0.87, 46, 'skin'], [0.94, 45, 'skin', 0.97], [1, 45, 'skin', 0.95],
]
const calf = [
  [0.065, 43, 'skin', 0.97], [0.13, 44, 'skin'], [0.2, 47, 'skin'], [0.31, 48, 'skin'], [0.39, 46, 'skin'],
  [0.55, 37, 'skin'], [0.62, 33, 'skin', 0.8], [0.62, 36, 'sock', 0.78],
  [0.64, 36, 'sock'], [0.661, 36, 'team'], [0.696, 35, 'team'], [0.7, 35, 'sock'],
  [0.8, 32, 'sock'], [0.94, 34, 'sock', 0.84], [1.07, 34, 'sock', 0.49],
  [1.09, 0, 'sock'],
]

// One continuous surface per limb. The middle bone bisects the bend at the
// joint so the outline remains round even when returning a tight backhand.
function limbSurface(parent, upper, lower, length, count) {
  const rows = upper.concat(lower.map(([t, ...rest]) => [1 + t, ...rest]))
  const geometry = new T.BufferGeometry()
  const positions = [], indices = [], bones = [], weights = []
  const colors = new T.BufferAttribute(new Float32Array(rows.length * count * 3), 3)
  rows.forEach(([h, radius, dye], row) => {
    for (let i = 0; i < count; i++) {
      const a = 2 * Math.PI * i / count
      const ripple = dye === 'dark' || dye === 'team' ? 0.018 * Math.cos(6 * a + 5 * h) : 0
      const r = radius * 0.001 * (1 + ripple)
      positions.push(Math.sin(a) * r, h * length, Math.cos(a) * r)
      const influence = T.MathUtils.smoothstep(Math.abs(1 - h), 0, 0.19)
      bones.push(h < 1 ? 0 : 2, 1, 0, 0)
      weights.push(influence, 1 - influence, 0, 0)
      const k = row * count + i, next = row * count + (i + 1) % count
      if (row) indices.push(k - count, next - count, k, next - count, next, k)
    }
  })
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', colors)
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(bones, 4))
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
  geometry.computeVertexNormals()
  const item = new T.SkinnedMesh(geometry, cloth)
  const start = new T.Bone(), joint = new T.Bone(), end = new T.Bone()
  item.add(start, joint, end)
  item.bind(new T.Skeleton([start, joint, end]))
  item.frustumCulled = false
  parent.add(item)
  const from = new T.Vector3(), to = new T.Vector3()
  return {
    select(palette) {
      rows.forEach(([, , dye, ao = 1], row) => {
        const col = palette[dye]
        for (let i = 0; i < count; i++)
          colors.setXYZ(row * count + i, col.r * ao, col.g * ao, col.b * ao)
      })
      colors.needsUpdate = true
    },
    fit(a, b, c, width) {
      from.subVectors(b, a)
      to.subVectors(c, b)
      start.position.copy(a)
      end.position.copy(b).sub(to)
      start.scale.set(width, from.length() / length, width)
      end.scale.set(width, to.length() / length, width)
      start.quaternion.setFromUnitVectors(up, from.normalize())
      end.quaternion.setFromUnitVectors(from, to.normalize()).multiply(start.quaternion)
      joint.quaternion.slerpQuaternions(start.quaternion, end.quaternion, 0.5)
      joint.position.set(0, -length, 0).applyQuaternion(joint.quaternion).add(b)
      joint.scale.set(width, 1, width)
    },
  }
}

export function matchKit(root, limbs) {
  const outfit = new T.Group(), suit = new T.Group()
  outfit.name = 'MatchKit'
  outfit.add(suit)
  root.add(outfit)
  const shirt = jersey(suit)
  const seat = mesh(new T.SphereGeometry(1, 24, 12), 0x152135, suit)
  const neck = mesh(new T.CylinderGeometry(0.042, 0.05, 1, 18), skin.clone().multiplyScalar(0.77), suit)
  const pieces = limbs.map((limb) => {
    const arm = new T.Group()
    outfit.add(arm)
    return {
      limb, arm,
      armSkin: limbSurface(arm, sleeve, forearm, 0.29, 24),
      legSkin: limbSurface(suit, shorts, calf, 0.43, 18),
    }
  })
  const headAt = new T.Vector3()
  let build, width
  return {
    outfit,
    select(look, name, lefty, compact, strong) {
      build = strong ? 1.19 : compact ? 1.04 : 0.96
      width = strong ? 1.29 : compact ? 1.04 : 0.98
      seat.scale.set(0.162 * build, 0.096, 0.107 * build)
      shirt.select(look, name, lefty)
      const team = new T.Color(look.kit), trim = new T.Color(look.trim)
      const dark = new T.Color(0x19263e), sock = new T.Color(0xe3edf6)
      for (const { limb, armSkin, legSkin } of pieces) {
        const accent = limb.s > 0 ? look.rightBand : look.leftBand
        const palette = { team, trim, dark, sock, skin, band: accent ? trim : team, stripe: accent ? team : trim }
        armSkin.select(palette)
        legSkin.select(palette)
      }
    },
    update(body, hipYaw, head, chest, first) {
      suit.visible = !first
      if (!first) {
        seat.position.copy(body.position)
        seat.rotation.y = hipYaw
        shirt.update(body, hipYaw, limbs[0].joints.shoulder, limbs[1].joints.shoulder, build)
        headAt.copy(head.position).applyQuaternion(body.quaternion).add(body.position).sub(chest)
        neck.position.copy(chest).addScaledVector(headAt, 0.5)
        neck.scale.set(width, headAt.length(), width)
        neck.quaternion.setFromUnitVectors(up, headAt.normalize())
      }
      for (const { limb, arm, armSkin, legSkin } of pieces) {
        const { shoulder, elbow, wrist, hip, knee, ankle } = limb.joints
        arm.visible = !first || limb.s > 0 || limb.hand.visible
        if (arm.visible) armSkin.fit(shoulder, elbow, wrist, width)
        if (!first) legSkin.fit(hip, knee, ankle, width)
      }
    },
  }
}
