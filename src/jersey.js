import * as T from 'three'
import { mesh } from './arena.js'

// Cross-sections from waistband to collar. The lower edge follows the
// pelvis, the yoke follows the two solved shoulders, even on wide reaches.
const sections = [
  [-0.055, 0.01, 0.01],
  [-0.05, 0.155, 0.109],
  [0, 0.17, 0.116],
  [0.045, 0.165, 0.115],
  [0.24, 0.151, 0.104],
  [0.58, 0.17, 0.112],
  [0.84, 0.196, 0.121],
  [0.98, 0.207, 0.103],
  [1.066, 0.181, 0.086],
  [1.125, 0.083, 0.067],
  [1.14, 0.055, 0.056],
  [1.15, 0.001, 0.001],
]
export function jersey(root, base, accent) {
  const sides = 32,
    geo = new T.BufferGeometry(),
    indices = []
  const positions = new T.BufferAttribute(new Float32Array(sections.length * sides * 3), 3)
  positions.setUsage(T.DynamicDrawUsage)
  const colors = []
  for (let j = 0; j < sections.length; j++)
    for (let i = 0; i < sides; i++) {
      const k = j * sides + i,
        next = j * sides + ((i + 1) % sides)
      if (j) indices.push(k - sides, next - sides, k, next - sides, next, k)
      const rib = Math.abs((i % 16) - 8)
      const color = base.color.clone()
      if (j >= 10 || j === 0) color.set(0x111929)
      else if (rib <= 1 && j >= 2 && j <= 7) color.multiplyScalar(0.42)
      else if (j === 8 || (rib === 2 && j < 7)) color.lerp(accent.color, 0.72)
      colors.push(...color.toArray())
    }
  geo.setIndex(indices)
  geo.setAttribute('position', positions)
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  const shirt = mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 }), root)
  shirt.name = 'Jersey'
  shirt.frustumCulled = false
  const hips = new T.Quaternion(),
    rotation = new T.Quaternion(),
    shoulders = new T.Quaternion()
  const leftToRight = new T.Vector3(),
    axis = new T.Vector3(),
    center = new T.Vector3(),
    point = new T.Vector3()
  const middle = new T.Vector3(),
    y = new T.Vector3(0, 1, 0)
  return (body, hipYaw, left, right, track) => {
    hips.setFromAxisAngle(y, hipYaw)
    middle.lerpVectors(left, right, 0.5)
    leftToRight.subVectors(right, left)
    const breadth = T.MathUtils.clamp(leftToRight.length() / 0.39, 0.9, 1.16)
    axis.set(1, 0, 0).applyQuaternion(body.quaternion)
    shoulders.setFromUnitVectors(axis, leftToRight.normalize()).multiply(body.quaternion)
    for (let j = 0; j < sections.length; j++) {
      const [h, w, d] = sections[j]
      const blend = T.MathUtils.smoothstep(h, 0, 0.96)
      rotation.slerpQuaternions(hips, shoulders, blend)
      center.lerpVectors(body.position, middle, h)
      const width = w * (track > 0 ? 0.96 : 1.055) * T.MathUtils.lerp(1, breadth, blend)
      for (let i = 0; i < sides; i++) {
        const angle = (2 * Math.PI * i) / sides
        point
          .set(Math.sin(angle) * width, 0, Math.cos(angle) * d)
          .applyQuaternion(rotation)
          .add(center)
        positions.setXYZ(j * sides + i, point.x, point.y, point.z)
      }
    }
    positions.needsUpdate = true
    geo.computeVertexNormals()
  }
}
