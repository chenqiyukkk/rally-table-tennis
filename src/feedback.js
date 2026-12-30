import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp, visualRadius } from './physics.js'

// A hard seam between two hemispheres. Both the ball and its occluded
// silhouette share the same mesh colours and rotation.
export function trainingBall(radius = visualRadius) {
  // Only duplicate the seam vertices. Each half keeps its own solid colour
  // and the same 20 x 24 surface as the original 40 x 24 sphere.
  const geometry = mergeGeometries([0xffc000,0xffffff].map((color, i) => {
    const half = new T.SphereGeometry(radius,20,24,i * Math.PI,Math.PI)
    const colors = new Float32Array(half.attributes.position.count * 3)
    const c = new T.Color(color)
    for (let j = 0; j < colors.length; j += 3) c.toArray(colors, j)
    return half.setAttribute('color', new T.BufferAttribute(colors,3))
  }))
  const ball = new T.Mesh(
    geometry,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.67, emissive: 0x252310 }),
  )
  resetBall(ball)
  return ball
}

export function resetBall(ball) {
  ball.rotation.set(-Math.PI / 2, 0.75, 0)
}

// The seam belongs to the live ball only. Draw all fading dots in one
// call, with a per-instance alpha and a shared small sphere.
export function ballTrail(scene, radius = visualRadius) {
  const size = 13
  const shape = new T.SphereGeometry(radius, 10, 6)
  const tint = new T.InstancedBufferAttribute(new Float32Array(size * 4), 4)
  shape.setAttribute('color', tint)
  const dots = new T.InstancedMesh(
    shape,
    new T.MeshBasicMaterial({
      color: 0xfff9d0,
      transparent: true,
      depthWrite: false,
      vertexColors: true,
    }),
    size,
  )
  dots.frustumCulled = false
  dots.instanceMatrix.setUsage(T.DynamicDrawUsage)
  dots.count = 0
  dots.visible = false
  scene.add(dots)
  const transforms = dots.instanceMatrix.array
  for (let i = 0; i < size; i++) {
    tint.setXYZW(i, 1, 1, 1, (1 - i / size) * 0.33)
    transforms[16 * i] = transforms[16 * i + 5] = transforms[16 * i + 10] = 1 - i / (size + 1)
  }
  return {
    setCel(enabled) {
      const anime = enabled === 'anime'
      dots.material.color.setHex(anime ? 0xffffff : enabled ? 0xffef86 : 0xfff9d0)
      for (let i = 0; i < size; i++) {
        const u = i / size
        if (anime) tint.setXYZW(i, 1, 0.96 - 0.54 * u, 0.62 - 0.55 * u, 0.72 * (1 - u) ** 1.5)
        else tint.setXYZW(i, 1, 1, 1, (1 - u) * (enabled ? 0.49 : 0.33))
      }
      tint.needsUpdate = true
    },
    clear() {
      dots.count = 0
      dots.visible = false
    },
    sample({ x, y, z }) {
      dots.count = Math.min(size, dots.count + 1)
      for (let i = (dots.count - 1) * 16 + 12; i > 12; i -= 16) {
        transforms[i] = transforms[i - 16]
        transforms[i + 1] = transforms[i - 15]
        transforms[i + 2] = transforms[i - 14]
      }
      transforms[12] = x
      transforms[13] = y
      transforms[14] = z
      dots.instanceMatrix.needsUpdate = true
      dots.visible = true
    },
  }
}

const omega = new T.Vector3(),
  step = new T.Quaternion()
export function spinBall(ball, b, seconds) {
  const speed = Math.hypot(b.vx, b.vz) || 1
  omega.set((b.top * b.vz) / speed, b.side, (-b.top * b.vx) / speed)
  const rate = omega.length()
  if (!rate) return
  // Keep the seam readable without changing the spin used by the physics.
  const angle = 26 * Math.tanh(rate / 95) * seconds
  ball.quaternion.premultiply(step.setFromAxisAngle(omega.normalize(), angle)).normalize()
}

// Project the same hemisphere normal onto a magnified disk. This follows
// changes of spin axis at bounce without a second scene render.
const lensNormal = new T.Vector3()
const lensInvCam = new T.Quaternion()
const lensCache = new WeakMap()
export function spinLens(canvas, ball, camera) {
  let state = lensCache.get(canvas)
  const r = canvas.width / 2
  if (!state || state.r !== r) {
    const ctx = canvas.getContext('2d')
    const light = ctx.createRadialGradient(-r * 0.31, -r * 0.42, 0, 0, 0, r)
    light.addColorStop(0, '#ffffff90')
    light.addColorStop(0.47, '#ffffff00')
    light.addColorStop(1, '#2922214d')
    state = { ctx, light, r, nx: NaN, ny: NaN, nz: NaN }
    lensCache.set(canvas, state)
  }
  const normal = lensNormal
    .set(0, 0, 1)
    .applyQuaternion(ball.quaternion)
    .applyQuaternion(lensInvCam.copy(camera.quaternion).invert())
  if (Math.abs(normal.x - state.nx) + Math.abs(normal.y - state.ny) + Math.abs(normal.z - state.nz) < 0.004) {
    return
  }
  state.nx = normal.x
  state.ny = normal.y
  state.nz = normal.z
  const { ctx, light } = state
  ctx.clearRect(0, 0, 2 * r, 2 * r)
  ctx.save()
  ctx.translate(r, r)
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(0, 0, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.save()
  ctx.rotate(Math.atan2(-normal.y, normal.x))
  ctx.fillStyle = '#ffc000'
  ctx.beginPath()
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2)
  ctx.ellipse(0, 0, r * Math.abs(normal.z), r, 0, Math.PI / 2, -Math.PI / 2, normal.z < 0)
  ctx.fill()
  ctx.restore()
  ctx.fillStyle = light
  ctx.fillRect(-r, -r, 2 * r, 2 * r)
  ctx.restore()
}

