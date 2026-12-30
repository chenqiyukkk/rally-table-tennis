import { applyCycle } from './cycles.js'
import { bananaFlickPath, rallyPath, shortAndDefensivePath } from './strokes.js'
import { diveTiming, swingAge } from './motion.js'
import { overTable, rallyChargeSeconds, returnDepth, returnStroke } from './game.js'
import { jumpAge, jumpTiming } from './tactics.js'
import { athlete, opponentOf, handedness, extraReach } from './characters.js'
import { penBackhand } from './equipment.js'
import { cleavesSpin } from './striker.js'
import { penPath, penSpecial } from './penhold.js'
import * as T from 'three'
import clips from '../assets/strokes.json' with { type: 'json' }
import practice from '../assets/training.json' with { type: 'json' }
import { clamp, mix } from './physics.js'
import { timeToSample } from './gojo.js'
import { myReturn } from './doubles.js'

const smooth = T.MathUtils.smoothstep
const vec = (row, i) => new T.Vector3(row[i] * 0.001, row[i + 1] * 0.001, row[i + 2] * 0.001)
const strokeRow = new Float64Array(21)
const strokeCenter = new Float64Array(21)
const practiceRow = new Float64Array(25)
const basisX = new T.Vector3()
const basisY = new T.Vector3()
const basisZ = new T.Vector3()
const basisMat = new T.Matrix4()

// The HUD needs a future sample. The windup also follows the contact point
// for a few frames after it passes. Both use the same reach as Game.tryReturn.
export function predictedContact(game, player, extra, after = -Infinity, previewRelease = false) {
  const last = game.samples?.at(-1)
  if (!last) return null
  const s = game.receiver
  const short = last.z * s < 1.45
  const jumping = jumpAge(player, game.time) < jumpTiming.land
  const depth = returnDepth(game, short, jumping, extra, previewRelease)
  const i = game.samples.findIndex(k => k.t > after &&
    ((player.z - k.z) * s <= depth || k.y <= 0.65 || (short && k.vy < -0.75)))
  const next = game.samples[i] ?? last
  if (i <= 0 || !game.sixEyes) return next
  // At 0.25x, rounding a moving contact plane to the next prediction
  // sample can skip a tenth of a second of animation. Never extrapolate
  // before the first legal bounce or through a low/short-ball exception.
  const prev = game.samples[i - 1]
  const plane = player.z - s * depth
  if ((plane - prev.z) * s <= 0 || (next.z - plane) * s < 0) return next
  const u = (plane - prev.z) / (next.z - prev.z)
  const t = mix(prev.t, next.t, u)
  if (t <= after) return next
  return { ...next, t, z: plane, x: mix(prev.x, next.x, u), y: mix(prev.y, next.y, u) }
}

