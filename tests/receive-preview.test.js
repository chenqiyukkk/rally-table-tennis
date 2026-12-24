import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { Game, returnDepth } from '../src/game.js'
import { Playback, applySnapshot } from '../src/playback.js'
import { prepareStroke } from '../src/capture.js'
import { blank, predict } from '../src/physics.js'
import { neutral } from '../src/motion.js'

function client(seat = 0, id = 'gojo') {
  const m = new Match([id, id], seat)
  const g = m.current
  Object.assign(g, {
    phase: 'play', receiver: 1, time: 2, remaining: 0, elapsed: 0, rally: 2,
    ball: { ...blank(0, 1.15, 1.03), vz: 4, vy: 1 },
  })
  g.human.x = 0.17
  g.samples = predict(g.ball, 1, 0).samples
  const ws = {}, playback = new Playback(), view = new Game()
  view.online = true
  const accept = (now, packet = JSON.parse(encodeSnapshot(ws, m, seat))) =>
    Object.assign(view, playback.accept(packet, now))
  accept(0)
  view.samples = predict(view.ball, 1, 0).samples
  let last = 0
  function render(now) {
    playback.render(view, now, (now - last) / 1000)
    last = now
  }
  const input = (op, hand, now, motion = neutral) => playback.previewInput(view, op, hand, motion, now)
  return { m, g, view, playback, accept, render, input }
}

test('either seat can see the local racket immediately without altering snapshots, ball or score', () => {
  for (const seat of [0, 1]) {
    const { view, playback, input, render, accept } = client(seat)
    const reference = client(seat)
    const initial = structuredClone(playback.snapshot)
    input('press', -1, 2)
    render(16)
    assert.equal(view.human.grip, -1)
    assert.ok(view.human.wind > 0)
    assert.equal(prepareStroke(view).tracking, false)
    assert.deepEqual(playback.snapshot, initial)
    const movement = { ...neutral, speed: 0.82, up: 0.8 }
    input('release', -1, 24, movement)
    movement.up = 0
    render(32)
    assert.equal(view.held, null)
    assert.equal(view.queue.hand, -1)
    assert.equal(view.queue.preview, true)
    assert.equal(view.strokeMotion.up, 0.8)
    assert.equal(returnDepth(view, false, false, 0), 0.72)
    const power = view.power
    assert.ok(power > 0)
    // An in-flight update carrying neither press nor release cannot erase a tap.
    accept(41)
    render(50)
    reference.render(16)
    reference.render(32)
    reference.accept(41)
    reference.render(50)
    assert.equal(view.power, power)
    assert.deepEqual(view.ball, reference.view.ball)
    assert.deepEqual(view.events, [])
    assert.deepEqual(view.score, [0, 0])
    assert.equal(view.human.swing, null)
    assert.deepEqual(playback.snapshot, initial)
  }
})

test('a tap between frames previews only until the matching release is acknowledged', () => {
  const { m, view, playback, input, render, accept } = client()
  input('press', -1, 3)
  input('release', -1, 3, { ...neutral, up: -1, speed: 1 })
  render(16)
  assert.equal(view.queue.preview, true)
  assert.equal(view.power, 0)
  assert.equal(view.strokeMotion.up, -1)
  assert.equal(prepareStroke(view).tracking, false)
  m.update(0.03)
  m.input(0, { op: 'press', v: -1 })
  accept(45)
  render(48)
  assert.equal(view.held, null)
  assert.equal(view.queue.preview, true)
  m.input(0, { op: 'release', v: -1, m: { ...neutral, up: -1, speed: 1 } })
  accept(66)
  render(72)
  assert.ok(view.queue)
  assert.equal(view.queue.preview, undefined)
  assert.equal(playback.snapshot.queue.preview, undefined)
  const baseline = structuredClone(playback.snapshot.queue)
  view.motion = { ...neutral, up: 1, speed: 1 }
  render(90)
  assert.deepEqual(playback.snapshot.queue, baseline)
})

