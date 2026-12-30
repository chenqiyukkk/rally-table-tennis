import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, returnDepth } from '../src/game.js'
import { predictedContact, prepareStroke, strokePose } from '../src/capture.js'
import { ViewMotion, neutral } from '../src/motion.js'
import { Camp } from '../src/camp.js'
import { blank, drive, dt, L, W, predict } from '../src/physics.js'
import { timeToSample } from '../src/gojo.js'
import { Playback } from '../src/playback.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'
import { encodeSnapshot } from '../server/snapshots.js'

function live(g, receiver = 1) {
  const ball = { ...blank(0, 1.8, 0), vy: 2.5 }
  Object.assign(g, { phase: 'play', ball, receiver, rally: 2, elapsed: 0, remaining: 0, samples: [ball] })
  return g
}

function solo(events = []) {
  const g = new Game((...args) => events.push(args))
  g.athleteId = 'gojo'
  g.reset()
  return live(g)
}

function step(g, wallSeconds) {
  while (wallSeconds >= dt / g.rate) {
    wallSeconds -= dt / g.rate
    g.tick(dt)
  }
}

function advanceMatch(m, seconds) {
  for (let left = seconds; left > 0; left -= 0.025) m.update(Math.min(0.025, left))
}

test('six eyes starts beyond the net, scales with the receiver distance and leaves the game clock alone', () => {
  const g = solo()
  g.human.x = 0
  for (const level of [0, 1, 2, 3]) {
    g.level = level
    for (const rally of [1, 4]) {
      g.rally = rally
      g.receiver = 1
      g.ball.z = 0
      const rate = g.rate
      assert.equal(g.sixEyes, false)
      assert.equal(g.ballRate, 1)
      let last = 1
      for (const z of [0.001, 0.5, L, g.human.z - 0.35]) {
        g.ball.z = z
        assert.equal(g.sixEyes, true)
        assert.ok(g.ballRate < last)
        last = g.ballRate
        assert.equal(g.rate, rate)
      }
      assert.equal(last, 0.25)
      g.ball.x = 1.1
      assert.ok(g.ballRate > last)
      g.human.x = 1.1
      assert.equal(g.ballRate, last)
      g.human.x = g.ball.x = 0
      g.receiver = -1
      assert.equal(g.sixEyes, false)
      g.ball.z = -L - 0.1
      assert.equal(g.sixEyes, false)
    }
  }
  g.receiver = 1
  g.ball = { ...blank(0, 0.0205, L + 0.1), vy: -1 }
  assert.equal(g.sixEyes, true)
  g.tick(dt)
  assert.equal(g.phase, 'point')
  assert.equal(g.sixEyes, false)
  assert.equal(g.ballRate, 1)

  const camp = new Camp({ mode: 'machine', zone: 7, spin: 0, speed: 0, count: 1 })
  camp.athleteId = 'gojo'
  camp.beginToss()
  camp.ball.z = L + 0.2
  assert.equal(camp.rate, 0.72)
  assert.ok(camp.ballRate < 0.5)
  assert.equal(camp.useGojo('purple'), false)
})

test('a close drive gives the receiver extra time without distorting its path, spin or predicted contact', () => {
  function receive(id, flight) {
    const g = solo()
    g.athleteId = id
    g.level = 2
    g.human.x = 0
    g.remaining = 1
    g.ball = drive(blank(-0.15, 1.1, -1.6), 0.4, 1.08, flight, 70)
    g.samples = predict(g.ball, 1, 1).samples
    const target = g.human.z - 0.375
    while (g.ball.z <= 0 && g.time < 1) g.tick(dt)
    const start = g.time
    const estimate = timeToSample(g, g.samples.find(k => k.z >= target))
    while (g.ball.z < target && g.time < 2) g.tick(dt)
    assert.equal(g.remaining, 0)
    assert.ok(Math.abs(g.time - start - estimate) < 0.025)
    return { seconds: (g.time - start) / g.rate, ball: g.ball }
  }
  for (const flight of [0.29, 0.41]) {
    const base = receive('ma', flight)
    const slowed = receive('gojo', flight)
    assert.ok(slowed.seconds > 2 * base.seconds)
    assert.ok(Math.abs(slowed.ball.x - base.ball.x) < 0.005)
    assert.ok(Math.abs(slowed.ball.y - base.ball.y) < 0.005)
    assert.ok(Math.abs(slowed.ball.top - base.ball.top) < 0.2)
  }
})

