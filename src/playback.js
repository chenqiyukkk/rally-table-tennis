import { advance, clamp, dt } from './physics.js'
import { diveTiming } from './motion.js'
import { advanceActions, emotes } from './emotes.js'
import { sixEyesRate } from './gojo.js'

const seats = ['human', 'ai']

// Server time, not arrival time, determines how far to move between packets.
// Keep the decoded state immutable: deltas refer to it, never to the drawn pose.
export class Playback {
  actionClocks = { human: null, ai: null }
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
  accept(packet,received) {
    const prev=this.snapshot
    let next=packet.state || {...prev,...packet.patch}
    if(!next) return
    if (this.cancelledEmote && next.human?.emote?.seq === this.cancelledEmote)
      next = { ...next, human: { ...next.human, emote: null } }
    if(next.diveCut==null || next.rally!==prev?.rally) this.cutShown=0
    const continuous=prev && prev.phase===next.phase && prev.rally===next.rally &&
      prev.server===next.server && !next.review && !prev.review && !next.timeout && !prev.timeout && prev.diveCut==null && next.diveCut==null && next.time>=prev.time &&
      (received-this.received)<180
    if(!continuous) this.shown=null
    this.received=received
    this.snapshot=next
    return next
  }
  render(g,now,elapsed) {
    const s=this.snapshot
    if(!s || s.waiting) return
    const rate=s.simRate??g.rate
    const age=clamp((now-this.received)/1000,0,.09)
    // The gesture clock always runs in real seconds, including between
    // points. Finish the last animation even after the final score packet.
    const over = s.phase === 'over'
    for (const key of seats) {
      const p = s[key]
      if (p?.shoutAge == null && !p?.emote) continue
      const actor = { ...p }
      if (p.emote) actor.emote = this.emoteFrame(key, p.emote, now)
      else advanceActions(actor, over ? Math.max(0, (now-this.received)/1000) : age)
      g[key] = actor
    }
    if(s.timeout || over) return
    if(s.review){
      g.review={...s.review,age:s.review.age+age}
      g.time=s.time
      return
    }
    if(s.diveCut!=null){
      // Animate the camera between snapshots, never the frozen ball. Only
      // the server releasing the cut can restart play on either seat.
      // Late packets must not pull the camera or the planted palm backwards.
      this.cutShown=Math.max(this.cutShown,Math.min(diveTiming.cut,s.diveCut+age))
      g.diveCut=this.cutShown
      g.time=s.time
      return
    }
    // Smooth the caster's pose and the shared ball effect between updates
    // without writing extrapolated time back into the delta baseline.
    for (const key of ['gojo', 'rivalGojo']) {
      const state = s[key], field = state?.field
      if (field) g[key] = { ...state, field: { ...field, age: Math.min(field.duration, field.age + age) } }
    }
    const target=s.time+age*rate
    // The frame interval can straddle a serve or hit. Only extrapolate
    // from receipt of that new shot, then ease small clock corrections.
    if(this.shown===null) this.shown=target
    else {
      const expected=this.shown+elapsed*rate
      const time=clamp(expected+(target-expected)*.24,s.time,s.time+.09*rate)
      this.shown=Math.max(this.shown,time)
    }
    const t=this.shown-s.time
    g.time=this.shown
    g.clock=s.clock+t
    if(s.phase==='point') return
    for(const key of seats){
      const p=s[key]
      if(!p)continue
      const actor = p.emote || p.shoutAge != null ? g[key] : { ...p }
      actor.x = p.x + p.vx*t
      actor.z = p.z + p.vz*t
      g[key] = actor
    }
    g.ball={...s.ball}
    if(s.phase==='play'){
      g.elapsed=s.elapsed
      for(let left=t;left>0;left-=dt) {
        const flight=Math.min(dt,left)*sixEyesRate(g)
        advance(g.ball,flight)
        g.elapsed+=flight
      }
    }else if(s.phase==='toss'){
      g.ball.y+=t*(g.ball.vy-4.905*t)
      g.ball.vy-=9.81*t
    }else if(s.phase==='ready'){
      const server=s.server===1?s.human:s.ai
      g.ball.x+=server.vx*t
      g.ball.z+=server.vz*t
    }
  }
}
