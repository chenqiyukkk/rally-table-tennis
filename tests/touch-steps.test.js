import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Camp } from '../src/camp.js'
import { exert, form } from '../src/condition.js'
import { Tutorial } from '../src/tutorial.js'
import { stickMotion } from '../src/touch.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'

const network = input => (v, down, _, walk) =>
  input({ op: down ? 'down' : 'up', v, m: down ? { walk, touch: true } : undefined })

function stick(game, send = (code, down, time, walk) =>
  down ? game.keyDown(code, time, { walk, touch: true }) : game.keyUp(code)) {
  const inputs = []
  const steer = stickMotion((...args) => { inputs.push(args); send(...args) })
  return {
    inputs,
    push: (x, y = 0, ms = 0, cancelled = false) => steer(x, y, ms, game.dash?.code, cancelled),
  }
}

test('a sustained parallel step can accelerate on either side, then slow without stopping', () => {
  for (const sign of [-1, 1]) {
    const g = new Game()
    const { push, inputs } = stick(g)
    push(sign * .5)
    g.move(g.rate * .5)
    assert.equal(g.step, '并步')
    assert.equal(g.lastTap, null)
    assert.ok(push(sign, 0, 500))
    g.move(g.rate * .1)
    assert.equal(g.step, '并步', 'the ordinary hold time still applies')
    const count = inputs.length
    for (const x of [.95, .83, .94, .7, .91]) assert.ok(push(x * sign, 0, 610))
    assert.equal(inputs.length, count, 'no repeated commands in the outer ring')
    g.move(g.rate * .04)
    assert.equal(g.step, '交叉步')
    assert.equal(g.dash.x, sign)
    assert.equal(push(sign * .58, 0, 640), false)
    g.move(g.rate * .17)
    assert.equal(g.step, '并步')
    assert.equal(g.dash, null)
    push(0)
    assert.equal(g.keys.size, 0)
  }
})

test('diagonal changes, vertical travel and an aborted push do not activate a dash', () => {
  const g = new Game()
  const { push } = stick(g)
  for (const [x, y] of [[1, 1], [1, .41], [.4, .4], [0, 0], [0, 1], [0, .35], [0, 0],
    [.2, -1], [.5, -.6], [.5, 0], [.5, -.6], [.5, 0]]) {
    assert.equal(push(x, y, 30), false)
    g.move(g.rate * .03)
    assert.equal(g.dash, null)
  }
  g.move(g.rate * .2)
  assert.equal(g.step, '并步')
  push(0)
  push(-.4, 0, 40)
  push(0, 0, 90, true)
  push(-.5, 0, 120)
  g.move(g.rate * .2)
  assert.equal(g.step, '并步')
})

test('a short neutral return still enables all four deliberate double pushes', () => {
  for (const [x, y, label] of [
    [-.5, 0, '交叉步'], [.5, 0, '交叉步'], [0, -.5, '上步抢攻'], [0, .5, '快速退台'],
  ]) {
    const g = new Game(), { push } = stick(g)
    push(x, y)
    g.move(g.rate * .05)
    push(0, 0, 50)
    push(x, y, 160)
    g.move(g.rate * .09)
    assert.equal(g.dash, null)
    g.move(g.rate * .05)
    assert.equal(g.step, label)
    push(0, 0, 320)
    assert.equal(g.dash, null)
  }
})

test('retreating to the inner ring during wind-up cancels the pending crossover in every mode', () => {
  const match = new Match(), ranked = new RankedGame(2, '球员')
  for (const [g, send] of [
    [new Game()], [new Tutorial()], [ranked.g, network(msg => ranked.input(msg))],
    ...match.games.map((seat, i) => [seat, network(msg => match.input(i, msg))]),
  ]) {
    const { push } = stick(g, send)
    push(-1)
    g.move(g.rate * .06)
    push(-.5, 0, 60)
    g.move(g.rate * .18)
    assert.equal(g.step, '并步')
    push(-1, 0, 245)
    g.move(g.rate * .14)
    assert.equal(g.step, '交叉步')
    assert.equal(g.human.cross, true)
    push(0)
    assert.equal(g.keys.size, 0)
  }
})