// This never chooses or schedules a hit. A player can leave the ball alone.
export function prepareStroke(game) {
  if (game.phase !== 'play' || !game.samples?.length) return null
  const s = game.receiver
  const cpu = s === -1
  const partner = game.doubles && !cpu && !myReturn(game)
  const player = cpu ? game.ai : partner ? game.partner : game.human
  if (player.swing?.label === '倒地爆冲' && game.time - player.swing.time < diveTiming.ready) return null
  // Online snapshots expose the opponent's selected grip and loading,
  // but do not contain the solo AI plan. Use only that visible windup.
  const remote = (cpu || partner) && game.online
  const input = remote
    ? player.windup ?? (player.wind > .04 ? {hand:player.grip,power:player.wind} : null)
    : cpu ? game.plan : game.held || game.queue
  if (cpu && !remote && (!input || game.elapsed < input.delay)) return null
  const equipment = cpu ? game.rivalEquipment : partner ? game.doubles.equipment[game.doubles.active] : game.equipment
  const profile = cpu ? opponentOf(game) : athlete(partner ? game.doubles.athleteIds[game.doubles.active] : game.athleteId, equipment)
  const id = profile.id
  const extra = extraReach(id)
  let contact = predictedContact(game, player, extra)
  let age = -timeToSample(game, contact)
  // A remote confirmation may still be in flight after the ball has crossed
  // the release plane. Keep the blade behind the live ball until it arrives.
  if (game.sixEyes && !game.remaining && (!input || input.preview) && age >= 0 &&
      (player.z - game.ball.z) * s > 0) {
    contact = { ...game.ball, t: game.elapsed }
    age = -0.006
  }
  // Load immediately on the player's clock, even when the slowed ball is
  // still a long way from contact. Only the forward swing waits for it.
  let poseAge = age
  const loading = game.sixEyes && (remote ? input && !input.released : !cpu && game.held)
  if ((cpu ? game.rivalGojo : partner ? game.partnerGojo : game.gojo) && Number.isFinite(input?.start)) {
    const held = (game.time - input.start) / game.rate
    poseAge = Math.max(age, mix(-0.32, -0.16, smooth(held, 0, 0.12)))
    if (loading) {
      // The player may release sooner than the held-shot trigger. Get the
      // bat just behind that first legal contact, then follow the ball into
      // the body while the button stays down. Only Game can strike the ball.
      const front = predictedContact(game, player, extra, -Infinity, true)
      if (front.t < contact.t) {
        const u = clamp((game.elapsed - front.t) / (contact.t - front.t), 0, 1)
        const wait = Math.max(0, timeToSample(game, front))
        // Ease into the tracking motion instead of braking in one frame.
        const lead = 0.012 * (1 - u) + 0.84 * wait * wait / (wait + 0.026)
        poseAge = Math.max(poseAge, -lead)
        contact = u > 0 && !game.remaining ? { ...game.ball, t: game.elapsed } : front
      }
    }
  }
  if (poseAge < -0.32 || age > 0.055) return null
  const lateral = (contact.x - player.x) * s * handedness(id)
  if (Math.abs(lateral) > 0.94 + extra || Math.abs(contact.z - player.z) > 1.04) return null
  // Read the line of the ball while waiting. Without a button press the
  // hand stays back, never advancing the stroke to its contact frame.
  const hand = input?.hand ?? (lateral > 0.1 ? 1 : -1)
  if (!input && player.swing && swingAge(player.swing, game.time) < 0.31) return null
  const motion = cpu || partner ? game.plan?.motion : game.strokeMotion ?? game.motion
  const charge = cpu && !remote ? input.charge ?? 0.55 : input?.power ?? game.power ?? 0
  const power = clamp(charge + (motion?.speed ?? 0) * 0.38, 0, 1)
  // Anticipate the held technique. Switching from a block to a drive
  // halfway through a long windup makes the hand jump across the body.
  const over = overTable(contact, s)
  const cleaving = partner ? game.partnerStriker?.curse && game.partnerStriker.armed === 'drive' : cleavesSpin(game, s)
  const penAttack = penBackhand(equipment, hand) && profile.jpenBackhandAttack
  const previewPower =
    (loading || (!cpu && game.held && hand < 0 && (over || penAttack))) && age < 0
      ? clamp(power - age / (rallyChargeSeconds * (game.pace ?? 1)), 0, 1)
      : power
  let { label, air, lob } = returnStroke(game, player, s, contact, hand, previewPower, {
    motion, profile, equipment, skill: cpu || partner ? profile.skill : game.skill,
    age: jumpAge(player, game.time - age), top: cleaving ? 0 : contact.top,
    plan: cpu && !remote ? input : null,
  })
  if (!cpu && !partner && label === '反手拧拉' && game.chain?.z === -1 && game.chain.until >= game.time - age)
    label = '上步拧拉'
  return {
    ...contact,
    label,
    hand,
    power: air ? Math.max(power, 0.92) : power,
    forcedLob: !!lob,
    tracking: !input,
    age: Math.min(input ? 0 : -0.16, poseAge),
  }
}

