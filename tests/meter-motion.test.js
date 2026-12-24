import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMeterMotion, createPopAnimator } from '../src/meter-motion.js'

test('live morale gains and losses animate symmetrically, independent of render frequency', () => {
  for (const target of [25, 75]) {
    const frames = [30, 60, 120].map((fps) => {
      const slide = createMeterMotion()
      let current = slide(50, 0, 'reset')
      for (let n = 0; n < fps / 2; n++) {
        const next = slide(target, 1 / fps, 'live')
        assert.ok(Math.abs(next - target) < Math.abs(current - target))
        current = next
      }
      assert.notEqual(current, target)
      assert.equal(slide(target, 0.3, 'live'), target)
      return current
    })
    assert.ok(Math.max(...frames) - Math.min(...frames) < 1e-8)
  }
})

test('passive decay does not restart a gain and a second skill starts at the displayed value', () => {
  const slide = createMeterMotion()
  slide(30, 0, 'reset')
  for (let i = 0; i < 80; i++) slide(52 - i / 100, 0.01, 'live')
  const near = slide(51.2, 0.01, 'live')
  assert.ok(Math.abs(near - 51.2) < 0.1)
  const rising = slide(68, 0.3, 'live')
  const falling = slide(44, 0.01, 'live')
  assert.ok(falling < rising && falling > rising - 0.1)
  assert.equal(slide(44, 0.8, 'live'), 44)
})

test('score changes, tactical breaks, skipping, restarts and reduced motion render the correct totals', () => {
  const slide = createMeterMotion()
  slide(65, 0, 'reset')
  assert.equal(slide(55, 0.55, 'rest', 0.55), 60)
  assert.equal(slide(55, 0.1, 'live', null), 55)
  assert.equal(slide(69, 0, 'timeout', 0), 55)
  assert.equal(slide(69, 2.85, 'live', 2.85), 62)
  assert.equal(slide(69, 3.15, 'live', 5.95), 69)
  assert.equal(slide(77, 0.01, 'reset'), 77)
  assert.equal(slide(54, 0.01, 'live', null, undefined, true), 54)
})

test('asynchronous oncancel from an earlier pop animation never prevents cancelling a newer one on restart', () => {
  const pendingCancels = []
  const pop = {
    animate() {
      const anim = {
        cancelled: false,
        onfinish: null,
        oncancel: null,
        cancel() {
          this.cancelled = true
          // Mirror Web Animations API: oncancel fires asynchronously after cancel().
          pendingCancels.push(() => this.oncancel?.())
        },
      }
      return anim
    },
  }
  const animator = createPopAnimator(pop)
  const first = animator.play(1050)
  assert.equal(animator.active, first)

  // Second consecutive change cancels first and immediately starts second.
  const second = animator.play(1050)
  assert.equal(first.cancelled, true)
  assert.equal(second.cancelled, false)
  assert.equal(animator.active, second)

  // First animation's delayed oncancel fires while second is still running.
  while (pendingCancels.length) pendingCancels.shift()()
  assert.equal(animator.active, second)

  // Immediate restart must still cancel second so stale badges do not leak into the new match.
  animator.cancel()
  assert.equal(second.cancelled, true)
  assert.equal(animator.active, null)
})