test('a buffered stroke waits for the slowed shot and the return leaves at full speed', () => {
  const g = solo()
  g.human.x = 0
  g.remaining = 1
  g.ball = drive(blank(-0.15, 1.1, -1.6), 0.4, 1.08, 0.41, 70)
  g.samples = predict(g.ball, 1, 1).samples
  while (g.ball.z <= 0 && g.time < 1) g.tick(dt)
  const start = g.time
  g.press(1)
  g.release(1)
  while (g.receiver === 1 && g.time < 2) g.tick(dt)
  assert.ok(g.time - start > 0.34)
  assert.equal(g.receiver, -1)
  assert.equal(g.rally, 3)
  assert.equal(g.ballRate, 1)
  g.tick(dt)
  assert.equal(g.elapsed, dt)
})

function incomingDrive(g, distance) {
  live(g)
  g.human.x = 0
  g.remaining = 1
  g.ball = drive(blank(-0.15, 1.1, -1.6), 0.4, 1.08, 0.41, 70)
  g.samples = predict(g.ball, 1, 1).samples
  while (g.ball.z < g.human.z - distance && g.time < 2) g.tick(dt)
  assert.equal(g.phase, 'play')
}

test('a fresh same-side press replaces a buffered slow tap and only the new stroke is scored', () => {
  for (const online of [false, true]) for (const hand of [1, -1]) {
    const g = solo()
    g.online = online
    g.level = 2
    incomingDrive(g, 1.96)
    if (hand < 0) g.human.x = 0.62
    g.press(hand)
    g.motion = { ...neutral, up: -1, speed: 1 }
    g.release(hand)
    g.motion = { ...neutral }
    step(g, 0.10)
    g.press(-hand)
    assert.equal(g.queue.hand, hand)
    g.press(hand)
    assert.equal(g.held.start, g.time)
    assert.equal(g.queue, null)
    assert.equal(g.strokeMotion.up, 0)
    assert.equal(g.power, 0)
    step(g, 0.23)
    const power = g.power
    assert.ok(power > 0.29 && power < 0.41)
    g.release(hand)
    while (g.receiver === 1 && g.time < 2) g.tick(dt)
    assert.equal(g.human.swing.hand, hand)
    assert.equal(g.human.swing.power, power)
    assert.equal(g.rally, 3)
    assert.equal(g.ballRate, 1)
    assert.equal(g.queue, null)
  }
})

test('a millimetre of footwork cannot skip a full sample of slow flight', () => {
  for (const released of [false, true]) {
    const g = solo()
    g.online = true
    incomingDrive(g, 0.9)
    g.human.z = 2.2
    g.press(1)
    g.held.start = g.time - 0.5
    if (released) g.release(1)
    const depth = returnDepth(g, false, false, 0)
    const sample = g.samples.find(k => k.z > 1.49)
    const times = [-0.0005, 0.0005].map(offset => {
      g.human.z = sample.z + depth + offset
      const hit = predictedContact(g, g.human, 0)
      assert.ok(Math.abs(g.human.z - hit.z - depth) < 1e-6)
      assert.ok(hit.t >= g.samples[0].t)
      return timeToSample(g, hit) / g.rate
    })
    assert.ok(times[1] > times[0] && times[1] - times[0] < 0.002)
  }
})

test('the racket follows through the release window without advancing the physical strike', () => {
  for (const hand of [1, -1]) {
    const g = solo()
    g.online = true
    incomingDrive(g, 1.96)
    if (hand < 0) g.human.x = 0.62
    g.press(hand)
    let frames = 0
    while (g.receiver === 1 && g.time < 2) {
      const dz = g.human.z - g.ball.z
      if (dz <= 0.71 && dz > 0.51) {
        const incoming = prepareStroke(g)
        const pose = strokePose(g.human, 1, g.time, incoming)
        assert.ok(pose.target.distanceTo({x:g.ball.x - g.human.x, y:g.ball.y, z:-dz}) < 0.12)
        assert.ok(incoming.age < 0)
        assert.equal(g.rally, 2)
        frames++
      }
      g.tick(dt)
    }
    assert.ok(frames > 12)
    assert.equal(g.rally, 3)
    assert.ok(g.human.z - g.human.swing.z <= 0.50)
  }
})

