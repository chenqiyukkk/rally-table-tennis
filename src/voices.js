import { emotes } from './emotes.js'

// Separate channels let two players use the same line at the same time.
// Only a new action sequence starts a clip, never another frame of that action.
export function courtVoices(isMuted) {
  const clips = new Map()
  const channels = [null, null]
  const sequences = [null, null]
  function clip(id, seat) {
    const key = seat + '-' + id
    if (!clips.has(key)) {
      const audio = new Audio(id === 'shout' ? 'assets/yoshi.mp3?v=3' : 'assets/voice-' + id + '.mp3')
      audio.preload = 'auto'
      audio.volume = seat ? 0.8 : 0.93
      clips.set(key, audio)
    }
    return clips.get(key)
  }
  function stop(seat) {
    channels[seat]?.pause()
    channels[seat] = null
  }
  function play(id, seat) {
    stop(seat)
    if (isMuted()) return
    const audio = channels[seat] = clip(id, seat)
    audio.currentTime = 0
    audio.play().catch(() => {}) // A stroke can cancel even before decoding finishes.
  }
  clip('shout', 0)
  return {
    preload(slots) {
      if (isMuted()) return
      clip('shout', 1)
      for (const id of slots) if (id) clip(id, 0)
    },
    shout(mine) {
      const seat = mine ? 0 : 1
      sequences[seat] = null
      play('shout', seat)
    },
    preview(id) {
      if (Object.hasOwn(emotes, id)) play(id, 0)
    },
    sync(seat, emote) {
      const next = emote?.seq ?? null
      if (sequences[seat] === next) return
      sequences[seat] = next
      if (emote) play(emote.id, seat)
      else stop(seat)
    },
    silence() {
      stop(0)
      stop(1)
    },
    reset() {
      this.silence()
      sequences.fill(null)
    },
  }
}
