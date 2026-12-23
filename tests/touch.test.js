import test from 'node:test'
import assert from 'node:assert/strict'
import { stickKeys } from '../src/touch.js'
import { Game } from '../src/game.js'

test('the stick maps eight directions and stays neutral near the centre', () => {
  for (const [x, y, letters] of [
    [0, 0, ''], [-0.17, 0.01, ''], [0.1, -1, 'W'], [1, -1, 'DW'], [1, 0, 'D'],
    [1, 1, 'DS'], [0, 1, 'S'], [-1, 1, 'AS'], [-1, 0, 'A'], [-1, -1, 'AW'],
  ]) assert.deepEqual(stickKeys(x, y), [...letters].map(key => 'Key' + key))
  assert.deepEqual(stickKeys(0.4, -1, ['KeyW']), ['KeyW'])
  assert.deepEqual(stickKeys(0.4, -1, ['KeyD', 'KeyW']), ['KeyD', 'KeyW'])
  assert.deepEqual(stickKeys(0.16, 0, ['KeyD']), ['KeyD'])
  assert.deepEqual(stickKeys(0.12, 0, ['KeyD']), [])
})

test('brief pushes walk, repeating and holding the direction activates the normal dash', () => {
  const game = new Game()
  const [code] = stickKeys(-1, 0)
  game.keyDown(code, 0)
  game.move(.03)
  game.keyUp(code)
  assert.equal(game.dash, null)
  game.keyDown(code, 135)
  game.move(.03)
  assert.equal(game.dash, null)
  game.move(.12)
  assert.equal(game.dash.x, -1)
  game.keyUp(code)
  assert.equal(game.dash, null)
})
