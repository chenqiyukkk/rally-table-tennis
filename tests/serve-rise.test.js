import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Game } from '../src/game.js'
import { dt } from '../src/physics.js'
import { tossHeight, zone } from '../src/motion.js'
import { replayTiming } from '../src/review.js'
import { drawReview } from '../src/review-view.js'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'

function tick(g, frames) {
  for (let i = 0; i < frames; i++) g.tick(dt)
}

// Keep the Space charge identical while varying the lead of Shift release.
function risingToss(lead) {
  const g = new Game()
  g.keyDown('ShiftLeft', 0)
  g.beginToss()
  tick(g, 96 - lead)
  g.keyUp('ShiftLeft')
  tick(g, lead)
  const { x, y, z } = g.ball
  const preview = g.plannedTossHeight()
  g.releaseToss()
  assert.deepEqual([g.ball.x, g.ball.y, g.ball.z], [x, y, z])
  assert.equal(g.launch.originY, y)
  assert.equal(g.launch.height, preview)
  return g
}

test('the fastest part of standing up gives the highest toss at equal charge', () => {
  const [start, early, mid, late, stood] = [0, 7, 26, 45, 60].map(lead => risingToss(lead).launch)
  const baseline = tossHeight(stood.charge)
  assert.equal(stood.originY, 1.13)
  assert.equal(stood.height, baseline)
  assert.equal(start.height, baseline)
  assert.ok(start.originY < early.originY && early.originY < mid.originY && mid.originY < late.originY)
  for (const other of [early, late]) {
    assert.equal(other.charge, mid.charge)
    assert.ok(other.height > baseline && other.height < mid.height)
  }
  assert.ok(mid.originY + mid.height > stood.originY + stood.height)
})

test('a minimum crouched toss can rise through the strike zone and be hit on descent', () => {
  const g = new Game()
  g.easyServe = false
  g.keyDown('ShiftRight', 0)
  tick(g, 9)
  const half = g.ball.y
  tick(g, 12)
  assert.ok(1.13 > half && half > g.ball.y && g.ball.y < zone.min)
  g.beginToss()
  g.releaseToss()
  assert.equal(g.launch.height, 0.22)
  g.tick(dt)
  assert.ok(g.ball.y < zone.min && g.ball.vy > 0 && g.phase === 'toss')
  for (let i = 0; i < 160 && !g.canServe; i++) g.tick(dt)
  assert.ok(g.canServe && g.ball.vy < 0)
  g.press(1)
  g.release(1)
  assert.equal(g.phase, 'play')
  assert.equal(g.rally, 1)
})

test('lowering gives no boost and changing stance after release cannot alter flight', () => {
  const g = new Game()
  g.keyDown('ShiftLeft', 0)
  tick(g, 9)
  g.beginToss()
  g.releaseToss()
  assert.equal(g.launch.height, 0.22)
  const { y, vy } = g.ball
  g.keyUp('ShiftLeft')
  tick(g, 14)
  g.keyDown('ShiftLeft', 60)
  tick(g, 12)
  g.keyUp('ShiftLeft')
  tick(g, 30)
  const t = 56 * dt
  assert.ok(Math.abs(g.ball.y - (y + vy * t - 4.905 * t * t)) < 1e-9)
  assert.ok(Math.abs(g.ball.vy - (vy - 9.81 * t)) < 1e-9)
})

test('both PvP seats see the same rising release and vertical flight', () => {
  const m = new Match(['ma', 'dazuo'], 1)
  const snapshot = seat => JSON.parse(encodeSnapshot({}, m, seat)).state
  m.input(1, { op: 'down', v: 'ShiftLeft' })
  m.input(1, { op: 'charge' })
  m.update(0.1)
  m.update(0.1)
  m.input(1, { op: 'up', v: 'ShiftLeft' })
  m.update(0.1)
  m.update(0.1)
  const heldY = snapshot(0).ball.y
  m.input(1, { op: 'toss' })
  for (const elapsed of [0, 0.08]) {
    m.update(elapsed)
    const a = snapshot(1), b = snapshot(0)
    assert.deepEqual(a.launch, b.launch)
    assert.equal(a.launch.originY, heldY)
    assert.ok(a.launch.height > tossHeight(a.launch.charge))
    assert.equal(a.human.crouch, b.ai.crouch)
    assert.deepEqual([a.ball.x, a.ball.z, a.ball.y, a.ball.vy], [-b.ball.x, -b.ball.z, b.ball.y, b.ball.vy])
  }
})

test('serve review reconstructs ball and stance from the actual release', t => {
  const g = risingToss(26)
  const frames = []
  g.challenge(-1)
  g.press(1)
  g.release(1)
  while (g.phase === 'toss' && g.clock < 2) {
    frames.push({ time: g.clock, y: g.ball.y, crouch: g.human.crouch })
    g.tick(dt)
  }
  assert.equal(g.review?.stage, 'replay')
  // Only the tracking ring needs DOM access. Render the real replay trajectory.
  globalThis.document = { getElementById: () => ({ style: {} }) }
  globalThis.innerHeight = 800
  t.after(() => {
    delete globalThis.document
    delete globalThis.innerHeight
  })
  const ball = { position: new Vector3() }
  const camera = new PerspectiveCamera()
  for (const frame of [frames[0], frames[10], frames[Math.floor(frames.length / 2)], frames.at(-1)]) {
    g.review.age = replayTiming.contact * frame.time / g.launch.contactTime
    drawReview(g, camera, ball, p => assert.ok(Math.abs(p.crouch - frame.crouch) < 1e-9), { id: 'ma' }, false)
    assert.ok(Math.abs(ball.position.y - frame.y) < 1e-9)
  }
})
