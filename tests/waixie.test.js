import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { Camp } from '../src/camp.js'
import { Match } from '../server/match.js'
import { blank, dt } from '../src/physics.js'
import { strokePose } from '../src/capture.js'
import { swingAge, diveTiming } from '../src/motion.js'

// Place a bounced ball outside the wrong hand's reach.
function incoming(g, hand, depth = 0.7) {
  g.phase = 'play'
  g.receiver = g.rally = 1
  g.remaining = g.elapsed = 0
  g.human.x = 0
  g.ball = { ...blank(g.direction * (hand === 1 ? 0.41 : -0.17), 1.08, g.human.z - depth), vz: 4 }
  g.samples = [{ ...g.ball, z: 2 }]
}

test('高额韧性 corrects either button during charge or after release, retaining only earned power', () => {
  for (const hand of [-1, 1])
    for (const released of [false, true]) {
      const g = new Game()
      g.athleteId = 'waixie'
      assert.equal(g.skill.passive, true)
      assert.equal(g.useSkill(), false)
      incoming(g, hand)
      g.press(-hand)
      g.time += 0.16
      const power = g.power
      if (released) {
        g.release(-hand)
        g.time += 0.1
        g.press(-hand)
        assert.equal(g.queue.hand, -hand)
      }
      g.press(hand)
      g.release(-hand)
      assert.equal(g.held.hand, hand)
      assert.equal(g.human.grip, hand)
      assert.equal(g.queue, null)
      assert.ok(Math.abs(g.power - power) < 1e-9)
      g.release(hand)
      for (let i = 0; i < 40 && g.receiver === 1; i++) g.tick(dt)
      assert.equal(g.human.swing.hand, hand)
      assert.ok(Math.abs(g.human.swing.power - power) < 1e-9)
      g.press(-hand)
      g.release(-hand)
      assert.equal(g.rally, 2)
      assert.equal(g.held, null)
      assert.equal(g.queue, null)
      assert.equal(g.human.swing.hand, hand)
    }
})

test('a last-moment correction uses the existing contact window, only for 外协', () => {
  for (const id of ['ma', 'fan', 'captain', 'waixie'])
    for (const released of [false, true]) {
      const g = new Game()
      g.athleteId = id
      incoming(g, 1, released ? 0.54 : 0.34)
      g.press(-1)
      if (released) g.release(-1)
      g.press(1)
      if (id === 'waixie') {
        assert.equal(g.receiver, -1)
        assert.equal(g.human.swing.hand, 1)
        assert.equal(g.note, '')
      } else {
        assert.equal(g.receiver, 1)
        assert.equal((g.held ?? g.queue).hand, -1)
      }
    }
})

test('faster recovery keeps the impact pose, serve and dive timing intact', () => {
  const g = new Game()
  g.athleteId = 'waixie'
  incoming(g, -1, 0.36)
  g.press(-1)
  g.release(-1)
  const p = g.human
  const normal = { ...p, swing: { ...p.swing, recoveryScale: undefined } }
  assert.deepEqual(strokePose(p, 1, 0), strokePose(normal, 1, 0))
  assert.equal(swingAge(p.swing, 0.04), 0.04)
  assert.ok(strokePose(normal, 1, 0.2))
  assert.equal(strokePose(p, 1, 0.2), null)
  g.ready()
  g.start()
  g.press(1)
  g.release(1)
  while (g.phase === 'toss') g.tick(dt)
  assert.equal(g.human.swing.recoveryScale, undefined)
  g.strike(g.human, 1, 1, '倒地爆冲')
  g.time += diveTiming.ready - dt
  g.receiver = 1
  g.press(-1)
  assert.equal(g.recovering, true)
  assert.equal(g.held, null)
  assert.equal(g.human.swing.recoveryScale, undefined)
})

test('machine training allows a fresh stroke after an early miss and still requires the right reach', () => {
  for (const correct of [false, true]) {
    const g = new Camp({ mode: 'machine', zone: 8, spin: 0, speed: 0, count: 1, kind: 0 })
    g.athleteId = 'waixie'
    g.beginToss()
    g.press(-1)
    g.release(-1)
    while (g.queue && g.phase === 'play') g.tick(dt)
    assert.ok(g.human.swing.miss && g.human.swing.recoveryScale < 0.5)
    g.press(correct ? 1 : -1)
    assert.equal(g.human.swing, null)
    for (let n = 0; n < 400 && g.phase === 'play' && g.receiver === 1; n++) g.tick(dt)
    assert.equal(g.rally, correct ? 2 : 1)
  }
})

test('PvP only grants the chosen player the correction, and sends recovery to the opponent', () => {
  for (const seat of [0, 1]) {
    const match = new Match(seat === 0 ? ['waixie', 'ma'] : ['ma', 'waixie'])
    match.first = seat
    match.ready()
    incoming(match.current, -1, 0.42)
    match.input(seat, { op: 'press', v: 1 })
    match.input(seat, { op: 'release', v: 1 })
    match.input(seat, { op: 'press', v: -1 })
    assert.equal(match.active, 1 - seat)
    const other = match.state(1 - seat)
    assert.equal(other.rivalId, 'waixie')
    assert.equal(other.ai.swing.hand, -1)
    assert.equal(other.ai.swing.recoveryScale, 0.35)
    match.input(1 - seat, { op: 'press', v: 1 })
    match.input(1 - seat, { op: 'press', v: -1 })
    assert.equal(match.current.held.hand, 1)
    assert.equal(match.current.skill, undefined)
  }
})
