import { test } from 'node:test'
import assert from 'node:assert/strict'
import { athlete, athletes } from '../src/characters.js'
import { Game } from '../src/game.js'
import { Camp } from '../src/camp.js'
import { Tutorial } from '../src/tutorial.js'
import { blank, dt } from '../src/physics.js'
import { breakSeconds, exert, form, freshCondition, settlePoint, spendStroke } from '../src/condition.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'

function opening(id) {
  return freshCondition(athlete(id))
}
function near(a, b) {
  assert.ok(Math.abs(a - b) < 1e-6, a + ' vs ' + b)
}
function advance(g, seconds) {
  for (let n = 0; n < Math.ceil(seconds / dt); n++) g.tick(dt)
}

test('playable roster ratings are the opening stats, and each build has distinct costs and movement', () => {
  const rows = Object.values(athletes).filter(a => !a.cpuOnly)
  for (const k of ['stamina', 'morale', 'speed', 'cost', 'decay']) {
    // Gojo's all-75 opening shares Gibbon's morale. His stroke cost
    // matches Liu's but his time decay, stamina and movement differ.
    // The trial player's 60 starting morale is shared with Waixie.
    const distinct = rows.filter(r => !(r.id === 'gojo' && (k === 'morale' || k === 'cost')) &&
      !(r.id === 'sukuna' && k === 'morale'))
    assert.equal(new Set(distinct.map((r) => r[k])).size, distinct.length)
    for (const r of rows) assert.ok(r[k] > 0 && r[k] <= 100)
  }
  const g = new Game()
  for (const r of rows) {
    g.athleteId = r.id
    assert.deepEqual(g.conditions[0], opening(r.id))
    assert.equal(g.conditions[1].id, r.id === 'fan' ? 'ma' : 'fan')
    g.conditions[0].stamina = 14
    g.ready()
    assert.equal(g.conditions[0].stamina, 14)
    g.reset()
    assert.deepEqual(g.conditions[0], opening(r.id))
  }
  const blue = form(opening('ma'), 1),
    orange = form(opening('fan'), 1)
  assert.ok(orange.speed > blue.speed && orange.strength > blue.strength)
  assert.ok(form(opening('waixie')).speed < blue.speed)
  const captain = opening('captain')
  const high = form({ ...captain, morale: 100 }),
    low = form({ ...captain, morale: 0 })
  assert.ok(high.speed > orange.speed && low.speed < blue.speed)
  assert.ok(high.strength > low.strength && high.cost < low.cost && high.quality > low.quality)
  assert.ok(
    form({ ...opening('waixie'), morale: 0 }).response > form({ ...opening('ma'), morale: 0 }).response,
  )
})

test('consecutive strong loops tax the striker, soft and low-quality strokes reset the surcharge', () => {
  const c = opening('waixie')
  const spend = (label, quality = 1) => {
    const before = c.stamina
    spendStroke(c, label, 1, quality)
    return before - c.stamina
  }
  const first = spend('正手弧圈')
  near(first, 6.12 * athlete('waixie').cost)
  near(spend('反手弧圈'), first * 1.22)
  near(spend('前冲弧圈'), first * 1.44)
  near(spend('侧身抢拉'), first * 1.66)
  assert.ok(spend('摆短') < first * 0.15)
  assert.equal(c.loops, 0)
  near(spend('反手拉下旋'), first)
  assert.ok(spend('正手弧圈', 0.3) < first)
  assert.equal(c.loops, 0)
  for (let i = 0; i < 30; i++) spend('倒地爆冲')
  assert.equal(c.stamina, 0)
})

