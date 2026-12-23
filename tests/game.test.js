import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, contact, technique } from '../src/game.js'
import { serviceStroke, styles, neutral } from '../src/motion.js'
import { dt, blank, placeServe, predict, advance, fly, drive, H, R } from '../src/physics.js'

test('any toss can be challenged once, only two failed reviews per player, no time advances', (t) => {
  t.mock.method(Math, 'random', () => 0.8)
  const g = new Game()
  g.server = -1
  for (const kind of [0, 3, 1]) {
    g.ready()
    g.cpuStyle = kind
    assert.equal(g.canChallengeServe, false)
    g.start()
    if (kind === 1) {
      assert.equal(g.challenge(), false)
      break
    }
    assert.equal(g.challenge(), true)
    assert.equal(g.challenge(), false)
    while (g.phase === 'toss') g.tick(dt)
    const frozen = structuredClone([g.time, g.ball, g.score, g.human, g.ai])
    assert.equal(g.review.stage, 'replay')
    assert.equal(g.challenge(), false)
    g.press(1)
    g.jump()
    for (let i = 0; i < 4000 && g.review; i++) g.tick(dt)
    assert.equal(g.review, null)
    assert.deepEqual([g.time, g.ball, g.score, g.human, g.ai], frozen)
    assert.deepEqual(g.credits, [kind === 0 ? 1 : 0, 2])
    assert.equal(g.canChallengeServe, false)
    assert.equal(g.phase, 'play')
  }
})

test('net tape and table edge produce physical grazing events', () => {
  const net = {...blank(0, 0.922, 0.01), vz:-4}
  assert.equal(advance(net,dt),'clipnet')
  assert.ok(Math.abs(net.vz)<4)
  const edge = {...blank(0.759,H+R+0.002,0.5),vy:-1.6}
  assert.equal(advance(edge,dt),'edge')
  assert.ok(edge.vx>0 && edge.vy>0)
})

test('four service styles produce two bounces on either side across toss, charge, aim and depth', () => {
  for (const s of [-1, 1])
    for (const kind of styles.keys())
      for (const z of [1.43, 1.58, 1.86, 2.03])
        for (const height of [0.22, 0.8, 1.64])
          for (const aim of [-0.75, 0, 0.75])
            for (const charge of [0, 0.23, 0.55, 0.85, 1]) {
              const stroke = serviceStroke(kind, charge, height, 1.13, { ...neutral, aim })
              const p = (kind === 1 ? 0.03 : -0.57) + styles[kind].offset
              const b = placeServe(blank(p * s, 1.13, z * s), stroke.aim * s, stroke)
              const { landing } = predict(b, -s, 2)
              const tag = JSON.stringify({ s, kind, z, aim, height, charge })
              assert.ok(landing && landing.z * s < 0, tag)
              assert.ok(Math.abs(landing.x - stroke.aim * s) < 0.075, tag)
              assert.ok(Math.abs(landing.z + stroke.depth * s) < 0.09, tag)
            }
})

test('drag, Magnus force, table bounce and net interception', () => {
  const a = { ...blank(0, 1, 1), vz: -5 }
  const top = { ...a, top: 100 },
    cut = { ...a, top: -100 },
    side = { ...a, side: 100 }
  for (const b of [a, top, cut, side]) fly(b, 0.02)
  assert.ok(top.y < a.y && a.y < cut.y && side.x < 0 && Math.abs(a.vz) < 5)
  assert.equal(advance({ ...blank(0, 0.88, 0.01), vz: -4 }, dt), 'net')
  const b = { ...blank(0.1, H + R + 0.002, 0.8), vy: -1.5 }
  assert.equal(advance(b, dt), 'table')
  assert.ok(b.vy > 0 && b.vy < 1.5)
  assert.equal(advance({ ...blank(1, H + R + 0.002, 0.8), vy: -1.5 }, dt), 'long')
})

test('backhand has a real reach limit, footwork restores a high-quality stroke', () => {
  const p = new Game().human
  p.x = 0
  const b = blank(0.47, 1.12, 1.6)
  assert.ok(!contact(p, b, 1, -1).valid)
  assert.ok(contact(p, b, 1, 1).fit > 0.9)
  p.x = 0.62
  assert.ok(contact(p, b, 1, -1).valid && contact(p, b, 1, -1).fit > 0.95)
  p.vx = 3
  assert.ok(contact(p, b, 1, -1).fit < 0.8)
})

test('double tap and hold enables crossover and fast retreat, with limits on movement', () => {
  const g = new Game()
  g.server = -1
  g.ready()
  g.keyDown('KeyA', 0)
  g.keyUp('KeyA')
  g.keyDown('KeyA', 175)
  for (let i = 0; i < 70; i++) g.tick(dt)
  assert.equal(g.step, '交叉步')
  assert.ok(g.human.vx < -3.5 && g.human.cross)
  g.keys.delete('KeyA')
  g.keyDown('KeyS', 600)
  g.keyUp('KeyS')
  g.keyDown('KeyS', 750)
  for (let i = 0; i < 70; i++) g.tick(dt)
  assert.equal(g.step, '快速退台')
  assert.ok(g.human.z > 2.6)
  g.keys.delete('KeyS')
  g.keyDown('KeyW', 1200)
  g.keyUp('KeyW')
  g.keyDown('KeyW', 1380)
  for (let i = 0; i < 220; i++) g.tick(dt)
  assert.equal(g.step, '上步抢攻')
  assert.ok(g.human.z > 1.37 && g.human.z < 1.6)
})

