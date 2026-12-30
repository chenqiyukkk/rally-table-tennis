import { advance, clamp, dt } from './physics.js'
import { diveTiming } from './motion.js'
import { advanceActions, emotes } from './emotes.js'
import { sixEyesRate } from './gojo.js'
import { bufferBrush, rallyChargeSeconds } from './game.js'
import { resilienceSkill } from './characters.js'
import { myReturn, serverKey } from './doubles.js'

const seats = ['human', 'ai', 'partner', 'rivalPartner']
const nestedFields = [...seats, 'partnerCondition', 'rivalPartnerCondition']
const casters = ['gojo', 'rivalGojo', 'partnerGojo', 'rivalPartnerGojo']
const syncedFields = [
  ...seats, 'ball', 'held', 'queue', 'charging',
  ...casters, 'review', 'diveCut', 'time', 'clock', 'elapsed',
]

// Apply only fields carried by a delta so Game setters (athleteId, equipment)
// skip redundant work, while always restoring fields local preview or playback
// interpolation can mutate even when a server delta omits them.
export function applySnapshot(g, packet, s) {
  const delta = packet.state || packet.patch
  if (delta) for (const key of Object.keys(delta)) g[key] = s[key]
  if (packet.changes) for (const key of Object.keys(packet.changes)) g[key] = s[key]
  for (const key of syncedFields) {
    if (key in s && g[key] !== s[key]) g[key] = s[key]
  }
}

function decodeSnapshot(previous, packet) {
  if (packet.state) return packet.state
  const next = { ...previous, ...packet.patch }
  const changes = packet.changes
  if (!changes) return next
  for (const key of nestedFields) {
    if (changes[key]) next[key] = { ...previous[key], ...changes[key] }
  }
  if (changes.conditions)
    next.conditions = changes.conditions.map((delta, i) => ({ ...previous.conditions[i], ...delta }))
  return next
}

