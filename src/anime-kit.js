import * as T from 'three'
import { mesh } from './arena.js'
import { animeJersey } from './anime-jersey.js'

// Match the tint of the existing hands. The cel pass shades these opaque
// surfaces together with the racket, including the rotating cuffs.
const skin = new T.Color(0xecf6ff).multiply(new T.Color(0xffb786))
const up = new T.Vector3(0, 1, 0)
const down = new T.Vector3(0, -1, 0)
const tau = 2 * Math.PI
const { sin, cos, abs, max } = Math
const { smoothstep, lerp } = T.MathUtils
const cloth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 })

// A stitched strip can share a seam with its mirror or close into a ring.
// Store dyes separately so selecting a new athlete does not rebuild the rig.
function panel(parent, name, boneCount = 0) {
  const xyz = [],
    dyes = [],
    shades = [],
    indices = [],
    bindings = [],
    weights = []
  const bones = Array.from({ length: boneCount }, () => new T.Bone())
  const vertex = (x, y, z, dye, shade = 1, a = 0, b = 0, w = 0) => {
    xyz.push(x * 0.001, y * 0.001, z * 0.001)
    if (boneCount) {
      bindings.push(a, b, 0, 0)
      weights.push(1 - w, w, 0, 0)
    }
    shades.push(shade)
    return dyes.push(dye) - 1
  }
  function stitch(prev, row, reverse = false, loop = true) {
    if (!prev) return
    const n = row.length
    for (let i = 0; i < n - (loop ? 0 : 1); i++) {
      const j = (i + 1) % n
      if (reverse) indices.push(prev[i], row[i], prev[j], prev[j], row[i], row[j])
      else indices.push(prev[i], prev[j], row[i], prev[j], row[j], row[i])
    }
  }
  function finish() {
    const geometry = new T.BufferGeometry()
    const colors = new T.BufferAttribute(new Float32Array(xyz.length), 3)
    geometry.setIndex(indices)
    geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    geometry.setAttribute('color', colors)
    geometry.computeVertexNormals()
    const item = boneCount ? new T.SkinnedMesh(geometry, cloth) : new T.Mesh(geometry, cloth)
    if (boneCount) {
      geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(bindings, 4))
      geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4))
      item.add(...bones)
      item.bind(new T.Skeleton(bones))
      item.frustumCulled = false
    }
    item.name = name
    parent.add(item)
    return {
      item,
      bones,
      select(palette) {
        for (let i = 0; i < dyes.length; i++) {
          const c = palette[dyes[i]],
            shade = shades[i]
          colors.setXYZ(i, c.r * shade, c.g * shade, c.b * shade)
        }
        colors.needsUpdate = true
      },
    }
  }
  return { vertex, stitch, finish }
}

