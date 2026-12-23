import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Match } from '../server/match.js'
import { Game } from '../src/game.js'
import { Playback } from '../src/playback.js'
import { blank, dt } from '../src/physics.js'
import { canEmote, emotes, normalizeWheel, shoutDuration } from '../src/emotes.js'

const input = (match, seat, op, v) => match.input(seat, { op, v })
function step(match, seconds) {
  while (seconds > 1e-8) {
    const step = Math.min(seconds, .02)
    match.update(step)
    seconds -= step
  }
}

test('ten distinct voice files and no more than four unique actions per seat', () => {
  const ids = Object.keys(emotes)
  assert.equal(ids.length, 10)
  const sounds = ids.map(id => readFileSync(new URL('../assets/voice-' + id + '.mp3', import.meta.url)).toString('base64'))
  assert.equal(new Set(sounds).size, 10)
  assert.deepEqual(normalizeWheel(), ['beckon', 'groove', 'crown', 'spin'])
  assert.deepEqual(normalizeWheel(['dab', 'dab', null, 'heart', 'spin']), ['dab', null, null, 'heart'])
  assert.deepEqual(normalizeWheel(['__proto__', ['dab'], 2, 'constructor']), [null, null, null, null])
  const m = new Match(undefined, 1, [], [['bow', 'flex', 'listen', 'dab', 'heart'], []])
  for (const id of ['heart', 'groove', '__proto__', [], null, undefined, 0]) input(m, 0, 'emote', id)
  input(m, 1, 'emote', 'spin')
  assert.equal(m.state(0).human.emote, null)
  assert.equal(m.state(0).ai.emote, null)
  assert.equal(canEmote(new Game()), false)
  const original = { ...m.current.ball }
  input(m, 0, 'emote', 'flex')
  step(m, 0.56)
  assert.deepEqual(m.current.ball, original)
  assert.deepEqual(m.state(0).human.emote, m.state(1).ai.emote)
  assert.ok(Math.abs(m.state(1).ai.emote.age - 0.56) < 1e-8)
  step(m, emotes.flex.duration - 0.55)
  assert.equal(m.state(1).ai.emote, null)
})

test('the first stroke interrupts only its owner, on serve and when preselecting a receive', () => {
  for (const i of [0, 1]) {
    const m = new Match(undefined, i)
    input(m, i, 'emote', 'crown')
    input(m, 1 - i, 'emote', 'spin')
    input(m, i, 'charge')
    assert.equal(m.state(i).human.emote, null)
    assert.equal(m.state(i).ai.emote.id, 'spin')
    input(m, i, 'emote', 'spin')
    assert.equal(m.state(i).human.emote, null)
    input(m, i, 'toss')
    input(m, 1 - i, 'press', -1)
    input(m, 1 - i, 'emote', 'groove')
    assert.equal(m.receiveHand, -1)
    assert.equal(m.state(i).ai.emote, null)
    input(m, i, 'press', 1)
    step(m, 0.59)
    assert.equal(m.active, 1 - i)
    assert.equal(m.current.held.hand, -1)
    input(m, i, 'emote', 'beckon')
    assert.equal(m.state(1 - i).ai.emote.id, 'beckon')
    input(m, i, 'press', 1)
    assert.equal(m.state(1 - i).ai.emote, null)
  }
})

test('a local windup suppresses in-flight frames but not the next use of the same emote', () => {
  const playback = new Playback(), m = new Match()
  input(m, 0, 'emote', 'spin')
  const state = structuredClone(m.state(0))
  const g = { ...playback.accept({ state }, 100), rate: .55 }
  playback.render(g, 140, .04)
  assert.equal(g.human.emote.age, .04)
  assert.equal(state.human.emote.age, 0)
  playback.interruptEmote(g)
  assert.equal(g.human.emote, null)
  assert.equal(playback.accept({ patch: { human: state.human } }, 150).human.emote, null)
  step(m, .4)
  input(m, 0, 'emote', 'spin')
  assert.equal(playback.accept({ patch: { human: m.state(0).human } }, 540).human.emote.seq, 2)
})