test('the racket draws on input while a slowed ball is still too early for the forward swing', () => {
  for (const released of [false, true]) {
    const g = solo()
    incomingDrive(g, 1.96)
    assert.equal(prepareStroke(g), null)
    g.press(1)
    if (released) g.release(1)
    step(g, 0.07)
    const draw = prepareStroke(g)
    assert.ok(draw && !draw.tracking && draw.age < -0.16)
    assert.ok(strokePose(g.human, 1, g.time, draw).armWeight > 0.3)
    assert.ok(timeToSample(g, draw) > 0.32)
    step(g, 0.1)
    assert.equal(prepareStroke(g).age, -0.16)
    assert.equal(g.human.swing, null)
    assert.equal(g.remaining, 1)
    assert.equal(g.rally, 2)
  }
})

test('release meets a reachable slow drive promptly and preserves the flick through pointer decay', () => {
  for (const distance of [0.70, 0.75, 0.90]) {
    for (const direction of [-1, 1]) {
      const g = solo()
      g.level = 2
      incomingDrive(g, distance)
      const start = g.time, view = new ViewMotion()
      g.press(1)
      view.relative(0, direction * 0.24, 0)
      g.motion = view.read(0)
      g.release(1)
      while (g.receiver === 1 && g.time - start < 0.5) {
        g.motion = view.read((g.time - start) / g.rate)
        g.tick(dt)
      }
      const delay = (g.time - start) / g.rate
      if (distance === 0.70) assert.equal(delay, 0)
      if (distance === 0.75) assert.ok(delay < 0.04)
      if (distance === 0.90) assert.ok(delay > 0.105 && g.motion.up === 0)
      assert.equal(g.rally, 3)
      assert.equal(g.human.swing.brush.y, direction)
      assert.ok(g.ball.top * direction > 0)
      assert.equal(g.ballRate, 1)
      assert.equal(g.queue, null)
    }
  }
})

test('a charged held backhand keeps a recent brush through the slow approach, without auto-hitting on press', () => {
  const g = solo()
  g.level = 0
  incomingDrive(g, 1.96)
  g.human.x = 0.62
  g.press(-1)
  while (g.human.z - g.ball.z > 0.76 && g.time < 2) g.tick(dt)
  assert.equal(g.remaining, 0)
  assert.equal(g.rally, 2)
  assert.equal(g.power, 1)
  const start = g.time
  const view = new ViewMotion()
  view.relative(-0.18, 0.24, 0)
  while (g.receiver === 1 && g.time - start < 0.6) {
    g.motion = view.read((g.time - start) / g.rate)
    g.tick(dt)
  }
  assert.equal(g.motion.up, 0)
  assert.equal(g.rally, 3)
  assert.equal(g.human.swing.hand, -1)
  assert.ok(g.human.swing.brush.y > 0.7 && g.human.swing.brush.x < -0.3)
  assert.ok(g.human.z - g.ball.z > 0.48)
})

test('released brushes can be redirected on every racket and do not leak into the next rally or another seat', () => {
  for (const id of ['gojo', 'ma']) {
    const g = solo()
    g.athleteId = id
    incomingDrive(g, 1.1)
    g.motion = { ...neutral, up: 1, speed: 1 }
    g.press(1)
    g.release(1)
    Object.assign(g.motion, { up: -0.7, speed: 0.8, aim: 0.4 })
    g.tick(dt)
    Object.assign(g.motion, { up: 0, speed: 0, aim: -0.6 })
    g.tick(dt)
    assert.equal(g.strokeMotion.up, -0.7)
    assert.equal(g.strokeMotion.aim, -0.6)
    g.ready()
    assert.equal(g.strokeMotion.up, 0)
  }
  const match = new Match(['ma', 'gojo', 'ma', 'gojo'])
  incomingDrive(match.current, 1.1)
  match.input(0, { op: 'press', v: 1 })
  match.input(0, { op: 'release', v: 1, m: { ...neutral, up: .81, speed: .83 } })
  match.input(0, { op: 'motion', m: neutral })
  assert.equal(match.current.strokeMotion.up, .81)
  for (const seat of [1, 2, 3]) assert.equal(match.games[seat].strokeMotion.up, 0)
})

