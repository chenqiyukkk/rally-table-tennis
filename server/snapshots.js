// WebSockets preserve order. Compare serialized fields so mutating a nested
 // player or condition in place cannot corrupt the previous snapshot.
export function encodeSnapshot(ws, game, seat, start=false) {
  const state=game.state(seat)
  state.simRate=game.current.rate
  const full=start || !ws.baseline || ws.lastPhase!==state.phase
  const baseline=ws.baseline ??= new Map()
  ws.lastPhase=state.phase
  const parts=[]
  for(const key of Object.keys(state)){
    const value=JSON.stringify(state[key]) ?? 'null'
    if(!full && key!=='events' && baseline.get(key)===value) continue
    baseline.set(key,value)
    parts.push('"'+key+'":'+value)
  }
  return '{'+(start?'"start":true,':'')+(full?'"state":{':'"patch":{')+parts.join(',')+'}}'
}
