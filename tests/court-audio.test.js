import test from 'node:test'
import assert from 'node:assert/strict'
import { category, readLevels } from '../src/audio-mixer.js'
import { courtAudio, strokeGroup } from '../src/court-audio.js'
import { courtVoices } from '../src/voices.js'
import { emotes } from '../src/emotes.js'
import { Game } from '../src/game.js'
import { replayTiming } from '../src/review.js'
import { Match } from '../server/match.js'
import { armShot, newStriker } from '../src/striker.js'
import { performance } from 'node:perf_hooks'

// Dispatch spy only. Browser tests additionally check decoded audio and record the output.
async function fixture(t) {
  const old = globalThis.document
  globalThis.document = { hidden: false }
  t.after(() => {
    if (old) globalThis.document = old
    else delete globalThis.document
  })
  const starts = []
  const param = {
    cancelScheduledValues() {},
    setTargetAtTime() {},
    setValueAtTime() {},
    linearRampToValueAtTime() {},
  }
  const ctx = {
    state: 'running',
    currentTime: 0,
    destination: {},
    createGain: () => ({
      gain: { ...param },
      connect(n) {
        return n
      },
    }),
    createBuffer: () => ({ getChannelData: () => ({}) }),
    decodeAudioData: async (b) => b,
    createBufferSource: () => ({
      connect() {},
      start(time) {
        starts.push({ name: this.cue, time })
      },
      stop() {},
    }),
  }
  const levels = readLevels()
  const engine = courtAudio(ctx, () => 0, levels)
  await engine.ready
  let g = new Game()
  g.event = (key, value, hit) => engine.event(key, value, hit, g)
  return { engine, g, levels, starts, keys: () => starts.map((s) => s.name), ctx }
}
test('Sukuna charges once at ten stacks, resets per point and never leaks to the trial profile', async (t) => {
  const { engine, g, keys } = await fixture(t)
  const hit = () => g.event('bat', 5, { x: 0, z: 1.5, label: '正手攻球' })
  const charges = () => keys().filter((key) => key === 'curse.charge').length
  g.athleteId = 'sukuna'
  g.striker = newStriker('sukuna')
  assert.equal(g.striker.maxStacks, 10)
  for (let i = 1; i <= 10; i++) {
    g.striker.stacks = i
    hit()
    assert.equal(charges(), Number(i === 10))
  }
  hit()
  assert.equal(charges(), 1)
  engine.reset()
  hit()
  assert.equal(charges(), 2)
  engine.reset()
  g.athleteId = 'striker'
  g.striker = newStriker('striker')
  g.striker.stacks = g.striker.maxStacks
  hit()
  assert.equal(charges(), 2)
})
test('all four serves and seven contact families select their own samples', () => {
  assert.deepEqual(
    [0, 1, 2, 3].map((kind) => strokeGroup({ kind })),
    ['serve.fh', 'serve.bh', 'serve.hook', 'serve.axe'],
  )
  const labels = ['反手推挡', '摆短', '反手拧拉', '正手弧圈', '正手攻球', '扣杀', '大力扣杀']
  assert.deepEqual(
    labels.map((label) => strokeGroup({ label })),
    ['block', 'touch', 'flick', 'loop', 'drive', 'smash', 'power'],
  )
})
test('skill audio requires confirmed identity and a real return, in both PvP views', async (t) => {
  const { engine, keys } = await fixture(t)
  for (const id of ['sukuna', 'striker']) {
    const g = new Game()
    g.athleteId = id
    const fake = { mine: true, athleteId: id, skill: '解' }
    engine.event('skillCast', fake, null, g)
    assert.equal(keys().length, 0)
    engine.reset()
  }
  const match = new Match(['sukuna', 'ma'])
  const p = match.current
  Object.assign(p, { phase: 'play', rally: 2, receiver: 1, remaining: 0, elapsed: 0.1, samples: [] })
  Object.assign(p.human, { x: 0, z: 2.04 })
  Object.assign(p.ball, { x: 0.404, y: 1.21, z: 1.7, vz: 4, vy: 0 })
  assert.ok(armShot(p, 'slice'))
  assert.ok(armShot(p, 'drive'))
  assert.equal(match.events.length, 0)
  p.queue = { hand: 1, power: 0.69 }
  p.tryReturn()
  for (const seat of [0, 1]) {
    const view = match.state(seat)
    assert.deepEqual(
      view.events.map((e) => e[0]),
      ['skillCast', 'bat'],
    )
    const offset = keys().length
    for (const [name, v, h] of view.events) engine.event(name, v, h, view)
    const subset = keys().slice(offset)
    assert.equal(subset.filter((k) => k === 'ja.sukuna.drive').length, 1)
    assert.deepEqual(
      subset.filter((k) => k.startsWith('slash.')),
      ['slash.3', 'slash.4'],
    )
    assert.equal(subset.includes('ja.sukuna.slice'), false)
    engine.reset()
  }
  const before = keys().length
  engine.event('skillCast', { mine: true, athleteId: 'sukuna', skill: '解' }, null, p)
  engine.event('bat', 1, { x: 0, z: 1.6, hand: 1, label: '正手攻球' }, { ...p, athleteId: 'striker' })
  assert.deepEqual(
    keys()
      .slice(before)
      .map((k) => k.split('.')[0]),
    ['drive'],
  )
})
test('umpire replay thresholds and passive cues do not fire per frame', async (t) => {
  const { engine, g, keys } = await fixture(t)
  for (const age of [0, replayTiming.contact, replayTiming.verdict]) {
    g.review = { stage: 'replay', age, hidden: true }
    for (let i = 0; i < 10; i++) engine.frame(g)
  }
  assert.deepEqual(
    keys().filter((k) => k.startsWith('ref.')),
    ['ref.scan', 'ref.freeze', 'ref.fault'],
  )
  for (const [id, label, expected] of [
    ['gibbon', '攻球', 'reach.stretch'],
    ['heart', '攻球', 'passive.pulse'],
    ['waixie', '攻球', 'recover.fast'],
    ['liuge', '直板反手攻', 'pen.click'],
  ]) {
    g.athleteId = id
    g.conditions[0].morale = 40
    for (let i = 0; i < 5; i++) g.event('bat', 5, { label, extended: true, z: 1.5, x: 0 })
    assert.equal(keys().filter((k) => k === expected).length, 1)
  }
})
test('ten emotes keep their existing voices and accents, silent join and repeated states stay silent', async (t) => {
  const { engine, keys, levels } = await fixture(t)
  const voices = courtVoices(() => engine)
  let seq = 0
  for (const id in emotes) {
    const emote = { id, seq: ++seq }
    voices.sync(0, emote, true)
    voices.sync(0, emote)
    voices.sync(1, emote)
    voices.sync(1, emote)
    assert.deepEqual(keys().slice(-2), ['voice-' + id, 'emote.' + id])
  }
  assert.equal(keys().length, 20)
  voices.shout(false)
  assert.deepEqual(keys().slice(-2), ['yoshi', 'shout.gain'])
  assert.equal(category('step'), 'feet')
  assert.equal(category('slash'), 'skill')
  assert.equal(category('fire.jet'), 'skill')
  assert.equal(category('ja.sukuna.fire'), 'voice')
  levels.voice = 0
  engine.refresh()
  voices.preview('spin')
  assert.equal(keys().length, 23)
  levels.muted = true
  engine.refresh()
  assert.equal(engine.active.size, 0)
  voices.preview('bow')
  assert.equal(keys().length, 23)
})
test('real bank lookups and immediate starts stay within one frame for warm contacts', async (t) => {
  const { engine, g, keys, starts } = await fixture(t)
  for (const surface of ['net', 'clipnet', 'edge', 'table', 'floor'])
    g.event('bounce', 2, { surface, x: 0, z: 1 })
  assert.deepEqual(keys(), [
    'net.stop',
    'net.rattle',
    'net.tick',
    'net.tape',
    'edge.1',
    'table.1',
    'floor.1',
    'floor.2',
    'floor.3',
  ])
  const ms = []
  for (let i = 0; i < 1000; i++) {
    const a = performance.now()
    g.event('bat', 7, { x: 0, z: 1.5, label: '正手攻球' })
    ms.push(performance.now() - a)
    assert.equal(starts.at(-1).time, 0)
  }
  assert.equal(engine.active.size, 10)
  assert.ok(ms.sort((a, b) => a - b)[949] < 16)
})