// Asymmetric, tapered strokes. The centre stays empty so the racket
// contact and the two colours on the ball can still be read at full speed.
function impactLines(anime = false) {
  const points = [],
    shades = []
  const add = (a, d, w, color) => {
    points.push(d * Math.cos(a) - w * Math.sin(a), d * Math.sin(a) + w * Math.cos(a), 0)
    shades.push(...color)
  }
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 + 0.14 * Math.cos(i * 3.7)
    const end = (i % 3 === 0 ? 2.1 : 1.52) + 0.18 * Math.sin(i * 4.2)
    const w = i % 3 === 0 ? 0.078 : 0.046
    const gold = [1, 0.83, 0.31],
      white = [1, 1, 1],
      blue = [0.14, 0.68, 1]
    const edge = i % 3 === 1 ? blue : gold
    if (anime) {
      // A dark offset stroke lies under the long rays. Break the others
      // into flying slivers. Keep the ball and rubber visible in the gap.
      const ink = [0.008, 0.014, 0.047]
      const tip = end * (i % 3 === 0 ? 1.34 : 1)
      const near = i % 3 === 0 ? 0.82 : 1.03
      add(a, near + 0.06, -w * 0.76, ink)
      add(a, 1.28, -2.05 * w, ink)
      add(a, tip + 0.12, 0.01, ink)
      add(a, near, 0, white)
      add(a, 1.24, -1.72 * w, white)
      add(a, tip, 0.055, edge)
      add(a, near, 0, white)
      add(a, tip, 0.055, edge)
      add(a, 1.31, w * 1.55, edge)
      continue
    }
    add(a, 0.89, 0, white)
    add(a, 1.14, -w, white)
    add(a, end, 0.032, edge)
    add(a, 0.89, 0, white)
    add(a, end, 0.032, edge)
    add(a, 1.22, w, edge)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(shades, 3))
  const material = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, vertexColors: true })
  return new T.Mesh(geometry, material)
}

export function contactEffect(scene) {
  const burst = new T.Group()
  scene.add(burst)
  const glow = new T.MeshBasicMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide })
  const ring = new T.Mesh(new T.RingGeometry(0.94, 1, 48), glow)
  const flecks = glow.clone()
  const rays = Array.from({ length: 10 }, (_, i) => {
    const spark = new T.Shape()
    spark.moveTo(-0.5, 0)
    spark.lineTo(-0.2, 0.8)
    spark.lineTo(0.5, 0)
    spark.lineTo(-0.2, -0.8)
    spark.closePath()
    const ray = new T.Mesh(new T.ShapeGeometry(spark), flecks)
    ray.rotation.z = (i * Math.PI) / 5 + 0.18 * Math.sin(i * 7)
    burst.add(ray)
    return ray
  })
  const lines = impactLines()
  const sparks = lines.geometry
  let strokes
  lines.visible = false
  burst.add(lines, ring)
  burst.visible = false
  let strength = 0,
    elapsed = 1
  return {
    setCel(enabled) {
      if (enabled === 'anime' && !strokes) {
        const illustration = impactLines(true)
        strokes = illustration.geometry
        illustration.material.dispose()
      }
      lines.geometry = enabled === 'anime' ? strokes : sparks
      lines.visible = !!enabled
      for (const ray of rays) ray.visible = !enabled
    },
    hit(b, power, speed) {
      strength = clamp(0.18 + 0.62 * power + (0.2 * speed) / 10, 0.18, 1)
      elapsed = 0
      burst.position.set(b.x, b.y, b.z)
      glow.color.set(strength > 0.72 ? 0xffdf64 : 0xe0fbff)
      flecks.color.copy(glow.color)
    },
    clear() {
      elapsed = 1
      burst.visible = false
    },
    draw(camera, seconds) {
      const u = elapsed / (0.1 + 0.085 * strength)
      burst.visible = u < 1
      if (!burst.visible) return
      elapsed += seconds
      burst.quaternion.copy(camera.quaternion)
      const radius = 0.032 + (0.047 + 0.075 * strength) * (1 - (1 - u) ** 3)
      ring.scale.setScalar(radius)
      glow.opacity = (1 - u) ** 2 * 0.86
      if (lines.visible) {
        lines.scale.setScalar(radius * (1.1 + 0.18 * strength))
        lines.rotation.z = -0.24 + 0.37 * strength
        lines.material.opacity = (1 - u) ** 1.42
        return
      }
      flecks.opacity = (1 - u) * 0.97
      rays.forEach((ray, i) => {
        const d = radius * (1.35 + 0.24 * Math.sin(i * 5))
        ray.position.set(Math.cos(ray.rotation.z) * d, Math.sin(ray.rotation.z) * d, 0)
        ray.scale.set((0.012 + 0.032 * strength) * (1 - u) * (i % 2 ? 0.62 : 1), 0.004, 1)
      })
    },
  }
}
