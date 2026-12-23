import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { serviceBeat, serveCamera, tossPhase } from '../src/service-motion.js'
import { receiveEye, receivingServe } from '../src/receive-view.js'
import { styles, tossHeight, movementYaw, turnView, viewYaw } from '../src/motion.js'
import { Game } from '../src/game.js'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'

test('side-on view tracks the toss and returns smoothly to the rally after impact', () => {
  const p = { x: -0.945, z: 2.04, swing: { y: 1.135 } }
  for (const charge of [0, 0.6, 1]) {
    const height = tossHeight(charge)
    const c = new T.PerspectiveCamera(67, 16 / 9, 0.03, 42)
    for (let i = 0; i <= 100; i++) {
      const u = i / 50
      const f = u * (2 - u)
      const ball = {
        x: p.x + styles[0].offset,
        y: 1.13 + height * f,
        z: p.z - 0.46,
        vy: (1 - u) * Math.sqrt(19.62 * height),
      }
      c.rotation.set(-0.25, 0.1, 0, 'YXZ')
      serveCamera(c, p, ball, 0, f, 0, true)
      if (!i) assert.ok(c.rotation.y < -1.35)
      c.updateMatrixWorld()
      c.updateProjectionMatrix()
      const pt = new T.Vector3(ball.x, ball.y, ball.z).project(c)
      assert.ok(Math.abs(pt.x) < 0.68 && Math.abs(pt.y) < 0.66 && pt.z < 1)
      assert.ok(Math.abs(tossPhase(ball, f) - u) < 1e-6)
    }
    let last = -1.18
    for (let j = 0; j < 46; j++) {
      c.rotation.set(-0.25, 0.1, 0, 'YXZ')
      serveCamera(c, p, {}, 0, 0, j / 100, false)
      assert.ok(Math.abs(c.rotation.y - last) < 0.066)
      last = c.rotation.y
    }
    assert.ok(Math.abs(last - 0.1) < 1e-8)
  }
})

test('the toss hand lifts then withdraws, without reversing at the apex', () => {
  for (const [kind, style] of styles.entries()) {
    const sample = (u) =>
      serviceBeat(
        { strikeTime: (u - 2) * 0.37 },
        true,
        { vy: 3.63 * (1 - u), y: 1.13 + (3.63 ** 2 * u * (2 - u)) / 19.62 },
        u * (2 - u),
        kind,
        false,
        0,
      )
    const rest = sample(0)
    assert.equal(rest.palm.x, style.offset)
    assert.ok(sample(0.46).palm.y > rest.palm.y + 0.135)
    assert.ok(sample(1.87).palm.distanceTo(rest.palm) > 0.13)
    let previous = rest
    for (let i = 1; i < 200; i++) {
      const beat = sample(i / 100)
      assert.ok(beat.clear >= previous.clear)
      assert.ok(beat.palm.distanceTo(previous.palm) < 0.018)
      previous = beat
    }
  }
})

test('the receive lock follows the serving seat through setup and toss and ends at contact', () => {
  for (const server of [0, 1]) {
    const m = new Match(undefined, server)
    const check = (locked) => {
      assert.equal(receivingServe(m.state(server)), false)
      assert.equal(receivingServe(m.state(1 - server)), locked)
    }
    check(true)
    m.input(server, { op: 'charge' })
    check(true)
    m.input(server, { op: 'toss' })
    check(true)
    m.input(server, { op: 'press', v: 1 })
    m.input(server, { op: 'release', v: 1 })
    for (let i = 0; i < 100 && m.current.phase === 'toss'; i++) m.update(0.01)
    assert.equal(m.current.phase, 'play')
    assert.equal(m.current.rally, 1)
    check(false)
  }
  assert.equal(receivingServe({ phase: 'ready', training: true, server: -1 }), false)
  for (const phase of ['point', 'over']) assert.equal(receivingServe({ phase, server: -1 }), false)
})

test('live eye and mirrored receiver eye agree at any stance and crouch depth', () => {
  const camera = new T.PerspectiveCamera()
  for (const crouch of [0, 0.35, 1]) {
    const player = { x: 0.54, z: 2.2, crouch }
    const eye = receiveEye(player, 1, 1, camera.position)
    assert.equal(eye, camera.position)
    assert.ok(Math.abs(eye.y - (1.553 - 0.39 * T.MathUtils.smoothstep(crouch, 0, 1))) < 1e-9)
    assert.deepEqual(receiveEye({ ...player, x: -player.x, z: -player.z }, 1, -1),
      { x: -eye.x, y: eye.y, z: -eye.z })
  }
})

test('solo receive saves time outside the brush window', () => {
  const g = new Game()
  g.server = -1
  g.ready()
  g.start()
  const rise = g.rate
  g.ball.y = 1.25
  g.ball.vy = -2.1
  assert.ok(g.rate < rise)
  assert.ok(g.rate >= g.pace * 0.9 * 0.46)
  g.online = true
  assert.ok(g.rate > rise)
})