// Fractions follow the solved shafts, 0 at the socket, 1 at the hinge,
// 2 at the wrist or ankle. Width and depth are radii in millimetres.
// The thigh tapers about a straight axis, the shin gains mass at the back.
const arms = [
  [-0.156, 4, 'team'],
  [-0.135, 35, 'team'],
  [-0.098, 56, 'team'],
  [-0.035, 68, 'team'],
  [0.056, 71, 'team'],
  [0.16, 72, 'team', 0.94],
  [0.265, 70, 'team'],
  [0.301, 69, 'team', 0.82],
  [0.34, 70, 'team'],
  [0.355, 70, 'team'],
  [0.357, 70, 'dark'],
  [0.398, 69, 'dark'],
  [0.401, 69, 'trim'],
  [0.425, 69, 'trim'],
  [0.428, 69, 'dark'],
  [0.449, 69, 'dark'],
  [0.449, 53, 'dark', 0.46],
  [0.45, 53, 'skin', 0.53],
  [0.52, 54, 'skin', 0.93, 56],
  [0.62, 52, 'skin', 1, 55],
  [0.75, 46, 'skin', 1, 49],
  [0.866, 41, 'skin', 1, 42],
  [0.94, 40, 'skin', 0.94],
  [1, 40, 'skin', 0.93],
  [1.066, 41, 'skin', 0.98],
  [1.155, 45, 'skin'],
  [1.233, 46, 'skin'],
  [1.36, 44, 'skin'],
  [1.51, 39, 'skin'],
  [1.63, 34, 'skin'],
  [1.713, 31, 'skin', 0.9],
  [1.716, 31, 'band', 0.53],
  [1.724, 36, 'band', 0.78],
  [1.74, 36, 'band'],
  [1.757, 36, 'band'],
  [1.76, 36, 'stripe'],
  [1.782, 36, 'stripe'],
  [1.785, 36, 'band'],
  [1.854, 34, 'band'],
  [1.869, 34, 'band', 0.8],
  [1.88, 28, 'band', 0.55],
  [1.885, 28, 'skin', 0.83],
  [1.93, 28, 'skin'],
  [2, 28, 'skin'],
  [2.057, 24, 'skin'],
  [2.105, 13, 'skin'],
  [2.113, 0, 'skin'],
]
const legs = [
  [0.46, 70, 'skin', 0.52, 74],
  [0.5, 74, 'skin', 0.62, 77],
  [0.56, 74, 'skin', 0.71, 77],
  [0.608, 73, 'skin', 0.98, 76],
  [0.677, 70, 'skin', 1, 73],
  [0.765, 63, 'skin', 1, 68],
  [0.82, 59, 'skin', 1, 64],
  [0.887, 56, 'skin', 1, 58],
  [0.94, 54, 'skin', 1, 56],
  [0.981, 54, 'skin', 0.98, 56],
  [1, 54, 'skin', 1, 56],
  [1.046, 53, 'skin', 0.97, 55],
  [1.1, 52, 'skin', 0.94, 53],
  [1.18, 52, 'skin', 1, 55, 3],
  [1.258, 56, 'skin', 1, 58, 6],
  [1.34, 57, 'skin', 1, 59, 7],
  [1.425, 55, 'skin', 1, 55, 6],
  [1.51, 49, 'skin', 1, 49, 4],
  [1.6, 42, 'skin', 0.94, 43, 2],
  [1.615, 42, 'skin', 0.84],
  [1.618, 45, 'sock', 0.85],
  [1.634, 45, 'sock'],
  [1.653, 44, 'sock'],
  [1.656, 44, 'team'],
  [1.69, 43, 'team'],
  [1.693, 43, 'trim'],
  [1.707, 42, 'trim'],
  [1.71, 42, 'sock'],
  [1.791, 38, 'sock'],
  [1.868, 36, 'sock'],
  [1.911, 37, 'sock', 0.91],
  [1.98, 38, 'sock', 0.86],
  [2.065, 37, 'sock', 0.54],
  [2.094, 0, 'sock', 0.54],
]
function limbSurface(parent, arm) {
  const data = panel(parent, arm ? 'MatchSleeve' : 'MatchLeg', 3)
  const profiles = arm ? arms : legs,
    n = 20,
    length = arm ? 0.29 : 0.43
  let prev
  for (const [t, r, dye, shade = 1, depth = r, z = 0] of profiles) {
    const row = []
    const influence = 1 - smoothstep(abs(1 - t), 0.016, arm ? 0.245 : 0.232)
    for (let j = 0; j < n; j++) {
      const a = (j * tau) / n,
        x = sin(a),
        back = cos(a)
      const fold = arm && t < 0.45 ? sin(5 * a + 4 * t) * 1.3 + cos(8 * a - 6 * t) * 0.8 : 0
      const knee = !arm ? max(0, 1 - abs(t - 1) * 11) * max(0, -back) ** 4 : 0
      row.push(
        data.vertex(
          x * (r + fold),
          -1000 * t * length,
          z + back * (depth + fold) - knee * 4,
          dye,
          shade,
          t < 1 ? 0 : 2,
          1,
          influence,
        ),
      )
    }
    data.stitch(prev, row, true)
    prev = row
  }
  const {
    bones: [upper, joint, lower],
    select,
  } = data.finish()
  const from = new T.Vector3(),
    to = new T.Vector3()
  return {
    select,
    fit(a, b, c, width, hips) {
      from.subVectors(b, a)
      to.subVectors(c, b)
      upper.position.copy(a)
      lower.position.copy(b).sub(to)
      upper.scale.set(width, from.length() / length, width)
      lower.scale.set(width, to.length() / length, width)
      // Transport the frame down the whole limb. Starting from -Y avoids
      // a 180-degree twist when a relaxed arm hangs vertically.
      upper.quaternion.setFromUnitVectors(down, from.normalize()).multiply(hips)
      lower.quaternion.setFromUnitVectors(from, to.normalize()).multiply(upper.quaternion)
      joint.quaternion.slerpQuaternions(upper.quaternion, lower.quaternion, 0.5)
      joint.scale.lerpVectors(upper.scale, lower.scale, 0.5)
      joint.position
        .set(0, joint.scale.y * length, 0)
        .applyQuaternion(joint.quaternion)
        .add(b)
    },
  }
}

