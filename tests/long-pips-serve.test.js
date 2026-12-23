import test from 'node:test'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { normalizeEquipment } from '../src/equipment.js'
import { Game } from '../src/game.js'
import { HELL_LEVEL } from '../src/difficulty.js'
import { blank, dt, placeServe } from '../src/physics.js'

const penhold = normalizeEquipment({ blade: 'jpen', forehand: { type: 'long' } })
const longFaces = [
  [1, normalizeEquipment({ forehand: { type: 'long' } })],
  [-1, normalizeEquipment({ backhand: { type: 'long' } })],
  [1, penhold],
  [-1, penhold],
]

// Fix position and velocity at contact. Spin can still bend the serve before it reaches the bat.
function soloReceive(side, hand, equipment, top = 0, spin = 0, hidden = false) {
  const g = new Game()
  g.server = -side
  g.ready()
  const player = side === 1 ? g.human : g.ai
  Object.assign(player, { x: 0, z: side * 2 })
  Object.assign(g, {
    phase: 'play', receiver: side, remaining: 0, rally: 1, elapsed: 0.3,
    launch: { kind: 2, hidden },
    ball: { ...blank(side * (hand === 1 ? 0.404 : -0.156), 1.1, side * 1.56), vz: side * 5, top, side: spin },
  })
  g.samples = [g.ball]
  if (side === 1) {
    g.equipment = equipment
    g.queue = { hand, power: 0.23, until: 1 }
  } else {
    g.rivalEquipment = equipment
    g.plan = { hand, charge: 0.23, aim: 0, delay: 0.1, misread: hidden }
  }
  g.tryReturn()
  assert.equal(g.rally, 2)
  return g
}

test('long pips return a hidden hook like a spin-free ball at the same contact, even on a CPU misread', t => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const side of [1, -1]) for (const [hand, racket] of longFaces) {
    const flat = soloReceive(side, hand, racket)
    assert.ok(flat.landing)
    for (const [top, spin] of [[-160, 115], [160, -115], [0, 180]]) {
      const g = soloReceive(side, hand, racket, top, spin, true)
      assert.ok(!g.launch.deflected)
      assert.equal(g.launch.neutralized, true)
      assert.equal(g.spinFault, '')
      assert.equal(g.last, flat.last)
      assert.deepEqual(g.ball, flat.ball)
      assert.deepEqual(g.landing, flat.landing)
    }
  }
})

test('a CPU using long pips never guesses spin or compensates for a concealed serve', t => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const level of [0, 1, 2, HELL_LEVEL]) {
    function plan(hidden) {
      const g = new Game()
      g.level = level
      g.rivalEquipment = penhold
      const stroke = { depth: 1.1, power: 0.86, top: -124, side: 36, hand: 1, aim: 0.16 }
      g.launch = { kind: 2, hidden, stroke }
      g.ball = placeServe(blank(0.18, 1.13, 1.57), stroke.aim, stroke)
      g.strike(g.human, 1, 1, '勾手发球', true)
      assert.ok(g.plan && !g.plan.misread)
      return g.plan
    }
    assert.deepEqual(plan(true), plan(false))
  }
})

function duelReceive(seat, racket, hand, kind, hidden, armed) {
  const server = 1 - seat
  const players = seat ? ['captain', 'ma'] : ['ma', 'captain']
  const m = new Match(players, server, seat ? [null, racket] : [racket, null])
  const send = (op, v) => m.input(server, { op, v })
  if (armed) send('skill')
  for (let i = 0; i < kind; i++) send('cycle', 1)
  if (hidden) send('conceal', true)
  send('charge')
  send('toss')
  send('press', 1)
  send('release', 1)
  for (let i = 0; i < 60 && m.active === server; i++) m.update(0.01)
  assert.equal(m.active, seat)
  assert.equal(!!m.current.launch.hidden, hidden)
  assert.equal(!!m.current.launch.captainServe, armed)
  assert.equal(m.current.hideServeSpin, armed || kind === 2)
  Object.assign(m.current.human, { x: m.current.landing.x + (hand < 0 ? 0.156 : -0.404), z: 1.525 })
  m.input(seat, { op: 'press', v: hand })
  for (let i = 0; i < 600 && m.current.rally === 1; i++) m.update(dt)
  assert.equal(m.current.rally, 2)
  assert.equal(m.active, server)
  const received = m.state(seat)
  assert.equal(m.state(server).ball.vz, -received.ball.vz)
  return received
}

test('either PvP seat can neutralize a hidden hook, captain skill or both with the actual long-pips face', t => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const seat of [0, 1]) for (const [hand, racket] of longFaces) {
    for (const [kind, hidden, armed] of [[0, false, true], [2, true, false], [2, true, true]]) {
      const control = duelReceive(seat, racket, hand, kind, false, false)
      const received = duelReceive(seat, racket, hand, kind, hidden, armed)
      assert.ok(!received.launch.deflected)
      assert.equal(received.launch.neutralized, true)
      assert.equal(control.launch.neutralized, undefined)
      assert.ok(received.landing)
      assert.deepEqual(received.ball, control.ball)
      assert.deepEqual(received.landing, control.landing)
    }
  }
})

test('long pips on the unused face do not protect other rubbers from serve deflection', t => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const type of ['inverted', 'short', 'medium']) {
    const racket = normalizeEquipment({ forehand: { type }, backhand: { type: 'long' } })
    assert.equal(soloReceive(1, 1, racket, 85, -90, true).launch.deflected, true)
    assert.equal(duelReceive(1, racket, 1, 0, false, true).launch.deflected, true)
    assert.equal(duelReceive(0, racket, 1, 2, true, false).launch.deflected, true)
  }
})