// T01 samples, stored in millimetres and milliradians. The two beats on
// each side are blended by reach so changes of depth cannot pop between clips.
export function sampleStroke(hand, age, power, depth) {
  const phase = age < 0 ? age / 0.32 : age / (0.46 - 0.11 * power)
  if (phase <= -1 || phase >= 1) return null
  const [a, b] = hand > 0 ? [clips[3279], clips[20565]] : [clips[2775], clips[11384]]
  const blend = smooth(depth, 0.33, 0.56)
  const frame = 16 + phase * (phase < 0 ? 16 : 20)
  const i = Math.min(35, Math.floor(frame))
  const frac = frame - i
  const ai = a[i], a1 = a[i + 1], bi = b[i], b1 = b[i + 1]
  const ac = a[16], bc = b[16]
  for (let k = 0; k < ai.length; k++) {
    const c0 = mix(ai[k], bi[k], blend)
    const c1 = mix(a1[k], b1[k], blend)
    strokeRow[k] = mix(c0, c1, frac)
    strokeCenter[k] = mix(ac[k], bc[k], blend)
  }
  const row = strokeRow
  const center = strokeCenter
  const weight = smooth(phase, -1, -0.46) * (1 - smooth(phase, 0.36, 1))
  // Orthonormalize the measured handle axis and face normal. The thumb,
  // extended index finger and handle keep one coordinate system.
  basisY.set(row[15], row[16], row[17]).normalize()
  basisZ.set(row[18], row[19], row[20])
  basisX.crossVectors(basisY, basisZ).normalize()
  basisZ.crossVectors(basisX, basisY)
  const orientation = new T.Quaternion().setFromRotationMatrix(basisMat.makeBasis(basisX, basisY, basisZ))
  const drive = 0.61 + 0.59 * power
  const shift = vec(row, 0).multiplyScalar(drive)
  // A deeper ready stance and extra leg drive for a loaded loop.
  const load = Math.sin(Math.PI * clamp(-phase, 0, 1))
  const finish = Math.sin(Math.PI * clamp(phase, 0, 1))
  shift.x += hand * power * (load * 0.075 - finish * 0.068)
  shift.y += power * (finish * 0.025 - load * 0.055)
  shift.z -= finish * 0.036 * power
  const turn = hand * power * (finish * 0.39 - load * 0.28)
  const path = vec(row, 6).sub(vec(center, 6)).multiplyScalar(drive)
  path.x -= hand * finish * power * 0.094
  path.y += finish * power * (hand === 1 ? 0.196 : 0.09)
  path.z += finish * power * 0.09
  return {
    weight,
    shift,
    path,
    orientation,
    hips: row[3] * 0.00078 + turn * 0.59,
    shoulders: row[4] * 0.001 + turn,
    lean: row[5] * 0.001 - 0.144 - 0.095 * load * power,
    elbow: vec(row, 9).normalize(),
    free: vec(row, 12).sub(vec(center, 12)),
  }
}

// The training video provides the athlete's timing and joint paths. The
// measured racket orientation and game-specific target remain independent.
export const stanceWidth = (track) =>
  clamp((track > 0 ? practice.blue : practice.black).stance / 1000, 0.56, 0.77)
export function practiceFrame(side, stroke, age) {
  const profile = side > 0 ? practice.blue : practice.black
  const { data, key } = profile[stroke] ?? profile.back
  const frame = clamp(key + 30 * age, 0, data.length - 1)
  const i = Math.min(Math.floor(frame), data.length - 2)
  const frac = frame - i
  const d0 = data[i], d1 = data[i + 1]
  for (let j = 0; j < d0.length; j++) practiceRow[j] = mix(d0[j], d1[j], frac)
  const row = practiceRow
  const origin = data[key]
  return {
    shoulders: row[0] / 1000,
    hips: row[1] / 1000,
    lean: row[2] / 1000,
    shift: new T.Vector3(row[3] - origin[3], row[4] - origin[4], 0).multiplyScalar(0.001),
    wrist: vec(row, 5).sub(vec(origin, 5)),
    free: vec(row, 8).sub(vec(origin, 8)),
    elbow: vec(row, 11).normalize(),
    visibility: row[14] / 1000,
    leftKnee: row[15] / 1000,
    rightKnee: row[16] / 1000,
    roll: row[18] / 1000,
    head: row[19] / 1000,
    freeVisibility: row[20] / 1000,
    freeElbow: vec(row, 21).normalize(),
    lateral: row[24] / 1000,
    freePosition: vec(row, 8),
  }
}