// Cut both shorts legs from a common hip ring. The centre seams meet at
// shared vertices all the way through the gusset. The hem uses exactly
// the same shaft frame as the quadriceps underneath.
function shorts(parent) {
  const data = panel(parent, 'MatchShorts', 3)
  const seam = new Map()
  const outer = [
    0, 0.05, 0.1, 0.15, 0.2, 0.23, 0.25, 0.279, 0.3, 0.35, 0.366, 0.38, 0.386, 0.41, 0.416, 0.426, 0.46, 0.5,
    0.522, 0.53, 0.545, 0.56, 0.6, 0.67, 0.72, 0.75, 0.8, 0.85, 0.9, 0.95, 1,
  ]
  const inner = 6,
    halfAngle = 1.07
  const angle = (u, t) =>
    -halfAngle +
    (Math.PI + 2 * halfAngle) * (u - (0.018 + 0.025 * sin(Math.PI * t * 1.26)) * sin(u * Math.PI) ** 2)
  function pleat(a, t) {
    const folds = sin(7 * a - 4 * t) * 1.9 + cos(5 * a + 7 * t) * 2.1
    return folds * smoothstep(t, 0, 0.25) * (0.45 + 0.55 * sin(t * Math.PI))
  }
  function color(u, t) {
    if (t < 0.08 || t > 0.966) return 'dark'
    if (u >= 0.386 && u <= 0.41) return 'trim'
    if (u >= 0.426 && u <= 0.522) return 'team'
    if (t > 0.944 && u > 0.2 && u < 0.75) return 'seam'
    if ((u > 0.27 + 0.15 * t && u < 0.38) || (u < 0.73 - 0.15 * t && u > 0.545)) return 'pleat'
    if (u < 0.22 && t > 0.56) return 'fold'
    return 'dark'
  }
  for (const s of [-1, 1]) {
    const leg = s < 0 ? 1 : 2
    let prev
    function common(key, x, y, z, dye, shade, weight, shared) {
      if (shared && seam.has(key)) return seam.get(key)
      const idx = data.vertex(x * s, y, z, dye, shade, 0, leg, shared ? 0 : weight)
      if (shared) seam.set(key, idx)
      return idx
    }
    for (const t of [0, 0.11, 0.135, 0.205, 0.31, 0.43, 0.55, 0.67, 0.8, 0.91, 1]) {
      const row = []
      for (const u of outer) {
        const shared = u === 0 || u === 1
        const side = sin(u * Math.PI)
        const a = angle(u, 0.55 * t)
        const release = smoothstep(side, 0, 0.48)
        const wave = pleat(a, 0.55 * t)
        const x = (158 + 42 * Math.min(1, t * 2)) * side
        const y = 64 - 177 * t
        const z = -(108 + 10 * sin(t * Math.PI)) * cos(Math.PI * u) - 11 + 17 * t
        const legX = 90 + (95 + wave) * sin(a),
          legZ = (101 + wave) * -cos(a)
        const draw = smoothstep(t, 0.32, 1)
        const w = t ** 0.66 * (0.26 + 0.74 * release)
        const shade = t < 0.13 ? 0.77 : 0.91 + 0.043 * wave
        row.push(
          common(
            t + '/' + u,
            lerp(x, legX * release, draw),
            y + wave,
            lerp(z, legZ, draw),
            color(u, 0.55 * t),
            shade,
            w,
            shared,
          ),
        )
      }
      data.stitch(prev, row, s < 0, false)
      prev = row
    }
    // Close the shared inseam and spread the cloth out over each thigh.
    for (let i = 1; i < inner; i++) {
      const p = i / inner
      prev.push(
        common(
          'i' + i,
          0,
          -113 - 13 * sin(Math.PI * p),
          101 * cos(halfAngle) * cos(Math.PI * p),
          'dark',
          0.68,
          0,
          true,
        ),
      )
    }
    const columns = outer.concat(Array.from({ length: inner - 1 }, (_, i) => 1 + (i + 1) / inner))
    for (const [t, y, r, shade] of [
      [0.625, -138, 97, 0.85],
      [0.726, -164, 94, 0.96],
      [0.817, -188, 94, 1],
      [0.903, -213, 92, 0.94],
      [0.945, -224, 93, 1],
      [0.952, -226, 93, 1],
      [0.967, -229, 93, 0.8],
      [1, -236, 92, 1],
      [1.002, -237, 89, 0.69],
      [1.01, -230, 67, 0.31],
    ]) {
      const row = []
      for (const u of columns) {
        const a = u > 1 ? Math.PI + halfAngle + (u - 1) * (Math.PI - 2 * halfAngle) : angle(u, t)
        const wave = pleat(a, t)
        const reach = smoothstep(t, 0.55, 0.81)
        const w = lerp(0.26 + 0.74 * smoothstep(sin(u * Math.PI), 0, 0.48), 1, reach)
        row.push(
          data.vertex(
            s * (90 + (r + wave) * sin(a)),
            y + 6 * sin(a) + wave,
            -(r + 5 + wave) * cos(a),
            color(u, t),
            shade * (1 + wave * 0.035),
            0,
            leg,
            w,
          ),
        )
      }
      data.stitch(prev, row, s < 0)
      prev = row
    }
  }
  const { bones, select } = data.finish()
  const direction = new T.Vector3()
  return {
    select,
    fit(position, hips, limbs, build, width) {
      const belt = bones[0]
      belt.position.copy(position)
      belt.quaternion.copy(hips)
      belt.scale.set(build, 1, build)
      for (let i = 0; i < limbs.length; i++) {
        const {
          s,
          joints: { hip, knee },
        } = limbs[i]
        const thigh = bones[i + 1]
        direction.subVectors(knee, hip)
        thigh.scale.set(width, direction.length() / 0.43, width)
        thigh.quaternion.setFromUnitVectors(down, direction.normalize()).multiply(hips)
        thigh.position
          .set(-s * 0.09 * width, 0, 0)
          .applyQuaternion(thigh.quaternion)
          .add(hip)
      }
    },
  }
}

