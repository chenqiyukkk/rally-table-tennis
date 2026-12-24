import { Game, isMoveKey } from '../src/game.js'
import { clamp, dt } from '../src/physics.js'
import { neutral } from '../src/motion.js'
import { normalizeEquipment } from '../src/equipment.js'
import { shoutSkill } from '../src/characters.js'
import { armShot } from '../src/striker.js'

export class RankedGame {
  constructor(level, name, board, athleteId = 'ma', equipment) {
    this.events=[]
    let seq = 0
    this.g=new Game((name,v,contact)=>{
      const event = [name,v]
      event.push({ ...contact, seq: ++seq })
      this.events.push(event)
    })
    this.g.level=level
    this.g.athleteId=athleteId
    this.g.equipment=normalizeEquipment(equipment)
    this.g.ready()
    this.name=name
    this.level=level
    this.board=board
    this.acc=0
  }
  input({op,v,m,yaw}) {
    const g=this.g
    if(op==='pause') {
      this.paused = v===true
      g.stopInput();g.charging=null;g.queue=null
      return
    }
    if(g.phase==='over' || this.paused) return
    if(op==='skill' && g.skill===shoutSkill) return g.useSkill()
    if(op==='armShot' && g.striker?.curse) return armShot(g,v)
    if(g.timeout) return
    if(op==='challenge') return g.challenge()
    if(op==='conceal') return g.setConcealment(v)
    if(g.review || g.diveCut!=null) {
      if(op==='up' && isMoveKey(v)) g.keyUp(v)
      return
    }
    if(op==='timeout') return g.requestTimeout()
    if(op==='armShot') return armShot(g,v)
    if (Number.isFinite(yaw)) g.moveYaw = clamp(yaw, -Math.PI, Math.PI)
    if (m && typeof m==='object') for (const k of Object.keys(neutral))
      if(Number.isFinite(m[k])) g.motion[k]=clamp(m[k],k==='speed'?0:-1,1)
    if (isMoveKey(v)) {
      if(op==='down') g.keyDown(v,performance.now(),m)
      if(op==='up') g.keyUp(v)
    }
    if(op==='charge') g.beginToss()
    if(op==='skill') g.useSkill()
    if(op==='gojo') g.useGojo(v)
    if(op==='jump') g.jump()
    if(op==='toss') g.releaseToss()
    if(op==='cancel') {g.held=null;g.charging=null;g.queue=null}
    if(v===1||v===-1){
      if(op==='cycle')g.cycle(v)
      if(op==='press')g.press(v)
      if(op==='release')g.release(v)
    }
  }
  update(seconds) {
    const g=this.g
    if(!this.paused && g.phase!=='over') {
      this.acc+=Math.min(seconds,0.083)*g.rate
      while(this.acc>=dt){this.acc-=dt;g.tick(dt)}
    }
    if(g.phase==='over'&&!this.rankMessage){
      const [mine,cpu]=g.score, diff=mine-cpu
      try {
        if(!this.board.record(this.level,this.name,mine,cpu))throw Error('Invalid ranked score')
        this.rankMessage='净得分 '+(diff>0?'+':'')+diff+' · 已计入排行榜'
      } catch {
        this.rankMessage='净得分 '+diff+' · 写入榜单失败'
      }
    }
  }
  state() {
    const g=this.g, s={events:this.events,rankMessage:this.rankMessage,diveCut:g.diveCut,dash:g.dash,
      pvpHooks:true,credits:g.credits,review:g.review,reviewQueued:g.reviewQueued,challenged:g.challenged,hideServe:g.hideServe,
      equipment:g.equipment,rivalEquipment:g.rivalEquipment,rivalId:g.rivalId,manong:g.manong,gojo:g.gojo,striker:g.striker,
      athleteId:g.athleteId,skillActive:g.skillActive,skillCooldown:g.skillCooldown,conditions:g.conditions,timeout:g.timeout,warning:g.warning}
    for(const k of ['phase','time','clock','launch','rally','last','spin','remaining','elapsed','cause','held','queue','pendingServe','charging','kind','human','step','special','cpuStyle','ai','ball','landing','score','winner','server','receiver','feedback','note'])
      s[k]=g[k]
    return s
  }
}