function stroke(hand, power, near = true) {
  const g = new Game()
  g.human.z = near ? 1.54 : 2.79
  g.human.x = 0
  g.phase = 'play'
  g.receiver = 1
  g.remaining = 0
  g.ball = { ...blank(hand === 1 ? 0.39 : -0.15, 0.98, g.human.z - 0.46), vz: 4, top: -32 }
  g.samples = [{ ...g.ball }]
  g.press(hand)
  g.time += power * 0.59 * g.pace
  g.release(hand)
  return g
}
test('mouse duration selects a genuine touch, long push, flick or banana flick', () => {
  const short = stroke(-1, 0.1),
    push = stroke(-1, 0.36),
    flick = stroke(-1, 0.7)
  assert.equal(short.last, '摆短')
  assert.equal(push.last, '劈长')
  assert.equal(flick.last, '反手拧拉')
  assert.equal(stroke(1, 0.7).last, '正手挑打')
  assert.ok(short.ball.top < 0 && flick.ball.top > 0 && Math.abs(flick.ball.side) > 60)
  assert.ok(short.landing.z > -0.65 && push.landing.z < -0.7)
})
test('long-distance lob, chop and counter-loop have different arcs and spin', () => {
  const lob = stroke(1, 0.15, false),
    chop = stroke(1, 0.46, false),
    counter = stroke(1, 0.98, false)
  assert.equal(lob.last, '放高球')
  assert.equal(chop.last, '削球')
  assert.equal(counter.last, '远台反拉')
  assert.ok(lob.ball.vy > counter.ball.vy && counter.ball.top > 120 && chop.ball.top < 0)
  assert.equal(technique(2.1, false, 1, 0.7, true, 0), '扣杀')
  assert.equal(technique(2.1, false, -1, 0.55, false, -40), '反手拉下旋')
})
test('high drives clear the net and land at the requested target', () => {
  for (const spin of [-42, 0, 85, 147]) {
    const b = drive(blank(0.35, 1.1, 1.55), -0.53, -1, 0.32, spin, 30)
    const result = predict(b, -1, 1)
    assert.ok(Math.abs(result.landing.z + 1) < 0.045 && Math.abs(result.landing.x + 0.53) < 0.04)
  }
})
test('no volley before bounce, missing the second bounce loses the rally', () => {
  const g = new Game()
  g.phase = 'play'
  g.receiver = 1
  g.remaining = 1
  g.human.x = 0
  g.human.z = 1.53
  g.ball = { ...blank(0.3, 0.914, 1.1), vz: 0.45, vy: -1 }
  g.samples = []
  g.press(1)
  g.tryReturn()
  assert.equal(g.rally, 0)
  g.held = null
  for (let i = 0; i < 300 && g.phase === 'play'; i++) g.tick(dt)
  assert.equal(g.cause, '二跳未接')
  assert.deepEqual(g.score, [0, 1])
})
test('a short backspin serve requires stepping in, then the same button can touch or flick', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const action of ['no-step', '摆短', '反手拧拉']) {
    const g = new Game()
    g.server = -1
    g.ready()
    g.start()
    // Get behind the curved serve so the ball reaches the backhand sweet spot.
    g.human.x = 0.39
    if (action !== 'no-step') g.keys.add('KeyW')
    let received = false
    for (let i = 0; i < 720 && g.phase !== 'point' && g.rally < 2; i++) {
      if (!received && g.rally === 1 && g.elapsed > (action === '反手拧拉' ? 0.46 : 0.83)) {
        received = true
        g.press(-1)
        if (action === '摆短') g.release(-1)
      }
      g.tick(dt)
    }
    if (action === 'no-step') assert.deepEqual(g.score, [0, 1])
    else {
      assert.equal(g.rally, 2)
      assert.equal(g.last, action)
      assert.ok(g.ball.vz < 0 && g.landing)
    }
  }
})

test('serve rotates after two points and every point at deuce, win by two', () => {
  const g = new Game()
  g.point(1, '')
  assert.equal(g.server, 1)
  g.point(-1, '')
  assert.equal(g.server, -1)
  for (let i = 0; i < 9; i++) {
    g.point(1, '')
    g.point(-1, '')
  }
  assert.equal(g.server, 1)
  g.point(1, '')
  assert.equal(g.phase, 'point')
  assert.equal(g.server, -1)
  g.point(-1, '')
  assert.equal(g.server, 1)
  g.point(-1, '')
  g.point(-1, '')
  assert.equal(g.phase, 'over')
  assert.equal(g.winner, -1)
  g.start()
  assert.deepEqual(g.score, [0, 0])
  assert.equal(g.phase, 'ready')
})
