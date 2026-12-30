import { Game } from './game.js'
import { blank, drive, predict } from './physics.js'
import { brushThreshold } from './motion.js'
import { normalizeEquipment } from './equipment.js'
import { jpenSkill } from './characters.js'

export const lessons = [
  {
    name: '准备与站位',
    cue: '左键正手，右键或 F 反手。按 A 左移，再按 D 回中。连续轻点走小步，双击同一方向键并按住第二下快移。按住 Shift 下蹲救低球，移速变慢，松开后需要时间起身。',
    touchCue: '摇杆先向左推，再向右推。轻推走位，推到外圈按住可向八个方向快移。同向连推两次并按住也能快移。',
  },
  {
    name: '正手攻球',
    cue: '球快落台时按住左键约 0.3 秒。保持鼠标平稳，蓄力到四成左右松开。',
    touchCue: '点「送一球」。球快落台时按住「正手」约 0.3 秒，手指别滑，蓄力四成松手。',
    hand: 1,
    spin: 0,
    tags: ['正手攻球'],
  },
  {
    name: '反手攻球',
    cue: '球快落台时按住右键或 F 约 0.3 秒。鼠标保持平稳，蓄力四成松开，打出反手快拨。',
    touchCue: '按住「反手」约 0.3 秒，手指别滑。蓄力四成松手，打出反手快拨。',
    hand: -1,
    spin: 0,
    tags: ['反手快拨'],
    penhold: {
      name: '反手推挡',
      cue: '日直用同一面胶皮推挡。按住右键约 0.3 秒，蓄力四成，平稳松开。',
      touchCue: '日直用同一面胶皮推挡。按住「反手」约 0.3 秒，别滑动，蓄力四成松手。',
      tags: ['反手推挡'],
    },
  },
  {
    name: '正手拉球',
    cue: '对出台的下旋球，用左键引拍，快触球时短促向上刷，注意看球飞过网。',
    touchCue: '按住「正手」，快触球时用同一根手指向上滑一下再松手，拉出上旋。',
    hand: 1,
    spin: -36,
    brush: 1,
    tags: ['正手拉下旋', '正手弧圈', '高调弧圈', '前冲弧圈'],
  },
  {
    name: '反手拉球',
    needsBackRubber: true,
    cue: '按住右键或 F 引拍。球到身前时，向上刷鼠标再松键。右键上刷会跳页的话，直接用 F。',
    touchCue: '这次按住「反手」。等球弹到身前，向上滑一下再松手。',
    hand: -1,
    spin: -36,
    brush: 1,
    tags: ['反手拉下旋', '反手弧圈'],
  },
  {
    name: '搓球',
    cue: '台内短下旋：右键引拍，在球弹起后向下短切。先练稳定过网。',
    touchCue: '按住「反手」，球弹起后短促下滑再松手。轻轻切出下旋，先求过网。',
    hand: -1,
    spin: -34,
    short: true,
    brush: -1,
    tags: ['搓球'],
  },
  {
    name: '拧拉',
    needsBackRubber: true,
    cue: '台内短球，按住右键或 F 引拍。先架肘、收腕，让拍头朝向自己。触球时向上刷，熟练后再加横向摩擦。',
    touchCue: '接台内短球，按住「反手」，快触球时向上滑再松手。熟练后斜向上滑，加点侧旋。',
    hand: -1,
    spin: -19,
    short: true,
    brush: 1,
    tags: ['反手拧拉', '上步拧拉'],
  },
  {
    name: '挑打',
    cue: '正手台内短球：左键小引拍，球弹起来就在台面上方短促向上挑。',
    touchCue: '短按「正手」，球刚弹起就向上轻挑再松手，别蓄满力。',
    hand: 1,
    spin: 0,
    short: true,
    brush: 1,
    tags: ['正手挑打'],
  },
  {
    name: '侧身发球',
    serve: 0,
    hand: 1,
    cue: '按住空格半秒，持拍手向肩侧引拍。松开抛球，按住左键等球落下。按 V 看第一人称。',
    touchCue: '长按「正手」即可自动抛球，保持按住，等球下落自动击出。',
  },
  {
    name: '勾手发球',
    serve: 2,
    hand: 1,
    cue: '按住空格让球拍低撤，松开抛球、提肘。按住左键，球下落时向右短扫，发出侧旋。',
    touchCue: '长按「正手」自动抛球，球下落快触拍时向右短扫，带出侧旋。',
  },
]

// Retain each course's index for saved progress. The active row supplies
// the same stroke label and racket to the coach, the court and the grader.
function lessonPlan(config) {
  const selected = normalizeEquipment(config)
  const single = selected.blade === 'jpen'
  const teaching = normalizeEquipment()
  return lessons.map(row => {
    if (single && row.penhold) return { ...row, ...row.penhold, equipment: selected }
    // Long pips cannot generate the required hook-serve sidespin from rest.
    if ((single && row.needsBackRubber) || (row.serve === 2 && selected.forehand.type === 'long')) {
      const reason = row.serve === 2 ? '长胶难发强侧旋' : '日直没有反面胶皮'
      const notice = reason + '，本课借用双面反胶教学横板。'
      return { ...row, equipment: teaching, cue: notice + row.cue, touchCue: notice + row.touchCue }
    }
    return { ...row, equipment: selected }
  })
}

