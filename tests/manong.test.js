import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { opponentOf, manongSkills } from '../src/characters.js'
import { HELL_LEVEL } from '../src/difficulty.js'
import { settlePoint } from '../src/condition.js'
import { blank, dt, predict } from '../src/physics.js'
import { criticalSpeed, criticalSpin, criticalDrive } from '../src/manong.js'
import { criticalFlight, criticalTrail } from '../src/manong-view.js'
import { RankedGame } from '../server/ranked.js'
import { Scene } from 'three'

function hell() {
  const g = new Game()
  g.level = HELL_LEVEL
  g.reset(3)
  return g
}

function ballToCPU(g) {
  Object.assign(g, {
    phase: 'play', rally: 3, receiver: -1, remaining: 0, elapsed: 0.3,
    ball: blank(-0.39, 1.1, -1.5), plan: { hand: 1, delay: 0.1, charge: 0.9, aim: 0 }, samples: [],
  })
  g.tryReturn()
}

test('hell always seats 码农, even if the default player never changes or a network seat sends its ID', () => {
  const g = new Game()
  g.level = HELL_LEVEL
  assert.equal(opponentOf(g).id, 'manong')
  assert.equal(g.conditions[1].stamina, 100)
  assert.equal(g.conditions[1].morale, 100)
  g.athleteId = 'fan'
  assert.equal(g.conditions[1].id, 'manong')
  g.level = 2
  assert.equal(g.conditions[1].id, 'ma')
  assert.equal(g.manong, null)
  const network = new RankedGame(HELL_LEVEL, 'test', {}, 'manong')
  const state = network.state()
  assert.equal(state.athleteId, 'ma')
  assert.equal(state.rivalId, 'manong')
  assert.deepEqual(state.manong, hell().manong)
})

test('泣血 transfers only what is available every other scored point, regardless of who serves or wins', () => {
  const g = hell()
  g.point(1, 'out')
  assert.equal(g.manong.drain, null)
  g.ready()
  g.warning = true
  g.phase = 'point'
  g.ready()
  assert.equal(g.manong.drain, null)
  assert.deepEqual(g.score, [1, 0])
  const [me, cpu] = g.conditions
  me.morale = 1
  cpu.morale = 76
  cpu.stamina = 60
  const baseline = structuredClone(g.conditions)
  settlePoint(baseline, 1, 0, false, [1, 1])
  g.point(-1, 'out')
  assert.deepEqual(g.manong.drain, { stamina: 3, morale: 0 })
  assert.equal(me.morale, 0)
  assert.equal(cpu.morale, baseline[1].morale)
  assert.equal(me.stamina, baseline[0].stamina - 3)
  assert.equal(cpu.stamina, baseline[1].stamina + 3)
  assert.equal(me.lastPoint.spent, 3)
  assert.equal(cpu.lastPoint.recovered, 3)
  g.ready()
  g.point(-1, 'out')
  assert.equal(g.manong.drain, null)
  g.ready()
  me.morale = 55
  const before = Math.round(cpu.morale)
  g.point(1, 'out')
  assert.deepEqual(g.manong.drain, { stamina: 3, morale: 3 })
  assert.equal(cpu.moraleDelta, Math.round(cpu.morale) - before)
})

test('乾坤 swaps only a live deficit of 1–5, after drain, without changing service, the rally winner or sets', () => {
  for (const [mine, cpu, swap] of [
    [2, 0, false], [3, 0, true], [9, 4, true], [9, 3, false], [9, 8, true],
    [9, 9, false], [9, 10, false], [11, 10, true], [11, 9, false], [12, 10, false],
  ]) {
    const g = hell()
    g.score = [mine - 1, cpu]
    g.conditions[1].stamina = 78
    g.conditions[1].morale = 72
    const baseline = structuredClone(g.conditions)
    const over = mine >= 11 && mine - cpu >= 2
    settlePoint(baseline, 0, 0, over, [mine, cpu])
    g.point(1, 'test')
    assert.equal(g.manong.swapUsed, swap)
    assert.deepEqual(g.score, swap ? [cpu, mine] : [mine, cpu])
    assert.equal(g.winner, 1)
    assert.equal(g.phase, over ? 'over' : 'point')
    const total = mine + cpu
    const drain = total % 2 === 0 ? 3 : 0
    assert.equal(g.server, (total >= 20 ? total : Math.floor(total / 2)) % 2 ? -1 : 1)
    for (const key of ['stamina', 'morale']) {
      assert.equal(g.conditions[1][key], (baseline[1][key] + drain) / (swap ? 2 : 1))
    }
    if (over) assert.deepEqual(g.series.scores, [[mine, cpu]])
  }
})