test('both PvP seats see the same early draw, even on a zero-power tap', () => {
  for (const first of [0, 1]) {
    const m = new Match(first ? ['ma','gojo'] : ['gojo','ma'], first)
    const g = m.current
    incomingDrive(g, 1.96)
    m.input(first, { op: 'press', v: 1 })
    m.input(first, { op: 'release', v: 1 })
    m.update(0.09)
    const poses = [first, 1 - first].map(seat => {
      const view = Object.assign(new Game(), { online: true }, JSON.parse(encodeSnapshot({}, m, seat)).state)
      view.samples = g.samples.map(k => ({ ...k, x: k.x * view.receiver, z: k.z * view.receiver }))
      assert.equal(returnDepth(view, false, false, 0), 0.72)
      return prepareStroke(view)
    })
    assert.ok(poses.every(p => p && !p.tracking && p.hand === 1 && p.age < -0.16))
    assert.equal(poses[0].age, poses[1].age)
    assert.equal(poses[0].z, -poses[1].z)
    assert.equal(g.remaining, 1)
  }
})

test('ranked six eyes leaves the receiver free to move and charge at the normal rate', () => {
  const [slow, normal] = [1, -1].map(sign => {
    const ranked = new RankedGame(2, 'test', null, 'gojo')
    const g = live(ranked.g)
    g.ball.z = sign * 1.15
    g.human.x = 0
    g.keyDown('KeyA', 0)
    g.press(1)
    ranked.update(0.075)
    return g
  })
  assert.ok(slow.elapsed < normal.elapsed * 0.5)
  assert.equal(slow.time, normal.time)
  assert.equal(slow.power, normal.power)
  assert.equal(slow.human.x, normal.human.x)
  assert.ok(slow.power > 0 && slow.human.x < 0)
})

test('PvP playback slows the same incoming shot on both seats, including a net crossing between packets', () => {
  for (const first of [0, 1]) {
    const m = new Match(first ? ['ma', 'gojo'] : ['gojo', 'ma'], first)
    const g = live(m.current)
    g.ball = { ...blank(0, 1.2, -0.02), vz: 10 }
    g.human.x = 0
    g.remaining = 1
    const views = [0, 1].map(i => {
      const playback = new Playback(), view = new Game()
      view.online = true
      Object.assign(view, playback.accept(JSON.parse(encodeSnapshot({}, m, i)), 0))
      assert.equal(view.sixEyes, false)
      playback.render(view, 75, 0.075)
      assert.ok(view.sixEyes && view.ballRate < 0.8)
      assert.ok(view.elapsed < view.time)
      return view
    })
    assert.equal(views[0].ball.z, -views[1].ball.z)
    assert.equal(views[0].ballRate, views[1].ballRate)
    assert.equal(views[0].elapsed, views[1].elapsed)
    m.update(0.075)
    assert.ok(Math.abs(g.ball.z - views[first].ball.z) < 0.04)
  }
})

test('single casts pull or push both seats, are range limited and do not steer the ball', () => {
  for (const kind of ['blue', 'red']) {
    const g = solo(), control = solo()
    for (const game of [g, control]) {
      game.receiver = -1
      game.ai.x = game.human.x = 0
      game.ai.z = -game.human.z
    }
    assert.equal(g.useGojo(kind), true)
    assert.equal(g.useGojo(kind), false)
    step(g, 0.16)
    assert.equal(g.gojo.pending.kind, kind)
    if (kind === 'red') {
      assert.equal(g.gojo.field.kind, 'red')
      assert.ok(g.gojo.field.age > 0.14)
      assert.equal(g.gojo.red, 4)
      assert.equal(g.canUseGojo('purple'), true)
    } else assert.equal(g.gojo.field, null)
    step(g, 0.44)
    step(control, 0.16)
    step(control, 0.44)
    assert.deepEqual(g.ball, control.ball)
    assert.equal(g.gojo.field.kind, kind)
    assert.equal(g.gojo.field.duration, 0.85)
    assert.equal(g.useGojo(kind), false)
    const sign = kind === 'blue' ? 1 : -1
    assert.ok(sign * (control.human.z - g.human.z) > 0.22)
    assert.ok(sign * (g.ai.z - control.ai.z) > 0.22)
    step(g, 0.20)
    assert.equal(g.gojo.field.kind, kind)
    step(g, 0.09)
    assert.equal(g.gojo.field?.kind, kind === 'blue' ? 'blue' : undefined)
    step(g, 0.19)
    assert.equal(g.gojo.field, null)

    const far = solo()
    far.receiver = -1
    far.ball.z = far.ai.z + 3.25
    far.human.z = 1.5
    const aiZ = far.ai.z
    far.useGojo(kind)
    step(far, 0.57)
    assert.equal(far.ai.z, aiZ)
    assert.ok(far.human.z >= 1.47)
  }
})

