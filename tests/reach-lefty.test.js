import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { blank, dt } from '../src/physics.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'
import { Tutorial } from '../src/tutorial.js'
import { prepareStroke } from '../src/capture.js'
import { smashCue } from '../src/tactics.js'

function receive(id, x, hand, depth = 0.34, g = new Game()) {
  g.athleteId = id
  g.phase = 'play'
  g.receiver = 1
  g.remaining = 0
  g.human.x = 0
  g.ball = { ...blank(x, 1.16, g.human.z - depth), vz: 5 }
  g.samples = [{ ...g.ball, z: depth > 0.65 ? 1.1 : 2 }]
  g.queue = { hand, power: 0.75 }
  g.tryReturn()
  return g
}

test('长臂猿 reaches both corners and short balls, still misses beyond full extension', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const [x, hand, depth] of [[0.92, 1], [-0.7, -1], [0.4, 1, 0.79]]) {
    assert.ok(receive('gibbon', x, hand, depth).human.swing)
    assert.equal(receive('ma', x, hand, depth).human.swing, null)
  }
  assert.equal(receive('gibbon', 1.08, 1).human.swing, null)
  const footSpeed = id => {
    const g = new Game()
    g.athleteId = id
    g.phase = 'play'
    g.keyDown('KeyD', 0)
    for (let i = 0; i < 50; i++) g.move(dt)
    return g.human.vx
  }
  assert.ok(footSpeed('gibbon') < 0.85 * footSpeed('ma'))
  const speeds = ['ma', 'gibbon'].map(id => {
    const g = receive(id, 0.71, 1)
    assert.ok(g.landing)
    return Math.hypot(g.ball.vx, g.ball.vz)
  })
  assert.ok(speeds[1] > speeds[0])
})

test('大左 mirrors contact, natural spin, preparation, dash and jump advice without swapping buttons', () => {
  for (const [x, hand] of [[-0.48, 1], [0.35, -1]]) {
    const g = receive('dazuo', x, hand)
    assert.equal(g.human.swing.hand, hand)
    assert.equal(Math.sign(g.ball.side), -hand)
    assert.equal(receive('dazuo', -x, hand).human.swing, null)
    const sample = { ...blank(x, 1.52, 1.65), t: 0.29 }
    Object.assign(g, { receiver: 1, samples: [sample], elapsed: 0, queue: null, held: null })
    g.human.swing = null
    assert.equal(prepareStroke(g).hand, hand)
    assert.equal(smashCue(g).backhand, hand < 0)
  }
  const g = new Game()
  g.chain = { x: -1, until: 1 }
  assert.equal(receive('dazuo', -0.9, 1, 0.34, g).last, '扑正手')
  const lesson = new Tutorial()
  lesson.athleteId = 'dazuo'
  assert.equal(lesson.useSkill(), false)
  for (const i of [1, 2]) {
    lesson.next(i)
    lesson.feed()
    assert.equal(Math.sign(lesson.ball.x), i === 1 ? -1 : 1)
  }
})

for (const id of ['dazuo', 'captain']) test(id + ' mirrors toss and serve in all four stances', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const a = new Game(), b = new Game()
  b.athleteId = id
  for (let kind = 0; kind < 4; kind++) {
    for (const g of [a, b]) {
      g.kind = kind
      g.ready()
      g.start(0.4)
      g.launchServe(0.55)
    }
    assert.equal(a.human.x, -b.human.x)
    assert.equal(a.ball.x, -b.ball.x)
    assert.equal(a.ball.side, -b.ball.side)
    assert.equal(a.ball.top, b.ball.top)
    assert.ok(Math.abs(a.ball.vx + b.ball.vx) < 1e-8)
  }
})

test('哟西！ adds 20% of the starting deficit, restores only missing stamina and records both changes once', () => {
  for (const [mine, rival, gain, stamina, recovery] of [
    [65, 50, 12, 83, 0],
    [50, 50, 12, 81.75, 1.25],
    [50, 60, 14, 70, 5],
    [40, 80, 20, 0, 5],
    [0, 100, 32, 82, 1],
    [97, 100, 3, 23, 5],
  ]) {
    const events = []
    const g = new Game((name, details) => { if (name === 'shout') events.push(details) })
    g.athleteId = 'dazuo'
    const [a, b] = g.conditions
    Object.assign(a, { morale: mine, stamina })
    b.morale = rival
    const otherEnergy = b.stamina
    assert.equal(g.useSkill(), true)
    assert.equal(g.useSkill(), false)
    assert.deepEqual(events, [{ mine: true, gain, loss: -8, stamina: recovery }])
    assert.deepEqual([a.morale, b.morale], [mine + gain, rival - 8])
    assert.deepEqual([a.stamina, b.stamina], [stamina + recovery, otherEnergy])
    g.point(1, '得分')
    assert.equal(a.lastPoint.recovered, recovery)
    assert.deepEqual([a.lastPoint.shoutMorale, b.lastPoint.shoutMorale], [gain, -8])
    assert.deepEqual([a.shoutMorale, b.shoutMorale], [0, 0])
  }
})

test('哟西！ respects morale limits and cooldowns, including replays, pause and restarts', () => {
  const g = new Game()
  g.athleteId = 'dazuo'
  g.conditions[0].morale = 97
  g.conditions[1].morale = 5
  g.timeout = { remaining: 1 }
  assert.equal(g.canUseSkill, true)
  g.timeout = null
  g.start()
  assert.equal(g.useSkill(), true)
  assert.deepEqual(g.conditions.map(c => c.morale), [100, 0])
  g.ready()
  assert.equal(g.useSkill(), false)
  for (let i = 0; i < 500 && g.shouting; i++) g.tick(dt)
  assert.equal(g.shouting, false)
  for (const left of [3, 2, 1, 0]) {
    g.point(-1, '出界')
    assert.equal(g.skillCooldown, left)
    assert.equal(g.canUseSkill, left === 0)
    g.ready()
    assert.equal(g.canUseSkill, left === 0)
  }
  g.phase = 'play'
  assert.equal(g.useSkill(), true)
  g.reset()
  assert.ok(g.canUseSkill)
  assert.equal(g.conditions[0].morale, 67)
  const ranked = new RankedGame(2, 'test', null, 'dazuo')
  ranked.input({ op: 'skill' })
  assert.equal(ranked.state().skillActive, true)
  assert.equal(ranked.state().conditions[1].morale, 70)
})

test('both seats share the shout once, even when the other side owns the rally', () => {
  for (const server of [0, 1]) {
    const m = new Match(['gibbon', 'dazuo'], server)
    m.games[1].conditions[0].stamina = 62
    m.input(1, { op: 'skill' })
    m.input(1, { op: 'skill' })
    m.input(0, { op: 'skill' })
    assert.deepEqual(m.state(1).conditions.map(c => c.morale), [81, 67])
    assert.deepEqual(m.state(0).conditions.map(c => c.morale), [67, 81])
    assert.equal(m.state(0).conditions[1].stamina, 67)
    assert.equal(m.state(1).conditions[0].stamina, 67)
    for (const i of [0, 1]) {
      const events = m.state(i).events.filter(([name]) => name === 'shout')
      assert.deepEqual(events, [['shout', { mine: i === 1, gain: 14, loss: -8, stamina: 5 }]])
    }
    m.current.point(1, '出界')
    m.settle()
    assert.equal(m.state(1).skillCooldown, 3)
    assert.equal(m.state(0).skillCooldown, 0)
  }
})
