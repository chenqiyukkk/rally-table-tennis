import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Tutorial } from '../src/tutorial.js'
import { dt } from '../src/physics.js'
import { neutral } from '../src/motion.js'

const advance = (g, n) => {
  for (let step = 0; step < n && g.phase !== 'point'; step++) g.tick(dt)
}

test('a buffered gesture counts in all five spin lessons even if the pointer has stopped by impact', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const id of ['ma', 'dazuo', 'gibbon', 'liuge'])
    for (const index of [3, 4, 5, 6, 7]) {
      const g = new Tutorial()
      g.athleteId = id
      g.next(index)
      const { hand, brush, name } = g.currentLesson
      for (let i = 0; i < 2; i++) {
        g.feed()
        advance(g, 70)
        g.press(hand)
        advance(g, 40)
        g.motion = { ...neutral, up: 0.75 * brush, speed: 0.38 }
        g.release(hand)
        assert.ok(g.queue)
        g.motion = { ...neutral }
        advance(g, 660)
        assert.equal(g.playerCut.up, 0.75 * brush, [id, name, g.result].join(' '))
        assert.equal(g.playerCut.up, g.human.swing.brush.y)
        assert.equal(g.hits, i + 1, [id, name, g.result].join(' '))
      }
      assert.ok(g.done)
    }
})

test('hook lesson grades the side sweep that actually produced the spin in both stances', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const id of ['ma', 'dazuo']) {
    const g = new Tutorial()
    g.athleteId = id
    g.next(9)
    g.beginToss()
    advance(g, 85)
    g.releaseToss()
    g.press(1)
    advance(g, 21)
    g.motion = { ...neutral, across: 0.78 * g.direction, speed: 0.65 }
    g.release(1)
    assert.ok(g.pendingServe)
    g.motion = { ...neutral }
    advance(g, 720)
    assert.equal(g.playerCut.across, 0.78 * g.direction, g.result)
    assert.ok(Math.abs(g.playerCut.side) > 18)
    assert.equal(g.hits, 1)
  }
})

test('a flat stroke cannot pass a brush lesson by gesturing after contact', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const g = new Tutorial()
  g.next(3)
  g.feed()
  advance(g, 70)
  g.press(1)
  advance(g, 40)
  g.release(1)
  for (let k = 0; k < 200 && !g.playerCut; k++) g.tick(dt)
  g.motion = { ...neutral, up: 1, speed: 0.8 }
  advance(g, 700)
  assert.equal(g.hits, 0)
  assert.equal(g.playerCut.up, 0)
})

test('the coached flat-stroke hold clears the threshold at common frame rates in either hand', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const id of ['ma', 'dazuo', 'gibbon', 'liuge'])
    for (const i of [1, 2]) {
      for (const count of [39, 42, 46]) {
        const g = new Tutorial()
        g.athleteId = id
        g.next(i)
        assert.match(g.currentLesson.cue, /0\.3 秒/)
        assert.match(g.currentLesson.touchCue, /0\.3 秒/)
        const { hand } = g.currentLesson
        g.feed()
        advance(g, 82)
        g.press(hand)
        advance(g, count)
        g.release(hand)
        advance(g, 660)
        assert.equal(g.hits, 1, [id, i, count, g.result].join(' '))
      }
    }
})

test('each failed drill gives a specific correction for power, spin, hand or placement', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const [i, hand, hold, up, reason] of [
    [1, 1, 13, 0, /蓄力.*短|多蓄/],
    [1, 1, 79, 0, /蓄力.*长|早点松/],
    [2, -1, 40, 0.6, /平稳|别.*刷|停止.*刷/],
    [3, 1, 40, 0, /向上刷/],
    [5, -1, 40, 0.8, /向下切/],
    [7, 1, 40, -0.65, /向上/],
    [5, 1, 40, -0.65, /反手/],
  ]) {
    const g = new Tutorial()
    g.next(i)
    g.feed()
    advance(g, 118 - hold)
    g.press(hand)
    advance(g, hold)
    g.motion = { ...neutral, up }
    g.release(hand)
    advance(g, 700)
    assert.equal(g.hits, 0)
    assert.match(g.result, reason, [i, g.playerCut?.label, g.result].join(' '))
  }
})
