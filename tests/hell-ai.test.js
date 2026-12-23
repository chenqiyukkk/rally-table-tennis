import test from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { HELL_LEVEL } from '../src/difficulty.js'
import { blank, drive, dt, placeServe } from '../src/physics.js'
import { longDepth, shortDepth } from '../src/tactics.js'

function match() {
  const g = new Game()
  g.level = HELL_LEVEL
  g.reset()
  g.human.x = 0.52
  g.human.z = 1.73
  g.phase = 'play'
  return g
}

function returnBall(g, label, service = false) {
  if (!service) g.rally = 3
  g.strike(g.human, 1, 1, label, service, 0.8)
  const after = g.rally + 1
  assert.ok(g.plan && g.plan.delay > 0)
  for (let i = 0; i < 800 && g.phase === 'play' && g.receiver === -1; i++) g.tick(dt)
  assert.equal(g.rally, after)
  assert.ok(g.landing && g.landing.z > 0)
  assert.ok(!g.ai.swing.critical)
  return g.last
}

test('hell serves attack the uncovered corner and change length when the receiver retreats', t => {
  t.mock.method(Math, 'random', () => 0.35)
  for (const z of [1.62, 2.85]) {
    const g = match()
    g.server = -1
    g.ready()
    g.human.x = 0.56
    g.human.z = z
    g.start()
    for (let i = 0; i < 400 && g.phase === 'toss'; i++) g.tick(dt)
    assert.equal(g.phase, 'play')
    assert.ok(g.ball.top < -100 && g.landing.x < -0.4)
    assert.ok(z < 2 ? g.landing.z > longDepth : g.landing.z < shortDepth)
  }
})

test('hell steps in for a flick, backs up to loop deep serves, and must guess a hidden serve', t => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const [aim, depth, label] of [
    [-0.39, 0.49, '正手挑打'],
    [0.39, 0.49, '反手拧拉'],
    [-0.39, 1.15, '高调弧圈'],
    [0.39, 1.15, '反手拉下旋'],
  ]) {
    const g = match()
    const stroke = { depth, power: 0.85, top: -123, side: 35, hand: 1, aim }
    g.launch = { kind: 0, stroke }
    g.ball = placeServe(blank(0.18, 1.13, 1.57), aim, stroke)
    assert.equal(returnBall(g, '侧身发球', true), label)
    assert.ok(depth < shortDepth ? g.ai.z > -1.7 : g.ai.z < -1.85)
    assert.ok(g.landing.x < -0.4)
  }
  const g = match()
  const stroke = { depth: 1.1, power: 0.86, top: -124, side: 36, hand: 1, aim: 0.16 }
  g.launch = { kind: 2, hidden: true, stroke }
  g.ball = placeServe(blank(0.18, 1.13, 1.57), stroke.aim, stroke)
  g.strike(g.human, 1, 1, '勾手发球', true)
  assert.equal(g.plan.misread, true)
})

test('hell uses both jump attacks, brings a deep defender forward, and counterloops from distance', t => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const [x, label] of [[-0.39, '大力扣杀'], [0.39, '跳跃反手弧圈']]) {
    const g = match()
    g.ball = drive(blank(0.14, 1.1, 1.65), x, -0.98, 1.16, 25)
    assert.equal(returnBall(g, '放高球'), label)
    assert.ok(Number.isFinite(g.ai.jumpAt))
  }
  const drop = match()
  drop.human.z = 2.72
  drop.ball = drive(blank(0.14, 1.02, 1.09), 0.39, -0.39, 0.75, -55)
  assert.equal(returnBall(drop, '摆短'), '摆短')
  assert.ok(drop.landing.z < shortDepth)

  const counter = match()
  counter.ai.z = -2.55
  counter.ball = drive(blank(0.14, 1.1, 1.65), -0.39, -1, 0.31, 155)
  assert.equal(returnBall(counter, '前冲弧圈'), '远台反拉')
  assert.ok(counter.ai.z < -2.6)
})

test('hell still needs reaction time and cannot return an out-of-reach smash', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const g = match()
  g.ai.x = 1.52
  g.rally = 3
  g.ball = drive(blank(0.14, 1.78, 1.65), -0.59, -1.01, 0.19, 53)
  g.strike(g.human, 1, 1, '大力扣杀')
  assert.ok(g.plan.retreat)
  for (let i = 0; i < 20; i++) g.tick(dt)
  assert.equal(g.ai.x, 1.52)
  for (let i = 0; i < 300 && g.phase === 'play'; i++) g.tick(dt)
  assert.ok(g.ai.x < 0)
  assert.equal(g.rally, 4)
  assert.deepEqual(g.score, [1, 0])
})

test('码农 can bend down for a low save but must stand back up after it', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const g = match()
  Object.assign(g, {
    remaining: 0, receiver: -1, rally: 2, elapsed: 0.5, samples: [],
    plan: { hand: 1, delay: 0.12, x: 0, z: -2.38, aim: 0.5 },
    ball: { ...blank(-0.39, 0.39, -1.92), vy: -1, vz: -1 },
  })
  g.ai.z = -2.38
  g.tryReturn()
  assert.equal(g.receiver, -1)
  for (let i = 0; i < 20 && g.receiver === -1; i++) g.tick(dt)
  assert.equal(g.receiver, 1)
  assert.equal(g.last, '放高球')
  assert.ok(g.landing?.z > 0)
  assert.ok(g.ai.crouch > 0)
  for (let i = 0; i < 55; i++) g.tick(dt)
  assert.equal(g.ai.crouch, 0)
})