test('rest favours low stamina, moves cost energy and waiting cannot farm resources', () => {
  const a = opening('ma'),
    b = opening('ma'),
    running = opening('ma')
  a.stamina = 8
  b.stamina = 78
  for (const c of [a, b, running]) exert(c, 1, c === running ? 3 : 0, form(c).cost)
  assert.ok(a.stamina - 8 > 4 * (b.stamina - 78))
  near(running.stamina, 88 - 3 * (0.74 + 0.4 * 3) * 0.9 * 0.65)
  assert.ok(running.morale < 72)
  const g = new Game()
  g.conditions[0].stamina = 5
  g.conditions[1].stamina = 38
  const before = structuredClone(g.conditions)
  advance(g, 10)
  g.beginToss()
  advance(g, 5)
  assert.deepEqual(g.conditions, before)
  g.releaseToss()
  advance(g, 0.18)
  for (const [i, c] of g.conditions.entries()) {
    assert.ok(c.stamina > before[i].stamina && c.morale < before[i].morale)
  }
  for (const training of [new Tutorial(), new Camp({ mode: 'serve', kind: 0, count: 2, zone: -1 })]) {
    const old = structuredClone(training.conditions)
    training.phase = 'play'
    training.keyDown('KeyA', 1)
    training.move(dt)
    assert.deepEqual(training.conditions, old)
    assert.equal(training.requestTimeout(), false)
  }
})

test('real strokes, footwork and pre-input respond to energy and morale', (t) => {
  t.mock.method(Math, 'random', () => 0.66)
  function shot(stamina, morale) {
    const g = new Game()
    Object.assign(g.conditions[0], { stamina, morale })
    g.phase = 'play'
    g.receiver = 1
    g.remaining = 0
    g.human.x = 0
    g.ball = { ...blank(0.404, 1.26, 1.12), vz: 4 }
    g.samples = [{ ...g.ball, z: 2 }]
    g.press(1)
    g.time += g.pace * 0.55
    g.release(1)
    const window = g.queue.until - g.time
    g.ball.z = g.human.z - 0.445
    g.tryReturn()
    assert.equal(g.last, '正手弧圈')
    assert.ok(g.conditions[0].stamina < stamina)
    assert.equal(g.conditions[1].stamina, athlete('fan').stamina)
    g.keyDown('KeyD', 0)
    for (let i = 0; i < 30; i++) g.move(dt)
    return { window, shot: g.ball, speed: g.human.vx, x: g.landing.x }
  }
  const fresh = shot(88, 55),
    tired = shot(7, 55)
  assert.ok(fresh.speed > tired.speed && fresh.shot.top > tired.shot.top && -fresh.shot.vz > -tired.shot.vz)
  const high = shot(88, 100),
    low = shot(88, 0)
  assert.ok(high.window > low.window && high.speed > low.speed && Math.abs(high.x) < Math.abs(low.x))
})

test('multi-ball points cause a large swing, clipped to 0–100, with no reward for replays', () => {
  for (const [n, shift] of [
    [2, 4],
    [4, 7],
    [6, 13],
    [8, 17],
    [20, 24],
  ]) {
    const pair = [opening('captain'), opening('fan')]
    pair[1].morale = pair[0].morale
    settlePoint(pair, 0, n, false, [1, 0])
    assert.deepEqual(
      pair.map((c) => c.moraleDelta),
      [shift, -shift],
    )
  }
  const g = new Game()
  g.conditions[0].morale = 98
  g.conditions[1].morale = 2
  g.conditions[1].timeoutUsed = true
  g.phase = 'play'
  g.server = -1
  g.rally = 1
  g.launch = { kind: 2, hidden: true }
  const old = structuredClone(g.conditions)
  assert.ok(g.challenge())
  assert.deepEqual(g.conditions, old)
  g.ready()
  g.rally = 12
  g.point(1, '长相持')
  assert.deepEqual(
    g.conditions.map((c) => c.morale),
    [100, 0],
  )
  assert.deepEqual(
    g.conditions.map((c) => c.moraleDelta),
    [2, -2],
  )
})