function applyPractice(pose, side, hit, age) {
  const fore = hit.hand > 0
  const sample = practiceFrame(side, fore ? 'fore' : 'back', age)
  const amount = 1 - smooth(age, fore ? 0.185 : 0.122, fore ? 0.34 : 0.27)
  const power = hit.power ?? 0.45
  const drive = amount * (0.64 + power * 0.36)
  const arm = drive * smooth(sample.visibility, 0.36, 0.88)
  pose.shoulders = mix(pose.shoulders, clamp(sample.shoulders, -1.25, 0.86), drive * 0.86)
  pose.hips = mix(pose.hips, clamp(sample.hips, -0.85, 0.56), drive * 0.71)
  pose.lean = mix(pose.lean, clamp(sample.lean, -0.85, -0.34), drive * 0.57)
  pose.roll = clamp(sample.roll * 0.83 - sample.lateral * 0.32, -0.29, 0.24) * drive
  pose.headOffset = clamp(sample.head, -0.08, 0.08) * drive
  pose.shift.x += clamp(sample.lateral, -0.22, 0.22) * drive * 0.21
  pose.shift.addScaledVector(sample.shift.clampLength(0, 0.15), 0.37 * drive)
  // Keep both shoes planted. Shift the pelvis toward the more flexed leg.
  pose.shift.x += clamp(sample.leftKnee - sample.rightKnee, -0.85, 0.85) * 0.049 * drive
  pose.shift.y -= clamp(2.64 - (sample.leftKnee + sample.rightKnee) / 2, 0, 0.85) * 0.068 * drive
  // Respect occlusion: retract the balancing arm with the turn if the
  // wrist disappears rather than snapping it to the estimated far shoulder.
  const trust = smooth(sample.freeVisibility, 0.22, 0.85)
  const balance = new T.Vector3(
    -0.29 - 0.13 * pose.shoulders,
    fore ? 0.32 : 0.25,
    -0.38 + 0.19 * pose.shoulders,
  )
  balance.lerp(sample.freePosition, trust * 0.83)
  balance.x = clamp(balance.x, -0.55, 0.18)
  balance.y = clamp(balance.y, 0.1, 0.57)
  balance.z = clamp(balance.z, -0.61, -0.1)
  pose.balance = balance
  pose.balanceWeight = amount
  pose.freePole = sample.freeElbow.multiplyScalar(0.65 * trust)
  pose.free.lerp(sample.free.clampLength(0, 0.31), 0.68 * drive * trust)
  pose.elbow.lerp(sample.elbow, 0.36 * arm).normalize()
  // Shorten the measured arc on low-power drives and at the table.
  const scale = (0.58 + power * 0.42) * (hit.short ? 0.55 : 1)
  sample.wrist.multiplyScalar(scale).clampLength(0, fore ? 0.59 : 0.37)
  // Occluded wrists can jump between two filmed samples. Preserve the
  // contact tangent of the racket path while keeping the filmed windup.
  const measured = smooth(Math.abs(age), 0, .085)
  pose.path.lerp(sample.wrist, arm * measured * (fore ? .59 : .71))
  // Keep the torso pitched toward the table through the finish. The hip
  // leads the shoulder and unloads before the arm returns to guard.
  const transfer = smooth(age, -.155, .075)
  if (fore) {
    pose.shift.x = mix(pose.shift.x, .12-.21*transfer, .32*drive)
    pose.hips = mix(pose.hips, -.48+.76*smooth(age,-.17,.045), .26*drive)
  } else {
    pose.shoulders = mix(pose.shoulders, .32-.55*smooth(age,-.105,.11), .46*drive)
    pose.shift.z -= .048*transfer*drive
  }
  pose.lean = clamp(pose.lean, -.82, -.37)
  pose.shift.y = clamp(pose.shift.y, -.14, .012)
}
export function strokePose(p, side, time, incoming, track = side, pen = false) {
  const hit = incoming ?? p.swing
  if (!hit || hit.kind != null) return null
  const age = incoming ? incoming.age : swingAge(hit, time)
  // Follow-through travels with the moving player once the ball has left.
  const depth = ((hit.originZ ?? p.z) - hit.z) * side
  const pose = sampleStroke(hit.hand, age, hit.power ?? 0.45, depth)
  if (!pose) return null
  // Wall drills are not serve, push, chop or smash captures. Use the
  // recorded weight shift but leave those specialist racket paths authored.
  const special = /拧拉|摆短|削球|劈长|搓球|扣杀|挑打|放高球|挡球/.test(hit.label ?? '')
  const dx = (hit.x - (hit.originX ?? p.x)) * side
  if (pen && !special) {
    penPath(pose, hit, age, dx, depth, track)
  } else if (hit.hand < 0 && hit.label?.includes('拧拉')) {
    bananaFlickPath(pose, hit, age, dx, depth, track)
  } else if (special) {
    shortAndDefensivePath(pose,hit,age,dx,depth,track)
    if (pen) penSpecial(pose, hit.hand)
  } else {
    pose.armWeight = pose.weight
    rallyPath(pose,hit,age,dx,depth)
    applyPractice(pose,track,hit,age)
    applyCycle(pose,track,hit,age)
  }
  if (incoming) {
    const feasible = 1 - smooth(Math.abs(dx - (hit.hand === 1 ? 0.4 : -0.15)), 0.43, 0.62)
    pose.armWeight *= feasible * (hit.tracking ? 0.41 : 1)
    pose.weight *= feasible * (hit.tracking ? 0.61 : 1)
  }
  // Sink into low balls, step into short ones and let the shoulder follow
  // the wrist. Fade the correction as the racket comes back up.
  const low = clamp(1.018 - hit.y, 0, 0.39)
  const forward = clamp(depth - 0.48, 0, 0.31)
  const load = 1 - smooth(age, 0, 0.245)
  pose.shift.y -= low * 0.51 * load
  pose.shift.z -= forward * 0.42 * load
  pose.shift.x += clamp(dx - (hit.hand === 1 ? 0.4 : -0.15), -0.28, 0.28) * 0.27 * load
  pose.lean -= (low * 0.43 + forward * 0.55) * load
  pose.target = new T.Vector3(dx, hit.y, -depth).add(pose.path)
  // Footage landmarks are pelvis-relative. When the hips move over the
  // right shoe, allow enough space for the grip between the blade and hip.
  if (hit.hand === 1 && age < 0 && !special) {
    const load = smooth(-age, 0, 0.11)
    const outside = pose.shift.x + 0.445 + (hit.power ?? 0.45) * 0.08
    pose.target.x += Math.max(0, outside - pose.target.x) * load
  }
  if (!special && !pen && age > 0) {
    // Register the finish to the player, not the impact point. A wide
    // contact must not pull the finished racket out beyond the shoulder.
    const fore = hit.hand === 1
    const loop = /弧圈|拉|扑正手|爆冲/.test(hit.label ?? '')
    const finish = smooth(age,0,fore ? .127 : .112) *
      (1-smooth(age,fore ? .184 : .14,fore ? .323 : .294))
    const centre = track>0 ? .086 : -.105
    const end = fore
      ? new T.Vector3(centre + .32*pose.shift.x, (track>0?1.46:1.36)-(loop?0:.136), -.574)
      : new T.Vector3(track>0 ? .174 : .235,track>0?1.138:1.25,track>0?-.681:-.579)
    const reach = smooth(Math.abs(dx-(fore?.42:-.17)),.06,.325)
    pose.target.lerp(end,finish*(.56+.36*reach))
    if (fore) {
      pose.shoulders += finish*(track>0?.24:.09)
      pose.hips += finish*.08
      pose.elbow.lerp(new T.Vector3(.49,-.36,-.86),finish*.79).normalize()
    }
  }
  return pose
}