test('a delayed echo never rewinds the windup and the confirmed stroke owns contact', () => {
  const { m, g, view, playback, input, render, accept } = client()
  input('press', -1, 0)
  render(48)
  const initial = prepareStroke(view).age
  m.update(0.042)
  m.input(0, { op: 'press', v: -1 })
  m.update(0.012)
  accept(70)
  render(76)
  assert.ok(prepareStroke(view).age >= initial)
  assert.equal(playback.snapshot.held.start, g.held.start)
  input('release', -1, 82)
  render(90)
  assert.ok(view.queue)
  g.ball.z = g.human.z - 0.55
  m.input(0, { op: 'release', v: -1 })
  assert.equal(m.active, 1)
  accept(110)
  render(116)
  assert.equal(view.receiver, -1)
  assert.equal(view.rally, 3)
  assert.equal(view.queue, null)
  assert.equal(view.held, null)
  assert.equal(view.human.swing.hand, -1)
  assert.equal(view.ballRate, 1)
})

test('the same hand can rearm an old queued stroke, but switching hands needs the right skill', () => {
  const { m, view, input, render, accept } = client()
  m.input(0, { op: 'press', v: -1 })
  m.input(0, { op: 'release', v: -1 })
  accept(15)
  input('press', 1, 16)
  render(20)
  assert.equal(view.held, null)
  assert.equal(view.queue.hand, -1)
  input('press', -1, 22)
  input('release', 1, 25)
  render(42)
  assert.equal(view.held.hand, -1)
  assert.equal(view.queue, null)
  input('release', -1, 54)
  accept(55)
  render(62)
  assert.ok(view.queue.power > 0)
  input('press', -1, 65)
  render(80)
  assert.equal(view.held.hand, -1)
  assert.equal(view.queue, null)
})

test('cancel, stale input, timeout and new rally restore the server pose', () => {
  for (const action of ['cancel', 'pause', 'stale', 'timeout', 'next']) {
    const { view, playback, input, render, accept } = client()
    input('press', -1, 0)
    render(22)
    assert.ok(view.held)
    if (action === 'timeout') accept(25, { patch: { timeout: { remaining: 5 } } })
    if (action === 'next') accept(25, { patch: { rally: 4 } })
    if (action === 'cancel' || action === 'pause') input(action, true, 26)
    render(action === 'stale' ? 405 : 32)
    assert.equal(view.held, null, action)
    assert.equal(view.queue, null, action)
    assert.equal(view.human.grip, playback.snapshot.human.grip)
  }
})

test('incremental delta clears Gojo local preview held and queue when server strikes between snapshots', () => {
  const { m, g, view, playback, render, input } = client(0, 'gojo')
  const ws = { compact: true }
  const initial = JSON.parse(encodeSnapshot(ws, m, 0, true))
  applySnapshot(view, initial, playback.accept(initial, 0))
  assert.equal(view.held, null)
  assert.equal(view.queue, null)

  // Player locally presses and releases, creating a preview queue on view.
  input('press', -1, 5)
  render(20)
  assert.ok(view.held)
  input('release', -1, 25, { ...neutral, up: 0.8, speed: 0.8 })
  render(32)
  assert.ok(view.queue?.preview)
  assert.ok(view.power > 0)

  // Before the next broadcast, server receives press + release and strikes immediately,
  // so queue is null in both consecutive server snapshots and omitted from the delta.
  g.ball.z = g.human.z - 0.55
  m.input(0, { op: 'press', v: -1 })
  m.input(0, { op: 'release', v: -1, m: { ...neutral, up: 0.8, speed: 0.8 } })
  assert.equal(m.active, 1)
  const delta = JSON.parse(encodeSnapshot(ws, m, 0))
  assert.ok(delta.patch)
  assert.equal('queue' in delta.patch, false)
  assert.equal('held' in delta.patch, false)

  applySnapshot(view, delta, playback.accept(delta, 56))
  render(64)
  assert.equal(view.rally, 3)
  assert.equal(playback.preview, null)
  assert.equal(view.queue, null)
  assert.equal(view.held, null)
  assert.equal(view.power, 0)
})

test('spectators, the other seat, serves, and players without Six Eyes never predict a stroke', () => {
  for (const mode of ['spectator', 'other', 'serve', 'ma']) {
    const { view, input, render, accept } = client(0, mode === 'ma' ? 'ma' : 'gojo')
    if (mode === 'spectator') view.spectating = true
    if (mode === 'other') accept(1, { patch: { receiver: -1 } })
    if (mode === 'serve') accept(1, { patch: { phase: 'toss' } })
    input('press', -1, 2)
    render(16)
    assert.equal(view.held, null)
    assert.equal(view.queue, null)
  }
})
