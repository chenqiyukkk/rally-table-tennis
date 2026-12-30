// Drive actual solo games by ordinary inputs, including skills and a range
// of frame intervals. node tests/solo-soak.mjs [matches] [seed] [--check-recaps] [--counter]
import assert from 'node:assert/strict'
import { athletes } from '../src/characters.js'
import { armShot } from '../src/striker.js'
import { normalizeEquipment, rubberNames } from '../src/equipment.js'
import { Game } from '../src/game.js'
import { advanceSolo } from '../src/court-clock.js'
import { neutral } from '../src/motion.js'
import { MatchTape } from '../src/replay.js'
import { pointIndex } from '../src/recap.js'
import { landingIndex } from '../src/landing-map.js'
import { timeToSample } from '../src/gojo.js'
import { conditionProfile } from '../src/condition.js'

const actors = Object.values(athletes)
  .filter((p) => !p.cpuOnly)
  .map((p) => p.id)
const total = Number(process.argv[2] || 12),
  start = Number(process.argv[3] || 41)
const checkRecaps = process.argv.includes('--check-recaps')
const counter = process.argv.includes('--counter')
const realRandom = Math.random
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)]
const random = () => Math.random() * 2 - 1
const from = Object.keys(rubberNames)
const results = Array.from({ length: 4 }, (_, level) => ({
  level,
  matches: 0,
  games: 0,
  points: 0,
  won: 0,
  hits: 0,
  skills: 0,
  reviews: 0,
  walks: 0,
  peak: 0,
  timeouts: 0,
  voids: 0,
  swaps: 0,
  lets: 0,
  placements: 0,
  mapped: 0,
  recaps: 0,
  inconsistent: 0,
}))

function stepReceive(g, plan, stats) {
  if (!plan || !g.samples.length) return
  const { hand, motion, k, x, z } = plan
  const left = timeToSample(g, k)
  if (g.elapsed > plan.delay && !g.recovering) {
    const press = (key, enabled) => {
      if (enabled === g.keys.has(key)) return
      if (enabled) {
        g.keyDown(key, g.time * 1000, { walk: !plan.quick })
        stats.walks++
      } else g.keyUp(key)
    }
    const p = g.human
    const dx = x - p.x - p.vx * 0.05,
      dz = z - p.z - p.vz * 0.05
    press('KeyA', dx < -0.06)
    press('KeyD', dx > 0.06)
    press('KeyW', dz < -0.06)
    press('KeyS', dz > 0.06)
    press('ShiftLeft', plan.save && left < 0.17)
    if (plan.jump && left < 0.25 && left > 0.11) {
      g.jump()
      plan.jump = false
    }
    if (!plan.pressed && left < plan.charge) {
      plan.pressed = true
      g.motion = { ...motion }
      g.press(plan.switch ? -hand : hand)
    }
    if (plan.pressed && plan.switch && left < 0.095) {
      g.press(hand)
      g.release(-hand)
      plan.switch = false
    }
    if (g.held && left < plan.release) {
      g.release(g.held.hand)
      g.motion = { ...neutral, aim: motion.aim }
    }
  }
}

function receive(g) {
  if (!g.samples.length) return null
  const desired = g.landing?.z < 0.66 ? 1.08 : 1.57
  const k = g.samples.find((s) => s.z >= desired || (s.vy < -1 && s.y < 0.83)) ?? g.samples.at(-1)
  const hand = (k.x - g.human.x) * g.direction > 0.14 ? 1 : -1
  const x = k.x - (hand === 1 ? 0.4 : -0.15) * g.direction + random() * 0.13,
    z = Math.max(1.5, k.z + 0.46)
  const motion = {
    ...neutral,
    aim: random() * 0.87,
    across: random() * 0.45,
    up: k.top < -20 ? 0.66 : random() * 0.7,
    speed: Math.random() * 0.63,
    pitch: random() * 0.35,
  }
  if (counter) {
    // Take the ball early, read the bounce, attack open space and recover.
    // Only move through the same commands available to a human.
    const open = Math.abs(g.ai.x) > 0.14 ? -Math.sign(g.ai.x) : Math.random() < 0.5 ? -1 : 1
    motion.aim = open * (0.71 + Math.random() * 0.18)
    motion.across = open * 0.13
    motion.up = k.top < -20 ? 0.73 : 0.29
    motion.speed = 0.43
    motion.pitch = 0.28
    return {
      k,
      hand,
      x,
      z,
      motion,
      delay: 0.07 + Math.random() * 0.09,
      quick: false,
      save: k.y < 0.5,
      charge: 0.24 + Math.random() * 0.11,
      release: 0.04,
      jump: k.y > 1.48 && hand === 1,
    }
  }
  return {
    k,
    hand,
    x,
    z,
    motion,
    delay: 0.06 + Math.random() * 0.18,
    quick: Math.random() < 0.23,
    save: k.y < 0.5 || Math.random() < 0.04,
    charge: 0.09 + Math.random() * 0.34,
    release: random() * 0.08,
    jump: k.y > 1.46 || Math.random() < 0.065,
    switch: g.athleteId === 'waixie' && Math.random() < 0.42,
  }
}