// A low-profile indoor shoe. A flared two-piece sole, lifted toe, dark
// heel counter and instep follow the same ankle as the solved footwork.
function trainer(parent, s) {
  const data = panel(parent, 'CourtShoe')
  const arc = [
    0, 0.068, 0.125, 0.181, 0.198, 0.21, 0.256, 0.29, 0.338, 0.39, 0.408, 0.433, 0.445, 0.485, 0.51, 0.521,
    0.583, 0.646, 0.705, 0.765, 0.809, 0.816, 0.854, 0.904, 0.958, 1,
  ]
  const outline = arc.concat(
    arc
      .slice(1, -1)
      .reverse()
      .map((u) => -u),
  )
  let prev
  for (const [height, r, front, heel, dye] of [
    [-107, 0, 55, -55, 'dark'],
    [-107, 56, 179, 76, 'dark'],
    [-104, 62, 192, 83, 'dark'],
    [-97, 66, 199, 87, 'dark'],
    [-96, 66, 199, 87, 'sock'],
    [-84, 67, 201, 88, 'sock'],
    [-78, 65, 199, 87, 'sock'],
    [-77, 65, 199, 87, 'base'],
    [-68, 64, 197, 86, 'base'],
    [-49, 62, 188, 85, 'base'],
    [-37, 59, 172, 81, 'base'],
    [-26, 57, 143, 78, 'base'],
    [-23, 57, 137, 78, 'base'],
    [-17, 56, 123, 76, 'base'],
    [-13, 55, 115, 75, 'base'],
    [-6, 54, 100, 73, 'base'],
    [-2, 53, 95, 72, 'base'],
    [6, 51, 78, 69, 'base'],
    [10, 50, 71, 67, 'base'],
    [13, 49, 63, 64, 'dark'],
    [14, 38, 43, 46, 'dark'],
    [10, 0, 0, 0, 'dark'],
  ]) {
    const row = []
    for (const a of outline) {
      const u = abs(a)
      const lift = smoothstep(height, -80, 2)
      const phi = Math.PI * (u - 0.116 * lift * sin(Math.PI * u) ** 2)
      const x = sin(phi) * Math.sign(a),
        z = cos(phi),
        toe = max(0, -z)
      const rise = r ? toe ** 3 * lerp(21, 2, smoothstep(height, -83, -35)) : 0
      let tone = dye
      if (dye === 'base') {
        const contrast = (u >= 0.408 && u <= 0.433) || (u >= 0.485 && u <= 0.51)
        tone = u <= 0.198 || contrast ? 'team' : u <= 0.256 ? 'dark' : 'sock'
        if (height >= -26 && u >= 0.816) tone = [-23, -13, -2, 10].includes(height) ? 'seam' : 'sock'
        if (height === -77 && u > 0.29 && u < 0.65) tone = 'dark'
      }
      const side = x * r * (1 - 0.16 * max(0, z) + 0.033 * toe) - (r ? s * toe ** 2 * 5 : 0)
      row.push(data.vertex(side, height + rise, (heel - front) * 0.5 + z * (heel + front) * 0.5, tone))
    }
    data.stitch(prev, row)
    prev = row
  }
  return data.finish()
}

