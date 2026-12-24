import { test } from 'node:test'
import assert from 'node:assert/strict'
import { windStroke } from '../src/wind-motion.js'
import { tracks } from '../src/wind-timing.js'
import { celebrationPose } from '../src/celebration.js'

test('the timing chart meets the real contact and the fingers tighten on F12 for both hands', () => {
  for (const hand of [1,-1]) for (const power of [0,.5,1]) {
    const sample = age => windStroke({hand,power},age,0,0,2.128)
    const hit = sample(0)
    assert.equal(hit.frame, 12)
    assert.equal(hit.pinch, 1)
    assert.equal(hit.closure, 0)
    assert.equal(hit.arc, 0)
    assert.equal(hit.blade, 0)
    assert.equal(sample(-.32).influence, 0)
    assert.ok(sample(-.16).shift*hand > 0)
    assert.ok(sample(.14).shift*hand < 0)
    assert.ok(sample(.14).arc > .65)
    assert.equal(sample(.4).influence, 0)
  }
})

test('two-second idle loop, tracking-only read and service do not trigger the contact pose', () => {
  assert.equal(tracks.backhand.length, 26)
  assert.equal(tracks.forehand.length, 26)
  assert.deepEqual(tracks.idle[0],tracks.idle.at(-1))
  for (const stroke of [null,{tracking:true},{hand:1,kind:2}]) {
    const a = windStroke(stroke,0,0,0,0)
    assert.equal(a.pinch, 0)
    assert.deepEqual(a,windStroke(stroke,0,0,0,2))
    assert.ok(Math.abs(windStroke(stroke,0,0,0,1).lift-.009)<1e-10)
  }
})

test('the winning gesture finishes with its own clock and releases the athlete', () => {
  const win = age => celebrationPose({wind:true,age,duration:3.6})
  assert.equal(win(0).weight,0)
  assert.ok(win(1.6).fist[1] > win(.45).fist[1])
  assert.equal(win(3.6),null)
})
