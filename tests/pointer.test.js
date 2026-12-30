import test from 'node:test'
import assert from 'node:assert/strict'
import { courtPointer, captureCourtPointer } from '../src/pointer.js'

test('revoked capture keeps the window listener fallback and reports unrelated errors', () => {
  const e = { isTrusted: true, pointerId: 8 }
  for (const name of ['NotFoundError', 'InvalidStateError']) {
    const court = {
      setPointerCapture() {
        throw new DOMException('lost capture', name)
      },
    }
    assert.doesNotThrow(() => captureCourtPointer(court, e))
  }
  const court = {
    setPointerCapture() {
      throw new TypeError('bad pointer id')
    },
  }
  assert.throws(() => captureCourtPointer(court, e), TypeError)
  assert.doesNotThrow(() => captureCourtPointer(court, { isTrusted: false }))
})

// Browser lock state changes immediately, but notifications are queued and
// can report the same state twice when the user presses Alt in that interval.
function fixture(t, callbacks = {}) {
  const saved = { window: globalThis.window, document: globalThis.document }
  t.after(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete globalThis[key]
      else globalThis[key] = value
    }
  })
  const out = { requests: 0, escaped: 0 }
  const hint = {},
    reticle = {}
  const court = Object.assign(new EventTarget(), {
    classList: { toggle() {} },
    requestPointerLock() {
      out.requests++
    },
  })
  globalThis.window = new EventTarget()
  globalThis.document = Object.assign(new EventTarget(), {
    getElementById(id) {
      return id === 'reticle' ? reticle : hint
    },
    pointerLockElement: null,
    exitPointerLock() {
      this.pointerLockElement = null
    },
  })
  const pointer = courtPointer(
    court,
    { clearStroke() {} },
    {
      onEscape() {
        out.escaped++
        pointer.leave()
      },
      ...callbacks,
    },
  )
  return {
    pointer,
    out,
    reticle,
    court,
    change() {
      document.dispatchEvent(new Event('pointerlockchange'))
    },
    grant() {
      document.pointerLockElement = court
    },
  }
}

test('queued unlock notifications cannot open a menu or duplicate a new request', (t) => {
  const { pointer, out, reticle, grant, change } = fixture(t)
  pointer.enter()
  grant()
  pointer.holdAlt(true)
  pointer.holdAlt(false)
  pointer.leave()
  pointer.enter()
  change()
  change()
  assert.equal(out.escaped, 0)
  assert.equal(out.requests, 2)
  grant()
  change()
  assert.equal(reticle.hidden, false)
  document.exitPointerLock()
  change()
  change()
  assert.equal(out.escaped, 1)
  assert.equal(reticle.hidden, true)
  assert.equal(out.requests, 2)
})

test('a late grant while paused is immediately released without opening another menu', (t) => {
  const { pointer, out, reticle, grant, change } = fixture(t)
  pointer.enter()
  pointer.leave()
  grant()
  change()
  change()
  assert.equal(out.escaped, 0)
  assert.equal(out.requests, 1)
  assert.equal(reticle.hidden, true)
  assert.equal(document.pointerLockElement, null)
})

test('Alt clears a stale mouse-down even when the release happens outside the window', (t) => {
  const events = []
  const { pointer, court } = fixture(t, {
    playable: () => true,
    onPress: (hand) => events.push('press ' + hand),
    onRelease: (hand) => events.push('release ' + hand),
    onDown: (_, code) => pointer.press(code),
    onUp: (_, code) => pointer.release(code, 0),
    onCancel: (hand) => events.push('cancel ' + hand),
  })
  const mouse = (type) =>
    window.dispatchEvent(Object.assign(new Event(type), { button: 0, composedPath: () => [court] }))
  mouse('mousedown')
  pointer.holdAlt(true)
  pointer.holdAlt(false)
  mouse('mousedown')
  mouse('mouseup')
  assert.deepEqual(events, ['press 1', 'cancel 1', 'press 1', 'release 1'])
})
