import { athlete } from '../src/characters.js'
import { normalizeEquipment } from '../src/equipment.js'
import { SeatBot, advanceBots } from '../src/partner-practice.js'

// These are seats, never sessions. No socket, login, rating or saved profile.
const duos = [
  ['fan', 'dazuo'],
  ['gibbon', 'xiaozhan'],
  ['waixie', 'ma'],
  ['captain', 'heart'],
  ['liuge', 'fan'],
  ['dazuo', 'waixie'],
]
const computer = (number) => ({ bot: true, profile: { name: '电脑 B' + number, likes: 0 } })

// A roster change, level change or cancellation invalidates old accept buttons.
export function inviteOffer(room, randomUUID) {
  const seats = room.invites
  room.offer = seats?.[0] && seats[2] && !seats[1] && !seats[3] ? { id: randomUUID(), level: null } : null
}
export function updateOffer(room, ws, request, randomUUID) {
  const offer = room.offer
  if (!offer || request?.id !== offer.id) return false
  if (ws === room.invites[0] && [null, 0, 1, 2].includes(request.level)) {
    room.offer = { id: randomUUID(), level: request.level }
    return true
  }
  if (ws !== room.invites[2] || request.accept !== true || offer.level == null) return false
  room.coop = offer.level
  room.offer = null
  room.invites[1] = computer(1)
  room.invites[3] = computer(2)
  return true
}

export function pickComputers(room, randomInt) {
  room.bots = null
  const duo = duos[randomInt(duos.length)]
  for (const seat of [1, 3]) {
    const id = duo[(seat - 1) / 2]
    room.locked[seat] = id
    room.equipment[seat] = normalizeEquipment({ blade: athlete(id).blade })
    room.vs[seat] = true
    room.votes[seat] = true
  }
}

export function playComputers(room, seconds) {
  room.bots ??= [1, 3].map((seat) => new SeatBot(room.game, seat, room.coop))
  advanceBots(room.game, room.bots, seconds)
}
