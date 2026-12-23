// Times are in real seconds. The ball and both player clocks stay frozen.
export const replayTiming = { contact: 1.65, verdict: 2.25, end: 3.65, appeal: 3 }
const seat = side => side === 1 ? 0 : 1

export function canReview(g, side = 1) {
  if (!g.hookRules || !g.credits[seat(side)] || g.challenged || g.reviewQueued || g.timeout) return false
  if (g.review) return g.review.stage === 'call' && side === g.server
  return side === -g.server && (g.phase === 'toss' || (g.phase === 'play' && g.rally === 1))
}

function replay(g, appeal) {
  g.challenged = true
  g.held = g.queue = null
  // This is the same contact constraint that positions the head in athlete.js.
  // Neither the player's skill nor the umpire's initial read can change it.
  g.review = { stage: 'replay', age: 0, appeal, hidden: !!g.launch.hidden }
}

export function challenge(g, side = 1) {
  if (!canReview(g, side)) return false
  if (g.phase === 'toss') g.reviewQueued = true
  else replay(g, !!g.review)
  return true
}

// In PvP run exactly once, after transferring the first ball to the receiver.
export function judgeServe(g) {
  if (!g.hookRules) return
  if (g.reviewQueued) {
    g.reviewQueued = false
    replay(g, false)
    return
  }
  const { kind, hidden, headGap, penaltyFactor = 1 } = g.launch
  if (kind !== 2) return
  // Only a close, visible hook can be misread by the on-court official.
  const chance = hidden ? 0.18 : headGap < 0.19 ? 0.03 : 0
  if (Math.random() < chance * penaltyFactor) {
    const cpu = !g.online && g.server === -1
    const duration = cpu || !g.credits[seat(g.server)] ? 1.1 : replayTiming.appeal
    g.review = { stage: 'call', age: 0, duration }
    g.held = g.queue = null
  } else if (!g.online && g.server === 1 && Math.random() < (hidden ? 0.14 : 0.02) * penaltyFactor) {
    challenge(g, -1)
  }
}

export function advanceReview(g, seconds) {
  const r = g.review
  r.age += seconds
  if (r.stage === 'resume') {
    if (r.age >= r.duration) g.review = null
    return
  }
  if (r.stage === 'call') {
    if (!g.online && g.server === -1 && !g.launch.hidden && r.age > 0.6 && challenge(g, -1)) return
    if (r.age < r.duration) return
    g.review = null
    g.point(-g.server, '裁判判罚 · 遮挡发球')
    return
  }
  if (r.age < replayTiming.end) return
  g.review = null
  if (r.appeal === r.hidden) g.credits[seat(r.appeal ? g.server : -g.server)]--
  if (r.hidden) {
    g.point(-g.server, r.appeal ? '鹰眼确认遮挡 · 维持原判' : '质疑成功 · 遮挡发球')
  } else if (r.appeal) {
    // The umpire interrupted a legal service. Replay the point, preserving
    // service order, an armed skill and both players' review allowances.
    g.warning = true
    g.phase = 'point'
    g.clock = 0
    g.cause = '申诉成功 · 发球合法 · 重发'
    g.landing = null
  } else {
    // Restore the live view before restarting the interrupted ball.
    g.review = { stage: 'resume', age: 0, duration: 0.85 }
  }
}
