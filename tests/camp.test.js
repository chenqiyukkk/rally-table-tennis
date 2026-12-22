import assert from 'node:assert/strict'
import test from 'node:test'
import { Camp, landingZone, machineBall, outlet, spins, zones } from '../src/camp.js'
import { advance, dt, H, predict, R } from '../src/physics.js'

const defaults = { mode: 'machine', count: 3, spin: 0, speed: 1, zone: 8, interval: 0, kind: 0 }

function until(g, condition, limit = 1200) {
  for (let i = 0; i < limit; i++) {
    if (condition()) return
    g.tick(dt)
  }
  assert.fail('stuck in ' + g.phase + ' after ' + g.attempts + ' balls')
}

test('every machine combination clears the net, lands in the selected zone and has three distinct speeds', () => {
  for (const [i] of zones.entries())
    for (const [j, { top, side }] of spins.entries()) {
      let last = 0
      for (const speed of [0, 1, 2]) {
        const b = machineBall(i, j, speed)
        const label = [zones[i].name, spins[j].label, speed].join(' ')
        assert.deepEqual([b.x, b.y, b.z, b.top, b.side], [outlet.x, outlet.y, outlet.z, top, side])
        const velocity = Math.hypot(b.vx, b.vz)
        assert.ok(velocity > last + 0.2, label)
        last = velocity
        const path = predict(b, 1, 1)
        assert.ok(
          path.samples.some((p) => p.z > 0.9 && p.y > 0.55),
          label,
        )
        let collision
        for (let k = 0; !collision && k < 240; k++) collision = advance(b, dt)
        assert.equal(collision, 'table', label)
        assert.ok(b.z > 0, label)
        assert.equal(landingZone(b), i, label)
      }
    }
})

test('automatic feed starts on Space, alternates, preserves player position and stops exactly on count', () => {
  const feeds = []
  const g = new Camp({ ...defaults, zone: -2, interval: 0.6, count: 12 }, (e) => {
    if (e === 'feed') feeds.push([g.feedZone, g.time])
  })
  g.tick(dt)
  assert.deepEqual(feeds, [])
  g.human.x = 0.17
  g.beginToss()
  until(g, () => g.phase === 'point')
  assert.equal(g.attempts, 1)
  const first = g.time
  until(g, () => g.phase === 'play')
  assert.ok(Math.abs((g.time - first) / g.rate - 0.6) < 0.01)
  assert.equal(g.human.x, 0.17)
  until(g, () => g.phase === 'over', 10000)
  for (let i = 0; i < 500; i++) {
    g.beginToss()
    g.tick(dt)
  }
  assert.deepEqual(
    feeds.map(([zone]) => zone),
    Array.from({ length: 12 }, (_, i) => (i % 2 ? 6 : 8)),
  )
  assert.deepEqual([g.attempts, g.valid, g.hits, g.server], [12, 0, 0, -1])
  assert.deepEqual(g.score, [0, 0])
})

test('manual feeding waits, a legal return counts once and never triggers the AI', () => {
  const g = new Camp(defaults)
  g.beginToss()
  until(g, () => g.elapsed > 0.33)
  g.press(1)
  until(g, () => g.receiver === -1)
  assert.equal(g.plan, null)
  assert.equal(g.attempts, 0)
  until(g, () => g.phase === 'point')
  assert.ok(g.spot.z < 0)
  assert.deepEqual([g.attempts, g.valid, g.best], [1, 1, 1])
  for (let i = 0; i < 1000; i++) g.tick(dt)
  assert.equal(g.phase, 'ready')
  g.beginToss()
  until(g, () => g.phase === 'point')
  assert.deepEqual([g.attempts, g.valid, g.streak, g.best], [2, 1, 0, 1])
})

test('service practice separates second-bounce accuracy from legal serves, including faults and style changes', () => {
  const g = new Camp({ ...defaults, mode: 'serve', zone: 4 })
  for (const [i, aim] of [0, -0.9, null].entries()) {
    g.cycle(1)
    assert.equal(g.kind, i + 1)
    g.beginToss()
    g.releaseToss()
    if (aim != null) {
      g.motion.aim = aim
      g.press(1)
      g.release(1)
      until(g, () => g.phase === 'play' && g.remaining === 1)
      assert.equal(g.attempts, i)
      assert.equal(g.plan, null)
    }
    until(g, () => g.phase === 'point')
    assert.equal(g.attempts, i + 1)
    assert.equal(g.server, 1)
    assert.equal(g.hits, 1)
    assert.equal(g.valid, Math.min(i + 1, 2))
    until(g, () => g.phase === 'ready' || g.phase === 'over')
  }
  assert.equal(g.phase, 'over')
  assert.deepEqual(g.score, [0, 0])
})

test('a serve touching the net and landing legally is replayed without counting a fault or a hit', () => {
  const g = new Camp({ ...defaults, mode: 'serve', count: 1 })
  g.beginToss()
  g.releaseToss()
  g.press(1)
  until(g, () => g.phase === 'play' && g.remaining === 1)
  Object.assign(g.ball, { x: 0, y: H + R + 0.14, z: 0.001, vx: 0, vy: 0, vz: -3, top: 0, side: 0 })
  until(g, () => g.phase === 'point')
  assert.ok(g.warning)
  assert.equal(g.attempts, 0)
  assert.equal(g.valid, 0)
  g.beginToss()
  assert.equal(g.phase, 'ready')
  assert.notEqual(g.charging, null)
})
