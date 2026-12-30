import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { courtOptions, ballFocus } from '../src/visibility.js'

test('only explicit boolean settings override the input-specific defaults', () => {
  for (const touch of [false, true]) {
    const defaults = { assist: true, easyServe: true, ballFocus: touch, calmCamera: false }
    for (const saved of [
      null,
      {},
      1,
      '',
      [],
      { assist: 0, easyServe: null, ballFocus: 'off', calmCamera: '0', extra: true },
    ])
      assert.deepEqual(courtOptions(saved, touch), defaults)
    assert.deepEqual(courtOptions({ easyServe: false, ballFocus: !touch }, touch), {
      ...defaults,
      easyServe: false,
      ballFocus: !touch,
    })
  }
})

test('focus follows the visible ball only during normal live play, never an occluded serve or review', () => {
  const group = new T.Group()
  const sync = ballFocus(group)
  const ring = group.children[0]
  const play = { phase: 'play' }
  const ball = { visible: true, position: new T.Vector3(1, 2, 3) }
  sync(play, ball, true, 400)
  assert.ok(ring.visible)
  assert.deepEqual(ring.position, ball.position)
  assert.equal(ring.material.uniforms.viewportHeight.value, 400)
  for (const change of [
    { phase: 'point' },
    { phase: 'ready' },
    { phase: 'toss' },
    { hideServeSpin: true },
    { review: {} },
    { diveCut: 0 },
    { spectating: true },
  ]) {
    sync({ ...play, ...change }, ball, true, 400)
    assert.equal(ring.visible, false)
  }
  sync(play, ball, false, 720)
  assert.equal(ring.visible, false)
  sync(play, { ...ball, visible: false }, true, 720)
  assert.equal(ring.visible, false)
})
