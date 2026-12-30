import { athlete, playerModel, rivalModel } from './characters.js'
import { normalizeEquipment } from './equipment.js'
import { actorKey, serverKey } from './doubles.js'
import { maxLandings, validLanding } from './landing-map.js'

// File format v1: padded JSON header followed by fixed-width Float32 rows.
// Only visual data belongs here. Do not serialize game or network objects.
const magic = 'RALLY1\n'
const doublesMagic = 'RALLYD\n'
const phases = ['ready', 'toss', 'play', 'point', 'over']
const chunk = 256,
  maxRows = 65536,
  maxHeader = 2 ** 21,
  maxStrokes = 10000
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
// The last float of a pose was reserved and is zero in earlier v1 files.
// Mark the board exchange only on the point break, never on the next rally.
const swapped = sideOffset + sideSize - 1
const extras = sideOffset + 2 * sideSize
const width = extras + 9
// Doubles appends the other two poses and the serving / active seats. The
// original two-player layout remains byte-for-byte compatible with v1.
const doublesWidth = width + 2 * sideSize + 2
const playerOffset = seat => seat < 2 ? sideOffset + seat * sideSize : width + (seat - 2) * sideSize
const finite = (v) => Number.isFinite(v) && Math.abs(v) < 1e7
const number = (v) => (finite(v) ? v : 0)
const validNet = h => h && (h.surface === 'net' || h.surface === 'clipnet') &&
  finite(h.x) && Math.abs(h.x) <= 1 && finite(h.y) && h.y >= 0 && h.y <= 1 &&
  finite(h.vz) && Math.abs(h.vz) < 100
const netFrame = ({surface,x,y,vz}, time) => ({ surface,x,y,vz,time })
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

// The normal object header remains unchanged. For marathon games, use
// fixed slots and sub-millimetre precision to keep the same 2 MiB budget.
function packStroke(s) {
  if (!s) return null
  const q = (x) => finite(x) ? Math.round(x * 1e4) : null
  const hook = s.hook
  return [s.label, s.kind, +s.short + 2 * +s.high, ...strokeKeys.map(k => q(s[k])),
    s.brush && [q(s.brush.x), q(s.brush.y)],
    hook && [q(hook.x), q(hook.y), q(hook.z), q(hook.approachX)]]
}

function unpackStroke(a, fail) {
  if (!Array.isArray(a) || a.length !== strokeKeys.length + 5) fail()
  const v = { label:a[0], kind:a[1], short:a[2] & 1, high:a[2] & 2 }
  const read = n => {
    if (!Number.isSafeInteger(n) || !finite(n/1e4)) fail()
    return n/1e4
  }
  for (const [i,k] of strokeKeys.entries()) if (a[i+3] != null) v[k]=read(a[i+3])
  const brush = a.at(-2), hook = a.at(-1)
  if (brush) v.brush = { x:read(brush[0]), y:read(brush[1]) }
  if (hook) v.hook = { x:read(hook[0]), y:read(hook[1]), z:read(hook[2]), approachX:read(hook[3]) }
  return stroke(v)
}

