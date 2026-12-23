import { test } from 'node:test'
import assert from 'node:assert/strict'
import { athlete, athletes, jpenSkill, playableId } from '../src/characters.js'
import { normalizeEquipment } from '../src/equipment.js'
import { form, freshCondition, returnForm } from '../src/condition.js'
import { Game } from '../src/game.js'
import { blank } from '../src/physics.js'
import { Match } from '../server/match.js'

const playable = Object.values(athletes).filter(a => !a.cpuOnly)

test('the six ratings share a 100-point scale, only the hell opponent has six hundreds', () => {
  for (const a of Object.values(athletes)) {
    const ratings = [a.speed, a.stamina, a.morale, a.forehand, a.backhand, a.power]
    assert.ok(ratings.every((n) => Number.isInteger(n) && n > 0 && n <= 100))
    assert.equal(
      ratings.reduce((sum, n) => sum + n),
      a.id === 'manong' ? 600 : a.id === 'gojo' ? 450 : a.skill ? 500 : 495,
    )
    if (a.id === 'gojo') assert.deepEqual(ratings, [75, 75, 75, 75, 75, 75])
  }
})

test('the hell opponent is visible but cannot occupy either player seat', () => {
  const boss = athlete('manong')
  assert.equal(boss.name, '码农')
  assert.equal(boss.cpuOnly, true)
  assert.deepEqual([boss.skill, ...boss.additionalSkills].map(s => s.name), ['泣血', '会心', '乾坤'])
  assert.equal(playableId(boss.id), 'ma')
  for (const a of playable) assert.equal(playableId(a.id), a.id)
  const g = new Game()
  g.athleteId = 'fan'
  g.athleteId = 'manong'
  assert.equal(g.athleteId, 'ma')
  assert.equal(g.conditions[0].id, 'ma')
  const match = new Match(['manong', 'manong'])
  for (const game of match.games) assert.deepEqual(game.conditions.map(c => c.id), ['ma', 'ma'])
})

test('Liu’s penhold mastery improves all six ratings and both wings only while equipped', () => {
  const pen = normalizeEquipment({ blade: 'jpen' })
  const shake = normalizeEquipment()
  const base = athlete('liuge')
  const boosted = athlete('liuge', pen)
  assert.equal(base.skill, jpenSkill)
  assert.ok(jpenSkill.passive)
  assert.equal(boosted.speed, 100)
  for (const key of ['speed', 'stamina', 'morale', 'forehand', 'backhand', 'power']) {
    assert.equal(boosted[key], base[key] + 3, key)
  }
  for (const a of Object.values(athletes)) {
    assert.deepEqual(athlete(a.id, shake), a)
    if (a.id !== 'liuge') assert.deepEqual(athlete(a.id, pen), a)
  }

  const g = new Game()
  g.athleteId = 'liuge'
  const standard = g.conditions[0]
  g.equipment = pen
  const active = g.conditions[0]
  assert.equal(g.useSkill(), false)
  assert.equal(active.stamina, boosted.stamina)
  assert.equal(active.morale, boosted.morale)
  assert.ok(form(active).speed > form(standard).speed)
  for (const hand of [1, -1]) {
    const label = hand > 0 ? '正手攻球' : '直板反手攻'
    const before = returnForm(standard, hand, 1, label)
    const after = returnForm(active, hand, 1, label)
    assert.ok(after.strength > before.strength && after.spin > before.spin && after.spread < before.spread)
  }
  active.stamina -= 10
  g.equipment = normalizeEquipment({ blade: 'jpen', forehand: { type: 'short' } })
  assert.equal(g.conditions[0].stamina, boosted.stamina - 10)
  g.reset()
  assert.deepEqual(g.conditions[0], freshCondition(boosted))
  g.equipment = shake
  assert.deepEqual(g.conditions[0], freshCondition(base))
})