test('PvP uses a real-time toss and the normal rally pace from contact on both screens', () => {
  const match = new Match()
  function checkTempo(rate) {
    assert.equal(match.current.rate, rate)
    for (const seat of [0, 1]) {
      const { state } = JSON.parse(encodeSnapshot({}, match, seat))
      assert.equal(state.simRate, rate)
    }
  }
  checkTempo(0.55)
  match.input(0, { op: 'charge' })
  match.input(0, { op: 'toss' })
  checkTempo(1)
  match.input(0, { op: 'press', v: 1 })
  match.input(0, { op: 'release', v: 1 })
  for (let i = 0; i < 100 && !match.current.canServe; i++) match.update(0.01)
  assert.ok(match.current.canServe)
  checkTempo(1)
  for (let i = 0; i < 100 && match.current.phase === 'toss'; i++) match.update(0.01)
  assert.equal(match.current.rally, 1)
  checkTempo(0.55)
  match.input(1, { op: 'press', v: -1 })
  match.update(0.1)
  assert.ok(Math.abs(match.current.power - 0.1 / 0.59) < 0.01)
  for (let i = 0; i < 250 && match.current.rally === 1; i++) match.update(0.01)
  assert.equal(match.current.rally, 2)
  checkTempo(0.55)
  for (let i = 0; i < 250 && match.current.phase === 'play'; i++) match.update(0.01)
  assert.equal(match.current.phase, 'point')
  checkTempo(0.55)
})

test('the AI carries its current backswing through release regardless of toss height', () => {
  for (const delay of [0, 0.25, 1]) {
    const g = new Game()
    g.server = -1
    g.ready()
    g.tick(delay)
    const draw = g.aiDraw
    g.start()
    assert.equal(g.launch.draw, draw)
    assert.equal(g.phase, 'toss')
  }
})

test('both seats see the same serve charge before and after release', () => {
  const match = new Match()
  match.input(0, { op: 'charge' })
  for (let i = 0; i < 4; i++) match.update(0.1)
  const load = match.state(1).ai.tossPower
  for (const game of match.games) assert.ok(Math.abs(game.time - 0.4 * 0.55) < 1 / 240)
  assert.ok(Math.abs(load - 0.4 / 0.95) < 0.008)
  assert.equal(load, match.current.tossPower)
  match.input(0, { op: 'toss' })
  assert.equal(match.state(0).launch.charge, load)
  assert.equal(match.state(1).launch.charge, load)
})

test('side-on movement follows the real camera, including a turn while a key stays held', () => {
  for (const kind of [0, 2]) {
    for (const key of ['KeyW', 'KeyA']) {
      const g = new Game()
      g.kind = kind
      g.ready()
      const camera = new T.PerspectiveCamera(67, 16 / 9, 0.03, 42)
      serveCamera(camera, g.human, g.ball, kind, 0, 0, true)
      g.moveYaw = movementYaw(camera)
      assert.equal(g.moveYaw, -Math.PI / 2)
      g.keyDown(key, 10)
      for (let i = 0; i < 25; i++) g.tick(1 / 240)
      const p = g.human
      if (key === 'KeyW') {
        assert.ok(p.x > g.startX + 0.08 && Math.abs(p.z - 2.04) < 1e-6)
        const base = viewYaw(camera)
        turnView(camera, { x: -0.04, y: 0 }, 0.25)
        assert.ok(movementYaw(camera, base) > -Math.PI / 2)
        turnView(camera, { x: -0.6, y: 0.2 })
        g.moveYaw = movementYaw(camera)
        assert.ok(g.moveYaw < -0.36 && g.moveYaw > -1.25)
        g.tick(1 / 240)
        assert.ok(p.vz < 0 && p.vx > 0)
        camera.rotation.set(-0.6, 0, 0, 'YXZ')
        g.moveYaw = movementYaw(camera)
        for (let i = 0; i < 65; i++) g.tick(1 / 240)
        assert.ok(Math.abs(p.vx) < 0.05 && p.z < 1.95)
      } else assert.ok(p.z < 1.96 && Math.abs(p.x - g.startX) < 1e-6)
    }
  }
})

test('both online seats use their own horizontal view, including held-key turns and Shift', () => {
  const m = new Match()
  for (const i of [0, 1]) {
    m.input(i, { op: 'down', v: 'ShiftRight' })
    m.input(i, { op: 'down', v: 'KeyD', yaw: -Math.PI / 2 })
  }
  for (let i = 0; i < 3; i++) m.update(0.1)
  for (const i of [0, 1]) {
    const g = m.games[i]
    assert.ok(g.human.vz > 0.75 && g.human.vz < 1 && Math.abs(g.human.vx) < 1e-6)
    assert.equal(g.step, '下蹲')
    m.input(i, { op: 'motion', yaw: 0 })
  }
  m.update(0.1)
  for (const g of m.games) assert.ok(g.human.vx > 0.45 && g.human.vx < 1)
})