test('red at the net pushes a CPU off a wide drive but a central ball can still be reached', t => {
  t.mock.method(Math, 'random', () => 0.5)
  function driveAt(level, x, cast) {
    const g = solo()
    g.level = level
    g.ball = drive(blank(0.22, 1.07, 1.54), x, -1.02, 0.366, 74)
    g.strike(g.human, 1, 1, '正手弧圈')
    while (g.ball.z > 0 && g.time < 1) g.tick(dt)
    if (cast) g.useGojo('red')
    while (g.phase === 'play' && g.rally === 3 && g.time < 2) g.tick(dt)
    return g
  }
  for (const level of [2, 3]) {
    const ordinary = driveAt(level, -0.48, false)
    const pushed = driveAt(level, -0.48, true)
    assert.equal(ordinary.rally, 4)
    assert.equal(pushed.rally, 3)
    assert.equal(pushed.winner, 1)
    assert.ok(pushed.ai.x > ordinary.ai.x + 0.5)
    assert.equal(driveAt(level, 0, true).rally, 4)
  }
})

test('mirrored PvP receivers can step into a red drive to save the point', () => {
  function receive(caster, cast, stepIn) {
    const m = new Match(caster ? ['ma', 'gojo'] : ['gojo', 'ma'], caster)
    const shooter = live(m.current)
    shooter.ball = drive(blank(0.22, 1.07, 1.54), -0.32, -1.02, 0.366, 74)
    shooter.strike(shooter.human, 1, 1, '正手弧圈')
    m.settle()
    const g = m.current
    Object.assign(g.human, { x: 0, z: 2.04 })
    m.input(1 - caster, { op: 'press', v: 1 })
    while (g.ball.z < 0 && g.time < 1) m.update(dt / g.rate)
    if (cast) m.input(caster, { op: 'gojo', v: 'red' })
    if (stepIn) m.input(1 - caster, { op: 'down', v: 'KeyD', m: { walk: true } })
    while (g.phase === 'play' && g.rally === 3 && g.time < 2) m.update(dt / g.rate)
    return g
  }
  for (const caster of [0, 1]) {
    assert.equal(receive(caster, false, false).rally, 4)
    assert.equal(receive(caster, true, false).phase, 'point')
    assert.equal(receive(caster, true, true).rally, 4)
  }
})

test('red is spent when a second bounce ends the point inside its combo window', () => {
  for (const match of [null, new Match(['ma', 'gojo'], 0)]) {
    const g = match ? live(match.current) : solo()
    const target = match ? g.human : g.ai
    const state = match ? g.rivalGojo : g.gojo
    target.x = 0
    g.receiver = match ? 1 : -1
    g.ball = { ...blank(0.42, 0.815, g.receiver), vy: -0.6 }
    if (match) {
      match.input(1, { op: 'gojo', v: 'red' })
      advanceMatch(match, 0.14)
    } else {
      g.useGojo('red')
      step(g, 0.14)
    }
    assert.equal(g.phase, 'point')
    assert.ok(target.x < -0.005)
    assert.equal(state.field, null)
    assert.equal(state.pending, null)
    assert.equal(state.red, 4)
    assert.equal(state.blue, 0)
  }
})

