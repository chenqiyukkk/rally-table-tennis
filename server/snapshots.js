// WebSockets preserve order. Compare serialized fields so mutating a nested
// player or condition in place cannot corrupt the previous snapshot.
export function encodeSnapshot(ws, game, seat, start = false, frame) {
  const previous = !start && ws.lastPhase === game.current.phase ? ws.baseline : null
  let fields = frame?.fields
  if (!fields) {
    const state = game.state(seat)
    state.simRate = game.current.rate
    // Mid-tick arrivals will receive pending events with the next live frame.
    if (start && ws.watching) state.events = []
    fields = new Map()
    for (const key of Object.keys(state)) fields.set(key, JSON.stringify(state[key]) ?? 'null')
    if (frame) frame.fields = fields
  }
  // Clients that missed a frame have a different previous baseline, so
  // they receive a catch-up delta and rejoin the shared stream next tick.
  ws.lastPhase = game.current.phase
  ws.baseline = fields
  if (frame?.packets?.has(previous)) return frame.packets.get(previous)
  const parts = []
  for (const [key, value] of fields) {
    if (key !== 'events' && previous?.get(key) === value) continue
    parts.push('"' + key + '":' + value)
  }
  const packet = '{' + (start ? '"start":true,' : '') + (previous ? '"patch":{' : '"state":{') + parts.join(',') + '}}'
  if (frame) {
    frame.packets ??= new Map()
    frame.packets.set(previous, packet)
  }
  return packet
}
