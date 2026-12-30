import { L, W, R, clamp, mix, placeServe, blank, advance, drive, predict } from './physics.js'
import { athlete, handedness, extraReach, shoutSkill, captainSkill, chopSkill, heartSkill, jpenSkill, resilienceSkill, opponentOf, playerModel, rivalModel, playableId, manongSkills, swapSkill } from './characters.js'
import { newGojo, endGojoRally, canCast, requestCast, advanceGojo, fieldForce, sixEyesRate, timeToSample } from './gojo.js'
import { ADVANCED_LEVEL, HELL_LEVEL } from './difficulty.js'
import { newStriker, boostReturn, cleavesSpin, commitReturn, settleFireReply, finishShots, voidShots, stackCurse, tickCurse } from './striker.js'
import { newManong, criticalDrive, criticalServe, criticalSpeed, settleManong } from './manong.js'
import { advanceActions } from './emotes.js'
import { canReview, challenge, judgeServe, advanceReview, reviewLimit } from './review.js'
import { hookOffset, recordServeView } from './serve-visibility.js'
import { myServe } from './doubles.js'
import { Series } from './series.js'
import { fullWidth, shotCenter } from './shot-target.js'
import { normalizeEquipment, equippedServe, isLongPips, penBackhand, rubberReturn, surfaceFor } from './equipment.js'
import { airDepth, airShot, cpuRallyPlan, cpuSpeed, jammedFlick, jumpAge, jumpLift, jumpTiming, manongAim, shortContact, smashHeight, varyRally } from './tactics.js'
import {
  freshCondition, applyShout, form, returnForm, exert, spendJump, spendStroke, landedReturn, settlePoint, canTakeTimeout, takeTimeout, cpuNeedsTimeout,
} from './condition.js'
import {
  brushThreshold,
  brushWindow,
  crouchTiming,
  diveTiming,
  styles,
  neutral,
  serveBallY,
  serviceStroke,
  zone,
  tossHeight,
  receiveEffect,
  spinName,
} from './motion.js'

const player = (x, z) => ({ x, z, vx: 0, vz: 0, phase: 0, cross: false, crouch: 0, wind: 0, grip: 1, swing: null })
export const rallyChargeSeconds = 0.59
const pvpPace = 0.55
const closestStance = 1.47
const sideStance = W + 0.38
const dashHold = 0.12 // Wall seconds on the second press, regardless of rally speed.
const touchCrossCost = 1.35
const lowBall = 0.485
const directions = { KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] }
export const isMoveKey = (code) =>
  typeof code === 'string' && (Object.hasOwn(directions, code) || code === 'ShiftLeft' || code === 'ShiftRight')
const rand = () => 2 * Math.random() - 1

// Slide around the corners. Both ordinary footwork and skill forces must
// respect the apron, including a CPU pulled forward by the moving ball.
function moveOnCourt(p, x, z, side) {
  p.x = clamp(x, -2.85, 2.85)
  if (side * p.z < closestStance && Math.abs(p.x) < sideStance)
    p.x = Math.sign(p.x || 1) * sideStance
  p.z = side * clamp(side * z, Math.abs(p.x) < sideStance ? closestStance : 0.48, 5.65)
}

// Both PvP seats receive facing -Z, while a solo CPU receives facing +Z.
// Redirect the outgoing shot in the receiver's frame, retaining speed and spin.
function deflectReturn(ball, side) {
  const yaw = rand() * Math.PI / 4 // 45° to either side
  const pitch = (15 + rand() * 30) * Math.PI / 180 // from a downward skid to a high pop
  const speed = Math.hypot(ball.vx, ball.vy, ball.vz)
  const horizontal = speed * Math.cos(pitch)
  ball.vx = side * horizontal * Math.sin(yaw)
  ball.vy = speed * Math.sin(pitch)
  ball.vz = -side * horizontal * Math.cos(yaw)
}

export function technique(depth, over, hand, power, high, incomingTop, up = 0, skill, equipment, profile) {
  // Windup, HUD and contact must agree on whether the stroke needs to lift backspin.
  const spin = isLongPips(equipment, hand) ? 0 : incomingTop
  const chop = skill === chopSkill
  if (up <= -brushThreshold) {
    const cutPower = chop ? chopSkill.cutPower : 0.66
    return over || (depth <= 2.46 && power < cutPower) ? '搓球' : '削球'
  }
  if (penBackhand(equipment, hand)) {
    if (!over && profile?.jpenBackhandAttack === true && power >= jpenSkill.attackPower) return '直板反手攻'
    if (over && power < 0.29 && up < brushThreshold) return '摆短'
    if (spin < -33 && power < 0.36 && up < brushThreshold) return '搓球'
    return '反手推挡'
  }
  if (up >= brushThreshold) {
    if (over) return hand === -1 ? '反手拧拉' : '正手挑打'
    if (depth > 2.46) return '远台反拉'
    return (hand === 1 ? '正手' : '反手') + (spin < -12 ? '拉下旋' : '弧圈')
  }
  if (high && power > 0.52) return '扣杀'
  if (over) {
    if (power < 0.29) return '摆短'
    if (power < 0.44) return '劈长'
    return hand === 1 ? '正手挑打' : '反手拧拉'
  }
  if (depth > 2.46) {
    if (power < (chop ? chopSkill.farMin : 0.38)) return '放高球'
    return power < (chop ? chopSkill.farMax : 0.55) ? '削球' : '远台反拉'
  }
  const name = hand === 1 ? '正手' : '反手'
  if (power < 0.27) return spin < -12 ? '搓球' : name + '挡球'
  if (spin < -12) return name + '拉下旋'
  if (power > 0.67) return name + '弧圈'
  return name + (hand === 1 ? '攻球' : '快拨')
}

export const overTable = (b, s = 1) => b.z * s < L - 0.13 && Math.abs(b.x) < W

// Windup, live hints and ball physics resolve a shot from the same inputs.
// A preview can mask incoming spin or use a future jump age. It never
// commits a move, reveals a hidden serve or changes the flight.
export function returnStroke(g, p, s, b, hand, effort, {
  motion = neutral, profile, skill, equipment, age, top = b.top, plan,
}) {
  const save = (s === 1 || g.hell) && b.y <= lowBall
  const lob = save || (plan?.lob && p.z * s > 2.23)
  const penBlock = penBackhand(equipment, hand)
  const jam = !save && !penBlock && jammedFlick(g, p, s, hand, b, effort, motion.up)
  const air = jam || lob || penBlock ? '' : airShot(age, hand, b.y)
  const power = lob ? 0.27 : Math.max(effort, air ? 0.92 : plan?.retreat ? 0.4 : 0)
  let label = jam ? '拧拉冒高' : lob ? '放高球' :
    air || technique(p.z * s, overTable(b, s), hand, power, b.y > 1.39, top, motion.up, skill, equipment, profile)
  if (hand === 1 && /弧圈|拉下旋/.test(label) && motion.speed > 0.22)
    label = motion.up > 0.62 && motion.up > Math.abs(motion.across ?? 0) * 1.35 ? '高调弧圈' : '前冲弧圈'
  return { save, jam, lob, air, power, label }
}

// The windup and actual stroke use the same trigger inside the legal reach.
// A release can meet a slowed drive out front. A held stroke still has
// room to charge and moves forward only when it is nearly loaded.
export function returnDepth(g, short, jumping, extra, previewRelease = false) {
  if (short) return shortContact + extra
  if (jumping) return airDepth
  const partner = g.receiver === 1 && g.doubles?.active != null && g.doubles.seat !== g.doubles.active
  const remote = g.receiver === -1 || partner
  const player = partner ? g.partner : remote ? g.ai : g.human
  const input = remote ? player.windup : g.queue || g.held
  const normal = remote ? 0.49 : g.held ? 0.375 : 0.585
  if (!input || !g.sixEyes) return normal
  const released = previewRelease || (remote ? input.released : !!g.queue)
  const power = remote ? input.power : g.power
  const base = released ? 0.585 : 0.375
  const front = released ? 0.72 : base + 0.125 * clamp((power - 0.7) / 0.3, 0, 1)
  // Don't turn a loop into a short-table flick by taking it earlier.
  const z = g.receiver * player.z
  const edge = z - (L - 0.13)
  return edge >= base ? Math.min(front, edge) : front
}

// The pointer filter decays on the player's clock. Keep the end of a swipe
// for one brush window on the flight clock while held, then commit it on
// release. A new swipe can replace it and aim stays live throughout.
export function bufferBrush(input, { speed, up, across }, elapsed) {
  const strength = Math.max(speed, Math.abs(up), Math.abs(across))
  if (elapsed != null && input.brush && elapsed - input.brushedAt > brushWindow) input.brush = null
  const prior = input.brush
  if (strength >= brushThreshold && (!prior || strength > input.lastStrength ||
      up * prior.up < 0 || across * prior.across < 0)) {
    // Network input mutates the motion object in place.
    input.brush = { speed, up, across }
    if (elapsed != null) input.brushedAt = elapsed
  }
  input.lastStrength = strength
}

