import { illustrateFace } from './anime-face.js'
import { animeKit } from './anime-kit.js'
import { inkAthlete, activeLook, inkMode } from './cel.js'
import {
  alignPalm,
  balance,
  clearHook,
  clearSetup,
  clearReturnElbow,
  fitGesture,
  fitShoulders,
  followWrist,
  leadElbow,
  loadHook,
  seatGrip,
  shapeReturn,
  separateElbow,
  squareGuard,
  trailHandle,
} from './xiaolan-motion.js'
import { xiaoLan, xiaoLanGrip } from './xiaolan.js'
import { createFootwork, serviceFeet } from './footwork.js'
import { celebrationPose, gojoCelebration } from './celebration.js'
import { shoutPose } from './shout-pose.js'
import { emoteAccent, emotePose } from './emote-pose.js'
import { athletes, handedness } from './characters.js'
import { looks, matchPortrait } from './portrait.js'
import { gojoPose, gojoUniform } from './gojo-model.js'
import { windKit, windSkin } from './wind-kit.js'
import { sukunaKit, sukunaSkin } from './sukuna-kit.js'
import { windStroke } from './wind-motion.js'
import { anatomy, spine, link } from './anatomy.js'
import { handTint, matchKit, shadeGrip } from './match-kit.js'
import { strokePose, practiceFrame, stanceWidth } from './capture.js'
import { serviceBeat, serviceDraw, serveEyes, hookTransfer, hookRacket } from './service-motion.js'
import { attachAthlete } from './rocket.js'
import * as T from 'three'
import { createGrip, trainer, openPalm, closedFist } from './details.js'
import { penOrientation } from './penhold.js'
import { racket, servicePose, faceAngle } from './strokes.js'
import { styles, divePose, diveTiming, handDrop, palmGap, serveCrouch, swingAge } from './motion.js'
import { jumpAge, jumpLift, jumpTiming } from './tactics.js'
import { capturedServe, measuredRacket } from './serve-capture.js'
import { mesh, material, shadow, texture, PI } from './arena.js'
import { clamp, mix, H, W, L } from './physics.js'

const v = (...args) => new T.Vector3(...args)
const smooth = T.MathUtils.smoothstep
const up = v(0, 1, 0)
const xAxis = v(1, 0, 0)
// Tip across the centre line, blade in front of the right forearm.
const matchReadyQ = new T.Quaternion().setFromEuler(new T.Euler(-0.055, 2.22, -1.19, 'YXZ'))
const neutralBatQ = new T.Quaternion().setFromEuler(new T.Euler(-0.23, 1.32, -0.92))
const readyBatQ = new T.Quaternion().setFromEuler(new T.Euler(-0.32, 0.58, 0.57, 'YXZ'))
const jointLine = v()
const openHook = { x: -0.22, y: 0.025, z: -0.15 }
const pivotFoot = v(-0.163, 0.108, 0.035)
const matchPivot = v(-0.274, 0.108, 0.381)
const spinFoot = v(-0.128, 0.108, 0)
const sphere = new T.SphereGeometry(1, 24, 16)
const group = (p, x = 0, y = 0, z = 0) => {
  const g = new T.Group()
  p.add(g)
  g.position.set(x, y, z)
  return g
}
function oval(parent, m, x, y, z, w, h, d) {
  const o = mesh(sphere, m, parent, x, y, z)
  o.scale.set(w, h, d)
  return o
}
function joint(a, b, l1, l2, pole) {
  const line = jointLine.subVectors(b, a),
    d = line.length()
  line.normalize()
  const along = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), 0, l1)
  pole.addScaledVector(line, -pole.dot(line)).normalize()
  return a
    .clone()
    .addScaledVector(line, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - along * along)))
}
function gestureWrist(offset, shoulder, body, fixedView) {
  const arm = v(...offset).applyQuaternion(body.quaternion)
  if (fixedView) {
    // The shout keeps the match camera steady. Lift its hands into frame.
    arm.x *= 0.5
    arm.y = 0.58 * arm.y - 0.04
    arm.z = Math.min(-0.44, arm.z)
    arm.clampLength(0, 0.565)
  }
  return arm.add(shoulder)
}
// Feed the right-handed motion clips mirrored court coordinates, then reflect
// their solved pose once. Keep the original simulation and footwork inputs intact.
function reflectStroke(hit) {
  if (!hit) return hit
  const mirror = { ...hit, x: -hit.x, side: -(hit.side ?? 0) }
  if (hit.originX != null) mirror.originX = -hit.originX
  if (hit.brush) mirror.brush = { ...hit.brush, x: -hit.brush.x }
  return mirror
}

let inkShadow
function shadowLook(node, anime) {
  const surface=node.material
  node.userData.radial ??= surface.map
  if (!anime) {
    surface.map=node.userData.radial
    return
  }
  inkShadow ??= texture(160,128,(c)=>{
    c.fillStyle='#141333ba'
    c.beginPath()
    c.ellipse(80,66,67,34,-.1,0,Math.PI*2)
    c.fill()
    c.fillStyle='#1c163adb'
    c.beginPath()
    c.ellipse(84,61,53,26,-.1,0,Math.PI*2)
    c.fill()
  })
  surface.map=inkShadow
}