test('pushing outward cannot bypass crouch or the server’s tossed-ball restrictions', () => {
  for (const mode of ['crouch', 'toss']) {
    const g = new Game(), { push } = stick(g)
    if (mode === 'crouch') g.keyDown('ShiftLeft', 0)
    else g.start(.4)
    push(1)
    g.move(g.rate * .18)
    assert.equal(g.step, mode === 'crouch' ? '下蹲' : '并步')
    assert.equal(g.dash, null)
  }
})

// Compare against an ordinary run at the same measured velocity. This
// separates the surcharge from acceleration, fatigue and passive recovery.
function checkRun(g, seconds, step, factor = 1) {
  const actual = g.conditions[0], expected = { ...actual }
  const duration = g.rate * seconds
  g.move(duration)
  assert.equal(g.step, step)
  const speed = Math.hypot(g.human.vx, g.human.vz)
  assert.ok(speed > 0, 'the player must move to exercise the running cost')
  exert(expected, duration, speed, form(expected).cost * factor)
  assert.ok(Math.abs(actual.spent - expected.spent) < 1e-9, step + ' running cost ×' + factor)
  assert.ok(Math.abs(actual.stamina - expected.stamina) < 1e-9, step + ' stamina')
  assert.equal(actual.morale, expected.morale)
}

test('both touch crossover gestures cost 35% more in solo, ranked and either PvP seat', () => {
  for (const outer of [true, false]) {
    const match = new Match(), ranked = new RankedGame(2, '球员')
    for (const [g, send] of [
      [new Game()], [ranked.g, network(msg => ranked.input(msg))],
      ...match.games.map((seat, i) => [seat, network(msg => match.input(i, msg))]),
    ]) {
      g.phase = 'play'
      const { push } = stick(g, send)
      const rivalBefore = g.conditions[1].spent
      if (outer) push(-1)
      else {
        push(.5)
        checkRun(g, .04, '并步')
        push(0, 0, 45)
        push(.5, 0, 150)
      }
      checkRun(g, .09, '并步')
      checkRun(g, .06, '交叉步', 1.35)
      checkRun(g, .08, '交叉步', 1.35)
      assert.equal(g.conditions[1].spent, rivalBefore)
      push(0, 0, 400)
      checkRun(g, .04, '准备姿势') // residual braking after release
    }
    for (const i of [0, 1])
      assert.equal(match.state(i).conditions[0].spent, match.state(1 - i).conditions[1].spent)
  }
})

test('keyboard crossovers, light touches, cancelled wind-ups and fast vertical steps keep normal costs', () => {
  const g = new Game()
  g.phase = 'play'
  g.keyDown('KeyA', 0)
  g.keyUp('KeyA')
  g.keyDown('KeyA', 100)
  checkRun(g, .16, '交叉步')
  g.keyUp('KeyA')
  const { push } = stick(g)
  push(.5, 0, 320)
  checkRun(g, .17, '并步')
  push(1, 0, 500)
  checkRun(g, .06, '并步')
  push(.5, 0, 570)
  checkRun(g, .16, '并步')
  push(1, 0, 770)
  checkRun(g, .16, '交叉步', 1.35)
  push(.5, 0, 950)
  checkRun(g, .07, '并步')
  for (const y of [-.6, .6]) {
    push(0)
    push(0, y, 1100)
    push(0, 0, 1140)
    push(0, y, 1210)
    checkRun(g, .16, y > 0 ? '快速退台' : '上步抢攻')
  }
})

test('touch crossovers are free while preparing to serve and in both training modes', () => {
  const tutorial = new Tutorial()
  tutorial.next(1)
  tutorial.beginToss()
  const camp = new Camp({ mode: 'machine', kind: 0, count: 10, zone: 4, spin: 0, speed: 1 })
  camp.beginToss()
  for (const g of [new Game(), tutorial, camp]) {
    assert.equal(g.phase, g.training ? 'play' : 'ready')
    const before = { ...g.conditions[0] }
    stick(g).push(1)
    g.move(g.rate * .17)
    assert.equal(g.step, '交叉步')
    assert.ok(g.human.vx > 0)
    assert.deepEqual(g.conditions[0], before)
  }
})
