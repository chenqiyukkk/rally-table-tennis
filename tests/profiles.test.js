import test from 'node:test'
import assert from 'node:assert/strict'
import { prepareStroke, stanceWidth, strokePose } from '../src/capture.js'
import { createFootwork } from '../src/footwork.js'

function swing(track, label, age, hand = 1, x = hand === 1 ? 0.43 : -0.17) {
  const hit = { x, y: label === '扣杀' ? 1.465 : 1.04, z: 1.55, hand, label, time: 1, power: 0.82 }
  return strokePose(
    { x: 0, z: 2, swing: age < 0 ? null : hit },
    1,
    1 + age,
    age < 0 ? { ...hit, age } : null,
    track,
  )
}

test('spinny and fast forehands load and finish differently while sharing the impact', () => {
  for (const track of [1, -1]) {
    const open = (age) => swing(track, '高调弧圈', age).target
    const drive = (age) => swing(track, '前冲弧圈', age).target
    assert.ok(open(-0.145).y < drive(-0.145).y - 0.1)
    assert.ok(open(0.13).y > drive(0.13).y + 0.055)
    assert.ok(open(0).distanceTo(drive(0)) < 1e-8)
    const wide = (age) => swing(track, '正手弧圈', age, 1, 0.73).target
    assert.equal(wide(0).x, 0.73)
    assert.ok(wide(0.15).x < 0.25)
  }
})

test('racket paths remain continuous through contact, including cuts, blocks and flicks', () => {
  for (const track of [1, -1])
    for (const hand of [1, -1]) {
      for (const label of [
        '弧圈',
        '搓球',
        '摆短',
        '劈长',
        '削球',
        '挡球',
        '挑打',
        '拧拉',
        '扣杀',
        '放高球',
      ]) {
        assert.ok(swing(track, label, 0, hand).path.length() < 1e-9, label)
        let last = swing(track, label, -0.16, hand)
        for (let j = -15; j <= 18; j++) {
          const pose = swing(track, label, j / 100, hand)
          assert.ok(pose.orientation.angleTo(last.orientation) < 0.29, label)
          assert.ok(pose.target.distanceTo(last.target) < 0.11, label)
          last = pose
        }
      }
    }
})

test('an online opponent only commits to the grip and power in the received windup', () => {
  const game = {
    online: true,
    phase: 'play',
    receiver: -1,
    elapsed: 0.9,
    ai: { x: 0, z: -2, wind: 0, grip: 1 },
    samples: [{ t: 1, x: 0.15, y: 1.05, z: -1.58, vy: 0, top: 15 }],
  }
  assert.ok(prepareStroke(game).tracking)
  game.ai.grip = -1
  game.ai.wind = 0.71
  const prep = prepareStroke(game)
  assert.equal(prep.tracking, false)
  assert.equal(prep.hand, -1)
  assert.equal(prep.power, 0.71)
  assert.equal(game.ai.wind, 0.71)
})

test('both profiles alternate support during shuffles and sprints, then regain their stance', () => {
  for (const track of [1, -1])
    for (const side of [1, -1])
      for (const speed of [1.92, -1.92, 3.75, -3.75]) {
        const step = createFootwork()
        const p = { x: 0, z: side * 2, vx: 0, vz: 0, cross: false }
        const width = stanceWidth(track) / 2 + (track === 1 ? 0.032 : 0.042)
        let prev,
          air = [0, 0]
        for (let j = 0; j < 92; j++) {
          p.vx = j > 0 && j < 32 ? speed : 0
          p.x += p.vx / 60
          p.cross = Math.abs(p.vx) > 3
          const feet = step(p, side, j / 60, track, width, 0.085, false).map((f) => f.local.clone())
          assert.ok(feet[0].x < 0 && feet[1].x > 0)
          assert.ok(Math.min(...feet.map((f) => f.y)) <= 0.108001)
          for (const [i, foot] of feet.entries()) {
            if (foot.y > 0.108001) air[i]++
            else if (prev && prev[i].y <= 0.108001)
              assert.ok(
                Math.abs(foot.x - prev[i].x + (side * p.vx) / 60) < 1e-5,
                `drift at ${track},${side},${speed},${j}`,
              )
          }
          prev = feet
        }
        assert.ok(air.every((n) => n > 4))
        assert.ok(prev.every((foot) => Math.abs(Math.abs(foot.x) - width) < 0.025))
      }
})