export function makeAthlete(scene, cpu, getLook = activeLook) {
  const root = group(scene),
    body = group(root),
    head = group(body, 0, 0.685, -0.036)
  const dark = material(0x151929),
    white = material(0xf6fbff)
  const base = material(0x078cb0),
    accent = material(0x8beff8)
  const skin = material(0xecf6ff)
  const dress = spine(root, base, accent, dark)
  const neck = link(root, dark, 0.027, 0, 0.95, 1.1)
  const pelvis = oval(root, dark, 0, 0, 0, 0.188, 0.122, 0.135)
  const faces = new Map()
  const ink = inkAthlete(root)
  const court = scene.isScene ? scene : scene.parent
  let expressionLine
  let lastStyle
  head.name = 'HeadCentre'
  let lastTrack, lastId, lastPen, mouth
  const bat = group(root)
  bat.name = 'Racket'
  const grip = createGrip(bat, skin)
  const limbs = [-1, 1].map((s) => {
    const shoe = group(root)
    trainer(shoe, material(0x1a4163), dark, white, s)
    const shade = shadow(root, 0.39, 0.58, 0.71)
    const hand = group(root)
    if (s < 0) {
      openPalm(group(hand), skin)
      openPalm(group(hand), skin, true)
      closedFist(group(hand), skin)
    }
    return { s, shoe, shade, hand, ...anatomy(root, s, shoe, skin, base, accent, dark, white) }
  })
  const stride = createFootwork()
  const bases = styles.map((_, kind) => [serviceFeet(kind, false), serviceFeet(kind, true)])
  const chest = v()
  const cuff = v()
  const floorShade = shadow(root, 1.35, 1.12, 0.39)
  const lastOrientation = new T.Quaternion()
  const lastGrip = v()
  let lastTime = -1,
    lastPlayer = null,
    previousView
  // Both looks use the same solved joints. Hide the stick rig when a
  // fitted skin is present, but keep its IK markers available.
  const standard = root.children.filter((o) => o !== bat && o !== limbs[1].hand)
  const bare = standard.filter((o) => o.isMesh && o.material.depthWrite)
  const drawBlue = xiaoLan(root, limbs, bat)
  let uniform, windSuit, robe, kit, regular, illustrated
  const accentGesture = emoteAccent(root)
  const eyes = { head, weight: 0 }
  let rig
  attachAthlete(root, (update) => {
    rig = update
    document.documentElement.dataset[cpu ? 'opponent' : 'athlete'] = 'stick'
  }).catch((error) => console.error('运动员模型未能载入，使用备用模型', error))
  return (
    p,
    ball,
    t,
    first,
    serving,
    toss,
    kind,
    charge,
    plan,
    incoming,
    pointer,
    track = cpu ? -1 : 1,
    id,
    reaction,
    equipment,
    shoutAge = null,
    spell = null,
  ) => {
    const pen = equipment?.blade === 'jpen'
    // Playback creates a new position object on every frame. The rig already
    // identifies the seat, so use the character to keep its grip history.
    const sukuna = id === 'sukuna'
    const striker = id === 'striker' || sukuna
    const style = getLook()
    const fitted = style !== 'classic'
    const anime = style === 'anime'
    // Mesh choice and motion quality are independent. All anime players
    // use the fitted solve. The two previous looks keep their own motion.
    const blueSkin = fitted && (id === 'ma' || (!id && track > 0))
    const matchMotion = anime || blueSkin
    const adapted = anime && !blueSkin && !striker && id !== 'gojo'
    const customHand = blueSkin || adapted ? xiaoLanGrip(pen) : null
    const { bladeCenter, wristOffset, contactRadius, pinch } = grip.equip(equipment, customHand)
    const handColor = blueSkin
      ? 0xe59e79
      : sukuna
        ? sukunaSkin
        : striker
          ? windSkin
          : id === 'gojo'
            ? 0xffcfae
            : fitted ? handTint : 0xffffff
    const player = (id === 'gojo' || striker) && !serving ? id : p
    const lefty = handedness(id) < 0
    const long = id === 'gibbon'
    const gojo = id === 'gojo'
    const armScale = long ? 1.21 : 1,
      legScale = long ? 1.11 : gojo ? 1.085 : striker ? 1.06 : 1
    // The IK solver reads world quaternions and needs an unreflected parent.
    root.scale.x = 1
    if (lefty) {
      p = { ...p, x: -p.x, vx: -p.vx, swing: reflectStroke(p.swing) }
      ball = reflectStroke(ball)
      incoming = reflectStroke(incoming)
      if (plan) plan = { ...plan, side: -(plan.side ?? 0) }
      if (pointer) pointer = { ...pointer, x: -pointer.x }
    }
    const side = cpu ? -1 : 1
    // Use the real stroke as soon as a legal contact can be anticipated.
    // Otherwise a jump-click still winds up and follows through on both
    // screens, without displacing the last scored hit in the simulation.
    const shadow = p.airSwing
    if (shadow && !serving && (!incoming || incoming.tracking) && t - shadow.time < 0.51) {
      const hand = shadow.hand
      const time = shadow.time + 0.105
      const hit = {
        time,
        hand,
        power: 0.72,
        label: hand > 0 ? '正手攻球' : '反手快拨',
        x: p.x + (hand > 0 ? 0.4 : -0.15) * side,
        y: 1.16 + jumpLift(jumpAge(p, time)),
        z: p.z - 0.43 * side,
      }
      incoming = t < time ? { ...hit, age: t - time } : null
      p = { ...p, grip: hand, swing: t >= time ? hit : null }
    }
    root.position.set(p.x, 0, p.z)
    root.rotation.y = cpu ? PI : 0
    const speed = Math.min(1, Math.hypot(p.vx, p.vz) / 2.2),
      phase = p.phase

    const bob =
      Math.sin(t * 3 + (track < 0 ? 1.5 : 0)) * 0.006 + speed * (0.018 * Math.sin(phase * 2) - 0.022)
    const swing = p.swing,
      age = swing ? swingAge(swing, t) : 2,
      fh = swing?.hand ?? 1
    const power = swing?.power ?? 0.44
    const weight = clamp(1 - age / (0.41 - 0.115 * power), 0, 1),
      reach = weight * weight
    const follow = Math.sin(clamp(age / (0.43 - 0.12 * power), 0, 1) * PI) * (0.48 + 0.77 * power)
    const service = swing?.kind != null
    const label = swing?.label || ''
    const chop = label === '削球' || label === '劈长' || label === '搓球'
    const flick = label.includes('拧拉'),
      soft = label === '摆短' || label.includes('挡球') || label === '反手推挡'
    const lunge = label === '扑正手'
    const landing = label === '倒地爆冲' && age < diveTiming.ready
    const sorcery =
      gojo && reaction?.gojo && reaction.side === side && !first && !serving && !landing
        ? gojoCelebration(reaction)
        : gojo
          ? gojoPose(spell, t)
          : null
    const shout = id === 'dazuo' ? shoutPose(shoutAge) : null
    const gesture = shout ?? sorcery ?? (p.emote ? emotePose(p.emote) : null)
    if (matchMotion && gesture && !shout && !sorcery) fitGesture(gesture, p.emote.id)
    const following = first && !!gesture && !shout && !sorcery
    const diving = !gesture && landing
    // Both views play the same contact-to-recovery pose. Keep local aim,
    // the next windup and any early celebration out of the whole sequence.
    if (diving) {
      incoming = null
      pointer = null
    }
    const dive = diving ? divePose(age) : null
    // A longer folded leg puts the sweeping knee farther from the pivot.
    // Plant under the hip to keep the turn compact without changing time.
    const support = !matchMotion
      ? pivotFoot
      : dive && legScale > 1
        ? v(matchPivot.x / legScale, matchPivot.y, matchPivot.z / legScale)
        : matchPivot
    const fall = dive?.drop ?? 0
    const cheer =
      !gesture && !first && !serving && !diving && reaction?.side === side ? celebrationPose(reaction) : null
    if (gesture && !mouth) {
      mouth = group(head, 0, -0.047, -0.087)
      mouth.rotation.x = -0.42
      oval(mouth, dark, 0, 0, 0, 0.022, 0.019, 0.006)
      oval(mouth, material(0xf27b70), 0, -0.011, -0.004, 0.012, 0.005, 0.002)
    }
    if (mouth) {
      mouth.visible = !gojo && !striker && !first && (gesture?.mouth ?? 0) > 0.03
      if (mouth.visible) {
        const starter = !id || id === 'ma' || id === 'fan'
        mouth.position.set(0, starter ? -0.056 : -0.047, starter ? -0.103 : -0.087)
        mouth.rotation.x = starter ? -0.02 : -0.42
        mouth.scale.set(1.18 - 0.18 * gesture.mouth, gesture.mouth, 1)
      }
    }
    if (gesture?.spin) {
      const pivot = spinFoot.clone().applyAxisAngle(up, gesture.spin)
      root.position.addScaledVector(pivot.sub(spinFoot), -side)
      root.rotation.y += gesture.spin
    }
    if (dive && !first && dive.spin > 0 && dive.spin < PI * 2) {
      // Turn about the planted left shoe, not the centre of the character.
      // The right heel sweeps around it while the torso stays low.
      const pivot = support.clone().applyAxisAngle(up, dive.spin)
      root.position.addScaledVector(pivot.sub(support), -side)
      root.rotation.y += dive.spin
    }
    const loop = lunge || diving || label.includes('拉') || label.includes('弧圈')
    // Move into the lunge and load the outside leg before contact. Otherwise
    // the entire stride lands in the first frame of the follow-through.
    const approach = matchMotion && incoming && !incoming.tracking ? smooth(incoming.age, -0.212, -0.005) : 0
    const extension = lunge ? clamp(reach + 0.68 * follow, 0, 1) : incoming?.label === '扑正手' ? approach : 0
    const push =
      incoming?.label === '上步拧拉'
        ? smooth(incoming.age, -0.27, -0.032)
        : label === '上步拧拉'
          ? reach + 0.48 * follow
          : 0
    const pivoting = label === '侧身抢拉' ? reach : incoming?.label === '侧身抢拉' ? approach : 0
    const smash = label.includes('扣杀')
    const jump = diving ? Infinity : jumpAge(p, t)
    const lift = jumpLift(jump)
    const airborne = lift / 0.26
    const loadLegs =
      jump < jumpTiming.lift
        ? Math.sin((PI * Math.max(0, jump)) / jumpTiming.lift)
        : jump > jumpTiming.land && jump < jumpTiming.ready
          ? Math.sin((PI * (jump - jumpTiming.land)) / (jumpTiming.ready - jumpTiming.land))
          : 0
    const wind = serving ? clamp(charge * 0.62 + (p.wind || 0) * smooth(toss, 0, 0.48), 0, 1) : p.wind || 0
    // The hook stance is shared by both rubbers. Turning over the racket
    // must not swap the entire torso to a backhand wind-up midway through
    // the toss. The simulation still decides which rubber makes contact.
    const faceAction = serving ? plan : swing
    const flipHook = matchMotion && (serving ? kind : swing?.kind) === 2 && faceAction?.hand < 0
    const armAction = flipHook ? { ...faceAction, hand: 1 } : faceAction
    const serve = serving
      ? servicePose(kind, armAction, wind, ball, toss, null, 0)
      : service
        ? servicePose(swing.kind, null, 0, ball, 0, armAction, age)
        : null
    const capture = serving
      ? capturedServe(kind, plan, wind, ball, toss, null, 0, track)
      : service
        ? capturedServe(swing.kind, null, wind, ball, 0, swing, age, track)
        : null
    // A recorded preparation frame can contain a folded wrist partly
    // inside the torso after retargeting. Register the static ball hold
    // first, then blend into the filmed toss and swing as the ball rises.
    const hookPrep =
      serving && kind === 2 ? (plan?.phase === 'ready' ? 1 : ball.vy >= 0 ? 1 - smooth(toss, 0, 0.78) : 0) : 0
    const guided = capture?.guided
    const hookStroke = guided && (serving ? kind : swing.kind) === 2
    const targetHook = hookStroke ? ((serving ? plan : swing)?.hook ?? openHook) : null
    const strikeTime = capture?.strikeTime
    // Keep the same wind-up and follow-through. Ease into the measured
    // contact pose without moving the ball, wrist target or planted feet.
    const hook =
      targetHook?.approachX == null
        ? targetHook
        : {
            ...targetHook,
            x: mix(targetHook.x, targetHook.approachX, smooth(Math.abs(strikeTime), 0.012, 0.095)),
          }
    // The whole motion follows the chosen offset. Feet and shoulders must
    // not give away the verdict, which is only determined at contact.
    const leanIn = hook ? smooth(hook.x, -0.22, -0.015) : 0
    const strikeHeight = serving ? (plan?.contactY ?? 1.135) : swing?.y
    const stanceId = serving ? kind : swing?.kind
    const beat = capture ? serviceBeat(capture, serving, ball, toss, stanceId, track < 0, wind) : null
    // Track a fixed toss while the server adjusts their feet. Apply the
    // same correction to the contact and the replay's occlusion test.
    const tossTarget = serving ? ball : swing
    const adjustment =
      serve && Number.isFinite(tossTarget.x) && Number.isFinite(tossTarget.z)
        ? v(
            (tossTarget.x - (tossTarget.originX ?? p.x)) * side - styles[stanceId].offset,
            0,
            (tossTarget.z - (tossTarget.originZ ?? p.z)) * side + 0.46,
          )
        : null
    const stand = capture?.recovery ?? serve?.stand ?? 0
    const distance = (p.z - ball.z) * side
    const approaching = ball.vz * side > 0 && distance > 0 && !serving
    const anticipation = approaching
      ? clamp(1 - (distance - 0.39) / (0.16 * Math.abs(ball.vz) + 0.1), 0, 1)
      : 0
    const shortStep = clamp((1.91 - Math.abs(p.z)) * 3, 0, 1)
    const turn =
      (soft ? 0.15 : chop ? 0.38 : service ? 0 : loop ? 0.93 : 0.69) * follow * fh -
      0.34 * pivoting -
      0.26 * extension
    const compact = track < 0
    const draw =
      serving && guided && serve.hand === 1 ? serviceDraw(stanceId, compact, charge, beat, strikeTime) : null
    const loose = guided && serve?.hand === 1 ? (hookStroke ? 0.48 : 1) : 0
    pinch(loose ? loose * (1 - smooth(strikeTime, -0.067, 0.198)) * (0.78 + 0.22 * (draw?.load ?? 1)) : 0)
    const waixie = id === 'waixie'
    const strong = id === 'manong'
    if (pen !== lastPen || id !== lastId || track !== lastTrack || style !== lastStyle) {
      if (!customHand) {
        grip.handColor(handColor)
        shadeGrip(bat, pen, fitted && !gojo && !striker)
      }
      lastPen = pen
    }
    if (track !== lastTrack || id !== lastId || style !== lastStyle) {
      if (style !== lastStyle) {
        for (const limb of limbs) shadowLook(limb.shade, anime)
        shadowLook(floorShade, anime)
      }
      lastStyle = style
      lastPlayer = null
      const look = Object.hasOwn(looks, id) ? looks[id] : compact ? looks.fan : looks.ma
      const detailed = fitted && (look === looks.ma || look === looks.fan)
      const dressed = fitted && !striker && !gojo
      const faceKey = dressed && anime ? 'anime:' + (id ?? (compact ? 'fan' : 'ma')) : dressed ? look.head : look
      if (!faces.has(faceKey)) {
        const face = detailed
          ? matchPortrait(look === looks.ma, undefined, anime)
          : dressed ? look.head(anime ? 'anime' : true) : look.head()
        if (anime && dressed) {
          face.name = 'IllustratedPortrait'
          face.animateInk = illustrateFace(face, id ?? (compact ? 'fan' : 'ma'))
        }
        faces.set(faceKey, face)
        head.add(face)
      }
      for (const [profile, face] of faces) face.visible = profile === faceKey
      expressionLine = faces.get(faceKey).animateInk
      if (kit) kit.outfit.visible = false
      if (dressed) {
        kit = anime ? (illustrated ??= animeKit(root, limbs)) : (regular ??= matchKit(root, limbs))
        kit.select(look, athletes[id]?.name ?? (compact ? '小橙' : '小蓝'), lefty, compact, strong, id)
      }

      if (gojo) uniform ??= gojoUniform(root, limbs, faces.get(look))
      if (uniform) {
        uniform.outfit.visible = gojo
        uniform.seal.visible = false
        uniform.boots(gojo)
      }
      if (sukuna) robe ??= sukunaKit(root, limbs, bat)
      if (id === 'striker') windSuit ??= windKit(root, limbs, faces.get(look))
      windSuit?.show(false)
      robe?.show(false)
      if (striker) (sukuna ? robe : windSuit).show(true)
      // Only one costume can replace the shared shoes and finger meshes.
      if (gojo) uniform.boots(true)
      for (const hand of limbs[0].hand.children.slice(0, 3)) hand.children[0].material.color.setHex(handColor)
      base.color.setHex(look.kit)
      accent.color.setHex(look.trim)
      limbs[0].cuff.mesh.material = look.leftBand ? accent : skin
      limbs[1].cuff.mesh.material = look.rightBand ? accent : base
      pelvis.scale.set(compact ? 0.066 : 0.058, 0.057, 0.055).multiplyScalar(strong ? 1.4 : 1)
      for (const limb of limbs) limb.setBuild(compact, strong)
      lastTrack = track
      lastId = id
    }
    const anticipationBend =
      approach * (incoming?.label?.includes('拧拉') ? 0 : incoming?.short ? 0.32 : 0.11)
    const gather = wind * (1 - approach)
    const bend =
      (!serve ? gather * 0.06 : 0) +
      (service || flick ? 0 : reach * (swing?.short ? 0.32 : 0.11)) +
      anticipationBend
    body.position.set(
      -turn * 0.054 + 0.138 * extension + 0.012 * p.vx,
      (compact ? 0.727 : 0.767) +
        bob -
        bend * 0.19 +
        0.012 * follow * (loop ? 1 : 0) -
        extension * 0.09 -
        push * 0.045,
      -0.045 * shortStep - 0.059 * push,
    )
    body.rotation.set(
      (compact ? -0.52 : -0.46) - bend,
      -0.12 - (serve ? 0 : gather * 0.385 * p.grip) + turn,
      0.035 + (serve ? 0 : 0.07 * gather * p.grip) - 0.026 * p.vx - 0.3 * extension,
      'YXZ',
    )
    const pose = serving ? null : strokePose(p, side, t, incoming, track, pen)
    // The receiver reads the bounce with a small shift, without picking
    // a stroke or opening the racket before the player presses a button.
    const reading = matchMotion && incoming?.tracking
    if (reading && pose) {
      pose.weight *= 0.34
      pose.armWeight *= 0.24
    }
    let hipYaw = body.rotation.y * 0.6
    let lumbarYaw
    const elbowPole = v(0.59, -1, 0.42).normalize()
    if (serve && !capture) {
      // Align the filmed opening beat with the user's variable toss. Keep
      // the palm under the ball and preserve the selected racket face.
      const beat = practiceFrame(track, 'serve', serving ? (serve.approach - 1) * 0.29 : age)
      const stance = serving ? kind : swing.kind
      const crossGrip = (stance === 1) !== serve.hand < 0
      const influence =
        serve.weight * (serving ? 0.45 + 0.55 * wind : 1) * (crossGrip ? 0.1 : stance > 1 ? 0.25 : 1)
      serve.height += clamp(beat.shift.y, -0.065, 0.05) * influence * 0.55
      serve.lean = mix(serve.lean, clamp(beat.lean, -0.78, -0.35), 0.32 * influence)
      const armWeight = (serve.profile ? 1 : 0.2) * beat.visibility * influence
      serve.centre.addScaledVector(beat.wrist.clampLength(0, 0.22), 0.27 * armWeight)
      serve.pole.lerp(beat.elbow, 0.14 * armWeight)
      if (!serve.profile) serve.yaw += clamp(beat.shoulders, -0.46, 0.46) * 0.32 * influence
      body.position.x += serve.x * stand
      body.position.z += serve.depth * stand
      body.position.y = mix(body.position.y, serve.height + bob, stand)
      body.rotation.y = mix(body.rotation.y, serve.yaw, stand)
      hipYaw = mix(hipYaw, serve.hips, stand)
      body.rotation.x = mix(body.rotation.x, serve.lean, stand)
      elbowPole.lerp(serve.pole, serve.weight)
    }
    let captureShift = v()
    let captureArm = 0
    let capturedOrientation = null
    if (capture) {
      const stance = serving ? kind : swing.kind
      const style = serving ? plan : swing
      const hand = serving ? (serve?.hand ?? 1) : armAction.hand
      const impact = v(styles[stance].offset, strikeHeight, -0.46)
      const measured = stance === 2 || stance === 0 ? 1 : stance === 3 ? 0.52 : 0.82
      const blend = capture.recovery * measured
      captureArm = stance === 3 || (stance === 1) !== (hand === -1) ? blend * 0.24 : blend
      // Register the recorded wrist to the simulated contact, preserving
      // the displacement of all joints around that frame.
      const trackRacket = hand === 1 && (stance === 2 || stance === 0)
      if (trackRacket && hookStroke) {
        capturedOrientation = hookRacket(strikeTime, style?.top ?? 0, style?.side ?? 0)
      } else if (trackRacket) {
        // Fingers alone can flip through the palm in the side camera.
        // Keep the recorded variation inside a forearm-aligned swing plane.
        const axis = v(0.68, 0.03, -0.74)
        const pull = 1 - smooth(strikeTime, -0.18, 0)
        axis.lerp(v(0.78, 0.37, -0.5), pull)
        if (capture.axis) axis.lerp(capture.axis, 0.19).normalize()
        capturedOrientation = measuredRacket(axis, style?.top ?? 0, style?.side ?? 0)
      }
      if (!guided) {
        const q = pen
          ? penOrientation(hand, faceAngle(style?.top ?? 0), hand * 0.65, -0.35)
          : racket(hand, faceAngle(style?.top ?? 0), hand * 0.82, hand < 0 ? 0.26 : 0.015)
        captureShift
          .copy(impact)
          .sub(v(0, bladeCenter, -(pen ? 1 : hand) * contactRadius).applyQuaternion(q))
          .add(wristOffset.clone().applyQuaternion(q))
          .sub(capture.contactWrist)
        captureShift.clamp(v(-0.18, -0.045, -0.22), v(0.18, 0.025, 0.22))
      }
      if (guided) {
        // Keep the base under the player. Monocular wrist depth is too
        // noisy to translate the pelvis or both planted shoes with it.
        const release = hookStroke ? smooth(strikeTime, -0.049, 0.165) : smooth(strikeTime, -0.105, 0.145)
        const cover = leanIn * (1 - smooth(Math.abs(strikeTime), 0.029, 0.302))
        // Profile on the palm hold. Show the back on the toss, unwind
        // the belt first and bring the hitting shoulder through last.
        const unwind = smooth(strikeTime, hand > 0 ? -0.244 : -0.32, hand > 0 ? 0.024 : -0.066)
        const coil = smooth(beat.progress, 0.04, 0.82)
        const windupYaw = -PI / 2 - (hand > 0 ? 0.905 : 0.27) * coil
        const throughYaw =
          hand > 0
            ? -1.14 * (1 - release) - 0.07 * cover
            : -0.89 - 0.2 * cover + mix(0.91, 0.4, leanIn) * release
        const yaw = hookStroke ? mix(windupYaw, throughYaw, unwind) : -PI / 2 + 1.46 * release
        const rawTurn = clamp(capture.shoulderYaw - yaw, -0.32, 0.32)
        capture.shoulderYaw = yaw + rawTurn * (hookStroke ? 0.27 * release : 0.45 * release)
        if (hookStroke) {
          // Turn through the waist while the pelvis stays aligned
          // with the planted shoes until the rear foot comes around.
          const lead = mix(-PI / 2, -0.62, smooth(strikeTime, -0.35, -0.1))
          lumbarYaw = mix(hipYaw, lead + 0.56 * smooth(strikeTime, -0.125, 0.175), blend)
        }
        capture.hipYaw = hookStroke
          ? mix(-PI / 2, -0.06, smooth(strikeTime, -0.015, 0.259))
          : mix(-PI / 2, -0.06, smooth(strikeTime, -0.125, 0.175))
        capture.lean = clamp(capture.lean, hookStroke ? -0.79 : -0.68, hookStroke ? -0.38 : -0.35)
        capture.roll = clamp(capture.roll, -0.14, 0.14)
        if (!hookStroke) {
          // A side-on torso also needs lateral flexion towards the end
          // line. Pure local pitch sends the head towards the sideline.
          capture.roll = mix(compact ? 0.06 : 0.095, capture.roll, release)
          capture.lean = mix(compact ? -0.405 : -0.43, capture.lean, release)
        }
        capture.hip.x = clamp(capture.hip.x, -0.085, 0.095) + 0.035 - 0.075 * release
        capture.hip.z = clamp(capture.hip.z, -0.055, 0.07)
        capture.hip.y = clamp(capture.hip.y, 0.655, 0.79) - 0.025 * capture.nearContact
        capture.rightPole.lerp(v(0.72, -0.68, 0.34), 0.48).normalize()
        if (hookStroke)
          capture.rightPole
            .lerp(
              hand < 0
                ? v(1, -0.48, 0)
                : v(-0.16, -0.77, 1.2).lerp(v(0.63, -1.05, 0.04), smooth(strikeTime, -0.012, 0.13)),
              1 - smooth(Math.abs(strikeTime), 0.142, 0.26),
            )
            .normalize()
      }
      const hip = capture.hip.clone().add(captureShift)
      if (stance === 3) {
        // The chop template is a moving practice opener. Subtract the
        // walk into position while retaining the measured turn and dip.
        const carry = smooth(Math.abs(strikeTime), 0.13, 0.247)
        hip.x = mix(hip.x, clamp(hip.x, -0.076, 0.076), carry)
        hip.z = mix(hip.z, clamp(hip.z, -0.052, 0.076), carry)
        capture.hipYaw = mix(capture.hipYaw, -0.56, 0.43 * carry)
      }
      if (stance === 1 && hand === 1) {
        // Bring the playing shoulder forward without sliding both feet.
        const reachWeight = serving ? capture.nearContact : 1 - smooth(age, 0.045, 0.235)
        hip.x -= 0.18 * reachWeight
        hip.z -= 0.14 * reachWeight
      }
      if (hook) hip.z += capture.nearContact * 0.045 * (1 - leanIn)
      hip.y = clamp(hip.y, 0.49, stance === 0 ? 0.8 : 0.89)
      body.position.lerp(hip, blend)
      body.rotation.x = mix(
        body.rotation.x,
        stance === 0 ? clamp(capture.lean, -0.82, -0.2) : capture.lean,
        blend,
      )
      body.rotation.y = mix(body.rotation.y, capture.shoulderYaw, blend)
      body.rotation.z = mix(body.rotation.z, capture.roll, blend)
      hipYaw = mix(hipYaw, capture.hipYaw, blend)
      elbowPole
        .lerp(
          capture.rightPole,
          hookStroke ? mix(captureArm, blend, 1 - smooth(Math.abs(strikeTime), 0.125, 0.21)) : captureArm,
        )
        .normalize()
    }
    if (hookPrep) {
      body.position.lerp(v(-0.07, 0.74 - 0.035 * wind, 0.09), hookPrep)
      body.rotation.x = mix(body.rotation.x, -0.774 + 0.156 * wind, hookPrep)
      body.rotation.z = mix(body.rotation.z, -0.045, hookPrep)
      elbowPole.lerp(v(0.78, -0.62, 0.25).normalize(), hookPrep).normalize()
    }
    if (draw) {
      if (matchMotion && hook) loadHook(draw, beat, strikeTime)
      const load = draw.load * draw.weight
      body.position.z += (hookStroke ? 0.035 : 0.041) * load * (1 - beat.lift)
      elbowPole.lerp(draw.pole, draw.weight).normalize()
      capturedOrientation.slerp(draw.orientation, draw.weight)
    }
    if (beat) {
      const { sink, lift, push, drive, relax } = beat
      const influence = capture.recovery * (guided ? 1 : 0.54 * smooth(Math.abs(strikeTime), 0.108, 0.281))
      // The filmed pelvis controls the residual movement. Weight travels
      // from the rear foot to the lead foot, then back to the centre.
      const y = (compact ? 0.771 : 0.794) - sink - 0.069 * push * (1 - relax)
      const y0 = hookStroke ? -0.029 : stanceId === 1 ? -0.052 : 0
      body.position.y = mix(body.position.y, y + y0, influence * 0.78)
      const z = stanceId === 0 ? 0.066 - 0.151 * drive : 0.028 - 0.092 * drive
      body.position.z = mix(body.position.z, z, influence * (guided ? 0.65 : 0.46))
      body.position.x += influence * (stanceId === 0 ? 0.014 : 0.043) * (1 - 2 * drive) * (1 - relax)
      body.rotation.x += influence * (0.06 * lift - 0.089 * drive)
      if (hookStroke && serve?.hand === 1) hookTransfer(body, beat, strikeTime, compact)
      if (!guided) {
        body.rotation.x = mix(body.rotation.x, stanceId === 1 ? -0.57 : -0.495, influence * 0.53)
        body.rotation.z = mix(body.rotation.z, clamp(body.rotation.z, -0.19, 0.19), influence)
      }
    }
    if (matchMotion && hook) {
      // Flex laterally over the lead foot. Reaching the sightline with
      // the pelvis alone would pull the trailing knee across the shorts.
      const bend = 1 - smooth(Math.abs(strikeTime), 0.04, 0.228)
      body.rotation.z += 0.288 * leanIn * bend
    }
    if (pose) {
      body.position.addScaledVector(pose.shift, pose.weight)
      body.rotation.z += (pose.roll ?? 0) * pose.weight
      hipYaw = mix(hipYaw, pose.hips, pose.weight)
      body.rotation.y = mix(body.rotation.y, pose.shoulders - 0.25 * pivoting - 0.17 * extension, pose.weight)
      body.rotation.x = mix(body.rotation.x, pose.lean, pose.weight)
      elbowPole.lerp(pose.elbow, pose.armWeight * (pose.raisedElbow ? 1 : 0.74))
    }
    // Lower the hips before solving the legs and arms. The feet, ball,
    // racket and physics reach stay in the original court coordinates.
    if (waixie) body.position.y -= 0.048
    if (long) body.position.y += 0.09
    // Keep the weight over the knees with a high, open chest. Fade back
    // into the captured serve and dive, which have their own contact poses.
    const upright = gojo ? (1 - smooth(fall, 0, 0.68)) * (1 - stand) : 0
    if (gojo) {
      const load = Math.max(pose?.weight ?? 0, extension, reach)
      body.position.y += (0.046 + upright * (0.046 - load * 0.023)) * (1 - smooth(fall, 0, 0.68))
      body.rotation.x *= 1 - (0.59 - 0.24 * load) * upright
    }
    if (fall) {
      // Carry the pivot beyond the left foot. The free hand takes the
      // load just before the hips bottom out, then pushes the chest up.
      const coil = dive.tuck
      // Shift the hip over the support ankle before the knee folds.
      // This keeps the shin away from the knee solver's singularity.
      const transfer = dive.gather
      const sweep = dive.sweep
      const lead = Math.sin(dive.spin)
      body.position.lerp(
        v(-0.255 + 0.201 * transfer, 0.214 + 0.156 * transfer - 0.037 * sweep, 0.038 - 0.048 * lead),
        fall,
      )
      body.rotation.z = mix(body.rotation.z, 0.89 - 0.69 * coil - 0.172 * sweep, fall)
      body.rotation.x = mix(body.rotation.x, -0.72 - 0.18 * sweep, fall)
      body.rotation.y = mix(body.rotation.y, 0.133 + 0.16 * lead, fall)
      hipYaw = mix(hipYaw, 0.06 - 0.11 * lead, fall)
      elbowPole.lerp(v(0.81, -0.62, 0.3), fall)
    }
    // Leave room to accelerate the racket in front of the chest on a
    // close ball. The contact location stays in the physics frame.
    const activeStroke = incoming ?? swing
    const backhand = activeStroke?.hand < 0
    if (matchMotion && pose && !serve && !diving && /劈长|摆短|搓球|挑打|削球/.test(activeStroke?.label ?? '')) {
      const load = pose.weight * smooth(-(incoming?.age ?? age), 0.003, 0.108)
      body.rotation.x += 0.144 * load
      body.position.z += 0.066 * load
    }
    if (matchMotion && pose && !serve && !backhand && !diving && !gesture) {
      const lob = activeStroke?.label === '放高球'
      const block = activeStroke?.label === '正手挡球'
      const shift = pose.weight * (1 - smooth(Math.abs(incoming?.age ?? age), 0.021, 0.165))
      body.position.x -= (lob ? 0.158 : block ? 0.099 : 0.049) * shift
      body.position.z += (lob ? 0.069 : block ? 0.054 : 0.014) * shift
    }
    const flow =
      striker && !serve && !gesture && !cheer && !diving && !airborne
        ? windStroke(activeStroke, incoming ? incoming.age : age, wind, speed, t)
        : null
    if (striker) {
      const guard = (1 - (serve?.weight ?? 0)) * (1 - smooth(fall, 0, 0.5)) * (1 - (gesture?.weight ?? 0))
      body.position.y += 0.054 * guard
      body.rotation.x *= 1 - (0.22 - 0.16 * (flow?.influence ?? 0)) * guard
    }
    if (flow) {
      // Apply the pressure shift to the pelvis, not the root or the feet.
      // Art-directed rotation is a small correction to the recorded stroke.
      body.position.y += flow.lift - flow.dip
      body.position.x += flow.shift
      body.rotation.x *= 0.78 + 0.16 * flow.influence
      body.rotation.y = mix(body.rotation.y, -flow.chest, flow.influence * 0.24)
      hipYaw = mix(hipYaw, -flow.pelvis, flow.influence * 0.33)
      elbowPole.x += 0.21 * flow.elbow
      elbowPole.z += 0.34 * flow.elbow
      elbowPole.normalize()
      pinch(0.24 * (1 - flow.pinch) * (1 - 0.52 * wind))
    }
    if (pose && activeStroke) {
      const depth = ((activeStroke.originZ ?? p.z) - activeStroke.z) * side
      const offset = (activeStroke.x - (activeStroke.originX ?? p.x)) * side
      const centred = 1 - smooth(Math.abs(offset - (backhand ? -0.15 : 0.4)), 0.13, 0.36)
      const room =
        clamp((backhand ? 0.64 : 0.595) - depth, 0, 0.215) * pose.weight * centred * (pose.knees ? 1 : 0.22)
      body.position.z += room * 0.75
      if (backhand) {
        // A penhold loop finishes with the forearm. Avoid carrying the
        // shoulder all the way round into the side of the player's neck.
        if (matchMotion && pen && /反手弧圈|反手拉下旋|远台反拉|放高球/.test(activeStroke.label)) {
          const time = incoming?.age ?? age
          const lob = activeStroke.label === '放高球'
          const release = smooth(time, 0.06, lob ? 0.13 : 0.185) * (1 - smooth(time, 0.235, 0.37))
          const opening = lob ? 0.18 : activeStroke.label === '远台反拉' ? 0.49 : 0.37
          body.rotation.y += opening * release
        }
        if (!pose.raisedElbow) elbowPole.lerp(v(0.74, -0.27, -0.86), pose.armWeight).normalize()
      } else {
        body.position.x -= room * 0.25
      }
    }
    // Remain active over the forefeet while reading the opponent.
    // Independent timing prevents mirror-synchronised idle animation.
    const wait = serving
      ? 0
      : (1 - fall) *
        (1 - speed) *
        (1 - clamp(wind * 4, 0, 1)) *
        (1 - (pose?.weight ?? 0)) *
        smooth(age, 0.35, 0.66)
    const readyPose =
      matchMotion && !serving
        ? (reading ? 1 : 1 - (pose?.weight ?? 0)) *
          smooth(age, 0.16, 0.36) *
          (1 - clamp(wind * 3, 0, 1)) *
          (1 - fall) *
          (1 - stand) *
          (1 - (gesture?.weight ?? 0)) *
          (1 - (cheer?.weight ?? 0))
        : 0
    const serveSetup = matchMotion && serving && beat && !gesture ? 1 - smooth(beat.progress, 0, 0.83) : 0
    if (readyPose) {
      body.position.z += 0.016 * readyPose
      body.rotation.x += 0.054 * readyPose
    }
    if (serveSetup) {
      // Unfold at the hips before the toss. Fade into the captured stroke
      // on the way up, ahead of the sightline and contact constraints.
      const pitch = body.rotation.x
      body.rotation.x = mix(pitch, Math.max(-0.47, pitch * 0.82), serveSetup)
    }
    if (wait && !striker) {
      const beat = t * (compact ? 11.8 : 9.9) + (compact ? 1.7 : 0)
      body.position.y -= wait * (compact ? 0.022 : 0.016) * (0.5 + 0.5 * Math.cos(beat))
      body.position.x += wait * 0.016 * Math.sin(0.5 * beat)
    }
    if (cheer) {
      const { weight, lean, twist, lift, pump } = cheer
      body.position.lerp(v(-0.04 * pump, (compact ? 0.745 : 0.78) + lift, 0), weight)
      body.rotation.x = mix(body.rotation.x, lean, weight)
      body.rotation.y = mix(body.rotation.y, twist, weight)
      body.rotation.z = mix(body.rotation.z, -0.08 * pump, weight)
      hipYaw = mix(hipYaw, twist * 0.38, weight)
      lumbarYaw = mix(lumbarYaw ?? hipYaw, twist * 0.7, weight)
    }
    // Raise the hips before solving the limbs. The racket still targets
    // the ball in court space and the two shadows stay on the floor.
    body.position.y += lift - 0.059 * loadLegs
    body.rotation.x += 0.09 * airborne - 0.086 * loadLegs
    const crouch =
      (1 - (cheer?.weight ?? 0)) *
      (serving
        ? serveCrouch(p.crouch, toss, ball.vy)
        : smooth(p.crouch ?? 0, 0, 1) * (1 - (serve?.weight ?? 0)))
    if (crouch) {
      // Lower the pelvis, keep both shoes planted and hinge the trunk over
      // the knees. The stroke solver already contributes part of the dip.
      const depth = matchMotion && !serving ? 0.26 : 0.29
      body.position.y = mix(body.position.y, Math.max(0.3, body.position.y - depth), crouch)
      body.position.z += 0.065 * crouch
      body.rotation.x -= (0.23 - 0.104 * Math.max(readyPose, serveSetup)) * crouch
    }
    if (adjustment) body.position.addScaledVector(adjustment, 0.42 * serve.approach * serve.weight)
    if (gesture) {
      // The input model owns cancellation. Until then, play over the service
      // stance, predicted contact or point reaction, even with the ball close.
      const { weight, shift, lean, twist, tilt } = gesture
      const height =
        (compact ? 0.745 : 0.78) + (gojo ? 0.104 : striker ? 0.054 : long ? 0.09 : waixie ? -0.048 : 0)
      body.position.lerp(v(shift, height + gesture.lift + lift - 0.26 * crouch, gesture.depth ?? 0), weight)
      body.rotation.x = mix(body.rotation.x, lean, weight)
      body.rotation.y = mix(body.rotation.y, twist, weight)
      body.rotation.z = mix(body.rotation.z, tilt, weight)
      hipYaw = mix(hipYaw, gesture.hips ?? twist * 0.34, weight)
      lumbarYaw = mix(lumbarYaw ?? hipYaw, twist * 0.68, weight)
    }
    const neutral = serving ? 0 : T.MathUtils.smoothstep(age, 0.08, 0.33) * (1 - clamp(wind * 3, 0, 1))
    // Blend into the traditional tip-down penhold before the backhand
    // starts to roll, and let the follow-through end before standing it up.
    const guardFace =
      readyPose *
      neutral *
      (!pen ? 1 : incoming && !reading ? 1 - smooth(incoming.age, -0.33, -0.28) : smooth(age, 0.305, 0.458))
    const gaze = clamp(
      Math.atan2(ball.y - 1.43 - lift + 0.39 * crouch, Math.max(0.53, distance)) * 0.62,
      -0.37,
      0.49,
    )
    const gazeTarget = Math.atan2((p.x - ball.x) * side, Math.max(0.58, distance))
    const tracking = clamp(gazeTarget * 0.76 - body.rotation.y, -1.27, 1.27)
    const profile = serve?.profile || hookStroke ? stand : 0
    // Stabilise the gaze in court space. Counter-rotating local Euler
    // angles caused the head to tilt sideways during a deep hip turn.
    const neckYaw =
      body.rotation.y + mix(tracking, hookStroke ? 0.85 + 0.78 * toss : 0.75 + 0.22 * toss, profile)
    const neckPitch = gaze * (0.73 - 0.33 * upright) - profile * (1 - toss) * 0.18 - 0.065 + 0.055 * upright
    head.quaternion
      .copy(body.quaternion)
      .invert()
      .multiply(
        new T.Quaternion().setFromEuler(new T.Euler(neckPitch, neckYaw, 0.24 * body.rotation.z, 'YXZ')),
      )
    // Tuck the chin towards the chest during the landing. Tracking the ball
    // all the way through this roll would overextend the back of the neck.
    if (matchMotion && fall) head.quaternion.slerp(new T.Quaternion(), fall * 0.36)
    if (cheer)
      head.quaternion.slerp(
        new T.Quaternion().setFromEuler(
          new T.Euler(0.1 * cheer.up - 0.2 * cheer.pump, -0.44 * cheer.twist, 0, 'YXZ'),
        ),
        cheer.weight,
      )
    if (gesture)
      head.quaternion.slerp(
        new T.Quaternion().setFromEuler(new T.Euler(...gesture.head, 'YXZ')),
        gesture.weight,
      )
    for (const o of standard) o.visible = !first
    if (!fitted) {
      pelvis.position.copy(body.position)
      pelvis.position.y -= 0.005
      pelvis.rotation.y = hipYaw
    }
    const baseFeet = serving ? bases[kind][Number(compact)] : null
    const width = (stanceWidth(track) / 2 + (compact ? 0.042 : 0.032) + 0.055 * crouch) * legScale
    const depth = (compact ? 0.046 : 0.093) - 0.17 * shortStep
    const feet = stride(p, side, t, track, width, depth, !serving && service && age < 0.34, baseFeet)
    for (const l of limbs) {
      const s = l.s
      const index = s > 0 ? 1 : 0
      const ankle = feet[index].local
      const correction = baseFeet ? ankle.clone().sub(baseFeet[index]) : null
      // Blend the planted serve into the normal guard on the original
      // contact timeline, adding only the displacement of a live step.
      if (baseFeet) ankle.set(s * width, 0.108, s * depth)
      ankle.x += extension * (s === 1 ? 0.225 : -0.087)
      ankle.z += s * (0.11 * pivoting - 0.114 * push)
      if (s < 0) ankle.y += 0.089 * extension
      if (serve && !guided) {
        const plant = 1 - T.MathUtils.smoothstep(age - (s > 0 ? 0.043 : 0), 0, 0.241)
        const w = serving ? 1 : plant
        ankle.x = mix(ankle.x, s * serve.width * Math.cos(serve.stance), w)
        ankle.z = mix(ankle.z, -s * serve.width * Math.sin(serve.stance), w)
        ankle.y += 0.056 * Math.sin(PI * w)
      }
      if (guided) {
        // Left shoe leads, rear foot steps out first after contact.
        // The filmed hook continues into a turn away from the table.
        // Stop following those feet once the player starts recovering.
        const step =
          hookStroke && s > 0
            ? smooth(strikeTime, mix(-0.012, -0.128, leanIn), 0.29)
            : smooth(strikeTime - (s < 0 ? 0.063 : 0), 0.048, 0.28)
        const foot = bases[stanceId][Number(compact)][index].clone()
        if (hookStroke) {
          // Diagonal base: left foot towards the centre of the table,
          // right foot back towards the corner. Step around the planted
          // shoe in an arc rather than sliding straight through it.
          if (s < 0) foot.x += 0.034 * smooth(strikeTime, -0.24, -0.056)
          else foot.z += 0.106 * Math.sin(Math.PI * step)
        }
        ankle.lerp(foot, 1 - step)
        ankle.y += (hookStroke && s > 0 ? 0.103 : 0.049) * Math.sin(PI * step)
        if (hookStroke && serve?.hand === 1) {
          // Unweight the lead foot on the descent, plant it first and
          // unload the trailing heel as the shoulder comes through.
          const plant = smooth(strikeTime, -0.19, -0.02)
          ankle.y +=
            s < 0
              ? 0.031 * smooth(beat.progress, 0.78, 1.33) * (1 - plant)
              : 0.076 * smooth(strikeTime, -0.085, 0.085) * (1 - step)
        }
        // Turn the lead knee with the pelvis before lifting the foot.
        // Waiting for the shoe's flight drags the knee across the groin.
        const pivot =
          matchMotion && s < 0
            ? hookStroke
              ? smooth(strikeTime, 0.005, 0.236)
              : smooth(strikeTime, -0.095, 0.211)
            : step
        const turn = (hookStroke ? -1.69 : -1.21) * (1 - pivot)
        l.kneePole = v(0.38 * s, 0, -1).applyAxisAngle(up, turn)
      } else if (capture) {
        const angle = stanceId === 1 ? 0.16 : -0.52
        const w = 1 - smooth(strikeTime - (s < 0 ? 0.04 : 0), 0.04, 0.254)
        ankle.lerp(bases[stanceId][Number(compact)][index], w)
        l.kneePole = v(0.4 * s, 0, -1).applyAxisAngle(up, angle * w)
      } else l.kneePole = null
      if (pose?.knees && !capture) {
        const load = pose.weight
        l.kneePole = v(0.38 * s, 0, -1).lerp(pose.knees[s === 1 ? 1 : 0], load * 0.74)
        if (s < 0 && pose.trailLift && !lift) {
          const trail = pose.trailLift * load * (1 - speed)
          ankle.y += 0.13 * trail
          ankle.z += 0.17 * trail
        }
      }
      if (matchMotion && pose && !capture && !diving) {
        // During the load keep the knee over the inside of the shoe. A
        // forward-only pole lets the rear knee cave in on a deep loop.
        const load = pose.weight * smooth(Math.abs(hipYaw), 0.15, 0.71)
        const opening = v(0.53 * s, 0, -1).applyAxisAngle(up, hipYaw)
        l.kneePole = (l.kneePole ?? v(0.38 * s, 0, -1)).lerp(opening, 0.68 * load)
      }
      if (readyPose)
        l.kneePole = (l.kneePole ?? v(0.38 * s, 0, -1)).lerp(v(0.56 * s, 0, -1), readyPose * (1 - crouch))
      if (correction) {
        const plant = plan?.phase === 'ready' ? 1 : ball.vy > 0 ? 1 - smooth(toss, 0, 0.78) : 0
        ankle.addScaledVector(correction, plant)
      }
      if (dive?.split) {
        const spread = dive.split
        // The low support leg has to catch the weight behind the hip.
        // Leave the shin room to fold and the sweeping heel clear of the table.
        const lead = (matchMotion ? v(-0.539, 0.108, 0.485) : v(-0.45, 0.108, 0.258)).lerp(support, dive.gather)
        lead.y += 0.029 * Math.sin(PI * dive.gather)
        const trail = matchMotion
          ? v(
              0.619 - 0.132 * dive.tuck - 0.041 * dive.sweep,
              0.108 + 0.051 * dive.sweep,
              0.057 + 0.202 * dive.tuck,
            )
          : v(0.655 - 0.194 * dive.tuck, 0.108 + 0.103 * dive.sweep, 0.01 + 0.155 * dive.sweep)
        ankle.lerp(s < 0 ? lead : trail, spread)
        if (s > 0) ankle.y += dive.trailLift * 0.079
        const pole = s < 0 ? v(-0.55, 0.38, -0.89) : v(0.19, 0.87, -0.44)
        pole.lerp(v(s * 0.55, 0.77, -0.86), dive.tuck)
        if (matchMotion) pole.copy(s < 0 ? v(-0.57, -0.035, -1) : v(0.63, -0.18, -1))
        l.kneePole = (l.kneePole ?? v(s * 0.38, 0, -1)).lerp(pole, spread)
      }
      if (lift) {
        ankle.x = mix(ankle.x, s * 0.225, airborne)
        ankle.z = mix(ankle.z, s > 0 ? 0.215 : -0.07, airborne)
        ankle.y += lift + (s > 0 ? 0.093 : 0.04) * airborne
      }
      if (crouch) {
        const openKnee = v(s * 0.82, 0.22, -1)
        if (matchMotion && guided) openKnee.applyAxisAngle(up, hipYaw)
        l.kneePole = (l.kneePole ?? v(0.31 * s, 0, -1)).lerp(openKnee, crouch)
      }
      // Preserve live footwork while running. Only the spin needs a fixed
      // pivot in the moving player's frame.
      const stepWeight = gesture ? gesture.weight * (gesture.spin != null ? 1 : 1 - speed) : 0
      if (stepWeight) {
        const step = Math.max(0, -s * (gesture.step ?? 0)) ** 2
        const foot = v(s * (0.275 - 0.085 * step) * legScale, 0.108 + 0.215 * step, s * 0.04 + 0.22 * step)
        if (gesture.narrowStance) foot.set(s * 0.154, 0.108, s * 0.105)
        if (gesture.spin != null && s < 0) foot.copy(spinFoot)
        foot.y += lift
        ankle.lerp(foot, stepWeight)
        if (l.kneePole) l.kneePole.lerp(v(0.42 * s, 0, -1), stepWeight)
      }
      const footTurn = (serve?.stance ?? 0) * stand
      const hip = v(0.105 * s, 0.015, 0)
        .applyAxisAngle(up, hipYaw)
        .add(body.position)
      const k = joint(
        hip,
        ankle,
        0.455 * legScale,
        0.439 * legScale,
        l.kneePole?.clone() ?? v(0.31 * s, 0, -1).applyAxisAngle(up, footTurn),
      )
      l.shoe.position.copy(ankle)
      l.shoe.rotation.y = -s * 0.27 + footTurn
      if (guided)
        l.shoe.rotation.y =
          -s * 0.27 +
          (hookStroke ? -1.69 : -1.21) *
            (1 -
              (matchMotion && s < 0
                ? hookStroke
                  ? smooth(strikeTime, 0.005, 0.236)
                  : smooth(strikeTime, -0.095, 0.211)
                : smooth(strikeTime, 0.06, 0.3)))
      else if (capture)
        l.shoe.rotation.y =
          -s * 0.27 + (stanceId === 1 ? 0.16 : -0.52) * (1 - smooth(strikeTime, 0.04, 0.254))

      // Pivot on the ball of the foot as the weight transfers. Keep
      // the supporting foot still during a planted drive.
      const drive = (pose?.drive ?? 0) * (pose?.weight ?? 0)
      l.shoe.rotation.y += (s > 0 ? 0.34 : 0.09) * drive * (backhand ? 0.3 : 1)
      if (matchMotion && pose && !capture && !diving)
        l.shoe.rotation.y += hipYaw * pose.weight * (hipYaw * s < 0 ? 0.32 : 0.12)
      if (dive?.split)
        l.shoe.rotation.y += (s < 0 ? 0.59 : matchMotion ? -0.63 + 0.54 * dive.gather : -0.77) * dive.split
      if (stepWeight) l.shoe.rotation.y = mix(l.shoe.rotation.y, -s * 0.25, stepWeight)
      l.shoe.rotation.x = -0.13 * smooth(ankle.y, 0.108, 0.193)
      l.shade.material.opacity = mix(0.77, 0.21, smooth(ankle.y, 0.108, 0.207))
      l.shade.position.set(ankle.x, 0.004, ankle.z)
      l.shade.rotation.z = anime ? l.s * .15 : 0
      if (!rig && !first) l.drawLeg(hip, k)
      const a = v(s * 0.195, 0.438, 0)
        .applyEuler(body.rotation)
        .add(body.position)
      if (first && !following) {
        // For the eye camera the shoulder must sit under and slightly
        // behind the eye. Otherwise the near plane cuts both arms in half
        // as the head turns along the end line. The wrist stays in court space.
        const eyes = serveEyes(stanceId)
        const origin = beat ? 1 - smooth(strikeTime, 0, eyes.duration) : 0
        a.set(0.194 * s, 0, 0.055).applyAxisAngle(up, -eyes.yaw * origin)
        a.x += origin * eyes.x
        a.z += mix(0.059, eyes.z, origin)
        a.y = mix(1.245 - 0.44 * fall + lift - 0.39 * crouch, body.position.y + 0.35, origin)
      }
      let h =
        s === 1
          ? v(0.286 + 0.145 * wind, 1.04 - 0.13 * wind, -0.472 + 0.294 * wind)
          : v(
              (compact ? -0.235 : -0.3) - 0.14 * extension,
              compact ? 0.964 : 1.082,
              (compact ? -0.34 : -0.48) + 0.072 * follow,
            )
      if (s < 0) l.pole = v(-0.58, -1, 0.36)
      if (serve && s < 0) h.lerp(serve.free, serve.weight)
      if (beat && s < 0) {
        const palm = beat.palm.clone()
        // Permit a small residual from the measured free wrist, with
        // zero drift while the ball is resting on the open palm.
        const delta = capture.free.clone().sub(palm).clampLength(0, 0.055)
        palm.addScaledVector(delta, 0.43 * beat.clear)
        const elbow = v(stanceId === 0 ? -0.45 : -0.87, -1.22, stanceId === 0 ? -0.72 : 0.04)
        elbow.lerp(v(-0.63, -1.13, 0.08), beat.clear)
        if (hook) {
          const reach = leanIn * (1 - smooth(Math.abs(strikeTime), 0.073, 0.285))
          palm.z -= 0.167 * reach
          palm.x += 0.14 * reach
        }
        h.lerp(palm, capture.recovery)
        l.pole.lerp(elbow.normalize(), capture.recovery).normalize()
      }
      if (!serving && s === 1 && p.grip === -1)
        h = v(-0.11 - 0.055 * wind, 1.09 - wind * 0.13, -0.49 + 0.186 * wind)
      // Shift both hands in the ready pose before the contact solver takes over.
      const guard = !serve && !first ? upright * (1 - (pose?.weight ?? 0)) * (1 - crouch) : 0
      if (guard && s < 0) {
        h.x += 0.05 * guard
        h.y += 0.12 * guard
        h.z += 0.112 * guard
      }
      if (s < 0 && readyPose) {
        // Put the compact guard outside the blade, at the same distance
        // from the shoulder as the regular guard.
        h.x += (compact ? 0.027 : 0.092) * readyPose
        h.y += (compact ? 0.14 : 0.062) * readyPose
        h.z += (compact ? -0.128 : 0.012) * readyPose
      }
      h.y += lift - handDrop * crouch
      // On a short toss the rising body and the empty hand can otherwise
      // overtake the ball. Ease out the constraint as the palm moves aside.
      if (serving && s < 0 && beat) {
        const clearance = palmGap + 0.035 * smooth(beat.progress, 0, 0.4)
        h.y -= Math.max(0, h.y + clearance - ball.y) * (1 - smooth(beat.progress, 0.62, 1.2))
      }
      if (crouch && !serve && s < 0 && Math.abs(p.z + h.z * side) < L && Math.abs(p.x + h.x * side) < W)
        h.y = Math.max(h.y, H + 0.08)
      if (s < 0) {
        h.x -= 0.11 * airborne
        h.y += 0.13 * airborne
      }

      if (pose && s < 0) {
        h.addScaledVector(pose.free, pose.weight)
        h.x -= 0.13 * pose.shoulders * pose.weight
        h.z += 0.068 * pose.shoulders * pose.weight
        if (pose.balance) {
          const blend = pose.weight * pose.balanceWeight
          h.lerp(pose.balance.clone().add(body.position), blend)
          l.pole.addScaledVector(pose.freePole, blend)
          if (backhand) h.x = mix(h.x, Math.min(-0.32, h.x), blend)
        }
      }
      if (s < 0 && dive && !first) {
        h.lerp(v(-0.386, 0.52, -0.447), dive.tuck * fall)
        // While the torso rotates, counter-rotate the planted palm in the
        // rig frame. Let it push clear before drawing it back to the chest.
        const palm = v(-0.772, 0.023, -0.342).sub(support)
        palm.applyAxisAngle(up, dive.palmTurn).add(support)
        h.lerp(palm, dive.brace)
        l.pole.lerp(v(-0.95, -0.24, 0.45), dive.brace)
      }
      if (first && s === 1 && !serve) h.z -= 0.055
      if (s === 1) {
        const hand = serving ? serve.hand : flipHook && serve ? 1 : p.grip
        if (neutral) {
          const ready =
            fitted && first && !pen
              ? v(0.216, 0.985 - handDrop * crouch, -0.445)
              : v(
                  compact ? 0.075 : 0.16,
                  (compact ? 0.972 : 1.037) - handDrop * crouch,
                  first ? -0.55 : compact ? -0.432 : -0.516,
                )
          if (readyPose) {
            // Keep the rubber in view beside the receive prompt, leaving
            // the centre of the court clear through the opponent's toss.
            const height = (pen ? 1.122 : 1.066) - handDrop * crouch
            const position = first
              ? v(0.278, height + 0.107, -0.512)
              : v(0.102, height + (long ? 0.09 : 0), -0.47 - 0.18 * (armScale - 1))
            ready.lerp(position, readyPose)
          }
          h.lerp(ready, neutral)
        }
        if (guard) {
          h.y += 0.102 * guard
          h.z += 0.083 * guard
        }
        if (pen) {
          // A single face turns through a tip-down guard, including a late
          // change of hand during the toss. Never roll onto the cork back.
          bat.quaternion.copy(penOrientation(hand, -0.12, hand * 0.42, -0.65))
          if (neutral) bat.quaternion.slerp(penOrientation(1, 0.42, 0.85, -1.15), neutral)
          if (serve) {
            const action = serving ? plan : swing
            const tilt = faceAngle(action?.top ?? 0)
            const rubberHand = flipHook ? -1 : serve.hand
            const yaw =
              rubberHand * (0.47 + 0.18 * serve.approach) + clamp((action?.side ?? 0) * 0.002, -0.22, 0.22)
            const tip = mix(-0.68, -0.35, serve.approach) + follow * 0.18
            const serviceAngle = penOrientation(rubberHand, tilt, yaw, tip)
            if (capturedOrientation && serve.hand === 1)
              serviceAngle.slerp(capturedOrientation, 0.52 * (1 - serve.approach))
            bat.quaternion.slerp(serviceAngle, serve.weight)
          }
        } else {
          const face = soft || chop ? 0.91 : loop ? -0.31 : -0.12
          bat.quaternion.copy(
            racket(
              hand,
              mix(-0.12, face, weight),
              hand * mix(0.69, 0.24, weight) + follow * (flick ? 1.05 : 0.39),
              0.16 - 0.49 * wind + follow * 0.46,
            ),
          )
          if (neutral) bat.quaternion.slerp(fitted && first ? readyBatQ : neutralBatQ, neutral)
          if (readyPose) bat.quaternion.slerp(matchReadyQ, readyPose * neutral)
          if (serve) bat.quaternion.slerp(serve.orientation, serve.weight)
          if (serve && (serving ? kind : swing.kind) === 1 && hand > 0) {
            const style = serving ? plan : swing
            bat.quaternion.slerp(
              racket(1, faceAngle(style?.top ?? 0), 1.92, 0.02),
              serve.approach * serve.weight,
            )
          }
          if (capturedOrientation) bat.quaternion.slerp(capturedOrientation, capture.recovery)
        }
        if (pose) bat.quaternion.slerp(pose.orientation, pose.armWeight)
        if (matchMotion && !gesture)
          seatGrip(
            bat,
            pen,
            stanceId,
            flipHook ? -1 : (serve?.hand ?? activeStroke?.hand ?? hand),
            strikeTime ?? incoming?.age ?? age,
            pose,
            activeStroke?.label,
          )
        if (flipHook && !pen && beat) {
          const turn = smooth(beat.progress, 0.2, 1.16) * (1 - smooth(strikeTime, 0.132, 0.355))
          bat.rotateY(Math.PI * turn)
          const open = smooth(-(faceAction.top ?? 0), 31, 110)
          bat.rotateZ(0.236 * turn * open * (1 - smooth(Math.abs(strikeTime), 0.02, 0.114)))
        }
        // The vibration lives in the handle, leaving aim and camera steady.
        const kick =
          age > 0 && age < 0.105 && swing?.impact
            ? swing.impact * Math.sin(95 * age) * Math.exp(-25 * age)
            : 0
        if (kick) bat.rotateX(0.13 * kick * fh)
        // Move the grip freely in preparation. Fade translation into the
        // contact constraint; the measured stroke takes over at impact.
        const meeting = serving
          ? serve.approach
          : incoming && !incoming.tracking
            ? T.MathUtils.smoothstep(incoming.age, -0.115, 0)
            : 0
        const freedom = pointer ? (1 - meeting) * T.MathUtils.smoothstep(age, 0.085, 0.32) : 0
        // Carry the last brush through the finish, starting at zero on contact.
        const carry = pointer && swing?.brush && age > 0 && age < 0.23 ? Math.sin((PI * age) / 0.23) : 0
        if (freedom || carry) {
          const x = pointer.x * freedom + (swing?.brush?.x ?? 0) * carry * 0.4
          const y = pointer.y * freedom + (swing?.brush?.y ?? 0) * carry * 0.4
          bat.rotateOnWorldAxis(up, -x * 0.32)
          bat.rotateOnWorldAxis(xAxis, -y * 0.22)
        }
        const dt = t - lastTime
        const resetGrip =
          diving || player !== lastPlayer || previousView !== first || age < 0.046 || dt < 0 || dt > 0.12
        let blend = 1
        if (!resetGrip) {
          if (gojo && incoming) {
            // Ease off the filter before impact. Starting a windup late can
            // otherwise move the racket through most of its arc in one frame.
            const follow = 1 - Math.exp(-(34 + 85 * anticipation * meeting) * dt)
            blend = mix(follow, 1, smooth(meeting, 0.48, 0.99))
          } else if (meeting <= 0.94) {
            blend = 1 - Math.exp(-(34 + 150 * (serve?.approach ?? 0) + 85 * anticipation) * dt)
            if (matchMotion && incoming) blend = mix(blend, 1, smooth(meeting, 0.36, 0.92))
          }
        }
        bat.quaternion.copy(lastOrientation.slerp(bat.quaternion, blend))
        lastTime = t
        lastPlayer = player
        previousView = first
        if (flow?.closure && !pen) bat.rotateX((backhand ? -1 : 1) * flow.closure * 0.6)
        const off = v(0, bladeCenter, 0).applyQuaternion(bat.quaternion)
        if (anticipation && wind > 0) {
          h.lerp(
            v(clamp((ball.x - p.x) * side, -0.52, 0.76), clamp(ball.y, 0.72, 1.65), -0.38).sub(off),
            anticipation * 0.79,
          )
        }
        if (swing && !service) {
          const target = v(
            (swing.x - (swing.originX ?? p.x)) * side,
            swing.y,
            (swing.z - (swing.originZ ?? p.z)) * side,
          ).sub(off)
          h.lerp(target, reach)
          h.x -= follow * fh * (soft ? 0.052 : flick ? 0.38 : 0.285)
          h.z -= follow * (soft ? 0.044 : 0.172)
          h.y +=
            follow *
            (chop
              ? -0.258
              : smash
                ? -0.12
                : soft
                  ? 0.04
                  : swing.high
                    ? 0.47
                    : loop
                      ? 0.34
                      : swing.short
                        ? 0.109
                        : 0.248)
        }
        if (serve) h.lerp(serve.centre.clone().sub(off), serve.weight)
        if (capture) {
          const wrist = capture.wrist
            .clone()
            .add(captureShift)
            .sub(wristOffset.clone().applyQuaternion(bat.quaternion))
          if (guided && serve && hand > 0) {
            // Register a single continuous arc to the actual contact.
            // In the mirrored hook, the elbow stays out while the hand
            // sweeps from the right hip across the front of the body.
            const pull = 1 - smooth(strikeTime, hookStroke ? -0.219 : -0.19, 0.012)
            const finish = smooth(strikeTime, -0.012, hookStroke ? 0.17 : 0.14)
            const guide = v(styles[hookStroke ? 2 : 0].offset, strikeHeight, -0.46)
            guide.addScaledVector(hookStroke ? v(0.244, -0.17, 0.191) : v(0.12, 0.11, 0.52), pull)
            guide.addScaledVector(hookStroke ? v(0.225, 0.146, -0.22) : v(-0.24, -0.035, -0.14), finish)
            guide.sub(off)
            wrist
              .sub(guide)
              .clampLength(0, 0.21)
              .multiplyScalar(hookStroke ? 0.16 : compact ? 0.36 : 0.64)
              .add(guide)
          }
          h.lerp(wrist, captureArm)
          if (serve) {
            const point = serve.centre.clone()
            if (guided && hand > 0) {
              point.set(styles[hookStroke ? 2 : 0].offset, strikeHeight, -0.46)
              point.x += (hookStroke ? 0.48 : -1.65) * strikeTime
              point.z -= (hookStroke ? 2.2 : 1.3) * strikeTime
              point.y += clamp((serving ? plan : swing)?.top / 160 || 0, -1, 1) * strikeTime
            }
            h.lerp(
              point
                .sub(off)
                .sub(
                  v(0, 0, -(pen ? 1 : flipHook ? -1 : hand) * contactRadius).applyQuaternion(bat.quaternion),
                ),
              capture.nearContact * serve.weight,
            )
          }
        }
        if (hookStroke && hand < 0) {
          // Keep a backhand load in front of the chest even if the
          // player swaps grips late during the concealed shoulder turn.
          const prepare = smooth(strikeTime, -0.34, -0.156) * (1 - smooth(strikeTime, -0.12, 0))
          h.z -= 0.134 * prepare
          h.y -= 0.054 * prepare
        }
        if (draw && draw.weight > 0) {
          const anchor = wristOffset.clone().applyQuaternion(bat.quaternion)
          // Keep a little of the recorded movement at the apex. It must
          // never displace the set position or the moment of contact.
          const residual = capture.wrist.clone().sub(draw.wrist).clampLength(0, 0.024)
          draw.wrist.addScaledVector(residual, beat.lift)
          h.lerp(draw.wrist.sub(anchor), draw.weight)
        } else if (serving && !guided && capture) {
          const load = charge * (1 - smooth(beat.progress, 0, 0.95))
          h.addScaledVector(kind === 1 ? v(-0.062, 0.054, 0.086) : v(0.045, 0.104, 0.053), load)
        }
        if (matchMotion && beat && !gesture) clearSetup(stanceId, h, beat, strikeTime, pen)
        if (hookStroke && !serving && hand > 0) {
          if (matchMotion) {
            const finish = smooth(age, 0, 0.059) * (1 - smooth(age, 0.11, 0.238))
            h.x += 0.192 * leanIn * finish
            h.z += 0.054 * leanIn * finish
          }
          // Wrap the forearm up after the brush before returning to guard.
          const sweep = smooth(age, 0.054, 0.156) * (1 - smooth(age, 0.156, 0.276))
          h.y += 0.042 * sweep
          h.z -= 0.107 * smooth(age, 0, 0.086) * (1 - smooth(age, 0.109, 0.264))
        }
        if (pose) h.lerp(pose.target.clone().sub(off), pose.armWeight)
        if (flow) {
          h.x += (backhand ? 0.041 : -0.052) * flow.arc
          h.y += (backhand ? 0.013 : 0.057) * flow.arc + flow.blade
          h.z -= (backhand ? 0.046 : 0.012) * flow.arc
        }
        // Keep a compact guard behind an approaching slow ball. This lets
        // even a same-frame tap start close to the ball without an auto-hit.
        if (gojo && incoming?.tracking && approaching && !serve && !airborne) {
          const ready = smooth(distance, 0.12, 0.36) * (1 - smooth(distance, 0.71, 1.06))
          const guard = v(
            clamp((ball.x - p.x) * side, -0.48, 0.72),
            clamp(ball.y, 0.76, 1.56),
            0.085 - distance,
          )
          h.lerp(guard.sub(off), 0.88 * ready)
        }
        if (adjustment) h.addScaledVector(adjustment, serve.approach * serve.weight)
        h.z += 0.024 * kick
        if (freedom) {
          const travel = freedom * (serving ? 0.078 : 0.125)
          h.x += pointer.x * travel
          h.y += pointer.y * travel
        }
        if (carry) {
          h.x += swing.brush.x * carry * 0.05
          h.y += swing.brush.y * carry * 0.035
        }
        // Seat the ball against the selected rubber, including its radius.
        if (!serve && (pose || (swing && !service))) {
          const hit = incoming ?? swing
          const time = incoming ? incoming.age : age
          const seat = hit && !hit.tracking ? 1 - smooth(Math.abs(time), 0, 0.075) : 0
          if (seat)
            h.addScaledVector(
              v(0, 0, pen ? 1 : hit.hand).applyQuaternion(bat.quaternion),
              contactRadius * seat,
            )
        }
        if (!serve && pose?.knees && backhand) {
          const phase = incoming ? incoming.age : age
          const clear = smooth(Math.abs(phase), 0.008, 0.074) * pose.weight
          h.z -= Math.max(0, h.z - body.position.z + 0.395) * clear
        }
        if (matchMotion && pose && !serve && !gesture && !diving && activeStroke)
          shapeReturn(h, off, activeStroke, incoming?.age ?? age, pose, pen, elbowPole)
        if (fall) {
          // Finish across the body, then keep the rubber off the ground.
          const tuck = dive.tuck
          const finish = first
            ? v(0.115 + dive.sweep * 0.41, 0.81 - 0.18 * dive.sweep, -0.38)
            : matchMotion
              ? v(
                  0.052 + 0.137 * tuck,
                  0.839 + 0.107 * tuck,
                  -0.392 + 0.145 * tuck - 0.093 * smooth(age, 0.51, 0.74) - 0.104 * smooth(age, 0.944, 1.12),
                )
              : v(0.047 + 0.169 * tuck, 0.61 + 0.016 * tuck, -0.514 + 0.017 * tuck)
          h.lerp(finish, fall)
        }
        if ((pose || fall) && !serve) {
          // Limit the free swing before the elbow straightens. During the
          // impact window the collision point remains the hard constraint.
          const relativeTime = incoming ? incoming.age : age
          const free = smooth(Math.abs(relativeTime), 0.014, 0.07)
          const gripOffset = wristOffset.clone().applyQuaternion(bat.quaternion)
          const arm = h.clone().add(gripOffset).sub(a)
          if (arm.lengthSq() > 0.592 ** 2) {
            h.lerp(arm.setLength(0.592).add(a).sub(gripOffset), free)
          }
        }
        if (cheer) {
          const salute = new T.Quaternion().setFromEuler(
            new T.Euler(-0.23, 0.8, -0.54 - 0.62 * cheer.pump, 'YXZ'),
          )
          bat.quaternion.slerp(salute, cheer.weight)
          const offset = wristOffset.clone().applyQuaternion(bat.quaternion)
          h.lerp(
            a
              .clone()
              .add(v(...cheer.grip))
              .sub(offset),
            cheer.weight,
          )
          elbowPole.lerp(v(0.69, -0.46, 0.35), cheer.weight).normalize()
        }
        if (crouch && !serve && !cheer) {
          if (matchMotion && !pose && !first) {
            h.z += crouch * (pen ? 0.052 : 0.042)
            h.y += crouch * 0.064
            h.x += crouch * 0.086
          }
          const center = h.clone().add(off)
          if (
            !pose &&
            Math.abs(p.z + center.z * side) < L + 0.04 &&
            Math.abs(p.x + center.x * side) < W + 0.04
          )
            h.y += Math.max(0, H + 0.1 - center.y)
          if (center.y < 0.11) {
            // At floor level the ball meets the lower rim of the rubber.
            // Slide the blade in its own plane, keeping its face on the ball.
            const normal = v(0, 0, 1).applyQuaternion(bat.quaternion)
            const tangent = up.clone().addScaledVector(normal, -normal.y)
            const min = 0.08 * tangent.length() + 0.009 * Math.abs(normal.y)
            if (center.y < min) h.addScaledVector(tangent, (min - center.y) / Math.max(0.01, tangent.y))
          }
        }
        if (gojo && incoming && !resetGrip && meeting < 0.5) {
          const step = (10 * dt) / Math.max(0.001, h.distanceTo(lastGrip))
          blend = mix(Math.min(blend, step), blend, smooth(meeting, 0.1, 0.5))
        }
        h.copy(lastGrip.lerp(h, cheer ? 1 : blend))
        // Keep the pose out of both stroke smoothers so a windup or swing
        // can take over the racket in the very next rendered frame.
        if (gesture) {
          const orientation = new T.Quaternion().setFromEuler(new T.Euler(...gesture.blade, 'YXZ'))
          bat.quaternion.slerp(orientation.premultiply(body.quaternion), gesture.weight)
          const wrist = gestureWrist(gesture.grip, a, body, first && !following)
          h.lerp(wrist.sub(wristOffset.clone().applyQuaternion(bat.quaternion)), gesture.weight)
        }
        bat.position.copy(h)
        h.add(wristOffset.clone().applyQuaternion(bat.quaternion))
      }
      if (s < 0) {
        const k = capture?.recovery ?? 0
        const open = beat?.open ?? 0
        l.hand.rotation.set(
          0.14 * (1 - open),
          mix(-0.32, beat?.rotY ?? -0.32, k),
          mix(-1.58, beat?.rotZ ?? -1.58, k),
          'YXZ',
        )
        if (matchMotion && hook) {
          // Open palm across the end line. Keep the normal vertical and
          // soften the wrist by taking the elbow out from under the ball.
          const hold = 1 - smooth(beat.progress, 0.02, 0.51)
          l.hand.rotation.y = mix(l.hand.rotation.y, -1.61, hold)
        }
        if (flow) {
          h.x += 0.079 * flow.chest
          h.y += 0.067 * flow.arc + flow.blade
          h.z += 0.055 * flow.arc
          l.hand.rotation.x -= 0.24 * flow.arc
          l.hand.rotation.z += 0.35 * flow.chest
        }
        if (dive?.brace) {
          l.hand.rotation.x *= 1 - dive.brace
          l.hand.rotation.y += dive.palmTurn * dive.brace
          l.hand.rotation.z = mix(l.hand.rotation.z, -PI, dive.brace)
        }
        h.add(v(0, 0, 0.04).applyQuaternion(l.hand.quaternion))
        if (matchMotion && !gesture && !diving) {
          if (hook)
            clearHook(
              h,
              l.pole,
              beat,
              strikeTime,
              ball,
              leanIn,
              handDrop * crouch,
              (serve?.hand ?? swing?.hand) < 0,
              strikeHeight,
            )
          else balance(h, l.pole, a, body, pose, backhand, beat, stanceId, strikeTime)
          if (pose && activeStroke) {
            const at = incoming?.age ?? age
            const push = activeStroke.hand > 0 && /搓球|劈长|摆短/.test(activeStroke.label)
            const lob = activeStroke.hand < 0 && activeStroke.label === '放高球'
            if (activeStroke.hand < 0 && activeStroke.label?.includes('扣杀')) {
              const draw = smooth(at, -0.33, -0.257) * (1 - smooth(at, -0.229, -0.135))
              h.x -= 0.104 * draw
              h.z += 0.112 * draw
            }
            if (push || lob) {
              const aim = push ? v(-0.501, 1.096, -0.418) : v(-0.504, 1.087, -0.142)
              h.lerp(aim, pose.weight * smooth(at, -0.16, -0.012) * (1 - smooth(at, 0.167, 0.326)))
            }
          }
          if (pose && activeStroke?.label === '削球') {
            h.x -= 0.097 * pose.weight * smooth(-(incoming?.age ?? age), 0.08, 0.18)
          }
          if (pose && activeStroke?.label?.includes('挑打')) {
            const reach = pose.weight * smooth(incoming?.age ?? age, 0.002, 0.081)
            h.lerp(v(-0.48, 1.121, -0.372), reach)
          }
        }
        if (cheer) {
          h.lerp(a.clone().add(v(...cheer.fist)), cheer.weight)
          l.pole.lerp(v(-0.84, -0.78, 0.28), cheer.weight).normalize()
          l.hand.rotation.z = mix(l.hand.rotation.z, -0.3, cheer.weight)
          l.hand.rotation.y -= 0.5 * cheer.weight
        }
        if (gesture) {
          h.lerp(gestureWrist(gesture.free, a, body, first && !following), gesture.weight)
          l.pole.lerp(v(...gesture.freePole), gesture.weight).normalize()
          const orientation = new T.Quaternion().setFromEuler(new T.Euler(...gesture.palm, 'YXZ'))
          l.hand.quaternion.slerp(orientation.premultiply(body.quaternion), gesture.weight)
        } else if (gojo && spell && !serving && !diving) {
          const cast = smooth(spell.age, 0, 0.16) * (1 - smooth(spell.age, 0.29, 0.6))
          h.lerp(a.clone().add(v(-0.088, 0.038, -0.52)), cast)
          l.hand.quaternion.slerp(new T.Quaternion().setFromEuler(new T.Euler(0.41, 0.18, -0.46)), cast)
        }
      }
      // Bias the elbow towards the extension of the handle, without
      // twisting the blade normal or changing the simulated contact.
      if (s === 1 && capture) {
        const shaft = v(0, bladeCenter, 0).sub(wristOffset).applyQuaternion(bat.quaternion).normalize()
        elbowPole.addScaledVector(shaft, -0.39 * capture.recovery).normalize()
      }
      if (s === 1 && matchMotion && !gesture && !cheer)
        leadElbow(elbowPole, a, h, bat, pen, pose ? pose.armWeight * (backhand ? 0.31 : 0.86) : 0)
      if (s === 1 && matchMotion && beat && !gesture) separateElbow(elbowPole, stanceId, pen, strikeTime)
      if (s === 1 && matchMotion && pose && activeStroke && !serve && !gesture && !diving)
        clearReturnElbow(elbowPole, activeStroke.label, pose.armWeight, backhand, incoming?.age ?? age)
      if (s === 1 && gesture) {
        elbowPole.lerp(v(...gesture.gripPole).applyQuaternion(body.quaternion), gesture.weight).normalize()
      }
      // Retract the playing shoulder while the elbow leads. Reserve space
      // for the forearm to pass between the shoulder and the rubber.
      l.retraction =
        s === 1 && hookStroke && serve?.hand === 1
          ? smooth(strikeTime, -0.285, -0.081) *
            (1 - smooth(strikeTime, 0.06, 0.205)) *
            (1 - (gesture?.weight ?? 0))
          : 0
      const measuredPole = (s === 1 ? elbowPole : l.pole).clone()
      if (s < 0 && first) {
        const axis = h.clone().sub(a).normalize()
        measuredPole
          .setZ(0)
          .normalize()
          .applyQuaternion(new T.Quaternion().setFromUnitVectors(v(0, 0, -1), axis))
      }
      const e = joint(a, h, 0.303 * armScale, 0.274 * armScale, measuredPole)
      const showGesture = gesture && gesture.weight > 0.12
      if (first && !fitted) l.showArm(s > 0 || !!beat || !!showGesture)
      if (!rig || (first && !following)) l.drawArm(a, e, h)
      l.hand.position.copy(h)
      if (s < 0) {
        const [open, relaxed, fist] = l.hand.children
        fist.visible = !!(showGesture && gesture.fist) || (!!cheer && cheer.weight > 0.42)
        open.visible = !fist.visible && (!!showGesture || (beat?.open ?? 0) > 0.4 || dive?.brace > 0.42)
        relaxed.visible = !fist.visible && !open.visible
        l.hand.position.sub(v(0, 0, 0.04).applyEuler(l.hand.rotation))
      }
      if (first && s < 0) l.hand.visible = !!beat || !!showGesture
    }
    // Use the same solved collar and head as the other player's view. The
    // face stays hidden from its owner, including on a full pivot.
    rig?.(body, head, limbs, hipYaw, elbowPole, first && !following, lumbarYaw, armScale, legScale)
    if (!first || following) {
      const left = limbs[0].shoulder.position,
        right = limbs[1].shoulder.position
      // Solve the obscuring position through the entire crouched torso,
      // then re-solve both arms and both legs. The neck length never changes.
      const defaultNeck = v(
        0,
        waixie ? 0.175 : compact ? 0.186 : 0.206,
        -0.04 + upright * 0.032,
      ).applyQuaternion(body.quaternion)
      const neckOffset = capture
        ? defaultNeck
            .clone()
            .lerp(
              capture.neck.clone().multiplyScalar(defaultNeck.length()),
              capture.recovery * (1 - hookPrep) * (1 - (gesture?.weight ?? 0)),
            )
            .setLength(defaultNeck.length())
        : defaultNeck
      if (pose?.neck) {
        const length = neckOffset.length()
        neckOffset
          .lerp(pose.neck.clone().multiplyScalar(length), pose.weight * 0.44 * (1 - (gesture?.weight ?? 0)))
          .setLength(length)
      }
      if (upright) {
        const length = neckOffset.length()
        neckOffset.lerp(v(0, length, 0), upright * 0.31).setLength(length)
      }
      if (!gesture && rig && hook && Math.abs(strikeTime) < 0.303) {
        const cover = 1 - smooth(Math.abs(strikeTime), 0.019, 0.303)
        const collar = left.clone().lerp(right, 0.5)
        const contact = v(styles[2].offset, strikeHeight, -0.46)
        if (adjustment) contact.add(adjustment)
        // Offset and contact are in the same local frame even for lefties.
        // Move the torso, leaving the racket registered to the tossed ball.
        const length = mix(neckOffset.length(), 0.211, cover)
        // At the widest visible toss let the neck point more down the
        // table. Moving the entire shoulder line left would take the
        // wrist past its bend limit on a heavy underspin serve.
        const neckX = 0.44 - 0.31 * smooth(-hook.x, 0.17, 0.26)
        neckOffset
          .lerp(v(neckX, 0.115, -0.9).normalize().multiplyScalar(length), cover * 0.9)
          .setLength(length)
        if (matchMotion) {
          const sideBend = smooth(hook.x, -0.221, -0.014)
          const forward = v(0.61, 0.232, -0.8).normalize()
          const side = forward
            .lerp(v(0.965, 0.277, -0.126).normalize(), sideBend)
            .normalize()
            .multiplyScalar(length)
          neckOffset.lerp(side, cover).setLength(length)
          // At the closest depth the lower jaw needs clearance for the
          // rim, even with the racket almost flat for heavy underspin.
          contact.z -= Math.max(0, 0.173 + hook.z) * sideBend
        }
        const actual = collar.clone().add(neckOffset)
        const correction = contact.add(hook).sub(actual)
        body.position.addScaledVector(correction, cover)
        body.position.y = Math.max(0.52, body.position.y)
        rig(body, head, limbs, hipYaw, elbowPole, first, lumbarYaw, armScale, legScale)
      }
      if (matchMotion && capture && !gesture) {
        // Solve the original torso, arms and hook sightline first. Follow
        // the new shoulder turn with the head, pivoting under the skull.
        // Blend out at contact where the receiver's visibility is judged.
        const settle = strikeTime < 0 ? smooth(-strikeTime, 0.02, 0.12) : smooth(strikeTime, 0.032, 0.196)
        const weight = capture.recovery * (hook ? settle : 1)
        const length = neckOffset.length()
        const bend = defaultNeck.angleTo(neckOffset)
        neckOffset.lerp(defaultNeck, weight * (1 - 1 / Math.hypot(1, bend / 0.33)))
        const pivot = v(0, 0.046, -0.024)
        const arc = pivot.clone().applyQuaternion(head.quaternion).sub(pivot).applyQuaternion(body.quaternion)
        neckOffset.addScaledVector(arc, weight).setLength(length)
      }
      if (!fitted && !first) {
        pelvis.position.copy(body.position)
        pelvis.position.y -= 0.005
        dress(body, hipYaw, left, right, track, strong)
      }
      // Anchor the neck at the actual collar, including shoulder protraction.
      chest.lerpVectors(left, right, 0.5)
      if (pose) neckOffset.x += (pose.headOffset ?? 0) * (pose.weight ?? 0) * 0.3
      const posture = Math.max(readyPose, serveSetup)
      if (posture) {
        const length = neckOffset.length()
        const spine = chest.clone().sub(body.position).normalize()
        spine.z -= 0.085
        neckOffset.lerp(spine.setLength(length), posture * 0.9).setLength(length)
      }
      const headCentre = neckOffset.add(chest)
      if (flow) headCentre.y += flow.gaze - flow.lift
      accentGesture(first ? null : gesture, headCentre)
      if (!fitted) {
        neck(chest, headCentre)
        if (strong) neck.mesh.scale.set(0.049, neck.mesh.scale.y, 0.049)
      }
      head.position.copy(headCentre).sub(body.position).applyQuaternion(body.quaternion.clone().invert())
    } else accentGesture(null)
    if (matchMotion && !first) {
      const neck = head.position.clone().applyQuaternion(body.quaternion).add(body.position).sub(chest)
      const around =
        hook && serve?.hand === 1
          ? smooth(strikeTime, -0.188, -0.095) * (1 - smooth(strikeTime, 0.101, 0.188))
          : 0
      const free =
        (hook || pose) && !diving && !gesture
          ? smooth(Math.abs(strikeTime ?? incoming?.age ?? age), 0.014, 0.077)
          : 0
      fitShoulders(limbs, chest, neck.normalize(), around, around * leanIn, bat, free, armScale)
    }
    if (matchMotion && pose && !backhand && !gesture && !serve && !diving)
      trailHandle(limbs[1].joints, bat, pen, body.position, chest, pose.armWeight / armScale)
    if (matchMotion && !first) rig?.fitArms(limbs)
    if (matchMotion && gesture) followWrist(bat, limbs[1].joints, wristOffset, pen, 1 - 0.14 * gesture.weight)
    if (matchMotion && diving && !gesture) {
      alignPalm(limbs[0], 1 - dive.brace)
      followWrist(bat, limbs[1].joints, wristOffset, pen, smooth(age, 0.004, 0.08))
    }
    if (matchMotion && !gesture && !cheer && !diving) {
      alignPalm(limbs[0], beat ? smooth(beat.progress, 0, 0.43) : 1)
      const at = strikeTime ?? incoming?.age ?? age
      const free = smooth(Math.abs(at), 0.004, 0.097)
      const held = serving && guided && !pen && beat.progress < 0.5
      // The backhand flick starts with the tip pointing back. A short
      // push-block also keeps a level blade until the follow-through ends.
      const shot = activeStroke?.label ?? ''
      const shape = held
        ? mix(hook ? 0.54 : 0, 1, smooth(beat.progress, 0, 0.5))
        : shot.includes('拧拉')
          ? 1 - smooth(at, pen ? -0.22 : -0.33, pen ? -0.096 : -0.185) + smooth(at, 0.065, 0.24)
          : shot === '反手推挡'
            ? 1 - smooth(at, -0.25, -0.085) + smooth(at, 0.121, 0.305)
            : 1
      // A lower guard folds the forearm sooner. Ease the penhold wrist
      // into that change of direction before the final approach.
      const windup = compact && incoming && !reading ? 0.38 : 0.73
      const ready = pen && !beat ? mix(windup, 1, smooth(at, -0.232, -0.08)) : 1
      followWrist(bat, limbs[1].joints, wristOffset, pen, free * shape * ready)
      const waiting = serveSetup * (1 - smooth(charge, 0, 0.52)) * (1 - smooth(beat?.progress ?? 0, 0, 0.54))
      squareGuard(
        bat,
        limbs[1].joints.wrist,
        wristOffset,
        pen,
        Math.max(waiting, guardFace),
        serving,
        pen && kind === 1 && !first,
      )
    }
    const casting = sukuna && reaction?.sukuna && reaction.wind && cheer?.weight > 0.77
    bat.visible = !casting
    // Keep the solved wrists, rubber and contact points for both grip types.
    const present = beat?.open ?? dive?.brace ?? (gesture && !gesture.fist ? gesture.weight : 0)
    const clench = cheer?.weight ?? (gesture?.fist ? gesture.weight : 0)
    let intent
    if ((blueSkin || expressionLine) && !first) {
      const target = v((ball.x - p.x) * side, ball.y, (ball.z - p.z) * side)
      const load = serving
        ? 0.52 + 0.4 * toss
        : Math.max(
            weight,
            wind,
            speed * 0.5,
            fall,
            (pose?.weight ?? 0) * (0.58 + 0.32 * (activeStroke?.power ?? 0)),
          )
      const effort = clamp(0.11 + 0.89 * load, 0, 1) * (1 - 0.76 * clench)
      const exhale = follow * (soft || service ? 0.12 : 0.21) + 0.035 * speed
      const breath = clamp(Math.max(gesture?.mouth ?? 0, 0.59 * (cheer?.pump ?? 0), exhale), 0, 1)
      intent = { target, t, effort, breath, smile: clamp((cheer?.weight ?? 0) * 0.83, 0, 1) }
    }
    const useBlue = drawBlue(
      blueSkin,
      body,
      hipYaw,
      head,
      chest,
      customHand?.userData.wrist,
      first,
      present,
      clench,
      intent,
      adapted,
    )
    if (fitted || gojo || striker) for (const part of bare) part.visible = false
    if (kit) {
      kit.outfit.visible = fitted && !useBlue && !striker && !gojo
      if (kit.outfit.visible) {
        // Solve against the authored cuff, just like the full XiaoLan skin.
        // The physical grip and ball contact stay in racket space.
        const wristCentre = adapted && customHand?.userData.wrist
        if (wristCentre) cuff.fromArray(wristCentre).applyQuaternion(bat.quaternion).add(bat.position)
        kit.update(body, hipYaw, head, chest, first, wristCentre ? cuff : null)
      }
    }
    if (striker) {
      if (casting) limbs[0].hand.visible = false
      const suit = sukuna ? robe : windSuit
      suit.update(body, hipYaw, head, chest, t, first, speed, fall, body.rotation.y - hipYaw, casting, pen)
    }
    if (gojo) {
      const seal =
        (sorcery?.weight > 0.16 && sorcery.seal !== false) ||
        (!gesture && spell && !serving && !diving && spell.age > 0.075 && spell.age < 0.46)
      if (seal) for (const hand of limbs[0].hand.children) hand.visible = false
      uniform.update(body, hipYaw, head, chest, t, sorcery?.celebrating ? reaction : spell, !!seal, first)
    }
    if (lefty) {
      root.scale.x = -1
      root.position.x *= -1
      root.rotation.y *= -1
    }
    if (expressionLine && !first) expressionLine(t, intent)
    ink(inkMode(style), court?.userData.compactLines)
    if (following) {
      eyes.weight = gesture.weight
      return eyes
    }
  }
}
