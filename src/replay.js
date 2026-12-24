import { athlete, playerModel, rivalModel } from './characters.js'
import { normalizeEquipment } from './equipment.js'

// File format v1: padded JSON header followed by fixed-width Float32 rows.
// Only visual data belongs here. Do not serialize game or network objects.
const magic = 'RALLY1\n'
const phases = ['ready', 'toss', 'play', 'point', 'over']
const chunk = 256,
  maxRows = 65536,
  maxHeader = 2 ** 21
const pose = ['x', 'z', 'vx', 'vz', 'phase', 'grip', 'wind', 'crouch', 'crossPhase']
const ballKeys = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'top', 'side']
const contact = ['x', 'y', 'z', 'hand', 'power', 'age']
const strokeKeys = [
  'time',
  'hand',
  'x',
  'y',
  'z',
  'power',
  'impact',
  'top',
  'side',
  'originX',
  'originZ',
  'recoveryScale',
]
const sideSize = pose.length + 8
const sideOffset = 20 + ballKeys.length + contact.length
const extras = sideOffset + 2 * sideSize
const width = extras + 9
const finite = (v) => Number.isFinite(v) && Math.abs(v) < 1e7
const number = (v) => (finite(v) ? v : 0)
const label = (s) => (typeof s === 'string' ? s.slice(0, 32) : '')
const style = (n) => ([0, 1, 2, 3].includes(n) ? n : 0)
const person = (id, equipment) => ({ id: athlete(id).id, equipment: normalizeEquipment(equipment) })
function stroke(s) {
  const result = {
    label: label(s.label),
    kind: s.kind == null ? null : style(s.kind),
    short: !!s.short,
    high: !!s.high,
  }
  for (const k of strokeKeys) if (finite(s[k])) result[k] = s[k]
  if (s.brush) result.brush = { x: number(s.brush.x), y: number(s.brush.y) }
  if (finite(s.hook?.x))
    result.hook = {
      x: s.hook.x,
      y: number(s.hook.y),
      z: number(s.hook.z),
      approachX: finite(s.hook.approachX) ? s.hook.approachX : s.hook.x,
    }
  return result
}

