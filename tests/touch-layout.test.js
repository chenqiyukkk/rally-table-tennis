import test from 'node:test'
import assert from 'node:assert/strict'
import { controls, layoutBounds, readLayout, arrangeControls, savePosition, overlaps, techniqueBoxes } from '../src/touch-layout.js'

function valid(bounds, boxes) {
  const slots = Object.values(boxes)
  assert.equal(slots.length, Object.keys(controls).length)
  for (const a of slots) {
    assert.ok(a.x >= 0 && a.y >= bounds.top && a.x + a.width <= bounds.w + .01 &&
      a.y + a.height <= bounds.h + .01, JSON.stringify({ bounds, a }))
    assert.ok(a.width >= 36 && a.height >= 36)
    assert.ok(!slots.some(b => a !== b && overlaps(a, b)), JSON.stringify({ bounds, boxes }))
  }
}

test('control layouts keep all eight targets reachable across viewport and cutout sizes', () => {
  for (const w of [256, 280, 296, 300, 326, 366, 410, 420, 464, 490, 510, 556, 636, 725, 820, 900, 1024, 1350]) {
    for (const h of [242, 262, 280, 320, 352, 394, 480, 560, 700, 850, 1024]) {
      if (h < 352 && w < 420) continue
      const bounds = layoutBounds(w, h)
      valid(bounds, arrangeControls(bounds))
      const crowded = Object.fromEntries(Object.keys(controls).map(id => [id, { x: 1, y: 1, size: 150 }]))
      valid(bounds, arrangeControls(bounds, crowded))
    }
  }
})

test('Gojo touch techniques fit around the stick and strokes on phones and tablets', () => {
  for (const [w, h] of [[280, 653], [390, 844], [568, 320], [844, 390], [1024, 768]]) {
    const bounds = layoutBounds(w, h)
    for (const entries of [{}, { skillDock: { x: 1, y: 1, size: 135, fade: 45 } }]) {
      const layout = arrangeControls(bounds, entries)
      const { skillDock, servePanel, ...other } = layout
      const buttons = techniqueBoxes(bounds, layout)
      assert.deepEqual(buttons.blue, skillDock)
      const targets = Object.values({ ...other, ...buttons })
      for (const button of Object.values(buttons)) {
        assert.ok(button.x >= 0 && button.y >= bounds.top && button.x + button.width <= w + .01 &&
          button.y + button.height <= h + .01 && button.width >= 36 && button.height >= 36)
        assert.ok(!targets.some(b => b !== button && overlaps(b, button)))
      }
    }
  }
})

test('saved position is relative to safe space remaining after sizing, without cumulative drift', () => {
  const bounds = layoutBounds(820, 360)
  const rect = arrangeControls(bounds, { touchForehand: { x: .6, y: .25, size: 110, fade: 45 } }).touchForehand
  const saved = { ...savePosition(bounds, rect), size: 110, fade: 45 }
  const next = arrangeControls(bounds, { touchForehand: saved })
  assert.deepEqual(next.touchForehand, rect)
  assert.equal(next.touchForehand.fade, 45)
  valid(bounds, next)
})

test('storage is guarded against unknown targets and invisible or off-screen controls', () => {
  assert.deepEqual(readLayout('{broken'), { landscape: {}, portrait: {} })
  const config = readLayout(JSON.stringify({ portrait: {
    touchStick: { x: -20, y: 5, size: 0, fade: 100 }, homeButton: { x: 0, y: 0 },
    touchBackhand: { x: 0, size: '40', fade: -20 },
  } }))
  assert.deepEqual(config.portrait, {
    touchStick: { x: 0, y: 1, size: 70, fade: 75 },
    touchBackhand: { size: 100, fade: 0 },
  })
})
