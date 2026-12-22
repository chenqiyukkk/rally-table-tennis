import { Game } from './game.js'
import { blank, drive, predict } from './physics.js'
import { brushThreshold } from './motion.js'

export const lessons = [
  { name:'准备与站位', cue:'左键是正手，右键是反手。先按 A 左移，再按 D 回到中线；记住 W 上步、S 退步。' },
  { name:'正手攻球', cue:'来球到正手侧。鼠标不要刷，按住左键约 0.2 秒，球弹起后在身前触球。', hand:1, spin:0, tags:['正手攻球'] },
  { name:'反手攻球', cue:'来球到反手侧。鼠标保持平稳，按住右键约 0.2 秒。游戏里这板叫反手快拨。', hand:-1, spin:0, tags:['反手快拨'] },
  { name:'正手拉球', cue:'对出台的下旋球，用左键引拍，快触球时短促向上刷，注意看球飞过网。', hand:1, spin:-36, brush:1, tags:['正手拉下旋','正手弧圈','高调弧圈','前冲弧圈'] },
  { name:'反手拉球', cue:'换右键引拍，在身前向上刷球。先看触球结果，再提高力度。', hand:-1, spin:-36, brush:1, tags:['反手拉下旋','反手弧圈'] },
  { name:'搓球', cue:'台内短下旋：右键引拍，在球弹起后向下短切。先练稳定过网。', hand:-1, spin:-34, short:true, brush:-1, tags:['搓球'] },
  { name:'拧拉', cue:'反手台内短球：右键引拍，触球时向上刷，熟练后再加一点横向摩擦。', hand:-1, spin:-19, short:true, brush:1, tags:['反手拧拉','上步拧拉'] },
  { name:'挑打', cue:'正手台内短球：左键小引拍，球弹起来就在台面上方短促向上挑。', hand:1, spin:0, short:true, brush:1, tags:['正手挑打'] },
]
export class Tutorial extends Game {
  constructor(event) {
    super(event)
    this.lesson = 0
    this.hits = 0
    this.steps = new Set()
    this.arm()
  }
  arm() {
    this.stopInput()
    this.server = -1
    this.ready()
    this.playerCut = null
    this.note = ''
    this.result = ''
    this.clock = 0
    this.phase = 'ready'
    this.human.z = lessons[this.lesson]?.short ? 1.525 : 1.95
  }
  next(i) {
    this.lesson = i
    this.hits = 0
    this.steps.clear()
    this.arm()
  }
  get done() { return this.lesson === 0 ? this.steps.size === 2 : this.hits >= 2 }
  get rate() { return 0.58 }
  keyDown(code, time) {
    super.keyDown(code, time)
    if (this.lesson === 0 && (code === 'KeyA' || code === 'KeyD')) this.steps.add(code)
  }
  move(t) {
    super.move(t)
    if (this.lesson === 0) this.human.x = Math.max(-0.75,Math.min(0.75,this.human.x))
  }
  beginToss() {
    if (this.lesson && !this.done && ['ready','point'].includes(this.phase)) this.feed()
  }
  feed() {
    this.arm()
    const row = lessons[this.lesson]
    const x = row.hand === 1 ? 0.36 : -0.19
    const target = row.short ? 0.69 : 1.06
    this.ball = drive(blank(x, 1.14, -0.85), x, target, row.short ? 0.51 : 0.47, row.spin, 0, 0.08)
    this.phase = 'play'
    this.receiver = 1
    this.rally = 1
    this.remaining = 1
    const path = predict(this.ball, 1, 1)
    this.landing = path.landing
    this.samples = path.samples
    this.elapsed = 0
  }
  strike(p, s, hand, label, service, power) {
    super.strike(p,s,hand,label,service,power)
    if(s === 1) {
      this.plan = null
      this.playerCut = {label, hand, up:this.motion.up}
    }
  }
  point(winner, cause) {
    const row = lessons[this.lesson]
    const hit = this.playerCut
    this.phase = 'point'
    this.clock = 0
    this.landing = null
    this.held = this.queue = null
    if(!hit) this.result = '没接到：' + (this.note || '等第一跳后，让球来到身前再击球。')
    else if(!row.tags.includes(hit.label) || hit.hand !== row.hand) this.result = '打出了' + hit.label + '。再试一次目标动作。'
    else if(row.brush && row.brush * hit.up < brushThreshold) this.result = row.brush > 0 ? '击球了，但没刷出足够上旋。' : '击球了，但下切还不够。'
    else if(winner !== 1) this.result = hit.label + '：' + cause + '。下球稍微瞄向球台中间。'
    else {
      this.hits++
      this.result = '好球：' + row.name + '，有效回球 ' + this.hits + ' / 2。'
    }
  }
  tick(t) {
    if(this.phase === 'point') return
    super.tick(t)
  }
}
