import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, blank, dt, H, NET, predict, R } from '../src/physics.js'
import { Game } from '../src/game.js'
import { Match } from '../server/match.js'

const near = (a, b, tolerance = 1e-8) => assert.ok(Math.abs(a - b) < tolerance, a + ' != ' + b)
test('the landing ring stays on the physical impact, even for a drive moving 8 cm per tick', () => {
  for (const dir of [1, -1]) {
    const ball = { ...blank(0.03, H + R + 0.001, 0.6 * dir), vx: 3, vy: -4, vz: 20 * dir }
    const { landing } = predict(ball, dir, 1)
    const at = {}
    assert.equal(advance(ball, dt, at), 'table')
    near(landing.x, at.x)
    near(landing.y, H + R)
    near(landing.z, at.z)
    assert.ok(Math.abs(ball.z - at.z) > 0.05)
  }
})

test('net contacts use the crossing, with forward motion reduced only for the time after the clip', () => {
  for (const direction of [-1, 1])
    for (const direct of [true, false]) {
      const y = direct ? NET - 0.05 : NET + 0.006
      const shot = { ...blank(0.082, y, -direction * 0.007), vx: 2, vz: 16 * direction }
      const impact = {}
      const event = advance(shot, dt, impact)
      assert.equal(event, direct ? 'net' : 'clipnet')
      near(impact.x, 0.082875, 1e-5)
      near(impact.z, 0)
      near(impact.y, y, 0.00012)
      assert.ok(impact.vz * direction > 15)
      if (direct) assert.ok(shot.z * direction <= 0, 'blocked ball cannot freeze behind the net')
      else {
        assert.ok(shot.z * direction > 0.028 && shot.z * direction < 0.044)
        const fine = { ...blank(0.082, y, -direction * 0.007), vx: 2, vz: 16 * direction }
        for (let i = 0; i < 10; i++) advance(fine, dt / 10)
        near(fine.z, shot.z, 0.0002)
        near(fine.x, shot.x, 0.0002)
        near(fine.y, shot.y, 0.0002)
      }
    }
})

test('a legal return that spins back into the net still belongs to the striker', () => {
  for (const s of [-1, 1]) {
    const g = new Game()
    Object.assign(g, {
      phase: 'play',
      rally: 3,
      remaining: 0,
      receiver: s,
      ball: { ...blank(0.1, NET - 0.05, s * 0.002), vz: -s * 2 },
    })
    g.tick(dt)
    assert.equal(g.phase, 'point')
    assert.equal(g.winner, -s)
  }
})

test('clip serves only replay after a correct diagonal bounce, for every doubles server at deuce', () => {
  for (const first of [0, 1, 2, 3])
    for (const legal of [true, false]) {
      const m = new Match(['sukuna', 'ma', 'fan', 'ma'], first)
      m.score = [10, 10]
      m.ready()
      const server = m.active
      const g = m.current
      // Start just after the legal first bounce. The receiver owns physics
      // once the server's bat has made contact.
      Object.assign(g, {
        phase: 'play',
        rally: 1,
        remaining: 1,
        receiver: -1,
        launch: { kind: 0 },
        samples: [],
        elapsed: 0,
        ball: { ...blank(legal ? -0.3 : 0.3, NET + 0.007, 0.005), vz: -4 },
      })
      m.settle()
      for (let i = 0; i < 25 && m.current.phase === 'play'; i++) m.update(0.025)
      assert.equal(m.current.phase, 'point')
      const contact = m.events.find(([k, , , c]) => k === 'bounce' && c.surface === 'clipnet')?.[3]
      assert.ok(contact?.vz > 0, JSON.stringify(contact))
      near(contact.z, 0)
      for (let i = 0; i < 4; i++) {
        const snap = m.state(i)
        assert.equal(snap.warning, legal)
        assert.match(snap.cause, legal ? /擦网.*重发/ : /右半台/)
        const sound = snap.events.find(([k, , v]) => k === 'bounce' && v?.surface === 'clipnet')[2]
        assert.equal(Math.sign(sound.vz), i % 2 === server % 2 ? -1 : 1)
      }
      for (let i = 0; i < 100 && m.current.phase === 'point'; i++) m.update(0.05)
      assert.equal(m.current.phase, 'ready')
      assert.equal(m.server, legal ? server : (server + 1) % 4)
      assert.equal(m.score[0] + m.score[1], legal ? 20 : 21)
      assert.ok(m.games.every((p) => !p.letServe && !p.warning && p.held == null && p.queue == null))
    }
})