test('one timed break each, no charges, replays, free recovery or skipped cooldowns during it', () => {
  for (const level of [0, 1, 2]) {
    const g = new Game()
    g.level = level
    g.athleteId = 'captain'
    assert.equal(g.requestTimeout(), false)
    g.point(-1, 'lost')
    g.ready()
    g.useSkill()
    g.beginToss()
    assert.equal(g.requestTimeout(), false)
    g.releaseToss()
    assert.equal(g.requestTimeout(), false)
    g.point(1, 'won')
    Object.assign(g.conditions[0], { stamina: 20, morale: 20 })
    g.conditions[1].stamina = 22
    assert.ok(g.requestTimeout())
    assert.equal(g.conditions[0].stamina, 47)
    assert.equal(g.conditions[1].stamina, 32)
    assert.equal(g.conditions[0].morale, 34)
    const after = structuredClone(g.conditions)
    const time = g.time
    g.start()
    g.keyDown('KeyW', 0)
    advance(g, (breakSeconds - 0.2) * g.rate)
    assert.equal(g.time, time)
    assert.equal(g.phase, 'point')
    assert.equal(g.keys.size, 0)
    assert.deepEqual(g.conditions, after)
    assert.equal(g.requestTimeout(1), false)
    advance(g, 0.25 * g.rate)
    assert.equal(g.timeout, null)
    assert.equal(g.requestTimeout(), false)
    assert.ok(g.requestTimeout(1))
    g.reset()
    assert.deepEqual(g.conditions, [opening('captain'), opening('fan')])
    assert.equal(g.timeout, null)
  }
})

test('CPU calls when exhausted only once, never at match end, including the ranked engine', () => {
  const ranked = new RankedGame(1, 'name', null, 'waixie')
  const g = ranked.g
  g.conditions[1].stamina = 0
  g.point(1, 'winner')
  assert.equal(ranked.state().timeout.seat, 1)
  assert.equal(ranked.state().conditions[0].stamina, 100)
  advance(g, 7 * g.rate)
  g.ready()
  g.conditions[1].stamina = 0
  g.point(1, 'winner')
  assert.equal(g.timeout, null)
  g.reset()
  g.score = [10, 9]
  g.conditions[1].stamina = 0
  g.point(1, 'winner')
  assert.equal(g.phase, 'over')
  assert.equal(g.timeout, null)
  assert.equal(g.requestTimeout(), false)
})

test('authoritative PvP mirrors both seats across handoffs, timeout conflicts and rematches', () => {
  const m = new Match(['captain', 'waixie'])
  const input = (i, op, v) => m.input(i, { op, v })
  input(1, 'timeout')
  assert.equal(m.timeout, null)
  input(0, 'charge')
  input(0, 'toss')
  input(0, 'press', 1)
  input(0, 'release', 1)
  for (let i = 0; i < 40 && !m.active; i++) m.update(0.05)
  assert.equal(m.active, 1)
  const [a, b] = m.state(0).conditions
  assert.ok(a.stamina < 80)
  assert.equal(b.stamina, 100)
  near(a.morale, 65 - m.current.time * athlete('captain').decay)
  near(b.morale, 60 - m.current.time * athlete('waixie').decay)
  m.current.rally = 8
  m.current.point(1, 'rally')
  m.settle()
  assert.equal(b.lastPoint.catchUp, 1)
  assert.deepEqual([a.moraleDelta, b.moraleDelta], [-17, 18])
  assert.deepEqual(m.state(1).conditions, [b, a])
  input(0, 'timeout')
  input(1, 'timeout')
  assert.equal(m.state(1).timeout.seat, 1)
  assert.equal(m.state(0).timeout.seat, 0)
  assert.equal(a.timeoutUsed, true)
  assert.equal(b.timeoutUsed, false)
  const time = m.current.time
  input(0, 'charge')
  m.update(5)
  assert.equal(m.current.time, time)
  m.update(1.1)
  for (let i = 0; i < 25; i++) m.update(0.1)
  input(0, 'timeout')
  assert.equal(m.timeout, null)
  input(0, 'charge')
  input(1, 'timeout')
  assert.equal(m.timeout, null)
  input(0, 'cancel')
  input(1, 'timeout')
  assert.equal(m.state(1).timeout.seat, 0)
  assert.equal(b.timeoutUsed, true)
  m.update(6.1)
  input(1, 'pause', true)
  m.update(0.1)
  assert.ok(m.current.time > time)
  m.score = [10, 7]
  m.current.point(1, 'end')
  m.settle()
  for (const i of [0, 1]) input(i, 'charge')
  assert.deepEqual(m.score, [0, 0])
  assert.deepEqual(m.state(0).conditions, [opening('captain'), opening('waixie')])
  assert.deepEqual(m.state(1).conditions, [opening('waixie'), opening('captain')])
})
