import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/game.js'
import { HELL_LEVEL } from '../src/difficulty.js'
import { Match } from '../server/match.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { Playback } from '../src/playback.js'
import { Scene } from 'three'
import { skillBurst } from '../src/skill-burst.js'

const casts = (events) => events.filter(([name]) => name === 'skillCast').map(([, data]) => data)

test('only accepted casts fire, and replaying the same serve never replays the skill', () => {
  const events = []
  const g = new Game((...event) => events.push(event))
  g.athleteId = 'captain'
  g.server = -1
  assert.equal(g.useSkill(), false)
  g.server = 1
  assert.equal(g.useSkill(), true)
  g.ready()
  assert.equal(g.useSkill(), false)
  g.reset()
  const own = { mine: true, athleteId: 'captain', skill: '藏锋' }
  assert.deepEqual(casts(events), [own])
  assert.equal(g.useSkill(), true)
  assert.deepEqual(casts(events), [own, own])
})

test('both seat views get simultaneous casts once in the shared network and local-tab codec', () => {
  for (const first of [0, 1]) {
    const ids = first ? ['dazuo', 'captain'] : ['captain', 'dazuo']
    const m = new Match(ids, first)
    const clients = ids.map((_, seat) => {
      const ws = {}, playback = new Playback()
      return (at) => playback.accept(JSON.parse(encodeSnapshot(ws, m, seat, at === 0)), at)
    })
    for (const receive of clients) receive(0)
    for (const seat of [first, 1 - first, first, 1 - first]) m.input(seat, { op: 'skill' })
    clients.forEach((receive, seat) => {
      const frame = receive(12)
      assert.deepEqual(casts(frame.events), [
        { mine: first === seat, athleteId: 'captain', skill: '藏锋' },
        { mine: first !== seat, athleteId: 'dazuo', skill: '哟西！' },
      ])
      assert.equal(frame.events.filter(([name]) => name === 'shout').length, 1)
    })
    m.events.length = 0
    for (const receive of clients) assert.deepEqual(casts(receive(24).events), [])
  }
})

test('乾坤 reports the CPU as caster exactly once per score exchange', () => {
  const events = []
  const g = new Game((...event) => events.push(event))
  g.level = HELL_LEVEL
  g.score = [2, 0]
  g.point(1, 'out')
  g.ready()
  g.score = [8, 7]
  g.point(1, 'out')
  assert.deepEqual(casts(events), [{ mine: false, athleteId: 'manong', skill: '乾坤' }])
})

test('court effects follow both casters and respect first person, reduced motion and expiry', () => {
  const g = new Game()
  const scene = new Scene()
  const burst = skillBurst(scene)
  const visible = () => scene.children.filter(group => group.visible).map(group => group.position.x)
  g.human.x = 0.6
  g.ai.x = -0.7
  burst.start(true, '#ff5866')
  burst.start(false, '#ff8747')
  burst.draw(g, 0.3, false, false)
  assert.deepEqual(visible(), [0.6, -0.7])
  g.ai.x = -0.5
  burst.draw(g, 0.1, true, false)
  assert.deepEqual(visible(), [-0.5])
  burst.draw(g, 0.1, false, true)
  assert.deepEqual(visible(), [])
  burst.draw(g, 0.7, false, false)
  assert.deepEqual(visible(), [])
  burst.start(true, '#ff5866')
  burst.draw(g, 0.3, false, false)
  assert.deepEqual(visible(), [0.6])
  burst.clear()
  assert.deepEqual(visible(), [])
})
