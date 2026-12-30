import { test } from 'node:test'
import assert from 'node:assert/strict'
import { previewTarget } from '../src/shot-target.js'
import { blank } from '../src/physics.js'
import { Game } from '../src/game.js'
import { prepareStroke } from '../src/capture.js'
import { neutral } from '../src/motion.js'

test('the return sight follows the chosen stroke before actual dispersion or incoming spin', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const [hand, x, y, z, charge, up, label, depth, width] of [
    [1, 0.39, 1.04, 1.18, 0.05, 0, '摆短', 0.405, 0.659],
    [1, 0.39, 1.04, 1.18, 0.42, 0, '正手挑打', 1, 0.659],
    [-1, -0.16, 1.04, 1.3, 0.2, 0.72, '拧拉冒高', 0.88, 0.23],
    [1, 0.41, 0.47, 1.76, 0.2, 0.82, '放高球', 0.91, 0.44],
    [1, 0.41, 1.15, 2.5, 0.06, 0, '放高球', 1.14, 0.659],
  ]) {
    const g = new Game()
    const ball = { ...blank(x, y, z), vz: 4, vy: 0.1 }
    const pitch = 0.14
    Object.assign(g, {
      phase: 'play',
      receiver: 1,
      remaining: 0,
      rally: 1,
      elapsed: 0.3,
      time: 1,
      ball,
      landing: { x, z: 1.23 },
      launch: { stroke: {} },
      samples: [{ ...ball, t: 0.3 }],
      motion: { ...neutral, aim: 0.68, pitch, up },
      held: { hand, start: 1 - charge },
    })
    Object.assign(g.human, { x: 0, z: z + 0.32, crouch: y < 0.5 ? 1 : 0 })
    const stroke = prepareStroke(g)
    const aim = previewTarget(g, stroke)
    assert.equal(stroke.label, label)
    assert.equal(aim.depth, depth + (width === 0.659 ? 0.13 * pitch : 0))
    assert.equal(aim.aim, 0.68 * width)
    g.tryReturn()
    assert.equal(g.human.swing?.label, label)
  }
})

test('no hidden or idle receive plan is shown, a charged critical uses the deep capped aim', () => {
  const g = { motion: { aim: 1, pitch: 0 } }
  assert.deepEqual(previewTarget(g, { tracking: true, label: '摆短' }), { aim: 0.659, depth: 1 })
  g.hideServeSpin = true
  assert.deepEqual(previewTarget(g, { label: '摆短' }), { aim: 0.659, depth: 1 })
  g.striker = { curse: true, armed: 'fire' }
  assert.deepEqual(previewTarget(g, { label: '摆短' }), { aim: 0.57, depth: 1.18 })
  g.training = true
  assert.equal(previewTarget(g, null).depth, 1)
})
