// Ownership comes from the confirmed cast, never the shared shot HUD.
// A skill can be armed and replaced any number of times without making noise.
export function sukunaAudio({ play, cancel, active }) {
  let flight, returnFire, spark
  const stacks = new Set()
  function reset() {
    flight = returnFire = spark = null
    stacks.clear()
    cancel((n) => n.tag === 'flame' || n.tag === 'shrine')
  }
  function cast(value) {
    if (value.athleteId !== 'sukuna' || !['解', '捌', '開'].includes(value.skill)) return
    const side = value.mine ? 1 : -1
    flight = { side, seat: value.seat, skill: value.skill, committed: false }
  }
  function release(skill, p, player) {
    const tag = 'rally'
    if (skill === '解') {
      play('slash', p, 1, 0.035, tag, false, flight.variant)
      play('ja.sukuna.slice', player, 0.95, 0.26, tag)
    } else if (skill === '捌') {
      play('curse.hit', p, 0.55, 0.04, tag)
      play('slash.3', { ...p, x: p.x - 0.38 }, 1.05, 0.04, tag)
      play('slash.4', { ...p, x: p.x + 0.38 }, 0.97, 0.11, tag)
      play('ja.sukuna.drive', player, 0.95, 0.26, tag)
    } else {
      play('fire.jet', p, 1, 0.045, 'flame')
      play('fire.trail', p, 0.5, 0.115, 'flame', false, undefined, 0.24)
      play('ja.sukuna.fire', player, 0.98, 0.23, tag)
    }
  }
  function bat(s, g, id, key) {
    const side = s.z < 0 ? -1 : 1
    const seat = s.seat ?? side
    const state = key === 'human' ? g.striker : key === 'ai' ? g.rivalStriker : g[key + 'Striker']
    if (id === 'sukuna' && state && state.stacks === state.maxStacks && !stacks.has(seat)) {
      stacks.add(seat)
      play('curse.charge', s, 0.62, 0.08, 'rally')
    }
    if (returnFire && returnFire !== side) {
      cancel((n) => n.tag === 'flame')
      if (g.ball.fireReply) spark = side
      returnFire = null
    }
    if (flight && !flight.committed && flight.side === side && flight.seat === s.seat && id === 'sukuna') {
      flight.committed = true
      flight.hand = s.hand
      flight.variant = s.seq == null ? (s.hand === -1 ? 1 : 0) : s.seq % 2
      release(flight.skill, s, g[key])
      if (flight.skill === '開') returnFire = side
    } else flight = null
  }
  function bounce(surface, p) {
    if (spark && ['edge', 'table'].includes(surface) && p.z * spark < 0) {
      play('fire.spark', p, 0.7, 0.065, 'rally')
      spark = null
    }
    if (
      !flight?.committed ||
      flight.skill !== '解' ||
      !['edge', 'table'].includes(surface) ||
      p.z * flight.side >= 0
    )
      return
    play('slash.short', { ...p, x: p.x + 0.35 * flight.side * flight.hand }, 1.1, 0.03, 'rally')
    flight = null
  }
  function celebrate(kind, p) {
    if (kind === 'match') {
      cancel((n) => n.tag === 'rally' || n.tag === 'flame')
      play('ja.sukuna.point', p, 0.94, 0.04, 'shrine')
      play('curse.pull', null, 0.76, 0.23, 'shrine')
      play('sukuna.domain', null, 0.75, 0.81, 'shrine')
      play('ja.sukuna.domain', p, 1, 1.24, 'shrine')
      play('curse.wave', null, 0.64, 2.08, 'shrine')
    } else if (![...active].some((n) => n.bus === 'voice') && kind !== 'point') {
      play(kind === 'rally' ? 'ja.sukuna.rally' : 'ja.sukuna.point', p, 0.85, 0.14, 'cheer')
    }
  }
  return { cast, bat, bounce, celebrate, reset }
}
