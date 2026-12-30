import test from 'node:test'
import assert from 'node:assert/strict'
import { Camp, landingZone } from '../src/camp.js'
import { dt, H, R } from '../src/physics.js'
import {
  precisionRoute,
  precisionScore,
  bullseye,
  readBest,
  keepBest,
  localDay,
  perfectScore,
} from '../src/precision.js'

const training = { mode: 'precision', course: 'tour', kind: 0, count: 20, zone: -1 }
const day = '2026-12-30'
const until = (g, phase) => {
  for (let i = 0; g.phase !== phase && i < 1500; i++) g.tick(dt)
  assert.equal(g.phase, phase)
}
function fire(g, id) {
  g.motion.aim = ((id % 3) - 1) * 0.84
  g.motion.pitch = Math.floor(id / 3) - 1
  g.beginToss()
  g.releaseToss()
  g.press(1)
  if (id < 6) g.release(1)
  until(g, 'point')
}

test('nine-ball courses cover every zone once and daily order is stable for a local calendar day', () => {
  assert.equal(localDay(new Date(2026, 0, 2, 0, 1)), '2026-01-02')
  assert.equal(localDay(new Date(2026, 11, 30, 23, 59)), day)
  assert.deepEqual(precisionRoute('tour'), [4, 3, 5, 8, 6, 7, 1, 0, 2])
  const order = precisionRoute('daily', day)
  assert.deepEqual(order, precisionRoute('daily', day))
  assert.notDeepEqual(order, precisionRoute('daily', '2026-12-31'))
  for (let i = 0; i < 150; i++) {
    const ids = precisionRoute('daily', localDay(new Date(2027, 0, i)))
    assert.deepEqual([...ids].sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8])
  }
})

test('the actual two-bounce solver can hit all nine cores and awards exactly the advertised maximum', () => {
  const g = new Camp(training)
  assert.equal(g.settings.count, 9)
  for (const [n, id] of precisionRoute('tour').entries()) {
    assert.equal(g.targetZone, id)
    assert.equal(g.targeted, true)
    fire(g, id)
    assert.equal(g.attempts, n + 1)
    assert.equal(landingZone(g.spot), id)
    assert.equal(g.targetZone, id, 'do not move the outline while showing the bounce')
    assert.equal(g.shots[n].core, true)
    assert.equal(g.shots[n].points, 150 + Math.min(4, n) * 10)
    assert.equal(g.streak, n + 1)
    until(g, n < 8 ? 'ready' : 'over')
  }
  assert.deepEqual([g.hits, g.valid, g.best, g.total], [9, 9, 9, 1610])
  assert.equal(g.total, perfectScore)
  for (let i = 0; i < 20; i++) {
    g.beginToss()
    g.tick(dt)
  }
  assert.equal(g.phase, 'over')
  assert.equal(g.shots.length, 9)
  assert.deepEqual(g.score, [0, 0])
})

test('the outer zone, core, legal miss and fault are distinct, with no combo across a miss', () => {
  assert.equal(precisionScore(0, { x: -0.36, z: -0.22 }, 0).points, 100)
  assert.equal(precisionScore(0, { x: -0.36, z: -0.22 }, 20).points, 140)
  assert.equal(precisionScore(7, bullseye(7), 1).points, 160)
  assert.equal(precisionScore(1, { x: 0, z: -0.61 }, 0).points, 20)
  assert.equal(precisionScore(1, null, 0).points, 0)
  const g = new Camp(training)
  fire(g, 4)
  until(g, 'ready')
  fire(g, 4)
  assert.equal(g.streak, 0)
  assert.match(g.cause, /向左/)
  until(g, 'ready')
  fire(g, 5)
  assert.equal(g.total, 320)
  until(g, 'ready')
  g.beginToss()
  g.releaseToss()
  until(g, 'point')
  assert.equal(g.total, 320)
  assert.deepEqual([g.attempts, g.valid, g.hits, g.best, g.streak], [4, 3, 2, 1, 0])
})

test('a let never advances a challenge, even when a daily course is replayed after midnight', () => {
  const g = new Camp({ ...training, course: 'daily', day })
  const id = g.targetZone
  g.beginToss()
  g.releaseToss()
  g.press(1)
  for (let i = 0; i < 1200 && !(g.phase === 'play' && g.remaining === 1); i++) g.tick(dt)
  Object.assign(g.ball, { x: 0, y: H + R + 0.14, z: 0.001, vx: 0, vy: 0, vz: -3, top: 0, side: 0 })
  until(g, 'point')
  assert.equal(g.warning, true)
  assert.equal(g.shots.length, 0)
  assert.equal(g.attempts, 0)
  until(g, 'ready')
  assert.equal(g.targetZone, id)
  fire(g, id)
  assert.equal(g.total, 150)
  const retry = new Camp(g.settings)
  assert.equal(retry.targetZone, id)
  assert.equal(retry.settings.day, day)
  assert.equal(retry.total, 0)
})

test('personal records are separate, monotonic, date-bound and robust to corrupt/blocked storage', () => {
  let value = '{invalid'
  const store = {
    getItem: () => value,
    setItem: (_, s) => {
      value = s
    },
  }
  const daily = { course: 'daily', day }
  assert.equal(readBest(daily, store), 0)
  assert.equal(keepBest(daily, 490, store).record, true)
  assert.equal(keepBest(daily, 490, store).record, false)
  assert.equal(keepBest(daily, 200, store).best, 490)
  assert.equal(keepBest(training, 1000, store).best, 1000)
  assert.equal(readBest(daily, store), 490)
  assert.equal(readBest({ ...daily, day: '2026-12-31' }, store), 0)
  assert.equal(keepBest({ ...daily, day: '2026-12-31' }, 170, store).best, 170)
  assert.equal(readBest(training, store), 1000)
  assert.equal(keepBest(training, 2000, store).record, false)
  const denied = {
    getItem() {
      throw new Error('private')
    },
    setItem() {
      throw new Error('denied')
    },
  }
  assert.equal(readBest(training, denied), 0)
  assert.equal(keepBest(training, 200, denied).saved, false)
})

test('conventional practice still records real landing positions while preserving fixed targets and faults', () => {
  const g = new Camp({ ...training, mode: 'serve', count: 2, zone: 3 })
  fire(g, 3)
  until(g, 'ready')
  fire(g, 4)
  until(g, 'over')
  assert.equal(g.targetZone, 3)
  assert.deepEqual(
    g.shots.map((s) => [s.zone, s.hit]),
    [
      [3, true],
      [4, false],
    ],
  )
  assert.deepEqual([g.attempts, g.valid, g.hits], [2, 2, 1])
})

test('accuracy uses the instant of bounce even if the last fraction of the step crosses a zone line', () => {
  let live
  const g = new Camp(training, (id, value, p) => {
    if (id === 'bounce') live = p
  })
  g.beginToss()
  g.releaseToss()
  g.press(1)
  for (let i = 0; i < 1200 && !(g.phase === 'play' && g.remaining === 1); i++) g.tick(dt)
  Object.assign(g.ball, { x: 0.25, y: H + R + 0.0001, z: -0.76, vx: 4, vy: -1, vz: -2, top: 0, side: 0 })
  g.tick(dt)
  assert.ok(g.ball.x > 0.255, 'ball has already moved into the neighbouring zone')
  assert.equal(g.shots[0].zone, 4)
  assert.equal(g.hits, 1)
  assert.equal(g.spot.x, live.x)
  assert.ok(live.x < 0.251)
})
