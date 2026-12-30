import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createEyeLayer } from '../src/eye-layer.js'

function context() {
  return {
    canvas: { width: 1600, height: 900 },
    clears: [],
    setTransform(...matrix) { this.matrix = matrix },
    clearRect(...rect) {
      assert.deepEqual(this.matrix, [1, 0, 0, 1, 0, 0])
      this.clears.push(rect)
    },
  }
}

test('six eyes erases only the last projected glint, including fractional pixels', () => {
  const c = context(), layer = createEyeLayer()
  layer.begin(c, 1.5, true)
  layer.track(400.1, 300.2, 8)
  layer.begin(c, 1.25, true)
  assert.deepEqual(c.clears, [[514, 388, 173, 125]])
  assert.deepEqual(c.matrix, [1.25, 0, 0, 1.25, 0, 0])
  layer.track(1, 1, 4)
  layer.begin(c, 1.25, true)
  assert.deepEqual(c.clears.at(-1), [-36, -26, 75, 55])
  // The ball is now off screen. No old ring and no redundant erases.
  layer.begin(c, 1.25, true)
  assert.equal(c.clears.length, 2)
})

test('full-screen techniques and demos erase the whole surface, including on return to the ring', () => {
  const c = context(), layer = createEyeLayer()
  layer.begin(c, 1, true)
  layer.track(100, 90, 6)
  for (const passive of [false, false, true]) {
    layer.begin(c, 1, passive)
    layer.track(200, 190, 6)
    assert.deepEqual(c.matrix, [1, 0, 0, 1, 0, 0])
  }
  assert.deepEqual(c.clears, Array(3).fill([0, 0, 1600, 900]))
  layer.begin(c, 1, true)
  assert.deepEqual(c.clears.at(-1), [156, 158, 88, 64])
})

test('back-to-back ring draws discard pending paint but normal frames keep small erases', () => {
  const c = context(), layer = createEyeLayer()
  layer.begin(c, 1, true, 0)
  layer.track(200, 190, 6)
  layer.begin(c, 1, true, 0)
  assert.deepEqual(c.clears.at(-1), [0, 0, 1600, 900])
  for (let t = 1; t <= 65; t++) {
    layer.track(200, 190, 6)
    layer.begin(c, 1, true, t)
    assert.deepEqual(c.clears.at(-1), [156, 158, 88, 64])
  }
  Object.assign(c.canvas, { width: 568, height: 320 })
  layer.track(200, 190, 6)
  layer.begin(c, 1, true, 65)
  assert.deepEqual(c.clears.at(-1), [0, 0, 568, 320])
  layer.begin(c, 1, true, 65)
  assert.equal(c.clears.length, 67, 'no redraws while off screen')
})