export class Tutorial extends Game {
  constructor(event, equipment) {
    super(event)
    this.training = true
    this.lessons = lessonPlan(equipment)
    this.lesson = 0
    this.hits = 0
    this.steps = new Set()
    this.arm()
  }
  get currentLesson() {
    return this.lessons[this.lesson]
  }
  arm() {
    this.stopInput()
    const row = this.currentLesson
    this.equipment = row.equipment
    this.server = row?.serve != null ? 1 : -1
    this.kind = row?.serve ?? 0
    this.hideServe = false
    this.easyServe = true
    this.ready()
    this.playerCut = null
    this.note = ''
    this.result = ''
    this.accepted = false
    this.clock = 0
    this.phase = 'ready'
    if (this.server !== 1) {
      this.human.z = row?.short ? 1.525 : 1.95
      this.ai.x = 0
      this.ball = blank(0, 1, -1.42)
    }
  }
  next(i) {
    this.lesson = i
    this.hits = 0
    this.steps.clear()
    this.arm()
  }
  get done() {
    return this.lesson === 0 ? this.steps.size === 2 : this.hits >= 2
  }
  get baseRate() {
    return 0.58
  }
  keyDown(code, time, input) {
    super.keyDown(code, time, input)
    if (this.lesson === 0 && (code === 'KeyA' || code === 'KeyD')) this.steps.add(code)
  }
  move(t) {
    super.move(t)
    if (this.lesson === 0) this.human.x = Math.max(-0.75, Math.min(0.75, this.human.x))
  }
  cycle() {} // The drill fixes the stance.
  beginToss() {
    if (this.done) return
    if (this.currentLesson.serve != null) {
      if (this.phase === 'point') this.arm()
      return super.beginToss()
    }
    if (this.lesson && !this.done && ['ready', 'point'].includes(this.phase)) this.feed()
  }
  feed() {
    this.arm()
    const row = this.currentLesson
    const x = this.direction * (row.hand === 1 ? 0.36 : -0.19)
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
  strike(p, s, hand, label, ...args) {
    const deflected = super.strike(p, s, hand, label, ...args)
    if (s === 1) {
      this.plan = null
      // The held or queued gesture can outlive the pointer's velocity.
      // Score exactly the motion the racket used to launch the ball.
      const { x: across, y: up } = p.swing.brush
      this.playerCut = { label, hand, up, across, side: this.ball.side, power:p.swing.power }
    }
    return deflected
  }
  point(winner, cause) {
    const row = this.currentLesson
    const hit = this.playerCut
    this.phase = 'point'
    this.clock = 0
    this.landing = null
    this.held = this.queue = null
    if (row.serve != null) {
      if (!hit) this.result = '等球抛起后按住左键，直到触球。'
      else if (hit.hand !== row.hand) this.result = '这节课用正手，请按左键发球。'
      else if (winner !== 1) this.result = cause + '，下次把方向瞄向台面中央。'
      else if (row.serve === 2 && !(hit.across * this.direction > 0.16 && Math.abs(hit.side) > 18))
        this.result = '发球上台了。触球前向' + (this.direction < 0 ? '左' : '右') + '扫快一点，带出侧旋。'
      else {
        this.hits++
        this.accepted = true
        this.result = '好球！有效发球 ' + this.hits + ' / 2'
      }
      return
    }
    const correction = lessonCorrection(row,hit,this.note,winner,cause)
    if (correction) this.result = correction
    else {
      this.hits++
      this.accepted = true
      this.result = '好球！' + row.name + ' · 有效回球 ' + this.hits + ' / 2'
    }
  }
  tick(t) {
    if (this.phase === 'point') return
    super.tick(t)
    if (this.currentLesson.serve != null) {
      if (this.phase === 'play' && this.receiver === -1 && !this.remaining) this.point(1, '发球上台')
      if (this.phase === 'point' && this.letServe && !this.result) this.result = '擦网重发，再来一球。'
    }
  }
}

// Give one correction, starting with the input that changes the shot family.
// Use the actual gesture and effort recorded at contact, even after a miss.
function lessonCorrection(row,hit,note,winner,cause) {
  if (!hit) return note || '没接到。球快落台时就开始引拍。'
  if (hit.hand !== row.hand) return '换成' + (row.hand===1?'正手':'反手') + '，在身前迎球。'
  if (hit.label === '直板反手攻' && row.tags.includes('反手推挡'))
    return '直板反手攻 · 早点松开，力度低于 ' + Math.round(jpenSkill.attackPower * 100) + '% 再推挡。'
  if (row.brush && row.brush * hit.up < brushThreshold)
    return hit.label + ' · 松开前' + (row.brush>0?'向上刷':'向下切') + '一下。'
  if (!row.tags.includes(hit.label)) {
    if (!row.brush && Math.abs(hit.up) >= brushThreshold) return hit.label + ' · 保持平稳，别刷球。'
    if (!row.brush && hit.power < .27) return hit.label + ' · 蓄力太短，到四成再松开。'
    if (!row.brush && hit.power > .67) return hit.label + ' · 蓄力太长，四成就松开。'
    return hit.label + (row.short?' · 向前一步，在台内击球。':' · 退半步，让球出台再打。')
  }
  if (winner !== 1) {
    if (cause?.includes('下网')) return '下网 · ' + (row.brush===-1?'下切幅度小一点。':'拍面稍抬高。')
    if (cause?.includes('出界')) return '出界 · 缩短蓄力，瞄向台内。'
    return hit.label + ' · ' + cause + '。瞄向球台中间。'
  }
  return ''
}
