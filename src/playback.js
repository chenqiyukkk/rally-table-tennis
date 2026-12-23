import { advance, clamp, dt } from './physics.js'
import { diveTiming } from './motion.js'

// Server time, not arrival time, determines how far to move between packets.
// Keep the decoded state immutable: deltas refer to it, never to the drawn pose.
export class Playback {
  accept(packet,received) {
    const prev=this.snapshot
    const next=packet.state || {...prev,...packet.patch}
    if(!next) return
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
    if(!s || s.timeout || s.phase==='over' || s.waiting) return
    const rate=s.simRate??g.rate
    const age=clamp((now-this.received)/1000,0,.09)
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
    for(const key of ['human','ai']){
      const p=s[key]
      if(!p)continue
      g[key]={...p,x:p.x+p.vx*t,z:p.z+p.vz*t}
    }
    g.ball={...s.ball}
    if(s.phase==='play'){
      g.elapsed=s.elapsed+t
      for(let left=t;left>0;left-=dt) advance(g.ball,Math.min(dt,left))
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
