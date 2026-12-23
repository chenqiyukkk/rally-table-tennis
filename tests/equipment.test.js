import test from 'node:test'
import assert from 'node:assert/strict'
import { athletes } from '../src/characters.js'
import { Game, overTable } from '../src/game.js'
import { equippedServe, faceFor, longPipsLabel, normalizeEquipment, rubberNames } from '../src/equipment.js'
import { neutral, serviceStroke } from '../src/motion.js'
import { predictedContact, prepareStroke, strokePose } from '../src/capture.js'
import { blank, dt } from '../src/physics.js'
import { Tutorial } from '../src/tutorial.js'

const kit = (type, blade = 'shake') => normalizeEquipment({ blade, forehand: { type }, backhand: { type } })
function hit(
  equipment,
  hand,
  {
    top = 0,
    side = 0,
    power = 0.58,
    up = 0,
    across = 0,
    y = 1.1,
    vz = 5,
    z = 1.56,
    pz = 2,
    jump = false,
    id = 'ma',
    serve = false,
  } = {},
) {
  const g = new Game()
  g.athleteId = id
  g.equipment = equipment
  Object.assign(g.human, { x: 0, z: pz, jumpAt: jump ? -0.23 : null })
  g.phase = 'play'
  g.receiver = 1
  g.remaining = 0
  g.rally = serve ? 1 : 2
  if (serve) {
    g.launch = { stroke: {} }
    g.landing = { z: 1.18 }
  }
  g.ball = { ...blank(g.direction * (hand > 0 ? 0.404 : -0.156), y, z), vz, top, side }
  g.samples = [{ ...g.ball, t: 0.01 }]
  g.queue = { hand, power }
  g.motion = { ...neutral, up, across }
  g.tryReturn()
  return g
}
const types = Object.keys(rubberNames)
const jp = kit('inverted', 'jpen')
const shake = kit('inverted')

test('a single sheet is enforced and a color never changes simulation', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const equipment = normalizeEquipment({
    blade: 'jpen',
    forehand: { type: 'short', color: '#1D2e3A' },
    backhand: { type: 'long' },
  })
  assert.equal(equipment.backhand, null)
  assert.equal(faceFor(equipment, -1), equipment.forehand)
  assert.equal(equipment.forehand.color, '#1d2e3a')
  assert.deepEqual(hit(equipment, -1).ball, hit(kit('short', 'jpen'), -1).ball)
  const mixed = normalizeEquipment({ forehand: { type: 'short' }, backhand: { type: 'long' } })
  assert.equal(longPipsLabel(mixed), '反手长胶')
  assert.equal(longPipsLabel(mixed, 1), '')
  assert.equal(longPipsLabel(mixed, -1), '长胶')
  assert.equal(longPipsLabel(kit('long', 'jpen')), '长胶')
  for (const hand of [1, -1]) {
    const options = { top: 114, side: 63, power: 0.23 }
    assert.deepEqual(
      hit(mixed, hand, options).ball,
      hit(kit(hand === 1 ? 'short' : 'long'), hand, options).ball,
    )
  }
})

test('flat hits, active brushing and incoming spin are differentiated before and after the bounce', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const [inv, short, medium, long] = types.map((type) => hit(kit(type), 1).ball)
  assert.ok(inv.top > short.top && short.top > medium.top && medium.top > long.top)
  assert.ok(-medium.vz > -short.vz && -short.vz > -inv.vz && -inv.vz > -long.vz)
  assert.ok(inv.vy > short.vy && short.vy > medium.vy)
  const block = (top, side) => hit(kit('long', 'jpen'), -1, { power: 0.24, top, side })
  const upper = block(120, 50),
    lower = block(-106, -50),
    flat = block(0, 0)
  assert.deepEqual([flat.ball.top, flat.ball.side], [0, 0])
  assert.equal(flat.spin, '不转')
  assert.ok(flat.landing)
  for (const g of [upper, lower]) {
    assert.equal(g.last, '反手推挡')
    assert.deepEqual(g.ball, flat.ball)
    assert.deepEqual(g.landing, flat.landing)
  }
  const across = hit(kit('long', 'jpen'), -1, { top: 140, power: 0.24, across: 0.68 })
  assert.equal(across.ball.top, 0)
  assert.ok(across.ball.side > 0)
  const lift = hit(kit('long', 'jpen'), -1, { side: 130, power: 0.24, up: 0.68 })
  assert.equal(lift.ball.side, 0)
  assert.ok(lift.ball.top > 0)
  const brush = types.map((type) => hit(kit(type), 1, { power: 0.85, up: 0.84, across: 0.52 }))
  for (let i = 1; i < brush.length; i++) {
    assert.ok(brush[i - 1].ball.top > brush[i].ball.top)
    assert.ok(brush[i - 1].ball.side > brush[i].ball.side)
  }
})

