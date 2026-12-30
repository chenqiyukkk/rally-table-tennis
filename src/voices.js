import { emotes } from './emotes.js'

// All seat channels use the same unlocked context, including offline/iOS.
const accents = {
  beckon: 0.3,
  groove: 0.38,
  crown: 0.56,
  spin: 0.22,
  flex: 0.47,
  listen: 0.35,
  bow: 0.33,
  dab: 0.24,
  cheer: 0.54,
  heart: 0.72,
}
const trim = {
  beckon: -5.8,
  groove: -6.6,
  crown: -5.9,
  spin: -6.2,
  flex: -4.7,
  listen: -6.7,
  bow: -4.8,
  dab: -6.6,
  cheer: -6.6,
  heart: -3.3,
  shout: -4.3,
}
export function courtVoices(getAudio) {
  const sequences = Array(4).fill(null)
  function stop(seat) {
    getAudio()?.cancel((n) => n.tag === 'seat' + seat)
  }
  function play(id, seat, age = 0) {
    stop(seat)
    const bus = getAudio(),
      tag = 'seat' + seat
    if (!bus || age > 0.4) return
    const shout = id === 'shout',
      level = seat ? 0.76 : 1
    bus.play(shout ? 'yoshi' : 'voice-' + id, null, level * 10 ** (trim[id] / 20), 0, tag)
    bus.play(
      shout ? 'shout.gain' : 'emote.' + id,
      null,
      level * 0.78,
      Math.max(0, (shout ? 0.15 : accents[id]) - age),
      tag,
    )
  }
  return {
    shout(mine, seat = mine ? 0 : 1) {
      sequences[seat] = null
      play('shout', seat)
    },
    preview(id) {
      if (Object.hasOwn(emotes, id)) play(id, 0)
    },
    sync(seat, emote, silent = false) {
      const next = emote?.seq ?? null
      if (sequences[seat] === next) return
      sequences[seat] = next
      if (emote && !silent) play(emote.id, seat, emote.age)
      else stop(seat)
    },
    silence() {
      sequences.forEach((_, seat) => stop(seat))
    },
    reset() {
      this.silence()
      sequences.fill(null)
    },
  }
}
