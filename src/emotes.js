// Timings are real seconds, independent of serve assist and rally speed.
export const shoutInterval = 0.63
export const shoutDuration = 2.05

const catalog = [
  ['beckon', '放马过来', '放马过来！', 1.65],
  ['groove', '霹雳舞', '跟上节奏！', 2.3],
  ['crown', '加冕', '王冠归我！', 1.9],
  ['spin', '旋风转', '转起来！', 1.65],
  ['flex', '秀肌肉', '这就是力量！', 1.85],
  ['listen', '听不见', '大点声！', 1.7],
  ['bow', '谢幕', '多谢指教！', 1.85],
  ['dab', '闪电定格', '看招！', 1.55],
  ['cheer', '沸腾', '全场一起嗨！', 2.1],
  ['heart', '比心', '送你一颗心！', 1.95],
]

export const emotes = Object.fromEntries(
  catalog.map(([id, name, line, duration]) => [id, { id, name, line, duration }]),
)

export function normalizeWheel(raw) {
  const slots = Array.isArray(raw) ? raw : Object.keys(emotes)
  return Array.from({ length: 4 }, (_, i) => {
    const id = slots[i]
    return typeof id === 'string' && Object.hasOwn(emotes, id) && slots.indexOf(id) === i ? id : null
  })
}

export function canEmote(game) {
  return game.isPvp && !game.waiting && !game.timeout && !game.review && game.diveCut == null &&
    game.phase !== 'over' && !game.shouting && !game.recovering &&
    !game.held && !game.queue && !game.pendingServe && game.charging == null && !game.receiveHand
}

export function advanceActions(player, seconds) {
  if (player.shoutAge != null) {
    player.shoutAge += seconds
    if (player.shoutAge >= shoutDuration) player.shoutAge = null
  }
  const action = player.emote
  if (action) {
    action.age += seconds
    if (action.age >= emotes[action.id].duration) player.emote = null
  }
}
