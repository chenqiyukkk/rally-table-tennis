import { sukunaAudio } from './sukuna-audio.js'
import { mixer } from './audio-mixer.js'
import { pointReaction } from './celebration.js'
import { jumpTiming } from './tactics.js'
import { replayTiming } from './review.js'
import { actorKey, castKey } from './doubles.js'

const serves = ['serve.fh', 'serve.bh', 'serve.hook', 'serve.axe']
export function strokeGroup({ kind, label = '', power = 0 }) {
  if (kind != null && serves[kind]) return serves[kind]
  if (/大力扣杀|倒地爆冲/.test(label)) return 'power'
  if (/扣杀/.test(label)) return 'smash'
  if (/摆短|搓球|削球|拧拉冒高/.test(label)) return 'touch'
  if (/劈长|放高球/.test(label)) return power > 0.65 ? 'block' : 'touch'
  if (/挡/.test(label)) return 'block'
  if (/挑打|拧拉/.test(label)) return 'flick'
  if (/弧圈|反拉|抢拉|拉下旋|扑正手/.test(label)) return 'loop'
  return 'drive'
}

export function courtAudio(ctx, project, levels) {
  const bus = mixer(ctx, project, levels)
  const { play, cancel } = bus
  const sukuna = sukunaAudio(bus)
  let room, lastReview, reviewTime, timeout, warning, sight, mode, machine, lastKind
  const feet = [{}, {}],
    once = new Set()
  function reset() {
    sukuna.reset()
    once.clear()
    for (const f of feet)
      Object.assign(f, {
        x: null,
        jump: null,
        distance: 0,
        land: false,
        last: -1,
        skid: -1,
        fast: false,
        low: false,
      })
    warning = sight = false
    lastReview = lastKind = null
    cancel((n) => n.tag === 'tail' || n.tag === 'rally' || n.tag === 'cheer')
  }
  function stop() {
    cancel((n) => document.hidden || n.bus !== 'ui')
    room = mode = null
    reset()
    timeout = false
  }
  function ability(kind, pos, tag = 'rally') {
    if (kind === 'sixEyes') return play('gojo.sight', pos, 0.73, 0, tag)
    if (kind === 'cheer') return play('victory.snap', pos, 0.8, 0.28, tag)
    if (kind === 'domain') {
      play('ja.gojo.key', pos, 0.94, 0, tag)
      play('gojo.domain', null, 0.68, 0.1, tag)
      play('ja.gojo.domain', pos, 1, 1.48, tag)
    } else if (kind === 'purple') {
      play('gojo.fuse', pos, 0.88, 0, tag)
      play('gojo.purple', pos, 0.69, 0.62, tag)
      play('ja.gojo.purple', pos, 0.98, 0.04, tag)
    } else if (kind === 'blue' || kind === 'red') {
      play('gojo.' + kind, pos, 0.95, 0, tag)
      play('ja.gojo.' + kind, pos, 0.9, 0.08, tag)
    }
  }
  function preview(kind) {
    cancel((n) => n.tag === 'preview')
    if (kind) ability(kind, null, 'preview')
  }
  function result(g, won) {
    const reaction = pointReaction(g)
    if (!reaction && !g.training) return
    const kind = reaction?.kind
    const match = kind === 'match',
      game = kind === 'game'
    play(
      g.spectating
        ? 'ref.flip'
        : !won
          ? 'score.down'
          : match || game || g.done
            ? 'score.game'
            : g.training
              ? 'ref.clear'
              : 'score.up',
      null,
      0.86,
      0.08,
      'cheer',
    )
    if (g.training) {
      if (g.machine && g.done) play('feed.stop', null, 0.76, 0.32)
      return
    }
    const player = g[reaction.actor]
    const winnerId = reaction.athleteId
    const gojo = winnerId === 'gojo'
    if (winnerId === 'sukuna') sukuna.celebrate(kind, player)
    if (g.manong?.swapFrom) play('manong.swap', null, 0.8, 0.16, 'cheer')
    if (g.manong?.drain) play('manong.drain', g.ai, g.manong.swapFrom ? 0.4 : 0.73, 0.25, 'cheer')
    if (match) {
      if (gojo) ability('domain', player, 'cheer')
      else if (winnerId !== 'sukuna') play('victory.smack', player, 0.8, 0.38, 'cheer')
      play(
        'fans.win',
        null,
        won || g.spectating ? 0.95 : 0.6,
        gojo || winnerId === 'sukuna' ? 2.23 : 0.23,
        'cheer',
      )
    } else {
      if (kind !== 'point' || (g.score[0] + g.score[1]) % 3 === 1)
        play(kind === 'point' ? 'fans.polite' : 'fans.cheer', null, game ? 0.95 : 0.68, 0.16, 'cheer')
      if (gojo) {
        play('victory.snap', player, 0.8, 0.3, 'cheer')
        if (kind !== 'point' || (g.score[0] + g.score[1]) % 3 === 1)
          play('ja.gojo.' + (game ? 'key' : kind), player, 0.83, 0.1, 'cheer')
      } else if (kind !== 'point') play('swing', player, 0.61, 0.23, 'cheer')
    }
  }
  function event(name, value, hit, g) {
    if (name === 'reset') return reset()
    if (levels.court && (name === 'bat' || name === 'bounce')) bus.duck()
    if (name === 'bat') {
      const s = hit ?? (g.receiver === -1 ? g.human : g.ai).swing
      if (!s) return
      const seat = s.seat ?? (s.z < 0 ? 1 : 0)
      const id = g.doubles?.athleteIds?.[seat] ?? (s.z < 0 ? g.rivalId : g.athleteId)
      const key = g.doubles ? actorKey(g.doubles, seat) : s.z < 0 ? 'ai' : 'human'
      const condition = key === 'human' ? g.conditions?.[0] : key === 'ai' ? g.conditions?.[1] : g[key + 'Condition']
      const variant = hit?.seq == null ? undefined : Math.floor(hit.seq / 2)
      play(strokeGroup(s), s, 0.75 + 0.25 * (s.power ?? 0.5), 0, '', false, variant)
      sukuna.bat(s, g, id, key)
      if (s.label === '削球' && id === 'xiaozhan') play('chop.scrape', s, 0.9)
      else if (s.spin > 135 || /搓球|削球|劈长|拧拉$/.test(s.label)) play('brush', s, 0.7)
      if (s.critical) play('manong.critical', s, 0.9, 0.045, 'rally')
      if (s.label === '倒地爆冲') {
        play('dive.land', s, 0.85, 0.25, 'rally')
        play('fans.gasp', null, 0.7, 0.36, 'rally')
      }
      if (s.kind == null && !once.has(id + seat)) {
        const bonus =
          id === 'heart' && condition?.morale < 55
            ? 'passive.pulse'
            : id === 'waixie'
              ? 'recover.fast'
              : id === 'gibbon' && s.extended
                ? 'reach.stretch'
                : id === 'liuge' && /直板反手攻|反手推挡/.test(s.label)
                  ? 'pen.click'
                  : null
        if (bonus) {
          once.add(id + seat)
          play(bonus, s, 0.7, 0.085, 'rally')
        }
      }
    } else if (name === 'bounce') {
      const surface = hit?.surface ?? 'table',
        pos = hit ?? g.ball
      sukuna.bounce(surface, pos)
      if (surface === 'net' || surface === 'clipnet') {
        const clip = surface === 'clipnet'
        play(clip ? 'net.tick' : 'net.stop', pos)
        play(clip ? 'net.tape' : 'net.rattle', pos, 0.84, 0.012)
      } else if (surface === 'floor') {
        for (let i = 0; i < 3; i++)
          play('floor', pos, [1, 0.56, 0.3][i], [0, 0.32, 0.53][i], 'tail', false, i)
      } else play(surface, pos, 0.68 + 0.32 * Math.min(1, Math.abs(value) / 4), 0, '', false, hit?.seq)
    } else if (name === 'point') result(g, value > 0)
    else if (name === 'toss' || name === 'feed') {
      play(name, hit ?? g.ball, 1, 0, '', false, hit?.seq)
      if (g.manong?.shock) play('manong.shock', null, 0.7, 0.06, 'rally')
    } else if (name === 'miss') play('swing', hit ?? g.human)
    else if (name === 'gojo') ability(value.kind, g.ball)
    else if (name === 'skillCast' && value.athleteId === 'sukuna') sukuna.cast(value)
    else if (name === 'skillCast' && value.athleteId === 'captain')
      play('captain.hide', g[castKey(g, value)], 0.92, 0, 'rally')
  }
  function foot(g, p, i) {
    const f = feet[i],
      t = g.time
    const dx = p.x - f.x,
      dz = p.z - f.z,
      dist = Math.hypot(dx, dz)
    const speed = Math.hypot(p.vx, p.vz),
      age = t - p.jumpAt
    const grounded = p.jumpAt == null || age >= jumpTiming.land
    if (p.jumpAt != null && age >= jumpTiming.lift && f.jump !== p.jumpAt && !grounded) {
      f.jump = p.jumpAt
      f.land = true
      play('jump.push', p, 0.78, 0, 'rally')
    }
    if (grounded && f.land) {
      f.land = false
      play(p.swing?.label === '大力扣杀' ? 'jump.heavy' : 'jump.land', p, 0.83, 0, 'rally')
      f.last = t
    }
    if (f.x != null && grounded && dist < 0.5 && (speed > 0.25 || f.speed > 0.25)) {
      f.distance += dist
      const special = p.cross || speed > 2.5
      const brake = f.speed > 1.18 && (speed < 0.85 || p.vx * f.vx + p.vz * f.vz < -0.3)
      if ((brake || (special && !f.fast)) && t - (f.skid ?? -1) > 0.42) {
        play(
          brake ? (speed < 0.85 ? 'shoe.stop' : 'shoe.chirp') : p.cross ? 'shoe.cross' : 'shoe.lunge',
          p,
          0.8,
          0,
          'rally',
        )
        f.skid = f.last = t
        f.distance = 0
      } else if (f.distance > 0.32 && t - (f.last ?? -1) > 0.155) {
        play(Math.abs(dx) > Math.abs(dz) && !special ? 'shoe.scuff' : 'step', p, 0.85, 0, 'rally')
        f.last = t
        f.distance = 0
      }
      f.fast = special
    }
    if (p.crouch > 0.6 && !f.low) play('shoe.slide', p, 0.68, 0, 'rally')
    Object.assign(f, { x: p.x, z: p.z, vx: p.vx, vz: p.vz, speed, low: p.crouch > 0.6 })
  }
  function frame(g) {
    if (document.hidden || g.waiting || !g.human || !g.ai) return
    if (mode !== g) {
      mode = g
      machine = false
      for (const f of feet) f.x = null
    }
    if (g.machine && !machine) {
      machine = true
      if (!g.attempts && g.phase === 'ready') play('feed.start', null, 0.72)
    }
    if (!g.training && g.phase !== 'over' && !g.timeout && !bus.active.has(room))
      room = play('arena.loop', null, 0.73, 0, 'room', true)
    if ((g.timeout || g.phase === 'over' || g.training) && room) {
      cancel((n) => n === room)
      room = null
    }
    if (!!g.timeout !== timeout) {
      timeout = !!g.timeout
      play(timeout ? 'ref.pause' : 'hall.ready', null, 0.74)
    }
    if (g.warning && !warning && !g.purpleActive && !g.cause?.includes('茈')) play('ref.flip')
    warning = !!g.warning
    const r = g.review
    if (lastReview !== r?.stage) {
      if (r?.stage === 'call') play('ref.call')
      if (r?.stage === 'replay') play('ref.scan')
      reviewTime = -1
      lastReview = r?.stage
    }
    if (r?.stage === 'replay') {
      if (reviewTime < replayTiming.contact && r.age >= replayTiming.contact) play('ref.freeze')
      if (reviewTime < replayTiming.verdict && r.age >= replayTiming.verdict)
        play(r.hidden ? 'ref.fault' : 'ref.clear')
      reviewTime = r.age
    }
    if (g.phase === 'ready' && g.server === 1 && lastKind != null && lastKind !== g.kind) play('ui.select')
    lastKind = g.kind
    if (g.review || g.timeout || g.diveCut != null || !['play', 'toss', 'ready'].includes(g.phase)) return
    if (g.ballRate < 1 && sight !== g.rally) {
      sight = g.rally
      ability('sixEyes', g.ball)
    }
    foot(g, g.human, 0)
    if (!g.training) foot(g, g.ai, 1)
  }
  function skipVictory() {
    cancel((n) => n.tag === 'shrine' || n.tag === 'cheer')
  }
  return { ...bus, event, stop, reset, frame, preview, skipVictory }
}