export class MatchTape {
  constructor() {
    this.parts = []
    this.count = this.clock = this.next = this.idle = 0
    this.labels = ['']
    this.strokes = [null]
    this.lastShot = [0, 0]
  }
  row(i) {
    const start = (i % chunk) * width
    return this.parts[Math.floor(i / chunk)].subarray(start, start + width)
  }
  name(value) {
    if (!value) return 0
    const text = label(value)
    const i = this.labels.indexOf(text)
    return i >= 0 ? i : this.labels.length < 512 ? this.labels.push(text) - 1 : 0
  }
  player(row, seat, p, time) {
    let i = sideOffset + seat * sideSize
    for (const k of pose) row[i++] = number(p[k])
    row[i++] = time
    row[i++] = p.jumpAt ?? -1
    row[i++] = p.shoutAge ?? -1
    row[i++] = +!!p.cross
    const s = p.swing,
      previous = this.strokes[this.lastShot[seat]]
    if (!s) this.lastShot[seat] = 0
    else if (
      (!previous || s.time !== previous.time || s.label !== previous.label) &&
      this.strokes.length < 5000
    )
      this.lastShot[seat] = this.strokes.push(stroke(s)) - 1
    row[i++] = this.lastShot[seat]
    row[i++] = p.airSwing?.hand ?? 0
    row[i++] = p.airSwing?.time ?? 0
    row[i++] = 0 // reserved
  }
  capture(
    g,
    dt,
    nearTime = g.time,
    farTime = g.time,
    toss = 0,
    incoming = null,
    cheer = null,
    preview = null,
    rotation = null,
  ) {
    if (this.finished || this.full || g.waiting || g.review || g.timeout || g.training || g.spectating) return
    const phase = phases.indexOf(g.phase)
    if (phase < 0) return
    // Cut long waits for the serve. Keep contact, bounce and score transitions
    // even if they land between the normal 24 Hz samples.
    this.idle = phase === 0 && g.charging == null ? this.idle + dt : 0
    if (this.idle > 1.5) return
    if (this.count) this.clock += Math.min(0.1, Math.max(0, dt))
    if (
      this.clock < this.next &&
      this.phase === phase &&
      this.rally === g.rally &&
      this.remaining === g.remaining &&
      this.a === g.score[0] &&
      this.b === g.score[1]
    )
      return
    if (this.count >= maxRows) {
      this.full = true
      return
    }
    if (!this.players)
      this.players = [person(playerModel(g).id, g.equipment), person(rivalModel(g).id, g.rivalEquipment)]
    this.phase = phase
    this.rally = g.rally
    this.remaining = g.remaining
    this.a = g.score[0]
    this.b = g.score[1]
    if (this.next <= this.clock)
      this.next = Math.max(this.next, this.clock - 1 / 24) + 1 / (this.count < 32768 ? 24 : 12)
    if (this.count % chunk === 0) this.parts.push(new Float32Array(width * chunk))
    const row = this.row(this.count++)
    row[0] = this.clock
    row[1] = phase
    row[2] = this.a
    row[3] = this.b
    row[4] = g.server
    row[5] = g.receiver ?? 0
    row[6] = g.rally ?? 0
    row[7] = style(g.server === 1 ? (g.launch?.kind ?? g.kind) : g.cpuStyle)
    row[8] = toss
    row[9] = number(g.launch?.charge ?? (g.server === 1 ? g.tossPower : (g.launch?.draw ?? g.aiDraw)))
    row[10] = this.name(g.last)
    row[11] = this.name(cheer?.kind)
    row[12] = cheer?.side ?? 0
    row[13] = cheer?.age ?? 0
    row[14] = cheer?.duration ?? 0
    row[15] = incoming ? this.name(incoming.label || '回球') : 0
    row[16] = +!!incoming?.tracking
    const plan = preview ?? g.launch?.stroke
    row[17] = number(plan?.hand)
    row[18] = number(plan?.top)
    row[19] = number(plan?.side)
    let i = 20
    for (const k of ballKeys) row[i++] = number(g.ball[k])
    if (incoming) for (const k of contact) row[i++] = number(incoming[k])
    this.player(row, 0, g.human, nearTime)
    this.player(row, 1, g.ai, farTime)
    if (rotation) rotation.toArray(row, extras)
    else row[extras + 3] = 1
    const hook = g.launch?.hook
    if (finite(hook?.x)) {
      row[extras + 4] = 1
      row[extras + 5] = hook.x
      row[extras + 6] = number(hook.y)
      row[extras + 7] = number(hook.z)
      row[extras + 8] = hook.approachX ?? hook.x
    }
  }
  finish(g) {
    if (!this.finished && g) this.capture(g, 0)
    if (this.count) this.clock = this.row(this.count - 1)[0]
    this.finished = true
    return this.count >= 2
  }
  get duration() {
    return this.clock + 1
  }
  sample(t, flightOnly = false) {
    let lo = 0,
      hi = this.count
    while (lo + 1 < hi) {
      const m = (lo + hi) >> 1
      if (this.row(m)[0] <= t) lo = m
      else hi = m
    }
    const a = this.row(lo),
      b = hi < this.count ? this.row(hi) : a
    const mix = b[0] > a[0] && a[1] === b[1] && a[6] === b[6] ? Math.max(0, (t - a[0]) / (b[0] - a[0])) : 0
    const lerp = (i) => a[i] + (b[i] - a[i]) * mix
    function values(keys, i) {
      const v = {}
      for (const k of keys) v[k] = lerp(i++)
      return v
    }
    if (flightOnly) return { phase: phases[a[1]], rally: a[6], ball: values(ballKeys, 20) }
    const player = (seat) => {
      const base = sideOffset + seat * sideSize,
        i = base + pose.length
      const p = values(pose, base)
      p.grip = a[base + 5]
      p.time = lerp(i)
      p.jumpAt = a[i + 1] < 0 ? null : a[i + 1]
      p.shoutAge = a[i + 2] < 0 ? null : a[i + 2]
      p.cross = !!a[i + 3]
      p.swing = this.strokes[a[i + 4]]
      if (a[i + 5]) p.airSwing = { hand: a[i + 5], time: a[i + 6] }
      return p
    }
    return {
      phase: phases[a[1]],
      score: [a[2], a[3]],
      server: a[4],
      receiver: a[5],
      rally: a[6],
      kind: style(a[7]),
      toss: lerp(8),
      charge: lerp(9),
      last: this.labels[a[10]],
      cheer:
        a[11] && a[14] > 0 ? { kind: this.labels[a[11]], side: a[12], age: a[13], duration: a[14] } : null,
      incoming: a[15]
        ? { ...values(contact, 20 + ballKeys.length), label: this.labels[a[15]], tracking: !!a[16] }
        : null,
      plan: {
        phase: phases[a[1]],
        hand: a[17] || (a[7] === 1 ? -1 : 1),
        top: a[18],
        side: a[19],
        hook: a[extras + 4]
          ? { x: a[extras + 5], y: a[extras + 6], z: a[extras + 7], approachX: a[extras + 8] }
          : undefined,
      },
      rotation: [lerp(extras), lerp(extras + 1), lerp(extras + 2), lerp(extras + 3)],
      ball: values(ballKeys, 20),
      human: player(0),
      ai: player(1),
    }
  }
  file() {
    const { players, labels, strokes, count, full } = this
    const header = new TextEncoder().encode(
      magic + JSON.stringify({ players, labels, strokes, count, full }) + '\n',
    )
    const parts = this.parts.slice()
    parts[parts.length - 1] = parts.at(-1).subarray(0, (((count - 1) % chunk) + 1) * width)
    return new Blob([header, new Uint8Array((4 - (header.length % 4)) % 4), ...parts], {
      type: 'application/octet-stream',
    })
  }
  static async open(file) {
    const fail = () => {
      throw new Error('无法读取这份录像，请选择完整的 .rally 文件。')
    }
    if (!file?.size || file.size > maxHeader + maxRows * width * 4) fail()
    const bytes = new Uint8Array(await file.arrayBuffer())
    const end = bytes.indexOf(10, magic.length)
    const start = (end + 4) & ~3
    const decode = new TextDecoder()
    if (end < 0 || start > maxHeader || decode.decode(bytes.subarray(0, magic.length)) !== magic) fail()
    let data
    try {
      data = JSON.parse(decode.decode(bytes.subarray(magic.length, end)))
    } catch {
      fail()
    }
    const { players, labels, strokes, count, full } = data ?? {}
    if (
      !Number.isInteger(count) ||
      count < 2 ||
      count > maxRows ||
      bytes.length !== start + count * width * 4 ||
      !Array.isArray(players) ||
      players.length !== 2 ||
      !Array.isArray(labels) ||
      labels.length > 512 ||
      !Array.isArray(strokes) ||
      strokes.length > 5000 ||
      strokes[0] !== null
    )
      fail()
    const tape = new MatchTape()
    tape.players = players.map((p) => person(p?.id, p?.equipment))
    tape.labels = labels.map(label)
    tape.strokes = strokes.map((s, i) => (i ? stroke(s ?? {}) : null))
    const values = new Float32Array(bytes.buffer, start)
    for (const n of values) if (!finite(n)) fail()
    for (let i = 0; i < values.length; i += chunk * width)
      tape.parts.push(values.subarray(i, i + chunk * width))
    for (let i = 0; i < count; i++) {
      const a = tape.row(i)
      if (
        !phases[a[1]] ||
        a[0] < tape.clock ||
        a[0] - tape.clock > 0.5 ||
        ![10, 11, 15].every((j) => typeof tape.labels[a[j]] === 'string') ||
        ![0, 1].every((j) => tape.strokes[sideOffsetIndex(a, j)] !== undefined)
      )
        fail()
      tape.clock = a[0]
    }
    tape.count = count
    tape.finished = true
    tape.full = !!full
    return tape
  }
}

function sideOffsetIndex(row, seat) {
  return row[sideOffset + seat * sideSize + pose.length + 4]
}