// Torso, arm and leg fullness are independent of reach and swing timing.
const builds = {
  ma: [1, 1, 1],
  fan: [1.01, 1.05, 1.04],
  captain: [0.982, 1, 0.99],
  waixie: [0.976, 0.976, 0.98],
  heart: [1.014, 1.055, 1.036],
  xiaozhan: [0.96, 0.955, 0.97],
  gibbon: [0.943, 0.955, 0.966],
  dazuo: [1.035, 1.044, 1.045],
  liuge: [0.955, 0.97, 0.982],
  manong: [1.115, 1.165, 1.11],
}

export function animeKit(root, limbs) {
  const outfit = new T.Group(),
    suit = new T.Group()
  outfit.name = 'AnimeKit'
  outfit.add(suit)
  root.add(outfit)
  const shirt = animeJersey(suit)
  const pants = shorts(suit)
  // Flare into the trapezius below the collar and the jaw above it.
  // Local y stays in [-.5, .5] as the player looks up through a toss.
  const neckProfile = [
    [0, -0.55],
    [0.046, -0.535],
    [0.061, -0.5],
    [0.059, -0.36],
    [0.051, -0.21],
    [0.047, -0.105],
    [0.046, 0.01],
    [0.048, 0.12],
    [0.055, 0.255],
    [0.054, 0.405],
    [0.046, 0.5],
  ].map(([r, h]) => new T.Vector2(r, h))
  const neck = mesh(new T.LatheGeometry(neckProfile, 28), skin.clone().multiplyScalar(0.84), suit)
  neck.name = 'JerseyNeck'
  const pieces = limbs.map((limb) => {
    const arm = new T.Group()
    outfit.add(arm)
    return {
      limb,
      arm,
      armSkin: limbSurface(arm, true),
      legSkin: limbSurface(suit, false),
      boot: trainer(suit, limb.s),
      socket: new T.Vector3(),
    }
  })
  const headAt = new T.Vector3(),
    collar = new T.Vector3()
  const hips = new T.Quaternion()
  let build, armWidth, legWidth
  return {
    outfit,
    select(look, name, lefty, compact, strong, id) {
      const key = Object.hasOwn(builds, id) ? id : strong ? 'manong' : compact ? 'fan' : 'ma'
      ;[build, armWidth, legWidth] = builds[key]
      const palette = shirt.select(look, name, lefty, key)
      const { team, trim } = palette
      palette.pleat = new T.Color(0x2b4163)
      palette.fold = new T.Color(0x0d1834)
      palette.seam = new T.Color(0x384d72)
      palette.skin = skin
      pants.select(palette)
      for (const { limb, armSkin, legSkin, boot } of pieces) {
        const accent = limb.s > 0 ? look.rightBand : look.leftBand
        palette.band = accent ? trim : team
        palette.stripe = accent ? team : trim
        armSkin.select(palette)
        legSkin.select(palette)
        boot.select(palette)
      }
    },
    update(body, hipYaw, head, chest, first, cuff) {
      suit.visible = !first
      hips.setFromAxisAngle(up, hipYaw)
      collar.set(0, -0.023, 0).applyQuaternion(body.quaternion)
      for (const { limb, arm, armSkin, legSkin, boot, socket } of pieces) {
        const { shoulder, elbow, wrist, hip, knee, ankle } = limb.joints
        arm.visible = !first || limb.s > 0 || limb.hand.visible
        if (arm.visible) {
          // Only the jersey drapes below the shoulder. Keep the arm
          // anchored to the same joint as the motion rig.
          if (!first)
            socket
              .subVectors(shoulder, chest)
              .clampLength(0, 0.176 * build)
              .add(chest)
              .add(collar)
          armSkin.fit(shoulder, elbow, limb.s > 0 && cuff ? cuff : wrist, armWidth, hips)
        }
        if (!first) {
          legSkin.fit(hip, knee, ankle, legWidth, hips)
          // makeAthlete restores shared accessories at the start of every
          // frame, including when switching back to the original 3D rig.
          limb.shoe.visible = false
          boot.item.position.copy(ankle)
          boot.item.quaternion.copy(limb.shoe.quaternion)
        }
      }
      if (!first) {
        shirt.update(body, hipYaw, pieces[0].socket, pieces[1].socket, build)
        pants.fit(body.position, hips, limbs, build, legWidth)
        collar.add(chest)
        headAt.copy(head.position).applyQuaternion(body.quaternion).add(body.position).sub(collar)
        neck.position.copy(collar).addScaledVector(headAt, 0.5)
        neck.scale.set(build, headAt.length(), build)
        neck.quaternion.setFromUnitVectors(up, headAt.normalize())
      }
    },
  }
}