test('大左 clears held and queued returns, including jump swings, then hits normally after the last call', () => {
  for (const hand of [-1, 1]) for (const release of [false, true]) {
    const g = new Game()
    g.athleteId = 'dazuo'
    const ball = { ...blank(hand === 1 ? -.4 : .16, 1.1, 1.72), vz: 4 }
    Object.assign(g, {phase:'play', rally:2, remaining:1, receiver:1, ball, samples:[ball], elapsed:0})
    g.human.x = 0
    g.press(hand)
    if (release) g.release(hand)
    assert.ok(release ? g.queue : g.held)
    assert.equal(g.useSkill(), true)
    g.remaining = 0
    g.press(hand)
    g.release(hand)
    g.tryReturn()
    assert.equal(g.held, null)
    assert.equal(g.queue, null)
    assert.equal(g.rally, 2)
    assert.ok(g.jump())
    g.press(hand)
    assert.equal(g.human.airSwing, null)
    g.ready()
    while (g.shouting) g.tick(dt)
    assert.ok(g.skillActive)
    Object.assign(g, {phase:'play', rally:2, remaining:0, receiver:1, ball, samples:[ball]})
    g.human.x = 0
    g.press(hand)
    g.release(hand)
    assert.equal(g.rally, 3)
  }
})

test('shouting stops automatic serves and cannot charge or prepare a return across seats', () => {
  const solo = new Game()
  solo.athleteId = 'dazuo'
  solo.start()
  solo.press(1)
  solo.release(1)
  assert.ok(solo.pendingServe)
  solo.useSkill()
  assert.equal(solo.pendingServe, null)
  for (let i = 0; i < 500 && solo.phase === 'toss'; i++) solo.tick(dt)
  assert.equal(solo.rally, 0)
  assert.deepEqual(solo.score, [0, 1])
  const m = new Match(['dazuo','dazuo'])
  input(m, 0, 'charge')
  input(m, 0, 'toss')
  input(m, 1, 'press', 1)
  assert.equal(m.receiveHand, 1)
  input(m, 1, 'skill')
  input(m, 1, 'press', -1)
  assert.equal(m.receiveHand, null)
  input(m, 0, 'press', 1)
  step(m, .6)
  assert.equal(m.active, 1)
  assert.equal(m.current.held, null)
  assert.ok(m.current.shouting)
  assert.equal(m.state(0).ai.shoutAge, m.state(1).human.shoutAge)
  input(m, 1, 'emote', 'spin')
  assert.equal(m.current.human.emote, null)
})

test('a point break and tactical timeout allow both shouts without resetting the lock or duplicating gains', () => {
  const m = new Match(['dazuo', 'dazuo'])
  m.current.point(1, 'test')
  m.settle()
  input(m, 0, 'skill')
  input(m, 1, 'timeout')
  assert.ok(m.timeout)
  input(m, 1, 'skill')
  input(m, 0, 'skill')
  for (const i of [0,1]) {
    const events = m.state(i).events.filter(([name]) => name === 'shout')
    assert.deepEqual(events.map(([, e]) => e.mine), [i === 0, i === 1])
  }
  step(m, shoutDuration - .1)
  assert.ok(m.games.every(g => g.shouting))
  step(m, .11)
  assert.ok(m.games.every(g => !g.shouting))
  step(m, 6)
  assert.equal(m.current.phase, 'ready')
  assert.ok(m.games.every(g => !g.canUseSkill))
  m.current.point(-1, 'test')
  m.settle()
  assert.ok(m.games.every(g => g.skillCooldown === 3))
  const g = new Game()
  g.athleteId = 'dazuo'
  g.point(1,'test')
  g.useSkill()
  g.ready()
  g.beginToss()
  g.releaseToss()
  assert.equal(g.phase, 'ready')
  assert.equal(g.charging, null)
  assert.ok(g.shouting)
  g.reset()
  assert.ok(g.canUseSkill)
})

test('uneven packets cannot reverse either emote and a replacement starts at its own age', () => {
  const m = new Match()
  input(m, 0, 'emote', 'spin')
  input(m, 1, 'emote', 'groove')
  const playback = new Playback()
  step(m, 0.7)
  const snapshot = () => structuredClone(m.state(0))
  const first = snapshot()
  const g = { ...playback.accept({ state: first }, 100), rate: 0.55 }
  playback.render(g, 190, 0.09)
  const prior = g.human.emote.age
  step(m, .036)
  const late = snapshot()
  Object.assign(g, playback.accept({ state: late }, 200))
  playback.render(g, 200, .01)
  for (const key of ['human', 'ai']) {
    assert.ok(g[key].emote.age > prior && g[key].emote.age < prior + .02)
    assert.ok(Math.abs(late[key].emote.age - .736) < 1e-6)
  }
  input(m, 0, 'emote', 'spin')
  Object.assign(g, playback.accept({ state: snapshot() }, 210))
  playback.render(g, 214, .014)
  assert.equal(g.human.emote.age, .004)
  assert.ok(g.ai.emote.age > prior)
  playback.interruptEmote(g)
  playback.render(g, 230, .016)
  assert.equal(g.human.emote, null)
})
