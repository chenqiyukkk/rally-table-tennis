import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RankedGame } from '../server/ranked.js'
import { dt } from '../src/physics.js'

const rates = [15, 30, 60, 90, 120, 144, 240]
function play(level, server, rates) {
  const rank = new RankedGame(level, '球员', {})
  const g = rank.g
  g.server = server
  g.ready()
  g.start(0.2)
  if (server === 1) g.press(1)
  for (const elapsed of rates) rank.update(elapsed)
  return [g.phase, g.rally, g.time, g.elapsed, g.ball.x, g.ball.y, g.ball.z, g.ball.vy, g.held?.duration]
}

test('identical serves and returns keep the same flight through toss and assist speed changes', (t) => {
  t.mock.method(Math, 'random', () => 0.5)
  for (const server of [1, -1])
    for (const level of [0, 1, 2, 3])
      for (const length of [2, 3]) {
        const frames = (fps) => Array(length * fps).fill(1 / fps)
        const reference = play(level, server, frames(240))
        assert.ok(reference[2] > 0.5)
        if (server === 1 && length === 2) assert.equal(reference[0], 'play')
        for (const fps of rates)
          assert.deepEqual(
            play(level, server, frames(fps)),
            reference,
            JSON.stringify({ level, server, fps }),
          )
        // 80ms, 8ms, 12ms repeating captures a substantial stall every 100ms.
        const irregular = Array.from({ length: length * 10 }, () => [0.08, 0.008, 0.012]).flat()
        assert.deepEqual(play(level, server, irregular), reference)
      }
})

test('a stopped or suspended ranking frame never advances a serve or invalidates its remaining time', () => {
  const rank = new RankedGame(0, 'P', {})
  rank.input({ op: 'charge' })
  rank.update(0.015)
  const time = rank.g.time,
    remainder = rank.acc
  rank.input({ op: 'pause', v: true })
  rank.update(1)
  assert.equal(rank.g.time, time)
  assert.equal(rank.acc, remainder)
  rank.input({ op: 'pause', v: false })
  for (const elapsed of [-1, 0, NaN, Infinity]) rank.update(elapsed)
  assert.equal(rank.g.time, time)
  assert.equal(rank.acc, remainder)
  rank.update(1000)
  assert.ok(rank.g.time > time && rank.g.time <= time + 0.083 * rank.g.rate + dt)
})