export function contact(p, b, s, hand, lunging = false, lift = 0, id) {
  const extra = extraReach(id)
  const crouch = p.crouch ?? 0
  const dx = (b.x - p.x) * s * handedness(id),
    dz = (p.z - b.z) * s
  const over = overTable(b, s)
  const lateral = hand === 1 ? dx - (lunging ? 0.49 : 0.404) : dx + 0.156
  const reach = hand === 1 ? (lunging ? 0.47 : 0.426) : 0.435
  const maxZ = (over ? 0.865 : 0.82) + extra
  const valid =
    Math.abs(lateral) < reach + extra &&
    b.z * s > 0 &&
    dz > 0.005 - 0.095 * crouch &&
    dz < maxZ &&
    Math.hypot(dx - 0.07, dz - 0.13) < (lunging ? 0.935 : 0.81) + extra &&
    b.y > mix(lowBall, R, crouch) + lift &&
    b.y < 1.94 + lift + extra - 0.36 * crouch
  // Full extension can save a ball, but only the inner part widens the sweet spot.
  const sweet = extra * 0.25
  const fit =
    1 -
    0.54 * (lateral / (reach + sweet)) ** 2 -
    0.29 * ((dz - 0.445) / (0.449 + sweet)) ** 2 -
    0.29 * Math.abs(b.y - lift - 1.1 + 0.37 * crouch) -
    0.075 * Math.hypot(p.vx, p.vz)
  return { valid, dx, dz, over, fit: clamp(fit, 0.02, 1) }
}

// Keep the grounded contact cue on the same plane as a real stroke.
// Air shots have their own timing cue and smash-height checks below.
export function returnWindow(g, p, s, hand, id) {
  const b = g.ball
  const age = jumpAge(p, g.time)
  const jumping = age < jumpTiming.land
  const chain = s === 1 && !jumping && g.chain?.until >= g.time ? g.chain : null
  const dir = handedness(id)
  const forehandReach = chain?.x === dir && hand === 1 && (b.x - p.x) * dir > 0.19 && b.z > L - 0.13
  const hit = contact(p, b, s, hand, forehandReach, jumpLift(age), id)
  const short = g.samples?.at(-1)?.z * s < 1.45
  const available = g.remaining === 0 && hit.valid &&
    (hit.dz <= returnDepth(g, short, jumping, extraReach(id)) || b.y <= 0.65 || (short && b.vy < -0.75))
  return { hit, age, jumping, chain, forehandReach, available }
}

