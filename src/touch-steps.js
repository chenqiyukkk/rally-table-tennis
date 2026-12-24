// Broad cardinal sectors and a little hysteresis avoid repeating key-downs
// as a thumb or the phone wanders along a diagonal boundary.
export function stickKeys(x, y, previous = []) {
  const length = Math.hypot(x, y)
  if (length < (previous.length ? 0.15 : 0.24)) return []
  const keys = []
  const horizontal = x > 0 ? 'KeyD' : 'KeyA'
  const vertical = y > 0 ? 'KeyS' : 'KeyW'
  if (Math.abs(x) > length * (previous.includes(horizontal) ? 0.31 : 0.45)) keys.push(horizontal)
  if (Math.abs(y) > length * (previous.includes(vertical) ? 0.31 : 0.45)) keys.push(vertical)
  return keys
}

// Outer-ring intent is radial. Turning through a diagonal stays in the same
// run, but returning inward releases both axes and their pending acceleration.
export function stickMotion(move) {
  let keys = [], outer = false, tap = null
  return (x, y, time, dash, cancelled = false) => {
    const next = stickKeys(x, y, keys)
    const edge = !!next.length && Math.hypot(x, y) >= (outer ? .66 : .92)
    const single = next.length === 1 ? next[0] : null
    const twice = !cancelled && !keys.length && single && tap === single
    if (!keys.length && next.length) tap = single
    if (cancelled || edge || (next.length && tap !== single)) tap = null

    // In an uninterrupted run press new directions before releasing old
    // ones. The authoritative simulation never sees an artificial stop.
    if (outer && edge) {
      for (const code of next) if (!keys.includes(code)) move(code, true, time, false, true)
    }
    const restart = code => edge !== outer && !(edge && code === dash)
    for (const code of keys) {
      if (!next.includes(code) || restart(code)) move(code, false, time)
    }
    if (!outer || !edge) {
      for (const code of next) {
        if (!keys.includes(code) || restart(code)) move(code, true, time, !edge && !twice, edge)
      }
    }
    keys = next
    outer = edge
    return edge
  }
}