test('the chosen hand changes precision and spin independently of attack power', () => {
  for (const a of Object.values(athletes)) {
    const c = freshCondition(a)
    const strong = a.forehand > a.backhand ? 1 : -1
    const best = returnForm(c, strong, 1, '扣杀')
    const other = returnForm(c, -strong, 1, '扣杀')
    if (a.id === 'manong' || a.id === 'gojo') assert.deepEqual(best, other)
    else assert.ok(best.quality > other.quality && best.spread < other.spread && best.spin > other.spin)
    assert.equal(best.strength, other.strength)
    for (const label of ['摆短', '劈长', '搓球', '削球', '放高球', '正手挡球', '反手挡球']) {
      assert.equal(returnForm(c, strong, 0.6, label).strength, form(c, 0.6).strength)
    }
    const full = best.strength / form(c, 1).strength - 1
    const half = returnForm(c, strong, 0.5, '正手攻球').strength / form(c, 0.5).strength - 1
    assert.ok(Math.abs(full - 4 * half) < 1e-9)
    assert.ok(Math.abs(full - (a.power - 85) * 0.0045) < 1e-9)
  }
})

function prepare(g, hand, side = 1) {
  const p = side === 1 ? g.human : g.ai
  g.phase = 'play'
  g.receiver = side
  g.remaining = 0
  p.x = 0
  const x = (hand === 1 ? 0.404 : -0.156) * (side === 1 ? g.direction : 1)
  g.ball = { ...blank(x * side, 1.26, p.z - side * 0.34), vz: 4 * side }
  g.samples = [{ ...g.ball, z: 2 * side }]
  if (side === 1) g.queue = { hand, power: 1 }
  else g.plan = { hand, delay: 0 }
}

test('match returns use the striking seat and final hand, training stays neutral', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  const m = new Match(['ma', 'waixie'])
  for (const g of m.games) {
    prepare(g, -1)
    g.tryReturn()
    assert.equal(g.ball.top, 139 * returnForm(freshCondition(athletes[g.athleteId]), -1, 1, '反手弧圈').spin)
  }
  const g = new Game()
  prepare(g, -1, -1)
  g.tryReturn()
  const input = g.ai.swing.power
  assert.equal(
    g.ball.top,
    (22 + input * 117) * returnForm(freshCondition(athletes.fan), -1, input, g.last).spin,
  )
  for (const a of playable) {
    const drill = new Game()
    drill.training = true
    drill.athleteId = a.id
    prepare(drill, 1)
    drill.tryReturn()
    assert.equal(drill.ball.top, 139)
  }
})

// Identical feeds on both wings, offset from the sweet spot and aimed near
// the sideline. This measures shot outcomes, not player or match win rates.
test('off-centre drives reward each specialist while keeping every wing playable', (t) => {
  let seed
  t.mock.method(Math, 'random', () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  })
  for (const a of playable) {
    const totals = [1, -1].map((hand) => {
      let landed = 0
      for (let n = 1; n <= 500; n++) {
        seed = Math.imul(n, 324857053)
        const g = new Game()
        g.athleteId = a.id
        prepare(g, hand)
        g.ball.x += g.direction * hand * (Math.random() > 0.5 ? 1 : -1) * (0.15 + 0.2 * Math.random())
        g.ball.y = 0.95 + Math.random() * 0.45
        g.ball.z = g.human.z - (0.26 + Math.random() * 0.16)
        g.ball.vz = Math.random() * 6 + 5
        g.ball.side = g.direction * (Math.random() - 0.5) * 80
        g.motion.aim = g.direction * (Math.random() > 0.5 ? 1 : -1) * (0.8 + Math.random() * 0.2)
        g.queue.power = 0.55 + 0.45 * Math.random()
        g.tryReturn()
        assert.ok(g.human.swing)
        if (g.landing) landed++
      }
      return landed
    })
    assert.ok(Math.min(...totals) >= 400, a.name)
    // Equal ratings give identical returnForm above. The two contact
    // offsets and reaches still differ, so allow one percentage point.
    if (a.forehand === a.backhand) assert.ok(Math.abs(totals[0] - totals[1]) <= 5, a.name)
    else assert.equal(Math.sign(totals[0] - totals[1]), Math.sign(a.forehand - a.backhand), a.name)
    t.diagnostic(a.name + '　正手 ' + totals[0] + '/500　反手 ' + totals[1] + '/500')
  }
})
