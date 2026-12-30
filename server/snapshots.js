// Poses and resources change nearly every tick. Diff one level deeper for
// clients that support it. A removed property requires a full replacement:
// missing and null have different meanings for optional pose fields.
function difference(before, after) {
  for (const key in before) if (!Object.hasOwn(after, key)) return null
  const changed = {}
  for (const key in after) {
    const value = after[key]
    if (value === before[key]) continue
    if (value && typeof value === 'object' && JSON.stringify(value) === JSON.stringify(before[key])) continue
    changed[key] = value
  }
  return changed
}

// Keep parsed records only for as long as some peer needs this baseline.
const decoded = new WeakMap()
function record(fields, key) {
  let cache = decoded.get(fields)
  if (!cache) decoded.set(fields, cache = {})
  return cache[key] ??= JSON.parse(fields.get(key))
}

function nestedChange(key, previous, current) {
  const before = record(previous, key), after = record(current, key)
  if (key !== 'conditions') return difference(before, after)
  const seats = after.map((seat, i) => difference(before[i], seat))
  return seats.includes(null) ? null : seats
}

function serialize(value) {
  if (value === null || value === undefined) return 'null'
  const type = typeof value
  if (type === 'boolean') return value ? 'true' : 'false'
  if (type === 'number') return Number.isFinite(value) ? String(value) : 'null'
  return JSON.stringify(value) ?? 'null'
}

// WebSockets preserve order. Compare serialized fields so mutating a nested
// player or condition in place cannot corrupt the previous snapshot.
export function encodeSnapshot(ws, game, seat, start = false, frame) {
  const previous = !start && ws.lastPhase === game.current.phase ? ws.baseline : null
  let fields = frame?.fields
  if (!fields) {
    const state = game.state(seat)
    state.simRate = game.current.rate
    // Mid-tick arrivals will receive pending events with the next live frame.
    if (start && ws.watching) { state.events = []; state.eventIds = [] }
    fields = new Map()
    for (const key of Object.keys(state)) fields.set(key, serialize(state[key]))
    if (frame) frame.fields = fields
  }
  // Clients that missed a frame have a different previous baseline, so
  // they receive a catch-up delta and rejoin the shared stream next tick.
  ws.lastPhase = game.current.phase
  ws.baseline = fields
  // Mixed-version audiences share the fields, never the wire format.
  const cache = ws.compact ? 'compactPackets' : 'packets'
  if (frame?.[cache]?.has(previous)) return frame[cache].get(previous)
  const parts = []
  let changes
  for (const [key, value] of fields) {
    if (key === 'events') {
      if (previous && value === '[]' && previous.get('events') === '[]') continue
    } else if (previous?.get(key) === value) continue
    if (ws.compact && previous && (key === 'human' || key === 'ai' ||
        key === 'partner' || key === 'rivalPartner' || key === 'conditions' ||
        key === 'partnerCondition' || key === 'rivalPartnerCondition')) {
      const delta = nestedChange(key, previous, fields)
      if (delta) {
        changes ??= {}
        changes[key] = delta
        continue
      }
    }
    parts.push('"' + key + '":' + value)
  }
  const packet = '{' + (start ? '"start":true,' : '') + (previous ? '"patch":{' : '"state":{') +
    parts.join(',') + '}' + (changes ? ',"changes":' + JSON.stringify(changes) : '') +
    (ws.compact ? ',"sent":' + Math.round(performance.now()) : '') + '}'
  if (frame) {
    frame[cache] ??= new Map()
    frame[cache].set(previous, packet)
  }
  return packet
}

// A skipped snapshot must not advance this socket's baseline. Scoring,
// phase changes and events always take priority over ordinary motion.
export function sendSnapshot(ws, game, seat, start, frame) {
  if (ws.readyState !== 1) return
  if (ws.bufferedAmount > 256000) return ws.terminate()
  if (!start && !game.events.length && ws.lastPhase === game.current.phase &&
      game.current.phase !== 'over' && ws.bufferedAmount > 4096) return
  ws.send(encodeSnapshot(ws, game, seat, start, frame))
}
