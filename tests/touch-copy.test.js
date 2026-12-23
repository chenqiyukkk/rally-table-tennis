import assert from 'node:assert/strict'
import test from 'node:test'
import { touchHint } from '../src/touch-copy.js'
import { Tutorial } from '../src/tutorial.js'

test('touch prompts keep rally details and do not alter names or scores', () => {
  assert.equal(touchHint('hint', 'W 上步 · 左键 正手 · 上刷托球'), '↑ 上步 · 正手 · 上刷托球')
  assert.equal(touchHint('smashAction', '空格 → 右键弧圈'), '跳 → 反手弧圈')
  assert.equal(touchHint('stage', '引拍中 · 松开空格抛球'), '引拍中 · 松手抛球')
  assert.equal(touchHint('pointReason', '低球 · 按住 Shift 下蹲救球　·　3 拍'), '低球 · 按住「蹲」救球　·　3 拍')
  assert.equal(touchHint('opponent', '空格'), '空格')
  assert.equal(touchHint('me', 4), 4)
})

test('every touch drill keeps its own hand and borrowed equipment notice', () => {
  for (const equipment of [undefined, { blade: 'jpen', forehand: { type: 'long' } }]) {
    const g = new Tutorial(undefined, equipment)
    for (const row of g.lessons) {
      assert.doesNotMatch(row.touchCue, /鼠标|左键|右键|空格|Shift|按 [A-Z]/)
      assert.match(row.touchCue, !row.hand ? /摇杆/ : row.hand > 0 ? /正手/ : /反手/)
      assert.equal(row.touchCue.includes('借用'), row.cue.includes('借用'))
    }
  }
})
