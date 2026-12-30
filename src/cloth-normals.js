import { BufferAttribute } from 'three'

// Garment panels share indexed, tightly packed XYZ buffers. Accumulate each
// face in index order, rounding on every write like BufferGeometry. General
// or compressed layouts still go through the renderer's implementation.
const packed = (attr) =>
  attr.itemSize === 3 &&
  !attr.isInterleavedBufferAttribute &&
  !attr.normalized &&
  attr.array instanceof Float32Array

export function updateClothNormals(geometry) {
  const { index, attributes } = geometry
  const position = attributes.position
  let normal = attributes.normal
  if (
    !index ||
    !position ||
    !packed(position) ||
    index.itemSize !== 1 ||
    index.normalized ||
    index.isInterleavedBufferAttribute ||
    (normal && (!packed(normal) || normal.count !== position.count))
  ) {
    geometry.computeVertexNormals()
    return
  }
  const vertices = position.array,
    order = index.array
  if (!normal) {
    normal = new BufferAttribute(new Float32Array(vertices.length), 3)
    geometry.setAttribute('normal', normal)
  } else normal.array.fill(0)
  const out = normal.array
  for (let i = 0; i < order.length; i += 3) {
    const a = 3 * order[i],
      b = 3 * order[i + 1],
      c = 3 * order[i + 2]
    const ux = vertices[c] - vertices[b],
      uy = vertices[c + 1] - vertices[b + 1],
      uz = vertices[c + 2] - vertices[b + 2]
    const vx = vertices[a] - vertices[b],
      vy = vertices[a + 1] - vertices[b + 1],
      vz = vertices[a + 2] - vertices[b + 2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    out[a] += x
    out[a + 1] += y
    out[a + 2] += z
    out[b] += x
    out[b + 1] += y
    out[b + 2] += z
    out[c] += x
    out[c + 1] += y
    out[c + 2] += z
  }
  for (let i = 0; i < out.length; i += 3) {
    const x = out[i],
      y = out[i + 1],
      z = out[i + 2]
    const k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1)
    out[i] = x * k
    out[i + 1] = y * k
    out[i + 2] = z * k
  }
  normal.needsUpdate = true
}