test('a real drive displaces either PvP seat, while keyboard and touch can still counter it', () => {
  function receive(seat, kind, flight, key, touch) {
    const m = new Match(['gojo', 'gojo'], seat)
    const g = live(m.current)
    g.human.x = 0
    g.remaining = 1
    g.ball = drive(blank(-0.15, 1.1, -1.6), 0.4, 1.08, flight, 70)
    m.input(1 - seat, { op: 'gojo', v: kind })
    if (key) m.input(seat, { op: 'down', v: key, m: { walk: true, touch } })
    // Sample the same location on the receiver's half, regardless of
    // frame rate or the distance-dependent flight speed.
    for (let i = 0; i < 400 && g.ball.z < 1.72; i++) m.update(dt / g.rate)
    assert.ok(g.ball.z >= 1.72 && g.phase === 'play')
    return g.human
  }
  for (const seat of [0, 1]) {
    for (const flight of [0.41, 0.29]) {
      const pull = receive(seat, 'blue', flight)
      const push = receive(seat, 'red', flight)
      assert.ok(pull.x > 0.18 && pull.z < 1.56)
      assert.ok(push.x < -0.12 && push.z > 2.6)
      for (const touch of [true, false]) {
        assert.ok(receive(seat, 'blue', flight, 'KeyS', touch).z > pull.z + 0.3)
        assert.ok(receive(seat, 'red', flight, 'KeyW', touch).z < push.z - 0.3)
      }
    }
  }
})

test('the field reaches past 3 m, overcomes CPU braking and respects both table corners and court limits', () => {
  for (const kind of ['blue', 'red']) {
    const g = solo()
    g.gojo.field = { kind, age: 0.2, duration: 0.85 }
    g.receiver = -1
    g.ball = blank(0, 1, g.ai.z + 3.05)
    const start = g.ai.z
    for (let i = 0; i < 30; i++) g.move(dt)
    assert.ok(Math.abs(g.ai.z - start) > 0.005)
    g.plan = { x: 0, z: start, delay: 0, hand: 1 }
    g.elapsed = 0.2
    g.ball.z = -1
    for (let i = 0; i < 65; i++) g.move(dt)
    assert.ok((kind === 'blue' ? 1 : -1) * (g.ai.z - start) > 0.25)
    g.plan = null
    for (const [p, side] of [[g.human, 1], [g.ai, -1]]) {
      for (const dir of [-1, 1]) {
        const pull = kind === 'blue'
        Object.assign(p, { x: dir * (pull ? 1.31 : 2.72), z: side * 1.1, vx: 0, vz: 0 })
        g.ball = blank(p.x - dir, 1, p.z)
        for (let i = 0; i < 60; i++) g.move(dt)
        assert.equal(p.x, dir * (pull ? W + 0.38 : 2.85))
        Object.assign(p, { x: 0, z: side * (pull ? 1.58 : 5.47), vx: 0, vz: 0 })
        g.ball = blank(0, 1, p.z - side)
        for (let i = 0; i < 60; i++) g.move(dt)
        assert.equal(p.z, side * (pull ? 1.47 : 5.65))
      }
    }
  }
})

test('separate keys outside the combo window spend independent cooldowns and only scored points reduce them', () => {
  const events = []
  const g = solo(events)
  g.useGojo('red')
  step(g, 0.22)
  assert.equal(g.gojo.red, 4)
  assert.equal(g.useGojo('purple'), false)
  assert.equal(g.useGojo('blue'), true)
  assert.equal(g.phase, 'play')
  assert.deepEqual(events.filter(([n]) => n === 'gojo').map(([, v]) => v.kind), ['red', 'blue'])
  g.point(1, 'win')
  for (let n = 0; n <= 4; n++) {
    g.ready()
    g.ready() // replay the serve
    assert.equal(g.useGojo('blue'), false)
    live(g)
    assert.equal(g.gojo.blue, Math.max(3 - n, 0))
    assert.equal(g.gojo.red, 4 - n)
    assert.equal(g.canUseGojo('purple'), n === 4)
    g.point(1, 'win')
  }
})

test('a service let clears fields and queued casts on both seats without advancing cooldowns', () => {
  for (const match of [null, new Match(['gojo', 'gojo'], 1)]) {
    // The receiver now owns the ball, after the server's first bounce.
    if (match) match.active = 0
    const g = match ? live(match.current) : solo()
    const advance = seconds => match ? advanceMatch(match, seconds) : step(g, seconds)
    Object.assign(g, { server: -1, rally: 1, remaining: 1 })
    g.useGojo('red')
    advance(0.25)
    assert.equal(g.gojo.field.kind, 'red')
    if (match) {
      match.input(1, { op: 'gojo', v: 'blue' })
      assert.equal(g.rivalGojo.pending.kind, 'blue')
    }
    g.letServe = true
    g.ball = { ...blank(0, 0.781, 0.8), vy: -1 }
    advance(0.04)
    assert.equal(g.phase, 'point')
    assert.equal(g.warning, true)
    assert.equal(g.gojo.field, null)
    assert.equal(g.gojo.red, 4)
    if (match) {
      assert.equal(match.state(1).gojo.pending, null)
      assert.equal(match.state(1).rivalGojo.field, null)
      assert.equal(g.rivalGojo.blue, 0)
    }
    advance(3)
    assert.equal(g.phase, 'ready')
    assert.equal(g.gojo.red, 4)
    assert.equal(g.server, -1)
    assert.deepEqual((match ?? g).score, [0, 0])
  }
})

