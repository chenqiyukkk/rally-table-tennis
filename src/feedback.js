import * as T from 'three'
import { clamp, visualRadius } from './physics.js'

// A hard seam between two hemispheres. Both the ball and its occluded
// silhouette share the same mesh colours and rotation.
export function trainingBall(radius = visualRadius) {
  const geometry = new T.SphereGeometry(radius, 40, 24).toNonIndexed()
  const pos = geometry.getAttribute('position')
  const colors = new Float32Array(pos.count * 3)
  const white = new T.Color(0xffffff),
    yellow = new T.Color(0xffc000)
  for (let i = 0; i < pos.count; i += 3) {
    const c = pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2) > 0 ? yellow : white
    for (let k = i; k < i + 3; k++) c.toArray(colors, k * 3)
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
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
  const dots = new T.InstancedMesh(shape, new T.MeshBasicMaterial({
    color: 0xfff9d0, transparent: true, depthWrite: false, vertexColors: true,
  }), size)
  dots.frustumCulled = false
  dots.instanceMatrix.setUsage(T.DynamicDrawUsage)
  dots.count = 0
  dots.visible = false
  scene.add(dots)
  const transforms = dots.instanceMatrix.array
  for (let i = 0; i < size; i++) {
    tint.setXYZW(i, 1, 1, 1, (1 - i / size) * 0.33)
    transforms[16*i] = transforms[16*i + 5] = transforms[16*i + 10] = 1 - i / (size + 1)
  }
  return {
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
  if (
    Math.abs(normal.x - state.nx) + Math.abs(normal.y - state.ny) + Math.abs(normal.z - state.nz) < 0.004
  ) {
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
  burst.add(ring)
  burst.visible = false
  let strength = 0,
    elapsed = 1
  return {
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
      flecks.opacity = (1 - u) * 0.97
      rays.forEach((ray, i) => {
        const d = radius * (1.35 + 0.24 * Math.sin(i * 5))
        ray.position.set(Math.cos(ray.rotation.z) * d, Math.sin(ray.rotation.z) * d, 0)
        ray.scale.set((0.012 + 0.032 * strength) * (1 - u) * (i % 2 ? 0.62 : 1), 0.004, 1)
      })
    },
  }
}
