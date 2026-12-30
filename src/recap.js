// The score and the service side on a tape always use the recording
// player's perspective, including a partner's turn in a doubles match.
export function pointIndex(tape) {
  const points = []
  const rackets = (tape.players ?? []).map(({ id }) => ({
    id,
    hits: 0,
    serves: { won: 0, total: 0 },
    kmh: 0,
    fastest: -1,
  }))
  const count = rackets.length
  const peaks = new Float64Array(count)
  const serve = { won: 0, total: 0 },
    receive = { won: 0, total: 0 }
  let a,
    b,
    previous,
    current,
    boundary = 0
  let whole = !tape.full,
    longest = -1,
    fastest = -1,
    streak = 0,
    run = 0
  tape.forEachMoment((time, phase, me, them, server, rally, speed2, serverSeat, swapped) => {
    if (![me, them].every((n) => Number.isInteger(n) && n >= 0)) {
      whole = false
      current = previous = null
      a = b = undefined
      run = 0
      boundary = time
      return
    }
    if (a == null) {
      if (me || them) whole = false
    } else if (a !== me || b !== them) {
      // 乾坤 exchanges totals after the rally. Track who won before
      // the exchange, but keep the real scoreboard in the playback label.
      const scoredA = swapped ? them : me,
        scoredB = swapped ? me : them
      const won = scoredA === a + 1 && scoredB === b
      const lost = scoredB === b + 1 && scoredA === a
      // A delta can skip the whole point break. Do not use the new
      // server or the reset rally counter from that next ready frame.
      if (current && (won || lost) && time > current.start) {
        const stats = current.server === 1 ? serve : receive
        stats.total++
        if (won) stats.won++
        run = won ? run + 1 : 0
        streak = Math.max(streak, run)
        const point = {
          number: me + them,
          first: current.first,
          score: [me, them],
          won,
          swapped: !!swapped,
          server: current.server,
          gamePoint: Math.max(a, b) >= 10 && a !== b ? (a > b ? 1 : -1) : 0,
          hits:
            (phase === 'point' || phase === 'over') && Number.isInteger(rally)
              ? Math.max(current.hits, rally)
              : current.hits,
          kmh: Math.round(Math.sqrt(current.speed2) * 3.6),
          from: current.from,
          scored: time,
          to: Math.min(tape.duration, time + (phase === 'over' ? 1 : 0.72)),
        }
        const last = points.at(-1)
        if (last) last.to = Math.min(last.to, point.from)
        if (
          point.hits > (points[longest]?.hits ?? 0) ||
          (point.hits &&
            point.hits === points[longest]?.hits &&
            point.gamePoint &&
            !points[longest].gamePoint)
        )
          longest = points.length
        if (point.kmh > (points[fastest]?.kmh ?? 0)) fastest = points.length
        if (rackets[current.first]) {
          const service = rackets[current.first].serves
          service.total++
          if (won === (current.server === 1)) service.won++
          // A recovered score packet can include multiple strokes. Use the
          // legal rotation for totals, but attribute speed only if sampled.
          for (let i = 0; i < count; i++) {
            const seat = (current.first + i) % count
            const record = rackets[seat]
            record.hits += Math.max(0, Math.ceil((point.hits - i) / count))
            if (current.speeds[seat] > peaks[seat]) {
              peaks[seat] = current.speeds[seat]
              record.kmh = Math.round(Math.sqrt(peaks[seat]) * 3.6)
              record.fastest = points.length
            }
          }
        }
        points.push(point)
      } else {
        whole = false
        run = 0
      }
      current = null
      boundary = time
    }
    a = me
    b = them
    if (phase === 'play' || phase === 'toss') {
      if (!current || server !== current.server || (phase === 'toss' && previous === 'play')) {
        current = {
          start: time,
          from: Math.max(boundary, time - 0.32),
          server,
          hits: 0,
          speed2: 0,
          first: serverSeat,
          speeds: new Float64Array(count),
        }
      }
      if (phase === 'play') {
        if (Number.isInteger(rally)) current.hits = Math.max(current.hits, rally)
        current.speed2 = Math.max(current.speed2, speed2)
        if (count && Number.isInteger(rally) && rally > 0) {
          const seat = (current.first + rally - 1) % count
          current.speeds[seat] = Math.max(current.speeds[seat], speed2)
        }
      }
    } else {
      // A let, overturned serve or void point leaves the score unchanged.
      // Discard that attempt, including its ball speed and stroke count.
      current = null
      if (previous !== phase) boundary = time
    }
    previous = phase
  })
  const complete =
    whole && previous === 'over' && Math.max(a, b) >= 11 && Math.abs(a - b) >= 2 && points.length === a + b
  return { points, complete, serve, receive, streak, longest, fastest, rackets }
}

export function chapterAt({ points }, time) {
  let lo = 0,
    hi = points.length
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (points[mid].from <= time) lo = mid + 1
    else hi = mid
  }
  return lo > 0 && time <= points[lo - 1].to ? lo - 1 : -1
}

export function playbackRange(tape, report, index) {
  const point = report?.points[index]
  return point ? { from: point.from, to: point.to } : { from: 0, to: tape.duration }
}