export class MatchTape {
  constructor() {
    this.width = width
    this.parts = []
    this.count = this.clock = this.next = this.idle = 0
    this.labels = ['']
    this.strokes = [null]
    this.lastShot = [0, 0, 0, 0]
    this.netHits = []
    this.placements = []
    this.pendingMarks = []
    this.events = new Uint8Array(maxRows)
    this.spacing = 0
  }
  place(hit) {
    if (!hit?.landingShot || this.finished || this.full ||
        this.placements.length + this.pendingMarks.length >= maxLandings) return
    const round = v => Math.round(v*10000)/10000 || 0
    const mark=[0,round(hit.x),round(hit.z),hit.landingShot,hit.surface]
    if (Number.isFinite(hit.x) && Number.isFinite(hit.z) && validLanding(mark)) this.pendingMarks.push(mark)
  }
  hitNet(hit) {
    if (!this.finished && !this.full && this.netHits.length < 1024 && validNet(hit))
      this.pendingNet = netFrame(hit,0)
  }
  netAt(t) {
    for (let i=this.netHits.length-1; i>=0; i--) {
      const hit = this.netHits[i]
      if (hit.time <= t) return t-hit.time < .48 ? hit : null
    }
    return null
  }
  row(i) {
    const start = (i % chunk) * this.width
    return this.parts[Math.floor(i / chunk)].subarray(start, start + this.width)
  }
  name(value) {
    if (!value) return 0
    const text = label(value)
    const i = this.labels.indexOf(text)
    return i >= 0 ? i : this.labels.length < 512 ? this.labels.push(text) - 1 : 0
  }
  player(row, seat, p, time) {
    let i = playerOffset(seat)
    for (const k of pose) row[i++] = number(p[k])
    row[i++] = time
    row[i++] = p.jumpAt ?? -1
    row[i++] = p.shoutAge ?? -1
    row[i++] = +!!p.cross
    const s = p.swing,
      previous = this.strokes[this.lastShot[seat]]
    if (!s) this.lastShot[seat] = 0
    else if (!previous || s.time !== previous.time || s.label !== previous.label) {
      this.lastShot[seat] = this.strokes.length < maxStrokes ? this.strokes.push(stroke(s)) - 1 : 0
    }
    row[i++] = this.lastShot[seat]
    row[i++] = p.airSwing?.hand ?? 0
    row[i++] = p.airSwing?.time ?? 0
    row[i++] = 0 // reserved
  }
  compact() {
    // Keep both sides of a discontinuity, including the frame just before
    // contact. The remainder is safe to interpolate. Compact in place so
    // a phone never needs to hold two full copies of the tape.
    for (const spacing of [.094, .14, .20, .28]) {
      if (this.spacing >= spacing) continue
      this.spacing = spacing
      let write = 0, next = -1
      for (let i = 0; i < this.count; i++) {
        const src = this.row(i)
        if (i+1 < this.count && !this.events[i] && !this.events[i+1] && src[0] < next) continue
        next = src[0] + spacing
        if (i !== write) {
          this.row(write).set(src)
          this.events[write] = this.events[i]
        }
        write++
      }
      this.count = write
      this.parts.length = Math.ceil(write / chunk)
      if (write < maxRows * .88) break
    }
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
    this.idle = phase === 0 && g.charging == null && !g.serverCharging ? this.idle + dt : 0
    if (this.idle > 1.5) return
    if (this.count) this.clock += Math.min(0.1, Math.max(0, dt))
    const event = !!this.pendingNet || !!this.pendingMarks.length || this.phase !== phase || this.rally !== g.rally ||
      this.remaining !== g.remaining || this.a !== g.score[0] || this.b !== g.score[1]
    if (this.clock < this.next && !event) return
    if (this.count >= maxRows) this.compact()
    if (this.count >= maxRows) {
      this.full = true
      return
    }
    const d = g.doubles
    if (!this.players) {
      if (d) {
        this.width = doublesWidth
        // Always store seats in turn order starting with the local player,
        // independent of which opponent is currently receiving.
        this.players = [0, 1, 2, 3].map(i => {
          const seat = (d.seat + i) % 4
          return person(d.athleteIds[seat], d.equipment[seat])
        })
      } else this.players = [person(playerModel(g).id, g.equipment), person(rivalModel(g).id, g.rivalEquipment)]
    }
    this.phase = phase
    this.rally = g.rally
    this.remaining = g.remaining
    this.a = g.score[0]
    this.b = g.score[1]
    if (this.spacing) this.next = this.clock + this.spacing
    else if (this.next <= this.clock)
      this.next = Math.max(this.next, this.clock - 1 / 24) + 1 / (this.count < 32768 ? 24 : 12)
    if (this.count % chunk === 0) this.parts.push(new Float32Array(this.width * chunk))
    this.events[this.count] = +event
    const row = this.row(this.count++)
    if (this.spacing) row.fill(0)
    row[0] = this.clock
    for (const mark of this.pendingMarks) {
      mark[0]=row[0]
      this.placements.push(mark)
    }
    this.pendingMarks.length=0
    if (this.pendingNet) {
      this.netHits.push(netFrame(this.pendingNet,row[0]))
      this.pendingNet=null
    }
    row[1] = phase
    row[2] = this.a
    row[3] = this.b
    row[4] = g.server
    row[5] = g.receiver ?? 0
    row[6] = g.rally ?? 0
    const server = g[serverKey(g)]
    row[7] = style(g.launch?.kind ?? server.kind ?? (g.server === 1 ? g.kind : g.cpuStyle))
    row[8] = toss
    row[9] = number(g.launch?.charge ?? server.tossPower ?? (g.server === 1 ? g.tossPower : (g.launch?.draw ?? g.aiDraw)))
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
    if (g.phase === 'point' && g.manong?.swapFrom) row[swapped] = 1
    if (d) {
      for (let i = 1; i < 4; i++) {
        const key = actorKey(d, (d.seat + i) % 4)
        this.player(row, i, g[key], i % 2 ? farTime : nearTime)
      }
      row[doublesWidth - 2] = (d.server - d.seat + 4) % 4
      row[doublesWidth - 1] = (d.active - d.seat + 4) % 4
    } else this.player(row, 1, g.ai, farTime)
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
  // Scan compact rows once when opening a replay. Decoding two full rigs
  // and interpolating every captured frame would make long tapes expensive.
  forEachMoment(visit) {
    for (let i = 0; i < this.count; i++) {
      const row = this.row(i)
      visit(row[0], phases[row[1]], row[2], row[3], row[4], row[6],
        row[23] ** 2 + row[24] ** 2 + row[25] ** 2,
        this.width === doublesWidth ? row[doublesWidth-2] : row[4] === 1 ? 0 : 1,
        row[swapped] === 1 && row[1] === 3)
    }
  }
  indexAt(t) {
    let lo = 0,
      hi = this.count
    while (lo + 1 < hi) {
      const m = (lo + hi) >> 1
      if (this.row(m)[0] <= t) lo = m
      else hi = m
    }
    return lo
  }
  *incoming(point) {
    // Contact starts a new rally counter value. Use its first recorded
    // frame, without interpolating through a bounce or another seat's hit.
    const doubles = this.width === doublesWidth
    for (let i=this.indexAt(point.scored); i>=0; i--) {
      let a=this.row(i)
      if (a[0]<point.from) return
      if (a[1]!==2 || a[5]!==1 || a[0]>=point.scored || (doubles && a[doublesWidth-1]!==0)) continue
      while (i>0) {
        const b=this.row(i-1)
        if (b[0]<point.from || b[1]!==2 || b[5]!==1 || b[6]!==a[6] || (doubles && b[doublesWidth-1]!==0)) break
        a=b
        i--
      }
      const ball={}
      for (const [k,key] of ballKeys.entries()) ball[key]=a[20+k]
      yield {ball, rally:a[6], last:this.labels[a[10]], doubles, x:a[sideOffset], z:a[sideOffset+1]}
    }
  }
  sample(t, flightOnly = false) {
    const lo=this.indexAt(t), hi=lo+1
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
      const base = playerOffset(seat),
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
      swapped: a[swapped] === 1 && a[1] === 3,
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
      ...(this.width === doublesWidth && {
        partner: player(2), rivalPartner: player(3),
        serverSeat: a[doublesWidth - 2], activeSeat: a[doublesWidth - 1],
      }),
    }
  }
  file() {
    const { players, labels, strokes, count, full } = this
    const netHits = this.netHits.length ? this.netHits : undefined
    const prefix = this.width === doublesWidth ? doublesMagic : magic
    let placements=this.placements.length ? this.placements : undefined
    const encode = (packed) => new TextEncoder().encode(prefix + JSON.stringify({
      players, labels, strokes: packed ? strokes.map(packStroke) : strokes, count, full, netHits, packed, placements,
    }) + '\n')
    let header = strokes.length <= 5000 && encode()
    if (!header || header.length > maxHeader) header = encode(true)
    // Optional analysis must never prevent a long tape from being saved.
    if (header.length > maxHeader && placements) {
      placements=undefined
      header=encode(true)
    }
    if (header.length > maxHeader) throw new Error('录像动作数据过长，请改为导出单分视频。')
    const parts = this.parts.slice()
    parts[parts.length - 1] = parts.at(-1).subarray(0, (((count - 1) % chunk) + 1) * this.width)
    return new Blob([header, new Uint8Array((4 - (header.length % 4)) % 4), ...parts], {
      type: 'application/octet-stream',
    })
  }
  static async open(file) {
    const fail = () => {
      throw new Error('无法读取这份录像，请选择完整的 .rally 文件。')
    }
    if (!file?.size || file.size > maxHeader + maxRows * doublesWidth * 4) fail()
    const bytes = new Uint8Array(await file.arrayBuffer())
    const end = bytes.indexOf(10, magic.length)
    const start = (end + 4) & ~3
    const decode = new TextDecoder()
    const format = decode.decode(bytes.subarray(0, magic.length))
    const doubles = format === doublesMagic
    const stride = doubles ? doublesWidth : width
    if (end < 0 || start > maxHeader || (!doubles && format !== magic)) fail()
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
      bytes.length !== start + count * stride * 4 ||
      !Array.isArray(players) ||
      players.length !== (doubles ? 4 : 2) ||
      !Array.isArray(labels) ||
      labels.length > 512 ||
      !Array.isArray(strokes) ||
      strokes.length > (data.packed === true ? maxStrokes : 5000) ||
      strokes[0] !== null
    )
      fail()
    const tape = new MatchTape()
    tape.width = stride
    tape.players = players.map((p) => person(p?.id, p?.equipment))
    tape.labels = labels.map(label)
    tape.strokes = strokes.map((s, i) => (!i ? null : data.packed === true ? unpackStroke(s, fail) : stroke(s ?? {})))
    const values = new Float32Array(bytes.buffer, start)
    for (const n of values) if (!finite(n)) fail()
    for (let i = 0; i < values.length; i += chunk * stride)
      tape.parts.push(values.subarray(i, i + chunk * stride))
    for (let i = 0; i < count; i++) {
      const a = tape.row(i)
      if (
        !phases[a[1]] ||
        a[0] < tape.clock ||
        a[0] - tape.clock > 0.5 ||
        ![10, 11, 15].every((j) => typeof tape.labels[a[j]] === 'string') ||
        (doubles && ![a[stride - 2], a[stride - 1]].every(seat => [0, 1, 2, 3].includes(seat))) ||
        !players.every((_, j) => tape.strokes[sideOffsetIndex(a, j)] !== undefined)
      )
        fail()
      tape.clock = a[0]
    }
    tape.count = count
    if (data.placements !== undefined) {
      if (!Array.isArray(data.placements) || data.placements.length > maxLandings) fail()
      for (const mark of data.placements) {
        if (!validLanding(mark,tape.placements.at(-1)?.[0] ?? 0,tape.clock)) fail()
        tape.placements.push(mark)
      }
    }
    if (data.netHits !== undefined) {
      if (!Array.isArray(data.netHits) || data.netHits.length > 1024) fail()
      for (const hit of data.netHits) {
        if (!validNet(hit) || !finite(hit.time) || hit.time < (tape.netHits.at(-1)?.time ?? 0) || hit.time > tape.clock) fail()
        tape.netHits.push(netFrame(hit,hit.time))
      }
    }
    tape.finished = true
    tape.full = !!full
    return tape
  }
}

function sideOffsetIndex(row, seat) {
  return row[playerOffset(seat) + pose.length + 4]
}