test('long pips ignore both spin axes throughout a rally without suppressing an active brush', t => {
  t.mock.method(Math, 'random', () => 0.72)
  for (const hand of [1, -1]) {
    const racket = normalizeEquipment({ [hand === 1 ? 'forehand' : 'backhand']: { type: 'long' } })
    for (const shot of [
      { power: 0.23 }, { power: 0.58 }, { power: 0.85, up: 0.83, across: -0.65 },
      { power: 0.75, up: -0.91 }, { power: 0.65, jump: true, y: 1.44, z: 1.59 },
    ]) {
      const flat = hit(racket, hand, shot)
      assert.equal(flat.rally, 3)
      if (shot.across) assert.ok(flat.ball.top > 0 && flat.ball.side < 0)
      if (shot.up < 0) assert.ok(flat.ball.top < 0)
      for (const [top, side] of [[360, 0], [-220, 0], [0, 250], [225, -180], [-190, 200]]) {
        const g = hit(racket, hand, { ...shot, top, side })
        assert.equal(g.last, flat.last)
        assert.equal(g.spinFault, '')
        assert.deepEqual(g.ball, flat.ball)
        assert.deepEqual(g.landing, flat.landing)
      }
    }
  }
})

test('penhold boosts a forehand drive but never turns a jump or long serve into a backhand loop or flick', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const loop = { power: 0.8, up: 0.76 }
  const fh = hit(jp, 1, loop),
    stock = hit(shake, 1, loop)
  assert.ok(-fh.ball.vz > -stock.ball.vz * 1.08 && fh.ball.top > stock.ball.top)
  for (const { id, cpuOnly } of Object.values(athletes)) {
    if (cpuOnly) continue
    for (const [args, overTable] of [
      [{ pz: 1.54, z: 1.11 }, true],
      [{ pz: 1.54, z: 1.11, serve: true }, true],
      [{ jump: true, y: 1.44, z: 1.59 }, false],
      [{ pz: 2.66, z: 2.26 }, false],
    ]) {
      const g = hit(jp, -1, { ...args, ...loop, id })
      const attack = id === 'liuge' && !overTable
      assert.equal(g.last, attack ? '直板反手攻' : '反手推挡', id)
      assert.ok(attack ? g.ball.top > 40 : g.ball.top < 40, id)
    }
    assert.equal(hit(jp, -1, { up: -0.7, power: 0.78, id }).last, '削球')
    assert.equal(hit(jp, -1, { up: -0.5, power: 0.25, id }).last, '搓球')
  }
  assert.equal(hit(shake, -1, { ...loop, pz: 1.54, z: 1.11, serve: true }).last, '拧拉冒高')
  assert.equal(hit(shake, -1, { ...loop, pz: 1.54, z: 1.11 }).last, '反手拧拉')
})

test('Liu can switch from a block to an attack at 55% on every Japanese penhold rubber', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const id = 'liuge'
  for (const type of types) {
    const racket = kit(type, 'jpen')
    const block = hit(racket, -1, { id, power: 0.549 })
    const attack = hit(racket, -1, { id, power: 0.55 })
    assert.equal(block.last, '反手推挡')
    assert.equal(attack.last, '直板反手攻')
    assert.ok(-attack.ball.vz > -block.ball.vz && attack.ball.top > block.ball.top, type)
    assert.ok(attack.landing && attack.landing.z < 0, type)
  }
  assert.equal(hit(shake, -1, { id, power: 0.55 }).last, '反手快拨')
  assert.equal(hit(shake, -1, { id, up: 0.76, pz: 1.54, z: 1.11 }).last, '反手拧拉')
})