test('purple works in both orders and on a simultaneous press, debits maximums, and replays even at match point', () => {
  for (const keys of [['blue', 'red'], ['red', 'blue'], ['red', 'purple'], ['purple']]) {
    const events = []
    const g = solo(events)
    g.score = [10, 9]
    g.server = -1
    if (keys.length === 2) {
      g.useGojo(keys[0])
      step(g, 0.16)
    }
    Object.assign(g.conditions[0], { stamina: 60, morale: 45 })
    Object.assign(g.conditions[1], { stamina: 62, morale: 50 })
    const ball = { ...g.ball }
    assert.equal(g.useGojo(keys.at(-1)), true)
    assert.equal(g.useGojo('purple'), false)
    assert.equal(g.requestTimeout(), false)
    assert.equal(g.gojo.field.kind, 'purple')
    assert.deepEqual([...g.gojo.used].sort(), ['blue', 'red'])
    assert.equal(g.warning, true)
    assert.equal(g.winner, 0)
    assert.equal(g.conditions[0].stamina, 37.5)
    assert.equal(g.conditions[0].morale, 25)
    assert.ok(Math.abs(g.conditions[1].stamina - (62 - 72 * 0.6)) < 1e-6)
    assert.equal(g.conditions[1].morale, 10)
    const after = structuredClone(g.conditions)
    g.beginToss()
    step(g, 2.3)
    assert.equal(g.purpleActive, true)
    assert.deepEqual(g.ball, ball)
    step(g, 0.07)
    assert.equal(g.phase, 'ready')
    assert.equal(g.server, -1)
    assert.equal(g.gojo.field, null)
    assert.deepEqual([g.gojo.blue, g.gojo.red], [3, 4])
    assert.deepEqual(g.score, [10, 9])
    assert.deepEqual(g.series.scores, [])
    assert.deepEqual(g.conditions, after)
    assert.equal(events.filter(([name]) => name === 'point').length, 0)
    assert.deepEqual(events.filter(([name]) => name === 'gojo'), [['gojo', { mine: true, kind: 'purple' }]])
    g.reset()
    assert.deepEqual([g.gojo.blue, g.gojo.red], [0, 0])
  }
})

test('both PvP clients see mirrored clocks, casts and movement even if the inactive seat casts across a return', () => {
  for (const first of [0, 1]) {
    const m = new Match(['gojo', 'gojo'], first)
    const g = live(m.current)
    g.ball.z = L + 0.1
    const clients = [0, 1].map((i) => {
      const playback = new Playback(), ws = {}, view = new Game()
      view.online = true
      return (time) => {
        Object.assign(view, playback.accept(JSON.parse(encodeSnapshot(ws, m, i)), time))
        return { view, playback }
      }
    })
    for (const client of clients) {
      const { view } = client(0)
      assert.equal(view.sixEyes, true)
      assert.equal(view.simRate, 0.55)
      assert.equal(view.ballRate, g.ballRate)
      assert.equal(view.rate, view.simRate)
    }
    m.input(first, { op: 'gojo', v: 'red' })
    g.ball = { ...blank(0.5, 1.8, 0.15), vy: 2.5 }
    g.strike(g.human, 1, 1, '正手攻球')
    m.settle()
    assert.equal(m.active, 1 - first)
    for (const p of m.games) p.human.x = 0
    advanceMatch(m, 0.55)
    assert.ok(m.games[first].human.x < 0)
    assert.ok(m.games[1 - first].human.x > 0)
    for (const [i, client] of clients.entries()) {
      const { view, playback } = client(550)
      const mine = i === first, key = mine ? 'gojo' : 'rivalGojo'
      assert.equal(view.sixEyes, false)
      assert.equal(view.gojo.red, mine ? 4 : 0)
      assert.equal(view[key].field.kind, 'red')
      const age = view[key].field.age
      assert.ok(Math.abs(age - 0.55) < 0.02)
      assert.deepEqual(view.events.filter(([name]) => name === 'gojo'), [['gojo', { mine, kind: 'red' }]])
      playback.render(view, 565, 0.015)
      assert.ok(view[key].field.age > age)
      assert.equal(playback.snapshot[key].field.age, age)
    }
  }
})