export class Game {
  constructor(event = () => {}) {
    this.event = event
    this.keys = new Set()
    this.touchKeys = new Set()
    this._level = 1
    this.easyServe = true
    this.assist = true
    this.motion = { ...neutral }
    this.moveYaw = 0
    this._athleteId = 'ma'
    this.equipment = normalizeEquipment()
    this.rivalEquipment = normalizeEquipment()
    this.kind = 0
    this.time = 0
    this.reset()
  }
  resetReviews(rivalId = this.rivalId) {
    this.credits = [reviewLimit(rivalId, this.career), reviewLimit(this.athleteId, this.career)]
  }
  reset(bestOf = this.series?.bestOf) {
    this.resetReviews()
    this.series = new Series(this.ranked || this.online || this.training || this.endgame ? 1 : bestOf)
    this.newGame()
  }
  get hasNextGame() {
    return !this.online && this.phase === 'over' && !this.series.finished && this.series.scores.length > 0
  }
  nextGame() {
    if (!this.hasNextGame) return false
    this.newGame()
    return true
  }
  newGame() {
    this.score = this.endgame ? [...this.endgame.score] : [0, 0]
    this.resetAbilities()
    this.resetConditions()
    this.server = this.series.serverAt(this.score)
    this.stopInput()
    this.ready()
  }
  get level() {
    return this.career ? ADVANCED_LEVEL : this._level
  }
  get hell() {
    return this.level === HELL_LEVEL && !this.isPvp && !this.training
  }
  set level(value) {
    const wasHell = this.hell
    this._level = value
    if (wasHell === this.hell) return
    this.rivalId = this.hell ? 'manong' : undefined
    this.manong = this.hell ? newManong() : null
    this.conditions[1] = freshCondition(opponentOf(this))
  }
  get athleteId() {
    return this._athleteId
  }
  set athleteId(id) {
    id = playableId(id)
    if (this._athleteId === id) return
    const changedHand = handedness(id) !== this.direction
    this._athleteId = id
    // Solo and ranked games select their character after construction.
    // In PvP both seats are initialized together, then synced by the host.
    if (!this.online && this.phase === 'ready' && !this.score.some(Boolean) && !this.series.scores.length)
      this.resetReviews()
    this.striker = newStriker(id)
    this.gojo = newGojo(id)
    this.resetConditions()
    if (changedHand && this.phase === 'ready' && this.server === 1) {
      this.human.x = this.startX
      this.ball = this.origin()
    }
  }
  get equipment() {
    return this._equipment
  }
  set equipment(kit) {
    // A blade can be selected after the character. Repeated snapshots and
    // changes of rubber must never refill a player's stamina or morale.
    const previous = athlete(this.athleteId, this._equipment)
    this._equipment = kit
    const current = athlete(this.athleteId, kit)
    if (!this.career && this.conditions && previous !== current) this.conditions[0] = freshCondition(current)
  }
  resetConditions() {
    this.conditions = this.career
      ? this.career.profiles.map(freshCondition)
      : [freshCondition(athlete(this.athleteId, this.equipment)), freshCondition(opponentOf(this))]
    this.timeout = null
  }
  requestTimeout(seat = 0) {
    if (this.review || this.online || !canTakeTimeout(this, seat)) return false
    this.timeout = takeTimeout(this.conditions, seat)
    this.stopInput()
    return true
  }
  resetAbilities() {
    if (this.human) this.human.shoutAge = this.human.emote = null
    this.manong = this.hell ? newManong() : null
    this.gojo = newGojo(this.athleteId)
    this.striker = newStriker(this.athleteId)
    this.rivalStriker = null
    this.rivalGojo = null
    this.hideServe = false
    this.skillActive = false
    this.skillUsed = false
    this.skillCooldown = 0
  }
  get direction() {
    return handedness(this.athleteId)
  }
  get cpuDirection() {
    return this.career ? handedness(this.career.rivalId) : 1
  }
  get hookRules() {
    return !this.training && (!this.online || this.pvpHooks === true)
  }
  get hideServeSpin() {
    return this.server === -1 && (this.phase === 'toss' || (this.phase === 'play' && this.rally === 1)) &&
      (this.launch?.captainServe === true || (this.hookRules && this.launch?.kind === 2))
  }
  get skill() {
    if (this.career) return undefined
    const { skill } = athlete(this.athleteId)
    if (this.training && (skill === heartSkill || (skill === chopSkill && !this.machine))) return undefined
    return skill?.passive || this.hookRules || (skill === shoutSkill && !this.training) ? skill : undefined
  }
  get canUseSkill() {
    if (this.skillActive || this.skillCooldown || this.phase === 'over') return false
    if (this.skill === shoutSkill) return !this.shouting
    if (this.review || this.diveCut != null || this.timeout) return false
    return this.skill === captainSkill && myServe(this) && this.phase === 'ready'
  }
  get sixEyes() {
    return this.ballRate < 1
  }
  get ballRate() {
    return sixEyesRate(this)
  }
  get purpleActive() {
    if (this.phase !== 'point') return false
    if (this.courtSeats) return this.courtSeats.some(p => p.gojo?.field?.kind === 'purple')
    return this.gojo?.field?.kind === 'purple' || this.rivalGojo?.field?.kind === 'purple' ||
      this.partnerGojo?.field?.kind === 'purple' || this.rivalPartnerGojo?.field?.kind === 'purple'
  }
  canUseGojo(kind) {
    return canCast(this, kind)
  }
  useGojo(kind, mine = true) {
    return requestCast(this, kind, mine)
  }
  get shouting() {
    return this.human.shoutAge != null
  }
  // Emit once on acceptance. An armed skill may survive a let or a review.
  emitSkillCast(skill, mine = true) {
    const athleteId = mine ? this.athleteId : opponentOf(this).id
    this.event('skillCast', { mine, athleteId, skill: skill.name })
  }
  useSkill(opponent = this.conditions[1]) {
    if (!this.canUseSkill) return false
    this.skillActive = true
    if (this.skill === shoutSkill) {
      this.skillUsed = true
      // The chant owns the racket. Discard buffered hits, including an
      // assisted serve or a released shot still waiting for its first bounce.
      this.held = this.queue = this.pendingServe = this.charging = null
      this.human.airSwing = this.human.emote = null
      this.human.wind = this.human.shoutAge = 0
      this.event('shout', { mine: true, ...applyShout([this.conditions[0], opponent]) })
    }
    this.emitSkillCast(this.skill)
    return true
  }
  setConcealment(value) {
    if (!this.timeout && this.hookRules && myServe(this) && this.phase === 'ready' && this.kind === 2 && typeof value === 'boolean')
      this.hideServe = value
  }
  // Only scored points advance cooldowns. Replays keep the original activation.
  finishSkillPoint() {
    if (this.striker || this.rivalStriker) finishShots(this.striker, this.conditions[0], true)
    if (this.striker && !this.online) finishShots(null, this.conditions[1], true)
    endGojoRally(this.gojo, true)
    this.skillCooldown = this.skillUsed ? this.skill.cooldown : Math.max(0, this.skillCooldown - 1)
    this.skillActive = this.skillUsed = false
  }
  ready(keepShots = this.phase === 'point') {
    // Point settlement and replay handlers have already closed the old rally.
    // Keep techniques selected during the break, including on the idle PvP seat.
    if (!keepShots) voidShots(this)
    this.phase = 'ready'
    endGojoRally(this.gojo, false)
    if (this.manong) this.manong.swapFrom = this.manong.drain = null
    this.diveCut = null
    this.charging = null
    this.launch = null
    this.resetSteps()
    this.pendingServe = null
    this.review = null
    this.reviewQueued = false
    this.challenged = false
    this.warning = false
    this.letServe = false
    this.cpuStyle = this.server === -1 ? Math.floor(Math.random() * styles.length) : 0
    this.spin = ''
    this.spinFault = ''
    this.rally = 0
    this.clock = 0
    this.held = null
    this.queue = null
    // Crossing a point boundary must not cancel an action or shorten its lock.
    const { shoutAge = null, emote = null } = this.human ?? {}
    this.human = { ...player(this.server === 1 ? this.startX : 0, 2.04), shoutAge, emote }
    this.ai = player(this.server === -1 ? -styles[this.cpuStyle].start * this.cpuDirection : 0, -1.94)
    this.ball = this.origin()
    this.receiver = 0
    this.landing = null
    this.plan = null
    this.last = ''
    this.feedback = ''
    this.note = ''
    this.step = '准备姿势'
    this.event('reset')
  }
  resetSteps() {
    this.lastTap = null
    this.dash = null
    this.chain = null
    this.special = null
  }
  stopInput() {
    this.keys.clear()
    this.touchKeys.clear()
    this.resetSteps()
    // A release can arrive after a menu, visibility change or seat reset.
    // Discard every deferred input without interrupting a stroke in flight.
    this.held = this.charging = this.pendingServe = this.queue = null
  }
  get diveAge() {
    const swing = this.human.swing
    return swing?.label === '倒地爆冲' ? this.time - swing.time : Infinity
  }
  get recovering() {
    return this.diveAge < diveTiming.ready
  }
  // Keep the match clock stopped at impact. The cut has its own wall clock
  // so it lasts the same time at every difficulty and on both PvP seats.
  advanceDiveCut(seconds) {
    this.diveCut += seconds
    if (this.diveCut >= diveTiming.cut) this.diveCut = null
  }
  jump(p = this.human) {
    if (this.review || this.phase !== 'play' || this.diveCut != null || this.timeout ||
        (p === this.human && (this.recovering || this.crouching || p.crouch > 0)) ||
        jumpAge(p, this.time) < jumpTiming.ready) return false
    p.jumpAt = this.time
    if (p === this.human) {
      this.resetSteps()
      const input = this.held ?? this.queue
      if (input) this.airSwing(input.hand)
    }
    if (!this.training) spendJump(this.conditions[p === this.human ? 0 : 1])
    return true
  }
  // A shadow swing is visual only. Keep the actual last stroke available
  // for serve reviews and leave ball ownership and the legal bounce intact.
  airSwing(hand) {
    const p = this.human
    if (this.shouting || this.phase !== 'play' || this.review || this.diveCut != null || this.timeout ||
        this.recovering || jumpAge(p, this.time) >= jumpTiming.land) return
    p.emote = null
    p.airSwing = { hand, time: this.time }
  }
  get crouching() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
  }
  divingDrive(hand, power, stroke) {
    // A charged forehand already produces topspin without a timed swipe.
    // Let the normal stroke classifier keep cuts and smashes separate.
    if (hand !== 1 || power <= 0.74 || !/弧圈|拉下旋|远台反拉|正手挑打/.test(stroke) ||
        jumpAge(this.human, this.time) < jumpTiming.land) return false
    // Use the live movement command, including the first frame of a dash.
    // The other combos' travel requirement and post-step grace do not apply.
    return !this.crouching && !this.human.crouch && Math.sign(this.dash?.x ?? 0) === -this.direction
  }
  // Keys arrive individually, including in PvP. A turn changes the target
  // velocity without restarting the hold timer or the crossover animation.
  turnTouchStep() {
    const step = this.dash ?? this.lastTap
    if (!step?.touch || (!this.dash && !step.repeat) || !this.touchKeys.size) return false
    const keys = this.touchKeys
    const x = keys.has('KeyD') - keys.has('KeyA')
    const z = keys.has('KeyS') - keys.has('KeyW')
    // During a reversal the new key can briefly overlap the opposite key.
    if (!x && !z) return true
    step.code = x ? (x > 0 ? 'KeyD' : 'KeyA') : (z > 0 ? 'KeyS' : 'KeyW')
    if (this.dash) {
      const scale = x && z ? Math.SQRT1_2 : 1
      step.x = x * scale
      step.z = z * scale
      step.startX = this.human.x
      step.startZ = this.human.z
      this.chain = null
    }
    return true
  }
  keyDown(code, ms, input) {
    if (this.review || this.diveCut != null || this.timeout || this.keys.has(code)) return
    this.keys.add(code)
    const touch = input?.touch === true
    if (touch && Object.hasOwn(directions, code)) this.touchKeys.add(code)
    if (['point', 'over'].includes(this.phase) || this.recovering ||
        (this.phase === 'toss' && this.server === 1)) return
    if (jumpAge(this.human, this.time) < jumpTiming.land) return
    if (this.crouching || this.human.crouch > 0) {
      this.dash = null
      this.lastTap = null
      this.chain = null
      return
    }
    if (!directions[code]) return
    const outer = touch && input.outer === true
    if (outer && this.touchKeys.size > 1 && this.turnTouchStep()) return
    const prior = input?.walk === true ? null : this.lastTap
    this.dash = this.chain = null
    const repeat = outer || (prior?.code === code && ms >= prior.ms && ms - prior.ms <= 300)
    this.lastTap = { code, ms, repeat, held: 0, touch }
  }
  keyUp(code) {
    this.keys.delete(code)
    if (this.touchKeys.delete(code) && this.turnTouchStep()) return
    if (this.dash?.code === code) this.dash = null
  }
  get forgiving() {
    return this.easyServe
  }
  origin() {
    const s = this.server,
      p = s === 1 ? this.human : this.ai
    const style = styles[this.launch?.kind ?? (s === 1 ? this.kind : this.cpuStyle)]
    return blank(p.x + style.offset * s * (s === 1 ? this.direction : this.cpuDirection), serveBallY(p.crouch), p.z - 0.46 * s)
  }
  get startX() {
    // Set the palm on the right, regardless of style and handedness.
    if (this.doubles) return 0.62 - styles[this.kind].offset * this.direction
    return styles[this.kind].start * this.direction
  }
  doublesServe(stroke) {
    // Map the full aim range onto the receiver's right half. The live
    // bounces still decide legality, including spin and stance errors.
    return { ...stroke, aim: stroke.aim * 0.35 - 0.26 }
  }
  cycle(d) {
    if (this.timeout || this.phase !== 'ready' || this.server !== 1 || this.charging !== null) return
    this.kind = (this.kind + d + styles.length) % styles.length
    this.human.x = this.startX
    this.human.vx = 0
    this.ball = this.origin()
  }
  get tossPower() {
    return this.charging === null ? 0 : clamp((this.time - this.charging) / (0.95 * this.pace), 0, 1)
  }
  plannedTossHeight(charge = this.tossPower) {
    return tossHeight(charge, this.server === 1 && !this.crouching ? this.human.crouch : 0)
  }
  get aiDraw() {
    // Start drawing as the opponent sets up. No extra wait before a toss.
    return 0.72 * clamp(this.clock / 0.54, 0, 1)
  }
  get canServe() {
    return this.phase === 'toss' && this.ball.vy < 0 && this.ball.y >= zone.min && this.ball.y <= zone.max
  }
  get localPractice() {
    return this.practiceSingles || this.practiceDoubles
  }

  get isPvp() {
    return !!this.online && !this.ranked
  }
  get rate() {
    return this.baseRate
  }
  get baseRate() {
    if (this.review) return 1
    // Only the airborne toss runs in real time. Both seats use the same
    // rally clock from racket contact, without the solo receive assist.
    if (this.isPvp) return this.phase === 'toss' ? 1 : pvpPace
    const speed = this.pace * [1, 0.9, 0.82, 0.87][this.level]
    if (!this.online && this.launch && this.server === -1 && (this.phase === 'toss' ||
        (this.phase === 'play' && this.rally === 1 && this.elapsed < 0.224))) {
      // Keep the readable brush window but shorten the lead-in and exit.
      const near = this.phase === 'toss'
        ? this.ball.vy < 0 && this.ball.y < 1.51
        : this.elapsed < .075
      return speed * (near ? .48 : .67)
    }
    if (this.assist && this.level < 2 && this.phase === 'play' && this.rally === 1 && this.receiver === 1)
      return speed * 0.84
    if (this.phase === 'toss' && this.server === 1 && this.ball.vy < 0 && this.ball.y < 1.54)
      return speed * [0.39, 0.48, 0.63, 0.63][this.level]
    return speed
  }
  get pace() {
    return this.isPvp ? pvpPace : [0.55, 0.72, 1, 1][this.level]
  }
  get power() {
    if (this.pendingServe) return this.pendingServe.power
    if (this.queue) return this.queue.power
    if (!this.held) return 0
    if (this.phase === 'toss') return clamp(this.held.duration / 0.49, 0, 1)
    return clamp((this.time - this.held.start) / (rallyChargeSeconds * this.pace), 0, 1)
  }
  get strokeMotion() {
    const brush = this.queue?.brush ?? this.held?.brush ?? this.pendingServe?.brush
    return brush ? { ...this.motion, ...brush } : this.motion
  }
  press(hand) {
    if (this.shouting || this.review || this.diveCut != null || this.recovering) return
    this.human.emote = null
    const serving = this.phase === 'toss' && this.server === 1
    if (serving && this.held) {
      this.held.hand = this.human.grip = hand
      return
    }
    if (!serving && (this.phase !== 'play' || this.receiver !== 1)) return this.airSwing(hand)
    // A buffered tap can wait over a second for a slowed drive. A fresh press
    // on that same side replaces it, with its own charge and brush.
    if (!serving && this.queue?.hand === hand && this.sixEyes) {
      this.queue = null
      this.note = ''
    }
    const pending = this.held ?? this.queue
    if (pending) {
      if (serving || this.skill !== resilienceSkill || pending.hand === hand) return
      // The new button owns the stroke. Releasing the old button is harmless.
      // A released shot keeps its original contact window if already in reach.
      pending.hand = this.human.grip = hand
      this.note = ''
      this.tryReturn()
      if (this.queue) {
        // Resume charging without counting the time spent waiting in the queue.
        const start = this.time - this.queue.power * rallyChargeSeconds * this.pace
        this.held = { start, hand, duration: 0 }
        this.queue = null
      }
      return
    }
    if (!serving && this.skill === resilienceSkill && this.human.swing?.miss) {
      this.human.swing = null
      this.note = ''
    }
    this.pendingServe = null
    this.held = { start: this.time, hand, duration: 0 }
    this.human.grip = hand
    if (!serving) this.airSwing(hand)
  }
  release(hand) {
    if (this.shouting || this.review || !this.held || this.held.hand !== hand) return
    if (this.phase === 'toss' && this.server === 1) {
      const power = this.power
      this.held = null
      if (this.forgiving && !this.canServe) {
        this.pendingServe = { power, hand }
        bufferBrush(this.pendingServe, this.motion)
      } else if (this.canServe) this.launchServe(power)
      else this.point(-1, this.ball.vy >= 0 ? '出手过早 · 等球下落' : '触球过高')
      return
    }
    const power = this.power, held = this.held
    this.held = null
    if (this.receiver === 1) {
      const response = form(!this.training && this.conditions[0]).response
      const age = jumpAge(this.human, this.time)
      // Retain only the brush on release. Aim stays live, and a later
      // intentional cut can still reverse it before the actual bounce.
      this.queue = {
        hand, power, start: held.start, brush: held.brush, lastStrength: held.lastStrength,
        until: this.time + Math.max(0.34 * response, jumpTiming.lastHit - age),
      }
      bufferBrush(this.queue, this.motion)
      this.tryReturn()
    }
  }
  beginToss() {
    if (this.timeout) return
    if (this.phase === 'ready' && this.server === 1) {
      if (this.shouting) return
      this.human.emote = null
      this.charging ??= this.time
    } else this.start()
  }
  releaseToss() {
    if (this.shouting || this.charging === null) return
    const charge = this.tossPower
    this.charging = null
    this.start(charge)
  }
  start(charge = 0) {
    if (this.timeout || this.purpleActive) return
    if (this.phase === 'over') {
      if (!this.nextGame()) this.reset()
      return
    }
    if (this.phase === 'point') {
      if (this.manong?.swapFrom && this.clock < 1.3) return
      this.ready()
      return
    }
    if (this.phase !== 'ready' || (this.server === 1 && this.shouting)) return
    if (this.server === 1) this.human.emote = null
    const draw = this.aiDraw
    this.phase = 'toss'
    if (this.server === 1) this.resetSteps()
    this.clock = 0
    this.held = null
    const ai = this.server === -1
    const kind = ai ? this.cpuStyle : this.kind
    if (ai) charge = 0.21 + Math.random() * 0.73
    else this.human.vx = this.human.vz = 0
    const height = this.plannedTossHeight(charge)
    this.ball = this.origin()
    const originY = this.ball.y
    this.launch = { charge, kind, originY, height, velocity: Math.sqrt(19.62 * height) }
    if (!ai && this.human.crouch) {
      this.launch.crouch = this.human.crouch
      this.launch.rising = !this.crouching
      this.ball.originY = originY
    }
    if (ai) this.launch.draw = draw
    if (!ai && this.skillActive && this.skill === captainSkill) {
      this.launch.captainServe = true
      if (!this.isPvp && kind === 2) this.launch.challengeFactor = this.skill.challengeFactor
      this.skillUsed = true
    }
    this.ball.vy = this.launch.velocity
    if (kind === 2 && this.hookRules) {
      const conceal = ai ? Math.random() < 0.32 : this.hideServe
      // The visible model determines the head silhouette, independently of career ratings.
      const model = ai ? rivalModel(this) : playerModel(this)
      this.launch.hook = hookOffset(this.ball, this.server, model.id, conceal, Math.random, !this.career)
    }
    if (ai) this.launch.stroke = this.planServe()
    this.event('toss', undefined, { x: this.ball.x, y: this.ball.y, z: this.ball.z })
  }
  planServe() {
    const { kind, height } = this.launch
    // Opponent uses the same toss, brush, two-bounce and spin model.
    const cut = kind === 3 || Math.random() < 0.53
    const speed = [0.48, 0.52, 0.58, 0.75][this.level] + Math.random() * 0.21
    const motion = {
      speed,
      up: cut ? -speed : speed * (this.hell ? 0.85 : 0.55),
      across: this.cpuDirection * clamp((kind === 2 ? 0.61 : kind === 0 ? -0.32 : 0) + rand() * 0.47, -1, 1),
      aim: this.hell ? -manongAim(this.human) : rand() * 0.77,
      pitch: cut ? -0.68 : 0.24,
    }
    const stroke = serviceStroke(kind, 0.29 + Math.random() * [0.63, 0.50, 0.54, 0.68][this.level], height, zone.ideal, motion, undefined, this.cpuDirection)
    if (kind === 3) stroke.top = Math.min(stroke.top, -150)
    // Vary length independently of spin, including a fast deep cut serve.
    const length = Math.random()
    const longChance = this.hell && this.human.z > 2.45 ? 0.22 : [0.23, 0.35, 0.44, 0.5][this.level]
    if (length < longChance) {
      stroke.depth = 1.05 + 0.22 * Math.random()
      stroke.power = Math.max(0.8, stroke.power)
      // A wide stance plus full sidespin can curve the first bounce
      // off the server's sideline. Commit to a straighter drive up front.
      stroke.side = clamp(stroke.side, -80, 80)
    } else if (cut || length > 0.81) stroke.depth = 0.47 + 0.12 * Math.random()
    else stroke.depth = 0.68 + 0.22 * Math.random()
    // A wide forehand start leaves less room for outward curve on the first bounce.
    if (this.hell && kind === 0) stroke.side = Math.max(-47, stroke.side)
    return stroke
  }
  launchServe(charge) {
    if (this.server === 1 && this.shouting) return
    const s = this.server,
      p = s === 1 ? this.human : this.ai
    const { kind, height } = this.launch
    const style = styles[kind]
    const hand = s === 1 ? (this.pendingServe?.hand ?? p.grip) : this.launch.stroke.hand
    const equipment = s === 1 ? this.equipment : this.rivalEquipment
    const opening = !this.training && s === 1 && this.striker?.curse && this.striker.armed === 'fire'
    let stroke = equippedServe(equipment, this.launch.stroke ??
      serviceStroke(kind, charge, height, this.ball.y, this.strokeMotion, hand, this.direction))
    if (this.doubles) stroke = this.doublesServe(stroke)
    if (opening) stroke = criticalServe(stroke, this.ball.x)
    this.launch.contactTime = this.clock
    this.launch.wind = p.wind
    this.launch.stroke = stroke
    // PvP has the receiver's actual stance only on the other seat.
    if (this.hookRules && !this.isPvp) recordServeView(this, s === 1 ? playerModel(this).id : rivalModel(this).id)
    delete this.ball.originY
    this.ball = placeServe(this.ball, stroke.aim * s, stroke)
    if (opening) this.ball.serveKick = criticalSpeed
    this.phase = 'play'
    this.clock = 0
    this.strike(
      p,
      s,
      hand,
      hand === style.hand ? style.name : (hand === 1 ? '正手' : '反手') + '发球',
      true,
      stroke.power,
      1, !!opening,
    )
    this.feedback =
      this.spin + ' · ' + Math.round(Math.hypot(stroke.top, stroke.side) / (2 * Math.PI)) + ' 转/秒'
    if (!this.online) judgeServe(this)
  }
  get canChallengeServe() {
    return canReview(this)
  }
  challenge(side = 1) {
    return challenge(this, side)
  }
  strike(p, s, hand, label, service = false, power = 0.5, quality = 1, critical = false, incoming, extended = false) {
    const b = this.ball
    const cleave = !service && cleavesSpin(this, s)
    if ((!service || critical) && !this.training && (this.striker || this.rivalStriker)) commitReturn(this, s, hand, incoming)
    // Every valid return, including a CPU critical, passes here before
    // prediction and PvP handoff. Stacking concealment and 藏锋 rolls once.
    const specialReceive = !service && this.rally === 1 && s === -this.server &&
      (this.launch?.hidden || this.launch?.captainServe)
    const deflected = specialReceive && !cleave && !isLongPips(s === 1 ? this.equipment : this.rivalEquipment, hand)
    if (specialReceive) {
      if (deflected) {
        deflectReturn(b, s)
        this.launch.deflected = true
      } else {
        this.launch.neutralized = true
        if (cleave) this.launch.neutralizedBy = 'drive'
      }
    }
    p.emote = null
    p.airSwing = null
    if (label === '倒地爆冲' && !this.doubles) this.diveCut = 0
    const cost = this.training ? 0 : spendStroke(this.conditions[s === 1 ? 0 : 1], label, power, quality, service)
    const brush = this.strokeMotion
    if (service) this.pendingServe = null
    p.swing = {
      cost,
      label,
      power,
      impact: clamp(0.15 + 0.53 * power + Math.hypot(b.vx, b.vz) * 0.032, 0, 1),
      brush: s === 1 ? { x: brush.across, y: brush.up } : null,
      kind: service ? this.launch.kind : null,
      hook: service ? this.launch.hook : undefined,
      originX: p.x,
      originZ: p.z,
      top: b.top,
      side: b.side,
      time: this.time,
      x: b.x,
      y: b.y,
      z: b.z,
      hand,
      short: Math.abs(b.z) < 1.22,
      high: ['放高球', '远台反拉'].includes(label),
    }
    if (critical) p.swing.critical = true
    if (s === 1 && !service && label !== '倒地爆冲' && this.skill === resilienceSkill)
      p.swing.recoveryScale = resilienceSkill.recoveryScale
    p.grip = hand
    p.wind = 0
    this.receiver = -s
    this.remaining = service ? 2 : 1
    this.rally++
    this.spin = spinName(b.top, b.side)
    this.spinFault = ''
    this.last = label
    this.queue = null
    this.held = null
    this.note = ''
    this.feedback = ''
    const { landing, samples } = predict(b, -s, this.remaining)
    this.landing = landing
    this.samples = samples
    this.elapsed = 0
    this.plan = null
    const cpuReceives = !this.online && !this.training && s === 1 && samples.length
    if (cpuReceives) this.plan = cpuRallyPlan(this, service)
    if (cpuReceives && !this.plan) {
      const optimal = samples.reduce((a, b) => (rank(a) > rank(b) ? a : b))
      function rank(k) {
        return k.y - 0.54 * Math.abs(k.z + 1.54)
      }
      const hand = optimal.x * this.cpuDirection < -0.13 ? 1 : -1
      const x = optimal.x + this.cpuDirection * (hand === 1 ? 0.39 : -0.155)
      const z = -clamp(-optimal.z + 0.4, 1.53, 3.15)
      const readSpin = service && !isLongPips(this.rivalEquipment, hand)
      const obscured = readSpin && (this.launch.hidden || this.launch.captainServe)
      const misread = readSpin && (obscured || Math.random() < [0.48, 0.15, 0.01, 0][this.level])
      const guessed = misread ? [-0.72, -0.12, 0.55][Math.floor(Math.random() * 3)] : clamp(-b.top / 165, -0.45, 0.72)
      this.plan = { hand, x, z, delay: [0.34, 0.29, 0.21, 0.11][this.level] + rand() * 0.055,
        misread, motion: readSpin ? { ...neutral, up: guessed, across: obscured ? rand() * 0.4 : -b.side / 380 } : neutral }
      this.plan = varyRally(this, this.plan)
    }
    // A snapshot can contain more than one contact, including a switch of seats.
    // Capture the stroke now, before the next receiver replaces the ball.
    this.event('bat', Math.hypot(b.vx, b.vz), {
      x: b.x, y: b.y, z: b.z, kind: p.swing.kind, label, power, hand, critical,
      spin: Math.round(Math.hypot(b.top, b.side)), ...(extended && {extended}),
    })
    return deflected
  }
  move(t, phase = this.phase, matchRate, court = this) {
    const p = this.human
    const live = !this.training && (phase === 'play' || phase === 'toss')
    const playerForm = form(!this.training && this.conditions[0])
    // Every tap moves immediately at walking speed. A short release can
    // arm the next press, but never commits the player to a full stride.
    const tap = this.lastTap
    if (tap && this.keys.has(tap.code)) {
      tap.held += t / (matchRate ?? this.rate)
      if (tap.held >= dashHold) {
        this.lastTap = null
        if (tap.repeat) {
          const [x, z] = directions[tap.code]
          this.dash = { code: tap.code, x, z, begin: this.time, startX: p.x, startZ: p.z, touch: tap.touch }
          if (tap.touch) this.turnTouchStep()
        }
      }
    }
    const move = this.dash
    const quick = !!move
    const x = quick ? move.x : this.keys.has('KeyD') - this.keys.has('KeyA')
    const z = quick ? move.z : this.keys.has('KeyS') - this.keys.has('KeyW')
    p.cross = !!(quick && x)
    p.crossPhase = p.cross ? (this.time - move.begin) / 0.177 : 0
    this.step = !(x || z)
      ? '准备姿势'
      : p.cross
        ? '交叉步'
        : quick
          ? z > 0
            ? '快速退台'
            : '上步抢攻'
          : x
            ? '并步'
            : z < 0
              ? '上步'
              : '退步'
    let speed = (quick ? (x ? 3.75 : 3.21) : 1.92) / Math.max(1, Math.hypot(x, z))
    speed *= playerForm.speed
    const cos = Math.cos(this.moveYaw), sin = Math.sin(this.moveYaw)
    let dx = x * cos + z * sin
    const dz = z * cos - x * sin
    // Doubles partners trade places between shots. Any manual footwork
    // takes precedence until this player has hit and needs to clear again.
    if (this.rotationX != null) {
      if (x || z) this.rotationX = null
      else if (!p.swing || this.time - p.swing.time > 0.12) {
        dx = clamp((this.rotationX - p.x) * 7, -1, 1)
        if (Math.abs(dx) > 0.04) this.step = '轮转换位'
        else dx = 0
      }
    }
    const age = jumpAge(p, this.time)
    const crouching = this.crouching && age >= jumpTiming.land && !this.recovering
    p.crouch = clamp((p.crouch ?? 0) + (crouching ? t / crouchTiming.lower : -t / crouchTiming.rise), 0, 1)
    if (p.airSwing && this.time - p.airSwing.time >= 0.51) p.airSwing = null
    if (crouching || p.crouch > 0) {
      this.step = crouching ? '下蹲' : '起身缓冲'
      speed *= crouching ? 0.46 : 1 - 0.72 * Math.sqrt(p.crouch)
    }
    if (age < jumpTiming.ready) {
      this.step = age < jumpTiming.land ? '跳跃' : '落地缓冲'
      speed *= age < jumpTiming.land ? 0.35 : 0.67
    }
    if (this.recovering) {
      speed *= clamp((this.diveAge - diveTiming.push) / (diveTiming.ready - diveTiming.push), 0, 1)
      this.step = this.diveAge < diveTiming.turn ? '倒地爆冲'
        : this.diveAge < diveTiming.rise ? '转身收腿' : '撑地起身'
    }
    const tossing = phase === 'toss' && this.server === 1
    const setup = phase === 'ready' && this.server === 1
    if (tossing) speed *= 0.47
    const response = 1 - Math.exp(-t * (jumpLift(age) ? 5 : 17) * playerForm.response)
    p.vx = mix(p.vx, dx * speed, response)
    p.vz = mix(p.vz, dz * speed, response)
    if (phase === 'play') {
      const sameEnd = court === this || (court.courtSeats && court.seat === (this.seat ^ 2))
      fieldForce(court, p, response, sameEnd ? 1 : -1)
    }
    // The last fraction of a millimetre per second otherwise prevents
    // idle snapshots indefinitely. Preserve braking and direction changes.
    if (!x && !z) {
      if (Math.abs(p.vx) < 0.001) p.vx = 0
      if (Math.abs(p.vz) < 0.001) p.vz = 0
    }
    const offset = styles[this.kind].offset * this.direction
    const xNext = p.x + p.vx * t,
      zNext = p.z + p.vz * t
    if (tossing) {
      // Once tossed, the ball travels vertically. Permit a short adjustment
      // within arm's reach while keeping the toss fixed in court space.
      p.x = clamp(xNext, this.ball.x - offset - 0.15, this.ball.x - offset + 0.15)
      p.z = clamp(zNext, Math.max(1.84, this.ball.z + 0.34), this.ball.z + 0.58)
    } else if (setup) {
      p.x = clamp(xNext, -0.85 - offset, 0.85 - offset)
      p.z = clamp(zNext, 1.84, 3.05)
    } else moveOnCourt(p, xNext, zNext, 1)
    if (p.x !== xNext) p.vx = 0
    if (p.z !== zNext) p.vz = 0
    if (quick && !tossing) {
      // Combos depend on actual travel across the court, even after a camera turn.
      const tx = p.x - move.startX, tz = p.z - move.startZ
      if (tx * dx + tz * dz > 0.14 && Math.hypot(p.vx, p.vz) > 1.35) {
        const lateral = Math.abs(tx) >= Math.abs(tz)
        this.chain = { x: lateral ? Math.sign(tx) : 0, z: lateral ? 0 : Math.sign(tz), until: this.time + 0.3 }
      }
    }
    if (this.special && !this.recovering && !p.crouch && this.time < this.special.until) this.step = this.special.label
    const pace = Math.hypot(p.vx, p.vz)
    p.phase += t * pace * (p.cross ? 4.3 : 6)
    if (live) {
      // Charge the actual lateral run, never a gesture, a pending tap or a stationary hold.
      const cross = p.cross && move.touch && !crouching && !this.recovering && age >= jumpTiming.ready
      exert(this.conditions[0], t, pace, playerForm.cost * (cross ? touchCrossCost : 1), t / (matchRate ?? this.rate))
    }
    p.wind = this.queue?.power ?? this.power
    if (tossing)
      p.wind = clamp(0.08 + 0.21 * this.launch.charge + this.power * 0.8 + this.motion.speed * 0.12, 0, 1)
    if (this.online) return
    const a = this.ai,
      plan = this.plan
    const active = plan && this.elapsed > plan.delay + this.cpuVisionDelay
    const rest = !plan && this.phase === 'play' && this.receiver === 1
    const cpuForm = form(!this.training && this.conditions[1])
    if (active && plan.attack && this.elapsed >= plan.jump && !plan.jumped)
      plan.jumped = this.jump(a)
    let max = cpuSpeed[this.level] * cpuForm.speed * (plan?.retreat ? 1.18 : 1)
    if (this.hell) {
      // Lower for a dying ball beyond the end line. Use the player's
      // reach, transition times and movement penalty, including on recovery.
      const duck = active && !plan.attack && !this.remaining && this.ball.z < -L &&
        this.ball.y < 0.74 && this.ball.vy < 0 && jumpAge(a, this.time) >= jumpTiming.land
      a.crouch = clamp(a.crouch + (duck ? t / crouchTiming.lower : -t / crouchTiming.rise), 0, 1)
      max *= duck ? 0.46 : 1 - 0.72 * Math.sqrt(a.crouch)
    }
    const defend = rest && this.last === '放高球'
    const tx = active ? plan.x : rest ? 0.1 : a.x,
      tz = active ? plan.z : defend ? -2.86 : rest ? -1.94 : a.z
    const d = Math.hypot(tx - a.x, tz - a.z)
    const scale = Math.min(10, max / (d + 0.001))
    const cpuResponse = t * 16 * cpuForm.response
    a.vx = mix(a.vx, (tx - a.x) * scale, cpuResponse)
    a.vz = mix(a.vz, (tz - a.z) * scale, cpuResponse)
    if (phase === 'play' && this.gojo) {
      fieldForce(this, a, cpuResponse)
      const x = a.x + a.vx * t, z = a.z + a.vz * t
      moveOnCourt(a, x, z, -1)
      if (a.x !== x) a.vx = 0
      if (a.z !== z) a.vz = 0
    } else {
      a.x += a.vx * t
      a.z += a.vz * t
    }
    const cpuPace = Math.hypot(a.vx, a.vz)
    a.phase += t * cpuPace * 6
    if (live) exert(this.conditions[1], t, cpuPace, cpuForm.cost)
    a.cross = Math.abs(a.vx) > 1.82
    if (active) {
      a.grip = plan.hand
      a.wind = clamp(1 - Math.abs(a.z - this.ball.z) * 0.5, 0, plan.charge ?? (plan.attack ? 1 : plan.lob ? 0.28 : 0.63))
    } else a.wind = this.phase === 'toss' && this.server === -1 ? this.launch.charge : 0
  }
  get cpuVisionDelay() {
    return this.striker?.veil > 0 ? .19 : this.striker?.shock ? .08 : 0
  }
  tryReturn() {
    if (this.remaining !== 0) return
    const ai = this.receiver === -1,
      p = ai ? this.ai : this.human,
      s = this.receiver,
      b = this.ball
    if (!ai && (this.recovering || this.shouting)) return
    if (ai && (!this.plan || this.elapsed < this.plan.delay + this.cpuVisionDelay)) return
    const input = ai ? this.plan : this.queue || this.held
    if (!input) return
    const hand = input.hand
    const equipment = ai ? this.rivalEquipment : this.equipment
    const profile = ai ? opponentOf(this) : athlete(this.athleteId, equipment)
    const id = profile.id
    const dir = handedness(id), extra = extraReach(id)
    const { hit, age, jumping, chain, forehandReach, available } = returnWindow(this, p, s, hand, id)
    if (!hit.valid) {
      if (!ai) {
        if (hit.dx < -0.59 - extra || hit.dx > 0.83 + extra)
          this.note = b.x < p.x ? '来球偏左，按 A 左移' : '来球偏右，按 D 右移'
        else if (hand === 1 && hit.dx < -0.022 - extra) this.note = '正手够不到，向' + (dir > 0 ? '左' : '右') + '移或换反手'
        else if (hand === -1 && hit.dx > 0.279 + extra) this.note = '反手够不到，向' + (dir > 0 ? '右' : '左') + '移或换正手'
        else if (hit.dz <= 0) this.note = '挥拍太晚，球已过身'
        else if (b.y <= lowBall && !p.crouch) this.note = '低球 · 按住 Shift 下蹲救球'
        else if (this.samples.at(-1)?.z < p.z - 0.85 - extra) this.note = '短球未接到，按 W 上步'
      }
      return
    }
    // Let a queued stroke meet the ball in front of the torso. A short ball
    // may have to be taken much earlier, before it bounces twice.
    if (!available) return
    // Only wait for a smash if the rising ball will actually reach smash
    // height in front of the player. Flat drives can be met on the way up.
    if (jumping && hit.dz > 0.1) {
      if (age < jumpTiming.hit && (hand === 1 ? b.y >= smashHeight : b.y >= 0.99)) return
      if (hand === 1 && b.y < smashHeight && b.vy > 0 && this.samples.some(k =>
        k.t > this.elapsed && k.y >= smashHeight && (p.z - k.z) * s > 0.1 &&
        timeToSample(this, k) + age <= jumpTiming.lastHit)) return
    }
    if (!ai && this.queue) bufferBrush(this.queue, this.motion)
    const motion = ai ? this.plan.motion ?? neutral : this.strokeMotion
    const charge = ai
      ? input.charge ?? clamp(0.36 + 0.075 * this.level + rand() * 0.24, 0.12, 0.83)
      : this.held
        ? this.power
        : input.power
    const effort = clamp(charge + motion.speed * 0.38, 0, 1)
    const skill = ai && !this.career ? profile.skill : this.skill
    // Neutralize both axes at contact only. The actual flight, bounce, reach,
    // player input, racket grip and spin generated by this stroke stay intact.
    const incident = cleavesSpin(this, s) ? { ...b, top: 0, side: 0 } : b
    const { save, jam, lob, air, power, label } = returnStroke(this, p, s, b, hand, effort, {
      motion, profile, skill, equipment, age, top: incident.top, plan: ai ? input : null,
    })
    let combo = ''
    if (!ai && this.divingDrive(hand, power, label)) combo = '倒地爆冲'
    else if (chain && !jam && label !== '扣杀') {
      const pulling = power >= 0.48 && motion.up > -brushThreshold && !(skill === chopSkill && label === '削球')
      if (forehandReach && pulling) combo = '扑正手'
      else if (chain.x === -dir && hand === 1 && pulling && !hit.over && b.x * dir < 0.1)
        combo = '侧身抢拉'
      else if (chain.z === -1 && label === '反手拧拉') combo = '上步拧拉'
      else if (chain.z === 1 && label === '远台反拉') combo = '退台反拉'
    }
    const movingPenalty = power > 0.78 ? (0.95 - hit.fit) * 0.43 : 0
    const incomingSpeed = Math.hypot(b.vx, b.vz)
    const rushed = this.last === '大力扣杀' && p.z * s < 2.45
    const boost = !this.training && !ai && this.striker
    if (boost?.curse) stackCurse(boost, this.conditions[0])
    const kick = surfaceFor(equipment, hand).kick * (boost?.armed === 'drive' ? 0.18 : 1)
    const pressure = Math.max(0, incomingSpeed - 5) * (rushed ? 0.065 : 0.027) + Math.abs(incident.side) * 0.00065 * kick
    const stats = returnForm(!this.training && this.conditions[ai ? 1 : 0], hand, power, combo || label)
    const quality = clamp(hit.fit - movingPenalty - pressure + (combo || air ? 0.11 : 0) + stats.quality, 0, 1)
    const deviation = Math.max(0, 0.82 - quality) * (0.39 + power * 0.64)
    let aim = ai ? input.aim ?? rand() * [0.56, 0.83, 0.97, 1][this.level] : motion.aim
    if (ai && this.rally === 1 && this.level < 2) aim = clamp(aim, -0.74, 0.35)
    if (ai && this.rally === 1 && this.level === 0) aim = -0.29
    if (ai && air === '大力扣杀') {
      const openSide = this.human.x > 0.08 ? -1 : this.human.x < -0.08 ? 1 : Math.sign(aim) || -1
      aim = openSide * ([0.54, 0.72, 0.82, 0.88][this.level] + rand() * 0.08)
    }
    if (ai && this.cpuVisionDelay) aim = clamp(aim + rand() * this.cpuVisionDelay * 2, -1, 1)
    if ((boost?.curse && boost.armed === 'fire') || (ai && this.hell && Math.random() < manongSkills.criticalChance)) {
      this.ball = criticalDrive(b, aim * fullWidth, s)
      const attack = air || (hand === 1 ? '前冲弧圈' : '反手弧圈')
      this.strike(p, s, hand, attack, false, 1, 1, true, b)
      if (!ai) {
        this.chain = null
        this.feedback = '開 · 会心一击 · ' + Math.round(Math.hypot(this.ball.vx, this.ball.vz) * 3.6) + ' km/h'
      }
      return
    }
    const scatter = rand() * (0.025 + deviation) + (ai ? rand() * 0.14 * Math.max(0, 2 - this.level) : 0)
    const center = shotCenter(aim, label, lob)
    let x = center.aim + stats.spread * scatter
    let depth = center.depth + stats.spread * (rand() * 0.144 + deviation * rand() * 0.73)
    let spin = 22 + power * 117,
      side = dir * hand * (power * 18),
      time
    let speed = (4.4 + power * 5.9) * (0.71 + 0.36 * quality)
    if (p.z * s > 2.2 && p.vz * s < -0.2) speed *= 1 + clamp(-p.vz * s * 0.075, 0, 0.24)
    if (ai) speed *= [0.92, 0.89, 0.92, 1][this.level]
    if (label === '摆短') {
      depth = center.depth + rand() * 0.114 * stats.spread
      spin = -57
      speed = 2.31
      side = 0
    }
    if (label === '劈长' || label === '搓球' || label === '削球') {
      spin = label === '削球' ? -114 : -65
      speed *= 0.82
    }
    if (label === '反手拧拉') {
      side = -72 * dir
      spin = 87 + power * 42
    }
    if (label === '扣杀') {
      spin = 36
      speed *= 1.36
    }
    if (label === '放高球') {
      time = 1.19
      spin = 23
      depth = center.depth
    }
    if (label.includes('挡球')) {
      spin = 9
      speed = 4.36 + Math.abs(b.vz) * 0.14
    }
    if (label === '远台反拉') {
      spin = 155
      speed *= 1.17
    }
    if (combo) {
      speed *= 1.075
      spin = Math.max(spin, 92 + 58 * power)
    }
    if (Math.abs(motion.up) >= brushThreshold) {
      spin = Math.sign(motion.up) * (31 + power * 56 + Math.abs(motion.up) * (49 + power * 36))
    } else spin += motion.up * 48
    if (label === '高调弧圈') { speed *= 0.83; spin *= 1.23 }
    if (label === '前冲弧圈') { speed *= 1.13; spin *= 0.94 }
    if (combo === '倒地爆冲') {
      // Extra dip keeps the faster drive on the table and leaves more
      // topspin after the bounce. Form and rubber still scale both below.
      speed *= 1.45
      spin = Math.max(230, spin * 1.7)
    }
    side = mix(side, Math.sign(motion.across) * (71 + power * 63), Math.abs(motion.across))
    let lateralLoop = ''
    if (hand === 1 && Math.abs(motion.across) > 0.23 && /弧圈|拉下旋/.test(label)) {
      const inward = motion.across * dir < 0
      // An inward sweep brushes across the near side of the ball. An outward
      // sweep reverses the Magnus curvature and produces a wider cross-court arc.
      side *= inward ? 1.13 : 1.27
      if (!ai) lateralLoop = inward ? '内旋弧圈' : '外旋弧圈'
    }
    depth += motion.pitch * 0.13
    if (jam) {
      // The jammed wrist lifts a slow, lightly spinning ball into mid-table.
      // Solve a legal arc, giving the opponent time to move around it.
      x = center.aim + rand() * 0.11
      depth = center.depth + rand() * 0.07
      time = 1.08 + rand() * 0.045
      spin = 13
      side = -6
    } else if (lob) {
      x = center.aim + rand() * 0.07
      depth = center.depth + rand() * 0.105
      time = 1.13 + rand() * 0.08
      spin = 26
      side *= 0.6
    } else if (air) {
      const smash = air === '大力扣杀'
      speed = (smash ? 16.8 : 11.3) * (0.78 + 0.22 * quality) * (0.8 + 0.2 * power)
      if (ai) speed *= [0.83, 0.94, 1, 1][this.level]
      spin = smash ? 54 : 187 + 23 * Math.max(0, motion.up)
      side *= smash ? 0.3 : 0.7
      depth = clamp(depth, 0.8, 1.19)
    }
    if (label === '反手推挡') {
      // Compact traditional block borrows incoming pace. No wrist flick,
      // even with a full upward swipe or a jump.
      speed = (3.35 + Math.min(11, incomingSpeed) * 0.24 + power * 2.55) * (0.82 + 0.18 * quality)
      spin = 6 + power * 17 + clamp(motion.up, 0, 1) * 8
      side *= 0.22
    } else if (label === '直板反手攻') {
      speed *= 1.08
      spin = 28 + power * 49 + motion.up * 18
      side *= 0.48
    }
    // Apply form after special-shot overrides, before solving the flight.
    speed *= stats.strength
    spin *= stats.spin
    side *= stats.spin
    if (skill === chopSkill && label === '削球') spin *= chopSkill.backspinScale
    const outgoing = rubberReturn(equipment, hand, label, incident, {top: spin, side, speed}, power, motion)
    time ??= Math.hypot(x - b.x, depth + Math.abs(b.z)) / outgoing.speed
    if (boost) time = boostReturn(boost, outgoing, time)
    this.ball = drive(b, x, -s * depth, time, outgoing.top, outgoing.side, label === '摆短' ? 0.027 : 0.035)
    const error = jam ? 0 : (1 - quality) * (power + 0.24) * stats.spread
    this.ball.vy += rand() * 0.52 * error - 0.13 * error
    const effect = receiveEffect(incident, power, motion, hit.fit, s)
    // A bad read can only kick the ball off a surface sensitive to spin.
    const misread = ai && this.rally === 1 && kick > 0 && this.plan.misread
    const cleanReceive = ai && this.rally === 1 && !misread
    const read = cleanReceive ? [1, 0.55, 0.08, 0.04][this.level] : ai && this.hell && this.rally > 1 ? 0.22 : 1
    const residual = kick * (jam ? 0 : lob || air ? 0.18 : read)
    this.ball.vx += rand() * 0.43 * error + effect.dx * residual
    this.ball.vy += effect.dy * residual
    if (!jam && misread && Math.random() < clamp((Math.abs(b.top) + Math.abs(b.side)) / 145, 0.18, 0.88)) {
      this.ball.vy += b.top < -18 ? -1.6 : 0.95
      this.ball.vx += b.side * s * 0.013
    } else if (ai && !jam && !air && !lob && Math.random() < (cleanReceive ? [0.15, 0.055, 0.005, 0.002] : [0.15, 0.11, 0.06, 0.012])[this.level] + Math.max(0, 0.45 - quality) * 0.25)
      this.ball.vy -= 0.99
    const deflected = this.strike(p, s, hand, combo || label, false, power, quality, false, b,
      extra > 0 && !contact(p,b,s,hand,forehandReach,jumpLift(age)).valid)
    if (save) this.note = '低位救球 · 放高球'
    if (lateralLoop) this.note = lateralLoop
    if (!ai) {
      this.chain = null
      if (combo || air) {
        if (combo === '倒地爆冲') {
          this.resetSteps()
          p.cross = false
          // The free hand and the pivot foot are planted during recovery.
          p.vx = p.vz = 0
        }
        this.special = { label: combo || air, until: this.time + (this.recovering ? diveTiming.ready : 0.53) }
        this.step = combo || air
      }
    }
    if (!deflected && effect.dy * residual < -0.22) this.spinFault = '下旋未托起'
    if (!deflected && effect.dy * residual > 0.16) this.spinFault = '上旋未压住'
    if (jam && !deflected) this.note = ai ? '对方强拧长球冒高' : '长球强拧冒高 · S 退台防扣杀'
    if (!ai) {
      const reading = Math.round(3.6 * Math.hypot(this.ball.vx, this.ball.vz, this.ball.vy)) + ' km/h'
      const contactLabel = quality > 0.74 ? '甜区击球' : quality > 0.44 ? '成功触球' : '勉强回球'
      this.feedback = deflected ? reading : contactLabel + ' · ' + reading
    }
  }
  point(winner, cause, placement) {
    this.reviewQueued = false
    if (!this.online) this.finishSkillPoint()
    this.score[winner === 1 ? 0 : 1]++
    const [a, b] = this.score
    if (!this.online) this.server = this.series.serverAt(this.score)
    this.resetSteps()
    this.pendingServe = null
    this.human.cross = false
    this.winner = winner
    const failedReceive = this.rally === 2 && this.remaining > 0 && this.launch?.deflected
    this.cause = failedReceive
      ? (this.launch.captainServe ? '藏锋' : '遮挡发球') + ' · 触拍弹飞 · ' + cause
      : cause
    this.phase = Math.max(a, b) >= 11 && Math.abs(a - b) >= 2 ? 'over' : 'point'
    if (!this.online && !this.training) {
      if (this.phase === 'over') this.series.record(this.score)
      settlePoint(this.conditions, winner === 1 ? 0 : 1, this.rally, this.phase === 'over', this.score)
      if (this.hell) {
        settleManong(this)
        if (this.manong.swapFrom) this.emitSkillCast(swapSkill, false)
      } else if (cpuNeedsTimeout(this)) this.requestTimeout(1)
    }
    this.clock = 0
    this.held = null
    this.queue = null
    this.landing = null
    for (const p of [this.human, this.ai]) p.vx = p.vz = p.wind = 0
    this.event('point', winner, placement)
  }
  tick(t) {
    if (this.courtSeats || this.striker?.curse || this.rivalStriker?.curse) tickCurse(this, t / this.rate)
    // In PvP Match advances both seats together, even when ball ownership changes.
    if (!this.isPvp) advanceActions(this.human, t / this.rate)
    if (this.review) return advanceReview(this, t)
    if (this.diveCut != null) return this.advanceDiveCut(t / this.rate)
    if (this.timeout) {
      this.timeout.remaining -= t / this.rate
      if (this.timeout.remaining <= 0) this.timeout = null
      return
    }
    this.time += t
    this.clock += t
    if (this.phase === 'over') return
    if (this.phase === 'point') {
      if (this.purpleActive) {
        advanceGojo(this, t / this.rate)
        if (!this.purpleActive) this.ready()
        return
      }
      if (this.clock > 0.65 && !this.recovering) {
        const k = 1 - Math.exp(-t * 8)
        this.human.x = mix(this.human.x, this.server === 1 ? this.startX : 0, k)
        this.human.z = mix(this.human.z, 2.04, k)
        this.ai.x = mix(this.ai.x, this.server === 1 ? 0 : -styles[this.cpuStyle].start * this.cpuDirection, k)
        this.ai.z = mix(this.ai.z, -1.94, k)
      }
      if (this.clock > (this.manong?.swapFrom ? 2.1 : 1.22) && !this.recovering) this.ready()
      return
    }
    this.move(t)
    if (this.phase === 'play' && (this.courtSeats || this.gojo || this.rivalGojo)) advanceGojo(this, t / this.rate)
    if (this.phase === 'ready') {
      this.ball = this.origin()
      return
    }
    if (this.phase === 'toss') {
      if (this.held) this.held.duration += t / this.rate
      if (this.pendingServe) bufferBrush(this.pendingServe, this.motion)
      this.ball.y += this.ball.vy * t - 4.905 * t * t
      this.ball.vy -= 9.81 * t
      if (this.server === -1 && this.ball.vy < 0 && this.ball.y <= zone.ideal) this.launchServe()
      else if (
        this.server === 1 &&
        this.forgiving &&
        this.ball.vy < 0 &&
        this.ball.y <= zone.ideal &&
        (this.pendingServe || this.held)
      )
        this.launchServe(this.power)
      else if (this.ball.vy < 0 && this.ball.y < zone.min) this.point(-1, '错过击球时机')
      return
    }
    // Slow flight, gravity and spin decay together. Movement, charge, field
    // duration and the game clock keep their normal cadence. The buffered
    // contact window still covers the same portion of the incoming shot.
    const flight = t * this.ballRate
    this.elapsed += flight
    if (this.queue) {
      this.queue.until += t - flight
      bufferBrush(this.queue, this.motion)
    }
    if (this.held && flight < t && this.receiver === 1 && !this.remaining)
      bufferBrush(this.held, this.motion, this.elapsed)
    const b = this.ball,
      s = this.receiver,
      impact = (this.tableImpact ??= {}),
      event = advance(b, flight, impact)
    // Only the game that owns the live ball reports impacts. Include terminal
    // bounces and lets before scoring returns early. A long ball may be airborne.
    const onTable = event === 'table' || event === 'edge'
    const end = s * (this.remaining === 2 ? -1 : 1)
    const wrongHalf = onTable && this.doubles && this.rally === 1 && impact.x * end < -0.0015
    const surface = onTable || event === 'clipnet' || event === 'net' ? event : b.y <= R ? 'floor' : null
    if (surface) {
      // advance() integrates the rest of the step after impact. Use the
      // crossing for placement calls and decals, not the ball already in flight.
      const { x, y, z } = surface === 'floor' ? b : impact
      const contact = { surface, x, y, z }
      if (event === 'net' || event === 'clipnet') contact.vz = impact.vz
      // Count a target bounce once. A let, a service fault or a further
      // bounce after a legal landing never adds a placement.
      if (this.remaining === 1 && (event === 'net' ||
          onTable && z * end >= 0 && !wrongHalf && !(this.rally === 1 && this.letServe)))
        contact.landingShot = this.rally
      this.event('bounce', Math.abs(b.vy), contact)
    }
    if (event === 'clipnet') {
      this.note = '擦网球'
      this.letServe = this.rally === 1
    }
    if (event === 'net') {
      // A ball that has already made its legal bounce can curl back.
      // The receiver still owes the return in that case.
      if (!this.remaining) return this.point(-s, '回旋撞网 · 未能回球')
      this.point(
        s,
        this.spinFault === '下旋未托起' ? '下旋未托起 · 下网' : this.rally === 1 ? '发球下网' : '回球下网',
      )
      return
    }
    if (onTable) {
      if (!this.remaining) {
        this.point(-s, this.note || '二跳未接')
        return
      }
      if (impact.z * end < 0) {
        this.point(s, '落点错误')
        return
      }
      // The centre line counts as part of each player's right half.
      if (wrongHalf) {
        this.point(s, '双打发球未落在右半台')
        return
      }
      this.remaining--
      if (event === 'edge') this.note = '擦边球'
      if (this.letServe && this.remaining === 0) {
        voidShots(this)
        // The field clock stops during the replay break. Clear both seats
        // now so the effect can't freeze over the table or spend another cast.
        if (this.courtSeats) {
          for (const p of this.courtSeats) endGojoRally(p.gojo, false)
        } else {
          endGojoRally(this.gojo, false)
          endGojoRally(this.rivalGojo, false)
        }
        this.warning = true
        this.phase = 'point'
        this.clock = 0
        this.cause = '发球擦网 · 重发'
        this.landing = null
        this.held = this.queue = null
        return
      }
      if (!this.training && this.rally > 1 && this.remaining === 0) {
        const receiver = s === 1 ? 0 : 1
        if (b.fireReply) settleFireReply(b, this.conditions[1 - receiver])
        if (b.criticalReply) {
          // A returned critical has travelled two strokes since the cast.
          const caster = this.courtSeats ? this.courtSeats[this.seat ^ 2].striker :
            s === 1 ? this.striker : this.rivalStriker
          if (caster?.curse) caster.shockNext = true
          delete b.criticalReply
        }
        landedReturn(this.conditions[1 - receiver], this.conditions[receiver], this.last)
        // Only a legal landing on the CPU half proves the critical was
        // returned. The last CPU swing is replaced on its next contact.
        if (this.hell && s === -1 && this.ai.swing?.critical) this.manong.shockNext = true
      }
    }
    if ((event === 'long' && this.remaining) || b.y <= R) {
      this.point(
        this.remaining ? s : -s,
        this.remaining
          ? this.spinFault === '上旋未压住'
            ? '上旋未压住 · 出界'
            : '回球出界'
          : (s === 1 && this.recovering ? '倒地爆冲后未及还原' : this.note || '未能接到来球'),
        event === 'long' && this.remaining === 1 && impact.y != null && impact.z * s >= 0
          ? { x:impact.x, y:impact.y, z:impact.z, surface:'out', landingShot:this.rally } : undefined,
      )
      return
    }
    if (this.queue && this.time > this.queue.until) {
      // A jump-click has already played its swing. Do not replay a second
      // standing miss when the buffered contact window expires.
      if (!this.human.airSwing) this.human.swing = {
        time: this.time,
        ...b,
        x: this.human.x + 0.32 * this.queue.hand * this.direction,
        y: 1.09,
        z: this.human.z - 0.44,
        hand: this.queue.hand,
        miss: true,
        recoveryScale: this.skill?.recoveryScale,
      }
      this.note = this.note || '挥拍过早'
      this.queue = null
      this.event('miss', undefined, { x: this.human.x, y: 1, z: this.human.z })
    }
    this.tryReturn()
  }
}
