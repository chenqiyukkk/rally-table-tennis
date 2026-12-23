import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeEquipment, rubberNames } from '../src/equipment.js'
import { Tutorial, lessons } from '../src/tutorial.js'
import { dt } from '../src/physics.js'

const pen = normalizeEquipment({ blade: 'jpen', forehand: { type: 'long', color: '#2876ed' } })

test('the penhold course reuses the same progress slots and borrows a racket per lesson only', () => {
  const mine = structuredClone(pen)
  const tutorial = new Tutorial(undefined, mine)
  const names = lessons.map(row => row.name)
  names[2] = '反手推挡'
  assert.deepEqual(tutorial.lessons.map(row => row.name), names)
  assert.equal(lessons[2].name, '反手攻球')
  for (const index of [2, 4, 5, 6, 7, 9, 8, 0]) {
    tutorial.next(index)
    const borrowed = [4, 6, 9].includes(index)
    assert.equal(tutorial.currentLesson.cue.includes('借用'), borrowed)
    assert.deepEqual(tutorial.equipment, borrowed ? normalizeEquipment() : pen)
    assert.equal(tutorial.currentLesson.equipment, tutorial.equipment)
  }
  assert.deepEqual(mine, pen)
  const shake = new Tutorial(undefined, { backhand: { type: 'long' } })
  shake.next(9)
  assert.equal(shake.equipment.backhand.type, 'long', 'Only the serving face affects a hook lesson')
  assert.equal(shake.currentLesson.cue.includes('借用'), false)
})

test('Liu gets a power cue if he attacks during the block lesson', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const game = new Tutorial(undefined, pen)
  game.athleteId = 'liuge'
  game.next(2)
  game.feed()
  game.press(-1)
  for (let tick = 0; tick < 670 && game.phase === 'play'; tick++) game.tick(dt)
  assert.equal(game.hits, 0)
  assert.match(game.result, /直板反手攻.*低于 55%.*推挡/)
})

test('both handednesses and the penhold specialist can finish every drill with each sheet', t => {
  t.mock.method(Math, 'random', () => 0.5)
  const actions = [[75, 64], [75, 64], [105, 42], [105, 42], [120, 64], [105, 42], [105, 25]]
  for (const type of Object.keys(rubberNames)) for (const id of ['ma', 'dazuo', 'liuge']) {
    const game = new Tutorial(undefined, { blade: 'jpen', forehand: { type } })
    game.athleteId = id
    for (let i = 1; i < lessons.length; i++) {
      game.next(i)
      const row = game.currentLesson
      const loan = i === 4 || i === 6 || (i === 9 && type === 'long')
      assert.equal(game.equipment.blade, loan ? 'shake' : 'jpen')
      for (let attempt = 0; attempt < 2; attempt++) {
        if (row.serve == null) {
          // Follow the 0.2 s cue for Liu. A longer hold unlocks his attacking stroke.
          const [press, hold] = i === 2 && id === 'liuge' ? [75, Math.round(0.2 / dt)] : actions[i - 1]
          game.feed()
          game.motion = { ...game.motion, up: (row.brush || 0) * 0.62 }
          for (let tick = 0; tick < 670 && game.phase === 'play'; tick++) {
            if (tick === press) game.press(row.hand)
            if (tick === press + hold) game.release(row.hand)
            game.tick(dt)
          }
          if (i === 2) assert.equal(game.playerCut?.label, '反手推挡')
        } else {
          const across = row.serve === 2 ? 0.58 * game.direction : 0
          game.beginToss()
          for (let tick = 0; tick < 85; tick++) game.tick(dt)
          game.releaseToss()
          game.press(1)
          game.motion = { ...game.motion, up: 0, across, speed: Math.abs(across) }
          for (let tick = 0; tick < 720 && game.phase !== 'point'; tick++) game.tick(dt)
          if (row.serve === 2) assert.ok(Math.abs(game.playerCut.side) > 18)
        }
        assert.equal(game.hits, attempt + 1, [id, type, row.name, game.result].join(' '))
      }
      assert.equal(game.done, true)
    }
  }
})
