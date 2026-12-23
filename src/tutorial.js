import { Game } from './game.js'
import { blank, drive, predict } from './physics.js'
import { brushThreshold } from './motion.js'
import { normalizeEquipment } from './equipment.js'
import { jpenSkill } from './characters.js'

export const lessons = [
  {
    name: '准备与站位',
    cue: '左键正手，右键或 F 反手。按 A 左移，再按 D 回中。连续轻点走小步，双击同一方向键并按住第二下快移。按住 Shift 下蹲救低球，移速变慢，松开后需要时间起身。',
    touchCue: '摇杆先向左推，再向右推。横向轻推是并步，推到外圈并按住是交叉步。同向连推两次并按住也能快移。',
  },
  {
    name: '正手攻球',
    cue: '来球到正手侧。鼠标不要刷，按住左键约 0.2 秒，球弹起后在身前触球。',
    touchCue: '点「送一球」。球快落台时按住「正手」约 0.2 秒，手指别滑，球弹起后松手。',
    hand: 1,
    spin: 0,
    tags: ['正手攻球'],
  },
  {
    name: '反手攻球',
    cue: '来球到反手侧。鼠标保持平稳，按住右键约 0.2 秒。游戏里这板叫反手快拨。',
    touchCue: '按住「反手」约 0.2 秒，手指别滑。球弹到身前时松手，打出反手快拨。',
    hand: -1,
    spin: 0,
    tags: ['反手快拨'],
    penhold: {
      name: '反手推挡',
      cue: '日直用正手这面胶皮推挡。来球到反手侧时，按住右键约 0.2 秒，球弹起后在身前平稳前送。',
      touchCue: '日直用同一面胶皮推挡。按住「反手」约 0.2 秒，手指别滑，球弹起后松手。',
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
    touchCue: '按住「引拍」半秒，松手抛球。再按住「正手」，等球下落自动击出。',
  },
  {
    name: '勾手发球',
    serve: 2,
    hand: 1,
    cue: '按住空格让球拍低撤，松开抛球、提肘。按住左键，球下落时向右短扫，发出侧旋。',
    touchCue: '按住「引拍」，松手抛球。按住「正手」，球下落快触拍时向右短扫，带出侧旋。',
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
  strike(p, s, hand, label, service, power) {
    super.strike(p, s, hand, label, service, power)
    if (s === 1) {
      this.plan = null
      this.playerCut = { label, hand, up: this.motion.up, across: this.motion.across, side: this.ball.side }
    }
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
        this.result = '好球！有效发球 ' + this.hits + ' / 2'
      }
      return
    }
    if (!hit) this.result = '没接到：' + (this.note || '等第一跳后，让球来到身前再击球。')
    else if (hit.label === '直板反手攻' && row.tags.includes('反手推挡'))
      this.result = '打出了直板反手攻。下次早点松开右键，力度低于 ' + Math.round(jpenSkill.attackPower * 100) + '% 再推挡。'
    else if (!row.tags.includes(hit.label) || hit.hand !== row.hand)
      this.result = '打出了' + hit.label + '。再试一次目标动作。'
    else if (row.brush && row.brush * hit.up < brushThreshold)
      this.result = row.brush > 0 ? '击球了，但没刷出足够上旋。' : '击球了，但下切还不够。'
    else if (winner !== 1) this.result = hit.label + '：' + cause + '。下球稍微瞄向球台中间。'
    else {
      this.hits++
      this.result = '好球：' + row.name + '，有效回球 ' + this.hits + ' / 2。'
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
