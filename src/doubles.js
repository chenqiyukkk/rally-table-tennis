// Physics uses +1 / -1 for the two ends. Doubles turns refer to individual
// seats in the fixed order A1, B1, A2, B2, regardless of the viewer's end.
const seatCodes = ['A1', 'B1', 'A2', 'B2']
export const seatCode = seat => seatCodes[seat]
// The host stores an individual server flag. Only client snapshots use
// a team flag plus the four-seat descriptor.
export const myServe = g => g.server === 1 && (g.doubles?.seat == null || g.doubles.server === g.doubles.seat)
export const myReturn = g => g.receiver === 1 && (!g.doubles || g.doubles.active === g.doubles.seat)
export const firstReceiver = g => g.server === -1 &&
  (!g.doubles || (g.doubles.server + 1) % 4 === g.doubles.seat)

export function actorKey(doubles, seat) {
  if (seat === doubles.seat) return 'human'
  if (seat === doubles.rival) return 'ai'
  return seat === (doubles.seat ^ 2) ? 'partner' : 'rivalPartner'
}

export function serverKey(g) {
  return g.doubles ? actorKey(g.doubles, g.doubles.server) : g.server === 1 ? 'human' : 'ai'
}

// The opponent currently at the ball changes during a rally. Persistent
// effects belong to the caster and target the next seat in the rotation.
export function castKey(g, event) {
  return g.doubles && event.seat != null ? actorKey(g.doubles, event.seat) : event.mine ? 'human' : 'ai'
}

export function incomingStriker(g) {
  const d = g.doubles
  return !d || d.rival === (d.seat + 3) % 4 ? g.rivalStriker : g.rivalPartnerStriker
}