test('乾坤 can fire once per game, including deuce, and resets on the next game', () => {
  const g = hell()
  g.score = [9, 9]
  g.point(1, 'test')
  assert.deepEqual(g.manong.swapFrom, [10, 9])
  assert.deepEqual(g.score, [9, 10])
  assert.equal(g.timeout, null)
  g.start()
  assert.equal(g.phase, 'point')
  g.tick(2.2)
  assert.equal(g.phase, 'ready')
  for (const a of [10, 11, 12]) {
    g.point(1, 'test')
    assert.deepEqual(g.score, [a, 10])
    if (a < 12) g.ready()
  }
  assert.deepEqual(g.series.scores, [[12, 10]])
  assert.ok(g.nextGame())
  assert.equal(g.manong.swapUsed, false)
  assert.equal(g.conditions[1].stamina, 100)
  assert.equal(g.server, -1)
})

test('会心 triggers only on a playable CPU return, with full force, a legal deep bounce and a distinct trail', t => {
  let roll = manongSkills.criticalChance - 0.001
  t.mock.method(Math, 'random', () => roll)
  const g = hell()
  ballToCPU(g)
  assert.equal(criticalFlight(g), true)
  assert.equal(g.ai.swing.power, 1)
  assert.equal(g.ball.top, criticalSpin)
  assert.ok(Math.hypot(g.ball.vx, g.ball.vz) >= criticalSpeed && g.landing.z > 1)
  const scene = new Scene()
  const trail = criticalTrail(scene)
  for (let i = 0; i < 12; i++) {
    g.tick(dt)
    trail.sample(g.ball, g.ai.swing)
  }
  const mesh = scene.children[0]
  assert.ok(mesh.visible && mesh.geometry.drawRange.count > 0)
  assert.ok(Math.abs(mesh.geometry.attributes.position.getZ(0) - g.ball.z) < 1e-6)
  trail.clear()
  assert.equal(mesh.visible, false)
  for (const z of [-0.8, -1.5, -2.9]) for (const y of [0.8, 1.1, 1.8]) {
    assert.ok(predict(criticalDrive(blank(-0.7, y, z), 0.7), 1, 1).landing)
  }
  g.ready()
  roll = manongSkills.criticalChance
  ballToCPU(g)
  assert.equal(criticalFlight(g), false)
  roll = 0.01
  const normal = new Game()
  normal.level = 2
  ballToCPU(normal)
  assert.equal(criticalFlight(normal), false)
  assert.equal(normal.ai.swing.critical, undefined)
})

test('震荡 requires a legal reply, applies to the following point only, and survives a replay', t => {
  let roll
  t.mock.method(Math, 'random', () => roll)
  for (const answer of ['miss', 'out', 'counter']) {
    const g = hell()
    roll = 0.08
    ballToCPU(g)
    roll = 0.5
    g.human.x = -0.3
    if (answer === 'counter') Object.assign(g.motion, { up: -1, speed: 1, pitch: -1 })
    if (answer !== 'miss') g.press(1)
    for (let i = 0; i < 650 && g.phase === 'play'; i++) {
      g.tick(dt)
      if (g.rally === 5) {
        g.plan = null
        if (g.remaining) assert.equal(g.manong.shockNext, false)
      }
      if (g.phase === 'play') assert.equal(g.manong.shock, false)
    }
    assert.equal(g.phase, 'point')
    assert.equal(g.rally, answer === 'miss' ? 4 : 5)
    assert.equal(g.manong.shock, answer === 'counter')
    g.ready()
    g.warning = true
    g.phase = 'point'
    g.ready()
    assert.equal(g.manong.shock, answer === 'counter')
    g.point(-1, 'out')
    assert.equal(g.manong.shock, false)
  }
})