// Server time, not arrival time, determines how far to move between packets.
// Keep the decoded state immutable: deltas refer to it, never to the drawn pose.
export class Playback {
  actionClocks = { human: null, ai: null }
  posErr = { human: null, ai: null }
  ballErr = null
  prevSnap = null
  renderedSnap = null
  lastBall = null
  lastShown = null
  anchorTime = null
  anchorAt = null
  emoteFrame(key, action, now) {
    // A delayed packet can have an earlier pose than the frame we just
    // displayed. Ease the phase error without ever reversing the camera.
    const target = action.age + Math.max(0, now - this.received) / 1000
    let clock = this.actionClocks[key]
    if (!clock || clock.seq !== action.seq) {
      clock = this.actionClocks[key] = { seq: action.seq, age: target, now }
    } else {
      const delta = Math.max(0, now - clock.now) / 1000
      const expected = clock.age + delta
      const drift = target - expected
      clock.age = drift > 0.18 ? target : expected + clamp(drift * 0.2, -delta * 0.2, delta * 0.2)
      clock.now = now
    }
    return clock.age < emotes[action.id].duration ? { ...action, age: clock.age } : null
  }
  interruptEmote(g) {
    // Give racket input priority locally, including over packets still in flight.
    this.cancelledEmote = g.human.emote.seq
    g.human = { ...g.human, emote: null }
    this.snapshot = { ...this.snapshot, human: { ...this.snapshot.human, emote: null } }
  }
  // Predict only the locally controlled racket. The server alone changes
  // the ball, declares contact and emits sounds and scoring events.
  previewInput(g, op, hand, motion, now) {
    const s = this.snapshot
    if (!s || !myReturn(s) || s.phase !== 'play' || g.spectating || g.waiting ||
        g.timeout || g.review || g.diveCut != null || g.recovering || g.shouting) return
    const pending = this.preview ?? s
    const until = now + clamp((g.pingMs ?? 100) + 100, 180, 350)
    if (op === 'cancel' || (op === 'pause' && hand === true)) {
      this.preview = { until, held: null, queue: null, keepQueue: op === 'cancel' && g.isPvp }
    } else if (op === 'press') {
      const queue = pending.keepQueue ? s.queue : pending.queue
      const current = pending.held ?? queue
      if (current && current.hand !== hand && g.skill === resilienceSkill) {
        // A correction inherits charged power. Waiting after a release earns
        // no extra power, and the old hand can still arrive in earlier packets.
        const duration = queue ? queue.power * rallyChargeSeconds * g.pace :
          pending.down != null ? (now - pending.down) * g.rate / 1000 : g.time - current.start
        const down = now - 1000 * duration / g.rate
        const held = queue ? { hand, start: g.time - duration } : { ...current, hand }
        this.preview = { until, down, held, queue: null, corrected: true }
        return
      }
      if (pending.held || (queue && (!g.sixEyes || queue.hand !== hand))) return
      const old = s.queue?.start ?? s.held?.start
      this.preview = { until, old, down: now, held: { hand, start: g.time }, queue: null }
    } else if (op === 'release' && pending.held?.hand === hand) {
      const down = pending.down ?? now - 1000 * (g.time - pending.held.start) / g.rate
      const power = clamp((now - down) * g.rate / (1000 * rallyChargeSeconds * g.pace), 0, 1)
      const queue = { ...pending.held, power, preview: true }
      bufferBrush(queue, motion)
      this.preview = { until, old: pending.old, down, held: null, queue, corrected: pending.corrected }
    }
  }
  drawPreview(g, now, elapsed) {
    const s = this.snapshot, p = this.preview
    // Restore the authoritative inputs even if no new packet has arrived.
    g.held = s.held
    g.queue = s.queue
    if (now >= p.until || g.spectating || g.recovering || g.shouting) {
      this.preview = null
      return
    }
    const input = p.held ?? p.queue
    if (!input) {
      g.held = null
      if (!p.keepQueue) g.queue = null
      if (!g.queue) g.human.wind = 0
      return
    }
    const ack = p.held ? s.held : s.queue
    if (ack && (p.corrected ? ack.hand === input.hand : ack.start !== p.old)) {
      if (input.preview) delete input.preview
      // A late echo would otherwise pull the wrist back to its first frame.
      input.start += elapsed * g.rate * 0.4
      if (ack.hand !== input.hand || input.start >= ack.start || g.time - ack.start >= 0.12 * g.rate) {
        this.preview = null
        return
      }
    } else {
      input.start = g.time - Math.max(0, now - p.down) * g.rate / 1000
    }
    if (p.queue) bufferBrush(input, g.motion)
    else if (g.sixEyes && !g.remaining) bufferBrush(input, g.motion, g.elapsed)
    g.held = p.held
    g.queue = p.queue
    g.human.grip = input.hand
    g.human.wind = g.power
  }
  accept(packet, received) {
    const prev = this.snapshot
    // Local emote cancellation and preview poses must never become the
    // baseline of the next nested delta.
    let next = this.baseline = decodeSnapshot(this.baseline, packet)
    if (this.cancelledEmote && next.human?.emote?.seq === this.cancelledEmote)
      next = { ...next, human: { ...next.human, emote: null } }
    if (next.diveCut == null || next.rally !== prev?.rally) this.cutShown = 0
    const continuous = prev && prev.phase === next.phase && prev.rally === next.rally &&
      prev.server === next.server && !next.review && !prev.review && !next.timeout && !prev.timeout &&
      prev.diveCut == null && next.diveCut == null && next.time >= prev.time &&
      (received - this.received) < 300
    const rate = next.simRate ?? prev?.simRate ?? 0.55
    if (!continuous) {
      this.shown = null
      this.anchorTime = next.time
      this.anchorAt = received
      this.prevSnap = null
      this.renderedSnap = null
      for (const key of seats) this.posErr[key] = null
      this.ballErr = null
      this.lastBall = null
      this.lastShown = null
    } else {
      // Track minimum-transit server clock asymmetrically: fast packets pull
      // the anchor up briskly while delayed TCP jitter packets barely drag it back.
      const pred = this.anchorAt != null
        ? this.anchorTime + Math.max(0, received - this.anchorAt) / 1000 * rate
        : next.time
      const diff = next.time - pred
      if (diff > 0.14 * rate || diff < -0.25 * rate) this.anchorTime = next.time
      else this.anchorTime = pred + diff * (diff > 0 ? 0.45 : 0.06)
      this.anchorAt = received
      if (!this.prevSnap) this.prevSnap = prev
    }
    if (this.preview && (!continuous || !myReturn(next) || next.waiting)) this.preview = null
    if (next.phase !== 'point' || prev?.phase !== 'point' || next.time < prev.time) this.purpleClock = null
    this.received = received
    this.snapshot = next
    return next
  }
  render(g, now, elapsed) {
    const s = this.snapshot
    if (!s || s.waiting) return
    const rate = s.simRate ?? g.rate
    // During free flight the receiver cannot strike before the bounce.
    // Cover a short network gap here, but keep the original short horizon
    // near contact, during special effects and for all player movement.
    const freeFlight = s.phase === 'play' && s.remaining > 0 && !s.review && s.diveCut == null &&
      !casters.some(key => s[key]?.field)
    const horizon = freeFlight ? 0.16 : 0.09
    const age = clamp((now - this.received) / 1000, 0, horizon)
    // The gesture clock always runs in real seconds, including between
    // points. Finish the last animation even after the final score packet.
    const over = s.phase === 'over'
    for (const key of seats) {
      const p = s[key]
      if (p?.shoutAge == null && !p?.emote) continue
      const actor = { ...p }
      if (p.emote) actor.emote = this.emoteFrame(key, p.emote, now)
      else advanceActions(actor, over ? Math.max(0, (now - this.received) / 1000) : age)
      g[key] = actor
    }
    if (s.timeout || over) return
    if (s.review) {
      g.review = { ...s.review, age: s.review.age + age }
      g.time = s.time
      return
    }
    if (s.diveCut != null) {
      // Animate the camera between snapshots, never the frozen ball. Only
      // the server releasing the cut can restart play on either seat.
      // Late packets must not pull the camera or the planted palm backwards.
      this.cutShown = Math.max(this.cutShown, Math.min(diveTiming.cut, s.diveCut + age))
      g.diveCut = this.cutShown
      g.time = s.time
      return
    }
    // Smooth the caster's pose and the shared ball effect between updates
    // without writing extrapolated time back into the delta baseline.
    for (const key of casters) {
      const state = s[key], field = state?.field
      if (!field) continue
      let progress = field.age + age
      // A late snapshot can otherwise rewind the hand through the snap.
      // Ease the visual clock only. The server still decides when to serve.
      if (field.kind === 'purple') {
        const clock = this.purpleClock
        if (clock && clock.key === key) {
          const delta = Math.max(0, (now - clock.now) / 1000)
          const next = clock.age + delta
          const error = progress - next
          if (error < 0.18) progress = next + clamp(error * 0.25, -0.2 * delta, 0.2 * delta)
        }
        this.purpleClock = { key, age: progress, now }
      }
      g[key] = { ...state, field: { ...field, age: Math.min(field.duration, progress) } }
    }
    const anchorTarget = this.anchorAt != null
      ? this.anchorTime + Math.max(0, now - this.anchorAt) / 1000 * rate
      : s.time + age * rate
    const target = clamp(anchorTarget, s.time, s.time + horizon * rate)
    // The frame interval can straddle a serve or hit. Only extrapolate
    // from receipt of that new shot, then warp clock speed smoothly without freezing.
    if (this.shown === null) this.shown = s.time + age * rate
    else {
      const error = target - this.shown
      const next = Math.abs(error) > 0.22 * rate
        ? target
        : this.shown + Math.max(0, elapsed) * rate * (rate > 0 ? clamp(1 + error / (0.14 * rate), 0.85, 1.18) : 1)
      // Keep the displayed clock monotonic even when the bounce shrinks horizon from 160 ms to 90 ms.
      this.shown = Math.max(this.shown, clamp(next, s.time, s.time + horizon * rate))
    }
    const t = this.shown - s.time
    const stepped = this.renderedSnap && this.renderedSnap !== s && this.prevSnap
    const posDecay = elapsed > 0 ? Math.exp(-elapsed / 0.055) : 1
    const ballDecay = elapsed > 0 ? Math.exp(-elapsed / 0.035) : 1
    g.time = this.shown
    g.clock = s.clock + t
    if (s.phase === 'point') {
      this.renderedSnap = s
      this.prevSnap = null
      this.lastShown = this.shown
      return
    }
    const movement = Math.min(t, 0.09 * rate)
    for (const key of seats) {
      const p = s[key]
      if (!p) continue
      const baseX = p.x + p.vx * movement
      const baseZ = p.z + p.vz * movement
      let err = this.posErr[key]
      if (stepped) {
        const oldP = this.renderedSnap[key]
        if (oldP) {
          const oldMove = Math.min(Math.max(0, this.shown - this.renderedSnap.time), 0.09 * rate)
          const oldX = oldP.x + oldP.vx * oldMove + (err ? err.dx : 0)
          const oldZ = oldP.z + oldP.vz * oldMove + (err ? err.dz : 0)
          const dx = oldX - baseX
          const dz = oldZ - baseZ
          err = Math.hypot(dx, dz) < 0.9 ? { dx, dz } : null
        } else err = null
      }
      if (err) {
        err.dx *= posDecay
        err.dz *= posDecay
        if (Math.abs(err.dx) < 1e-4 && Math.abs(err.dz) < 1e-4) err = null
      }
      this.posErr[key] = err
      const actor = p.emote || p.shoutAge != null ? g[key] : { ...p }
      actor.x = baseX + (err ? err.dx : 0)
      actor.z = baseZ + (err ? err.dz : 0)
      g[key] = actor
    }
    g.ball = { ...s.ball }
    if (s.phase === 'play') {
      g.elapsed = s.elapsed
      let bounces = s.remaining
      for (let left = t; left > 0; left -= dt) {
        const flight = Math.min(dt, left) * sixEyesRate(g)
        const collision = advance(g.ball, flight)
        g.elapsed += flight
        if (collision === 'net' || (collision === 'long' && bounces)) break
        if (collision === 'table' || collision === 'edge') bounces--
        if (freeFlight && bounces === 0 && t - left >= 0.09 * rate) break
      }
      if (stepped && this.lastBall && this.lastShown != null &&
          this.renderedSnap.phase === 'play' && this.renderedSnap.rally === s.rally &&
          this.renderedSnap.remaining === s.remaining) {
        const proj = { ...this.lastBall }
        const stepSim = Math.max(0, this.shown - this.lastShown)
        for (let left = stepSim; left > 0; left -= dt) {
          advance(proj, Math.min(dt, left) * sixEyesRate(g))
        }
        const dx = proj.x - g.ball.x
        const dy = proj.y - g.ball.y
        const dz = proj.z - g.ball.z
        const dist = Math.hypot(dx, dy, dz)
        this.ballErr = dist > 1e-4 && dist < 0.25 ? { dx, dy, dz } : null
      } else if (stepped) {
        this.ballErr = null
      }
      if (this.ballErr) {
        this.ballErr.dx *= ballDecay
        this.ballErr.dy *= ballDecay
        this.ballErr.dz *= ballDecay
        if (Math.hypot(this.ballErr.dx, this.ballErr.dy, this.ballErr.dz) < 5e-4) {
          this.ballErr = null
        } else {
          g.ball.x += this.ballErr.dx
          g.ball.y += this.ballErr.dy
          g.ball.z += this.ballErr.dz
        }
      }
      this.lastBall = { ...g.ball }
      if (this.preview) this.drawPreview(g, now, elapsed)
    } else {
      this.ballErr = null
      this.lastBall = null
      if (s.phase === 'toss') {
        g.ball.y += t * (g.ball.vy - 4.905 * t)
        g.ball.vy -= 9.81 * t
      } else if (s.phase === 'ready') {
        const key = serverKey(s)
        const server = s[key]
        const serverErr = this.posErr[key]
        g.ball.x += server.vx * movement + (serverErr ? serverErr.dx : 0)
        g.ball.z += server.vz * movement + (serverErr ? serverErr.dz : 0)
      }
    }
    this.renderedSnap = s
    this.prevSnap = null
    this.lastShown = this.shown
  }
}
