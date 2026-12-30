import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { updateClothNormals } from '../src/cloth-normals.js'

function match(geometry, label) {
  const previous = geometry.getAttribute('normal')
  const version = previous?.version ?? 0
  const reference = geometry.clone()
  reference.computeVertexNormals()
  updateClothNormals(geometry)
  const normals = geometry.getAttribute('normal')
  assert.deepEqual(normals.array, reference.getAttribute('normal').array, label)
  if (previous) assert.equal(previous, normals, 'reuse existing attributes')
  assert.equal(normals.version, version + 1, 'renderer must see each update')
}

test('indexed normals match Three float for float across 80 deformations, reversed faces and seams', () => {
  const g = new T.SphereGeometry(0.43, 48, 17)
  const points = g.attributes.position,
    original = points.array.slice()
  g.deleteAttribute('normal')
  for (let j = 0; j < 80; j++) {
    for (let i = 0; i < points.count; i++) {
      const u = original[i * 3],
        v = original[i * 3 + 1],
        w = original[i * 3 + 2]
      points.setXYZ(
        i,
        (j % 2 ? -1 : 1) * u * (1 + 0.2 * Math.sin(v * j)),
        v * (1 - 0.02 * Math.cos(w * 4 + j)),
        w + v * u * 0.4,
      )
    }
    match(g, 'step ' + j)
  }
})

test('adjacent faces, degenerate triangles, zero vectors, empty buffers and 32-bit indices match', () => {
  const g = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(65538 * 3), 3)
  position.setXYZ(65537, 1, 0, 0)
  position.setXYZ(1, 0, 1, 0)
  g.setAttribute('position', position)
  g.setIndex([0, 65537, 1, 0, 0, 1, 0, 1, 65537, 2, 1, 0])
  assert.equal(g.index.array.BYTES_PER_ELEMENT, 4)
  match(g)
  g.setIndex([])
  match(g)
})

test('unsupported non-indexed and interleaved layouts use the general geometry path', () => {
  match(new T.BoxGeometry().toNonIndexed())
  const g = new T.BufferGeometry()
  const data = new T.InterleavedBuffer(new Float32Array([0, 0, 0, 9, 1, 0, 0, 8, 0, 1, 0, 7]), 4)
  g.setAttribute('position', new T.InterleavedBufferAttribute(data, 3, 0))
  g.setIndex([0, 1, 2])
  match(g)
})