test('late purple snapshots cannot rewind the flick on either seat or alter the replay clock', () => {
  for (const key of ['gojo', 'rivalGojo']) {
    const playback = new Playback(), view = new Game()
    const sample = (age, arrived, displayed) => {
      const field = { kind: 'purple', duration: 2.35, age }
      const state = { phase: 'point', time: age, clock: age, [key]: { field } }
      Object.assign(view, playback.accept({ state }, arrived))
      playback.render(view, displayed, 0.016)
      assert.equal(playback.snapshot[key].field.age, age)
      return view[key].field.age
    }
    const first = sample(1, 1000, 1076)
    const late = sample(1.04, 1090, 1092)
    assert.ok(late > first && late - first < 0.02)
    assert.ok(sample(1.13, 1120, 1128) > late)
    playback.accept({ state: { phase: 'ready', time: 2.35 } }, 2400)
    assert.equal(sample(0.02, 4000, 4000), 0.02)
  }
})

test('PvP purple respects seat ownership, equipment caps and the original server, and never counts twice', () => {
  for (const first of [0, 1]) {
    const m = new Match(['gojo', 'liuge'], first, [null, { blade: 'jpen' }])
    m.score = [10, 10]
    live(m.current)
    m.input(1, { op: 'gojo', v: 'purple' })
    m.input(0, { op: 'gojo', v: '__proto__' })
    assert.equal(m.current.phase, 'play')
    assert.equal(m.games[0].gojo.pending, null)
    m.input(0, { op: 'gojo', v: 'red' })
    m.input(0, { op: 'gojo', v: 'blue' })
    m.input(0, { op: 'gojo', v: 'purple' })
    m.input(1, { op: 'timeout' })
    assert.equal(m.timeout, null)
    assert.equal(m.current.purpleActive, true)
    const [a, b] = [m.state(0), m.state(1)]
    assert.deepEqual(a.gojo.field, b.rivalGojo.field)
    assert.equal(a.conditions[0].stamina, 52.5)
    assert.equal(a.conditions[1].stamina, 84 - 84 * 0.6)
    assert.equal(b.conditions[0].morale, 69 - 40)
    for (const [i, view] of [a, b].entries()) {
      assert.equal(view.winner, 0)
      assert.deepEqual(view.events.filter(([name]) => name === 'gojo'), [['gojo', { mine: i === 0, kind: 'purple' }]])
    }
    advanceMatch(m, 2.3)
    assert.equal(m.current.purpleActive, true)
    advanceMatch(m, 0.09)
    assert.equal(m.current.phase, 'ready')
    assert.deepEqual(m.score, [10, 10])
    assert.equal(m.active, first)
    assert.equal(m.state(0).gojo.red, 4)
    m.ready()
    assert.equal(m.state(0).gojo.red, 4)
    m.current.point(1, 'win')
    m.settle()
    assert.equal(m.state(0).gojo.red, 3)
  }
})

test('ranked simulation clamps exhausted seats to zero, waits for the replay, and resets between games', () => {
  const r = new RankedGame(3, 'test', null, 'gojo')
  const g = live(r.g)
  g.manong.shockNext = true
  for (const c of g.conditions) Object.assign(c, { stamina: 8, morale: 11 })
  r.input({ op: 'gojo', v: 'purple' })
  assert.equal(r.state().gojo.field.kind, 'purple')
  assert.equal(g.manong.shockNext, false)
  assert.equal(g.manong.drain, null)
  for (const c of g.conditions) assert.deepEqual([c.stamina, c.morale], [0, 0])
  g.reset(3)
  g.score = [10, 4]
  g.gojo.red = 4
  g.point(1, 'win')
  assert.equal(g.nextGame(), true)
  assert.equal(g.gojo.red, 0)
  assert.equal(g.conditions[0].stamina, 75)
})