test('Liu and ordinary penholders prepare the same shot they will play', () => {
  const g = new Game()
  Object.assign(g, {
    equipment: jp,
    phase: 'play',
    receiver: 1,
    queue: { hand: -1, power: 0.83 },
    elapsed: 0,
  })
  Object.assign(g.human, { x: 0, z: 1.54 })
  g.motion.up = 0.84
  g.samples = [{ ...blank(-0.14, 1.02, 1.1), t: 0.09 }]
  const prepared = prepareStroke(g)
  assert.equal(prepared.label, '反手推挡')
  g.athleteId = 'liuge'
  assert.equal(prepareStroke(g).label, '反手推挡')
  g.human.z = 2
  g.samples[0].z = 1.56
  const attack = prepareStroke(g)
  assert.equal(attack.label, '直板反手攻')
  g.queue.power = 0.54
  assert.equal(prepareStroke(g).label, '反手推挡')
  const finish = (label) => strokePose(g.human, 1, 0, { ...prepared, age: 0.12, label }, 1, true)
  assert.ok(finish(attack.label).target.y > finish(prepared.label).target.y + 0.18)
})

test('Liu’s held backhand hint and windup agree with contact on both sides of the table cutoff', () => {
  for (const [z, label] of [[1.58, '反手推挡'], [1.67, '直板反手攻']]) {
    const g = new Tutorial(undefined, jp)
    g.athleteId = 'liuge'
    g.next(2)
    g.feed()
    g.human.z = z
    g.press(-1)
    for (let i = 0; i < 90; i++) g.tick(dt)
    assert.ok(g.power >= 0.55)
    const future = predictedContact(g, g.human, 0, g.elapsed)
    assert.equal(overTable(future), label === '反手推挡')
    assert.equal(prepareStroke(g).label, label)
    for (let i = 0; i < 90 && g.receiver === 1; i++) g.tick(dt)
    assert.equal(g.last, label)
  }
})

test('only a held backhand off the table anticipates the remaining charge before contact', () => {
  for (const [over, release, label] of [
    [false, false, '直板反手攻'],
    [false, true, '反手推挡'],
    [true, false, '反手推挡'],
  ]) {
    const g = new Game()
    Object.assign(g, { athleteId: 'liuge', equipment: jp, phase: 'play', receiver: 1, remaining: 1, rally: 2 })
    Object.assign(g.human, { x: 0, z: over ? 1.54 : 2 })
    const contact = { ...blank(-0.156, 1.1, over ? 1.1 : 1.65), vz: 5, t: 0.28 }
    g.samples = [contact]
    g.press(-1)
    g.time = g.elapsed = 0.2
    assert.ok(g.power < 0.55)
    if (release) g.release(-1)
    assert.equal(prepareStroke(g).label, label)
    g.time = g.elapsed = contact.t
    g.ball = contact
    g.remaining = 0
    g.tryReturn()
    assert.equal(g.last, label)
  }
})

test('the selected serving hand determines the actual spin and the HUD prediction for every rubber', () => {
  for (const hand of [1, -1])
    for (const blade of ['shake', 'jpen']) {
      let previous = Infinity
      for (const type of types) {
        const g = new Game()
        g.equipment = normalizeEquipment({
          blade,
          [hand === 1 || blade === 'jpen' ? 'forehand' : 'backhand']: { type },
        })
        Object.assign(g, {
          server: 1,
          launch: { kind: 0, height: 0.79 },
          pendingServe: { hand },
          ball: blank(0, 1.135, 1.54),
        })
        Object.assign(g.motion, { up: -0.72, across: 0.46, speed: 0.55 })
        const preview = equippedServe(
          g.equipment,
          serviceStroke(0, 0.6, 0.79, g.ball.y, g.motion, hand, g.direction),
        )
        g.launchServe(0.6)
        assert.equal(g.ball.top, preview.top)
        assert.equal(g.ball.side, preview.side)
        assert.ok(g.landing && g.landing.z < 0)
        const spin = Math.hypot(g.ball.top, g.ball.side)
        assert.ok(spin < previous)
        previous = spin
      }
    }
})