async function run(seed) {
  let n = seed
  Math.random = () => (n = (Math.imul(1664525, n) + 1013904223) >>> 0) / 2 ** 32
  const level = seed % 4,
    stats = results[level],
    winners = []
  let tape
  const g = new Game((name, value, contact) => {
    if (contact?.landingShot) tape?.place(contact)
    if (name === 'net' && contact) tape?.hitNet(contact)
    if (name === 'bat') stats.hits++
    if (name === 'skillCast' || name === 'gojo') stats.skills++
    if (name === 'point') winners.push(value)
  })
  g.level = level
  g.athleteId = actors[Math.floor(seed / 4) % actors.length]
  g.equipment = normalizeEquipment({
    blade: pick(['shake', 'shake', 'jpen']),
    forehand: { type: pick(from) },
    backhand: { type: pick(from) },
  })
  g.assist = Math.random() > 0.23
  g.easyServe = Math.random() > 0.11
  g.reset(seed % 16 < 4 ? pick([3, 5, 7]) : 1)
  const frame = pick([1 / 30, 1 / 60, 1 / 90, 1 / 144, 0.045, 0.065])
  let previous,
    idle = 0,
    plan,
    countdown = 0,
    steps = 0,
    reset = null,
    time = 0,
    acc = 0
  const needTape = checkRecaps || (level === 3 && seed % 8 === 3)
  tape = needTape ? new MatchTape() : null
  try {
    for (;;) {
      const seconds = frame * (1 + random() * 0.2)
      time += seconds
      const phase =
        g.phase + '/' + g.rally + '/' + !!g.timeout + '/' + g.review?.stage + '/' + !!g.purpleActive
      if (phase === previous) idle += seconds
      else {
        idle = 0
        if (g.review?.stage === 'replay') stats.reviews++
        if (g.timeout) stats.timeouts++
        if (g.purpleActive) stats.voids++
        if (g.phase === 'point' && g.warning && g.letServe) stats.lets++
        if (g.phase === 'point' && g.manong?.swapFrom) stats.swaps++
        previous = phase
      }
      assert.ok(idle < 22, 'no stroke or phase change for 22 seconds')
      assert.ok(time < 6000 * g.series.bestOf, 'match clock limit')
      if (!g.timeout && !g.review && g.diveCut == null && !g.purpleActive) {
        if (g.phase === 'ready') {
          if (reset !== g.human) {
            g.stopInput()
            reset = g.human
            g.motion = { ...neutral, aim: random() * 0.65 }
            if (g.server === 1) {
              for (let i = pick([0, 1, 2, 3]); i; i--) g.cycle(1)
              if (g.kind === 2) g.setConcealment(Math.random() < 0.4)
              if (g.striker && Math.random() < 0.45) armShot(g, 'fire')
            }
            if (Math.random() < 0.43) g.useSkill()
            if (Math.random() < 0.055) g.requestTimeout()
            countdown = Math.random() * 0.45
          }
          if (g.charging === null) g.beginToss()
          if (g.charging !== null && (countdown -= seconds) < 0) g.releaseToss()
        } else if (g.phase === 'toss') {
          if (g.server === 1) {
            if (!g.held && !g.pendingServe) {
              g.motion = {
                ...g.motion,
                up: random() * 0.87,
                across: random() * 0.61,
                speed: Math.random() * 0.72,
              }
              g.press(pick([1, 1, -1]))
            }
            if (g.held && (g.canServe || (g.easyServe && g.power > 0.43))) g.release(g.held.hand)
          } else if (g.launch.kind === 2 && !g.reviewQueued && Math.random() < 0.01) g.challenge()
        } else if (g.phase === 'play') {
          if (g.receiver === 1) {
            if (g.samples !== plan?.samples) {
              plan = { samples: g.samples, ...receive(g) }
              if (g.striker) armShot(g, pick(['drive', 'slice', 'fire']))
              if (g.gojo && Math.random() < 0.48) g.useGojo(pick(['red', 'blue', 'purple']))
            }
            if (g.phase === 'play' && plan.k) stepReceive(g, plan, stats)
          } else if (counter && !g.recovering) {
            const p = g.human
            const dx = -0.08 * g.direction - p.x - p.vx * 0.06,
              dz = 2.05 - p.z - p.vz * 0.06
            for (const [key, on] of [
              ['KeyA', dx < -0.09],
              ['KeyD', dx > 0.09],
              ['KeyW', dz < -0.09],
              ['KeyS', dz > 0.09],
              ['ShiftLeft', false],
            ]) {
              if (on && !g.keys.has(key)) g.keyDown(key, g.time * 1000, { walk: true })
              else if (!on && g.keys.has(key)) g.keyUp(key)
            }
          } else if (g.keys.size) {
            for (const key of g.keys) g.keyUp(key)
          }
        }
      } else if (g.review?.stage === 'call' && g.canChallengeServe && Math.random() < 0.2) g.challenge()
      acc = advanceSolo(g, seconds, acc, () => {
        steps++
      })
      stats.peak = Math.max(stats.peak, g.rally)
      const b = g.ball
      assert.ok(
        [b.x, b.y, b.z, b.vx, b.vy, b.vz, b.top, b.side, g.human.x, g.ai.x, g.time, g.rate].every(
          Number.isFinite,
        ),
      )
      for (const c of g.conditions) {
        assert.ok(c.morale >= 0 && c.morale <= 100)
        assert.ok(c.stamina >= 0 && c.stamina <= Math.max(100, conditionProfile(c).stamina) + 0.1)
      }
      if (tape) tape.capture(g, seconds)
      if (g.phase === 'over') {
        const points = g.score[0] + g.score[1]
        assert.equal(winners.length, points)
        assert.ok(Math.max(...g.score) >= 11 && Math.abs(g.score[0] - g.score[1]) >= 2)
        assert.deepEqual(g.score, g.series.scores.at(-1))
        if (tape) {
          tape.finish(g)
          stats.recaps++
          const report = pointIndex(tape)
          const agrees =
            report.complete &&
            report.points.length === points &&
            report.points.every((p, i) => p.won === (winners[i] === 1))
          if (!agrees) stats.inconsistent++
          if (checkRecaps) {
            assert.ok(agrees, 'recap differs from scored points')
            const landings = landingIndex(tape, report)
            stats.placements += tape.placements.length
            stats.mapped += landings.length
            if (seed % 16 < 4 || tape.spacing || tape.strokes.length > 5000) {
              const reopened = await MatchTape.open(tape.file())
              assert.deepEqual(pointIndex(reopened), report)
              if (reopened.placements.length || tape.strokes.length < 5000)
                assert.deepEqual(landingIndex(reopened, report), landings)
            }
          }
        }
        stats.games++
        stats.points += points
        stats.won += Number(g.winner === 1)
        if (g.hasNextGame) {
          winners.length = 0
          assert.ok(g.nextGame())
          assert.equal(g.server, g.series.opener)
          if (needTape) tape = new MatchTape()
        } else break
      }
    }
    assert.equal(g.series.finished, true)
    stats.matches++
  } catch (error) {
    console.error({
      seed,
      level,
      id: g.athleteId,
      equipment: g.equipment,
      phase: g.phase,
      score: g.score,
      series: g.series.scores,
      server: g.server,
      rally: g.rally,
      time,
      steps,
      cause: g.cause,
      swap: g.manong?.swapUsed,
      winners,
    })
    throw error
  }
}
try {
  for (let seed = start; seed < start + total; seed++) await run(seed)
  for (const result of results) console.log(JSON.stringify(result))
} finally {
  Math.random = realRandom
}
