import { strokePose, practiceFrame, stanceWidth } from './capture.js'
import { jersey } from './jersey.js'
import { attachAthlete } from './rocket.js'
import * as T from 'three'
import { bladeCenter, wristOffset, shakehand, trainer, openPalm } from './details.js'
import { racket, servicePose, faceAngle } from './strokes.js'
import { styles } from './motion.js'
import { capturedServe, measuredRacket } from './serve-capture.js'
import { mesh, material, shadow, PI } from './arena.js'
import { clamp, mix, R } from './physics.js'

const v = (...args) => new T.Vector3(...args)
const contactRadius = R + .007 // Ball radius plus blade and rubber half-thickness
const smooth = T.MathUtils.smoothstep
const up = v(0, 1, 0)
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
const cylinder = new T.CylinderGeometry(1, 1, 1, 18)
function rod(root, mat, radius, start = 0, end = 1, taper = 1) {
  const shape = taper === 1 ? cylinder : new T.CylinderGeometry(taper, 1, 1, 20)
  const o = mesh(shape, mat, root)
  const line = v()
  const draw = (a, b) => {
    line.subVectors(b, a)
    o.position.copy(a).addScaledVector(line, (start + end) / 2)
    o.scale.set(radius, line.length() * (end - start), radius)
    o.quaternion.setFromUnitVectors(up, line.normalize())
  }
  draw.mesh = o
  return draw
}
function joint(a, b, l1, l2, pole) {
  const line = b.clone().sub(a),
    d = line.length()
  line.normalize()
  const along = clamp((l1 * l1 - l2 * l2 + d * d) / (2 * d), 0, l1)
  pole.addScaledVector(line, -pole.dot(line)).normalize()
  return a
    .clone()
    .addScaledVector(line, along)
    .addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - along * along)))
}
export function makeAthlete(scene, cpu) {
  const root = group(scene),
    body = group(root),
    head = group(body, 0, 0.685, -0.036)
  const dark = material(0x141f35),
    white = material(0xf6fbff)
  const base = material(cpu ? 0x149dff : 0xfa3938)
  const accent = material(cpu ? 0x61e9ff : 0xff984e)
  const glove = material(0xe1ebfa)
  const ink = material(0x0a1220)
  const node = (m, r) => oval(root, m, 0, 0, 0, r, r, r)
  const dress = jersey(root, base, accent)
  const neck = rod(root, dark, 0.037)
  const pelvis = oval(root, dark, 0, 0, 0, 0.172, 0.113, 0.122)
  // The small, plain head leaves the shoulders and racket readable.
  const edge = new T.MeshBasicMaterial({ side: T.BackSide, color: 0x0a101c })
  oval(head, edge, 0, 0, 0, 0.111, 0.138, 0.119)
  oval(head, white, 0, 0, 0, 0.103, 0.13, 0.111)
  for (const s of [-1, 1]) oval(head, ink, s * 0.037, -0.012, -0.103, 0.007, 0.017, 0.006)
  const bat = group(root)
  bat.name = 'Racket'
  shakehand(bat, glove, dark)
  const limbs = [-1, 1].map((s) => {
    const shoe = group(root)
    trainer(shoe, base, dark, white, s)
    const shade = shadow(root, 0.39, 0.58, 0.71)
    const thigh = rod(root, dark, 0.028),
      calf = rod(root, dark, 0.026)
    const shorts = rod(root, dark, 0.099, -0.08, 0.435, 1.07)
    const hem = rod(root, base, 0.108, 0.393, 0.42)
    const knee = node(dark, 0.029),
      sock = rod(root, white, 0.029, 0.8, 1)
    const shoulder = node(base, 0.063),
      upper = rod(root, dark, 0.023)
    const sleeve = rod(root, base, 0.066, 0, 0.32, 0.89)
    const elbow = node(dark, 0.024),
      forearm = rod(root, dark, 0.022)
    const cuff = rod(root, accent, 0.026, 0.76, 0.91)
    const hand = group(root)
    if (s < 0) {
      openPalm(group(hand), glove)
      openPalm(group(hand), glove, true)
    }
    function drawLeg(hip, k) {
      shorts(hip, k)
      hem(hip, k)
      knee.position.copy(k)

      thigh(hip, k)
      calf(k, shoe.position)
      sock(k, shoe.position)
    }
    function drawArm(a, e, h) {
      shoulder.position.copy(a)
      elbow.position.copy(e)
      sleeve(a, e)
      upper(a, e)
      forearm(e, h)
      cuff(e, h)
    }
    return { s, shoe, shade, hand, shoulder, forearm, cuff, drawLeg, drawArm }
  })
  const chest = v()
  shadow(root, 1.35, 1.12, 0.39)
  const lastOrientation = new T.Quaternion()
  const lastGrip = v()
  let lastTime = -1,
    lastPlayer = null,
    previousView
  const standard = root.children.filter((o) => o !== bat && o !== limbs[1].hand)
  let rig
  attachAthlete(root)
    .then((update) => {
      rig = update
      document.documentElement.dataset[cpu ? 'opponent' : 'athlete'] = 'stick'
    })
    .catch((error) => console.error('运动员模型未能载入，使用备用模型', error))
  return (p, ball, t, first, serving, toss, kind, charge, plan, incoming, pointer, track = cpu ? -1 : 1) => {
    const side = cpu ? -1 : 1
    root.position.set(p.x, 0, p.z)
    root.rotation.y = cpu ? PI : 0
    const speed = Math.min(1, Math.hypot(p.vx, p.vz) / 2.2),
      phase = p.phase
    const crossing = p.cross && !cpu ? Math.sin(PI * (p.crossPhase % 1)) ** 2 : 0
    const bob = Math.sin(t * 3) * 0.006 + speed * 0.026 * Math.sin(phase * 2)
    const swing = p.swing,
      age = swing ? t - swing.time : 2,
      fh = swing?.hand ?? 1
    const power = swing?.power ?? 0.44
    const weight = clamp(1 - age / (0.41 - 0.115 * power), 0, 1),
      reach = weight * weight
    const follow = Math.sin(clamp(age / (0.43 - 0.12 * power), 0, 1) * PI) * (0.48 + 0.77 * power)
    const service = swing?.kind != null
    const label = swing?.label || ''
    const chop = label === '削球' || label === '劈长' || label === '搓球'
    const flick = label.includes('拧拉'),
      soft = label === '摆短' || label.includes('挡球')
    const lunge = label === '扑正手'
    const diving = label === '倒地爆冲'
    const fall = diving ? Math.sin(clamp(age / 0.74, 0, 1) * PI) ** 1.3 : 0
    const loop = lunge || diving || label.includes('拉') || label.includes('弧圈')
    const extension = lunge ? clamp(reach + 0.68 * follow, 0, 1) : 0
    const push = label === '上步拧拉' ? reach + 0.48 * follow : 0
    const pivoting = label === '侧身抢拉' ? reach : 0
    const smash = label === '扣杀'
    const wind = serving ? clamp((p.wind || 0) + charge * 0.62, 0, 1) : p.wind || 0
    const serve = serving
      ? servicePose(kind, plan, wind, ball, toss, null, 0)
      : service
        ? servicePose(swing.kind, null, 0, ball, 0, swing, age)
        : null
    const capture = serving
      ? capturedServe(kind,plan,wind,ball,toss,null,0,track)
      : service ? capturedServe(swing.kind,null,wind,ball,0,swing,age,track) : null
    // A recorded preparation frame can contain a folded wrist partly
    // inside the torso after retargeting. Register the static ball hold
    // first, then blend into the filmed toss and swing as the ball rises.
    const hookPrep = serving && kind===2
      ? plan?.phase==='ready' ? 1 : ball.vy>=0 ? 1-T.MathUtils.smoothstep(toss,0,.42) : 0
      : 0
    const guided = capture?.guided
    const hookStroke = guided && (serving ? kind : swing.kind) === 2
    const strikeTime = capture?.strikeTime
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
    const bend = (!serve ? wind * 0.06 : 0) + (service ? 0 : reach * (swing?.short ? 0.32 : 0.11))
    body.position.set(
      -turn * 0.054 + 0.138 * extension + 0.012 * p.vx,
      (compact ? 0.727 : 0.767) +
        bob -
        bend * 0.19 +
        0.012 * follow * (loop ? 1 : 0) -
        extension * 0.09 -
        push * 0.045,
      -0.045 * shortStep - 0.112 * push,
    )
    body.rotation.set(
      (compact ? -0.52 : -0.46) - bend,
      -0.12 - (serve ? 0 : wind * 0.385 * p.grip) + turn,
      0.035 + (serve ? 0 : 0.07 * wind * p.grip) - 0.026 * p.vx - 0.3 * extension,
      'YXZ',
    )
    const pose = serving ? null : strokePose(p, side, t, incoming, track)
    let hipYaw = body.rotation.y * 0.6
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
      const hand = serving ? serve?.hand ?? 1 : swing.hand
      const impact = v(styles[stance].offset, serving ? 1.135 : swing.y, -0.46)
      const measured = stance === 2 || stance === 0 ? 1 : stance === 3 ? .52 : .82
      const blend = capture.recovery * measured
      captureArm = (stance === 3 || (stance === 1) !== (hand === -1)) ? blend*.24 : blend
      // Register the recorded wrist to the simulated contact, preserving
      // the displacement of all joints around that frame.
      const trackRacket = hand===1 && (stance===2 || stance===0)
      if(trackRacket) {
        // Fingers alone can flip through the palm in the side camera.
        // Keep the recorded variation inside a forearm-aligned swing plane.
        const axis = hookStroke ? v(-.76,.15,-.65) : v(.68,.03,-.74)
        const pull = 1-smooth(strikeTime,-.18,0)
        axis.lerp(hookStroke ? v(.06,-.42,-.91) : v(.78,.37,-.50),pull)
        if(capture.axis) axis.lerp(capture.axis,.19).normalize()
        if(hookStroke) axis.y -= .11*capture.nearContact
        capturedOrientation=measuredRacket(axis,style?.top??0,style?.side??0)
      }
      if (!guided) {
        const q = racket(hand,faceAngle(style?.top ?? 0),hand*.82,hand<0?.26:.015)
        captureShift.copy(impact).sub(v(0,bladeCenter,-hand*contactRadius).applyQuaternion(q))
          .add(wristOffset.clone().applyQuaternion(q)).sub(capture.contactWrist)
        captureShift.clamp(v(-.18,-.045,-.22),v(.18,.025,.22))
      }
      if (guided) {
        // Keep the base under the player. Monocular wrist depth is too
        // noisy to translate the pelvis or both planted shoes with it.
        const release = hookStroke ? smooth(strikeTime,-.043,.16) : smooth(strikeTime,-.105,.145)
        const yaw = hookStroke ? -.73+.92*release : -PI/2+1.46*release
        const rawTurn = clamp(capture.shoulderYaw-yaw,-.32,.32)
        capture.shoulderYaw = yaw+rawTurn*(hookStroke?.55:.45*release)
        capture.hipYaw = mix(hookStroke?-.61:-PI/2, -.06, smooth(strikeTime,-.125,.175))
        capture.lean = clamp(capture.lean,hookStroke?-.79:-.68,hookStroke?-.38:-.35)
        capture.roll = clamp(capture.roll,-.14,.14)
        capture.hip.x = clamp(capture.hip.x,-.085,.095)+.035-.075*release
        capture.hip.z = clamp(capture.hip.z,-.055,.07)
        capture.hip.y = clamp(capture.hip.y,.655,.79)-.025*capture.nearContact
        capture.rightPole.lerp(v(.72,-.68,.34),.48).normalize()
        if(hookStroke) capture.rightPole.lerp(hand<0 ? v(1,-.48,0) : v(.82,-.55,.16+.85*(1-smooth(strikeTime,-.13,-.025))),1-smooth(Math.abs(strikeTime),.12,.26)).normalize()
      }
      const hip = capture.hip.clone().add(captureShift)
      if (stance===1 && hand===1) {
        // Bring the playing shoulder forward without sliding both feet.
        const reachWeight = serving ? capture.nearContact : 1-smooth(age,.045,.235)
        hip.x -= .18*reachWeight
        hip.z -= .14*reachWeight
      }
      const conceal = stance===2 && style?.headGap != null
      if(conceal && !style.hidden) {
        // Preserve the filmed crouch; the final visibility constraint is
        // resolved using the actual collar and neck after skeleton solving.
        hip.z += capture.nearContact*.045
      }
      hip.y = clamp(hip.y, .49, stance === 0 ? .80 : .89)
      body.position.lerp(hip,blend)
      body.rotation.x = mix(body.rotation.x, stance === 0 ? clamp(capture.lean, -.82, -.20) : capture.lean, blend)
      body.rotation.y = mix(body.rotation.y,capture.shoulderYaw,blend)
      body.rotation.z = mix(body.rotation.z,capture.roll,blend)
      hipYaw = mix(hipYaw,capture.hipYaw,blend)
      elbowPole.lerp(capture.rightPole,hookStroke ? mix(captureArm,blend,1-smooth(Math.abs(strikeTime),.125,.21)) : captureArm).normalize()
    }
    if (hookPrep) {
      body.position.lerp(v(-.07,.74-.035*wind,.09),hookPrep)
      body.rotation.x = mix(body.rotation.x,-.36-.10*wind,hookPrep)
      body.rotation.y = mix(body.rotation.y,-.68-.09*wind,hookPrep)
      body.rotation.z = mix(body.rotation.z,-.045,hookPrep)
      hipYaw = mix(hipYaw,-.48,hookPrep)
      elbowPole.lerp(v(.78,-.62,.25).normalize(),hookPrep).normalize()
      const readyRacket = measuredRacket(v(.36,.35,-.86).normalize(),plan?.top??0,plan?.side??0)
      capturedOrientation = capturedOrientation
        ? capturedOrientation.slerp(readyRacket,hookPrep)
        : readyRacket
    }
    if (pose) {
      body.position.addScaledVector(pose.shift, pose.weight)
      body.rotation.z += (pose.roll ?? 0) * pose.weight
      hipYaw = mix(hipYaw, pose.hips, pose.weight)
      body.rotation.y = mix(body.rotation.y, pose.shoulders - 0.25 * pivoting - 0.17 * extension, pose.weight)
      body.rotation.x = mix(body.rotation.x, pose.lean, pose.weight)
      elbowPole.lerp(pose.elbow, pose.armWeight * 0.74)
    }
    if (fall) {
      body.position.y -= 0.37 * fall
      body.position.x -= 0.16 * fall
      body.rotation.z += 0.70 * fall
      body.rotation.x -= 0.32 * fall
    }
    const neutral = serving ? 0 : T.MathUtils.smoothstep(age, 0.08, 0.33) * (1 - clamp(wind * 3, 0, 1))
    const gaze = clamp(Math.atan2(ball.y - 1.43, Math.max(0.53, distance)) * 0.62, -0.37, 0.49)
    const tracking = clamp((p.x - ball.x) * side * 0.54 - body.rotation.y, -1.1, 1.1)
    const profile = serve?.profile ? stand : 0
    head.rotation.set(
      -body.rotation.x + gaze * 0.77 - profile * (1 - toss) * 0.15,
      mix(tracking, 0.19 + toss * 0.37, profile),
      -0.48 * body.rotation.z,
      'YXZ',
    )
    for (const o of standard) o.visible = !first
    pelvis.position.copy(body.position)
    pelvis.position.y -= 0.045
    pelvis.rotation.y = hipYaw
    for (const l of limbs) {
      const s = l.s,
        cycle = Math.sin(phase) * s * speed,
        lift = Math.max(0, Math.cos(phase) * s) * speed
      const lateral = clamp(p.vx * side, -1, 1),
        forward = clamp(p.vz * side, -1, 1)
      const ax =
        s * (stanceWidth(track) / 2 - 0.402 * crossing) +
        cycle * (p.cross ? 0.12 : 0.138) * lateral * (1 - crossing) +
        extension * (s === 1 ? 0.225 : -0.087)
      const ankle = v(
        ax,
        0.108 +
          0.112 * lift * (1 - crossing) +
          0.125 * crossing * (s * lateral < 0 ? 1 : 0) +
          (s < 0 ? 0.089 * extension : 0),
        s * ((serving ? [0.178, -0.084, 0.08, 0.14][kind] : compact ? 0.064 : 0.121) - 0.235 * shortStep) +
          cycle * (0.206 * forward + 0.105 * Math.abs(lateral)) * (1 - crossing) +
          0.17 * s * lateral * crossing -
          0.114 * s * push +
          0.11 * pivoting * s,
      )
      if (serve) {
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
        const step = smooth(strikeTime-(s<0?.063:0),.048,.28)
        const width = hookStroke ? .30 : .035
        const foot = v(s*width,.108,s*(hookStroke?.195:.283))
        ankle.lerp(foot,1-step)
        ankle.y += .049*Math.sin(PI*step)
        const turn = (hookStroke?-.52:-1.21)*(1-step)
        l.kneePole = v(.38*s,0,-1).applyAxisAngle(up,turn)
      } else if (capture) {
        const foot = capture.legs[s===1?1:0].foot.clone().add(v(captureShift.x, 0, captureShift.z))
        foot.y = Math.max(.108,foot.y)
        ankle.lerp(foot,capture.recovery)
        l.kneePole = capture.legs[s===1?1:0].pole.clone()
      } else l.kneePole = null
      if(hookPrep) {
        ankle.lerp(v(s*.32,.108,s===1?.17:-.14),hookPrep)
        const pole=v(s*.24,0,-1).normalize()
        l.kneePole=(l.kneePole??pole).clone().lerp(pole,hookPrep)
      }
      const footTurn = (serve?.stance ?? 0) * stand
      const hip = v(0.105 * s, 0.015, 0)
        .applyAxisAngle(up, hipYaw)
        .add(body.position)
      const k = joint(hip, ankle, 0.455, 0.439, l.kneePole?.clone() ?? v(0.31 * s, 0, -1).applyAxisAngle(up, footTurn))
      l.shoe.position.copy(ankle)
      l.shoe.rotation.y = -s * 0.27 + footTurn
      if(guided) l.shoe.rotation.y = -s*.27+(hookStroke?-.52:-1.21)*(1-smooth(strikeTime,.06,.3))
      else if(capture) l.shoe.rotation.y = mix(l.shoe.rotation.y,capture.legs[s===1?1:0].yaw,capture.recovery*.82)

      l.shade.position.set(ankle.x, 0.004, ankle.z)
      if (!rig && !first) l.drawLeg(hip, k)
      const a = v(s * 0.195, 0.438, 0)
        .applyEuler(body.rotation)
        .add(body.position)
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
      if (capture && s < 0) {
        const free = capture.free.clone().add(captureShift)
        if(guided) {
          // Withdraw the tossing hand clear of the forward swing.
          const clear = smooth(capture.elapsed,hookStroke?-.40:-.21,.015)
          const guide = v(styles[hookStroke?2:0].offset,1.27,-.46)
            .lerp(v(hookStroke?-.34:.01,1.04,-.43),clear)
          free.sub(guide).clampLength(0,.24).multiplyScalar(.52).add(guide)
        }
        h.lerp(free,capture.recovery)
        // The ball starts in the open palm, then follows independent physics.
        if(serving && (ball.vy>=0 && toss<.22)) {
          const release = 1-T.MathUtils.smoothstep(toss,0,.22)
          h.lerp(v((ball.x-p.x)*side,ball.y-.041,(ball.z-p.z)*side),release)
        }
        l.pole.lerp(capture.leftPole,capture.recovery).normalize()
      }
      if(hookPrep && s<0) {
        const palm = v((ball.x-p.x)*side,ball.y-.041,(ball.z-p.z)*side)
        h.lerp(palm,hookPrep)
        l.pole.lerp(v(-.76,-.58,-.32).normalize(),hookPrep).normalize()
      }
      if (!serving && s === 1 && p.grip === -1)
        h = v(-0.11 - 0.055 * wind, 1.09 - wind * 0.13, -0.49 + 0.186 * wind)
      if (pose && s < 0) {
        h.addScaledVector(pose.free, pose.weight)
        h.x -= 0.13 * pose.shoulders * pose.weight
        h.z += 0.068 * pose.shoulders * pose.weight
        if (pose.balance) {
          const blend = pose.weight * pose.balanceWeight
          h.lerp(pose.balance.clone().add(body.position), blend)
          l.pole.addScaledVector(pose.freePole, blend)
        }
      }
      if (first && s === 1 && !serve) h.z -= 0.055
      if (s === 1) {
        const hand = serving ? serve.hand : p.grip
        const face = soft || chop ? 0.91 : loop ? -0.31 : -0.12
        bat.quaternion.copy(
          racket(
            hand,
            mix(-0.12, face, weight),
            hand * mix(0.69, 0.24, weight) + follow * (flick ? 1.05 : 0.39),
            0.16 - 0.49 * wind + follow * 0.46,
          ),
        )
        if (neutral) {
          h.lerp(
            v(compact ? 0.075 : 0.16, compact ? 0.972 : 1.037, first ? -0.55 : compact ? -0.432 : -0.516),
            neutral,
          )
          bat.quaternion.slerp(new T.Quaternion().setFromEuler(new T.Euler(-0.23, 1.32, -0.92)), neutral)
        }
        if (serve) bat.quaternion.slerp(serve.orientation, serve.weight)
        if (serve && (serving ? kind : swing.kind)===1 && hand>0) {
          const style = serving ? plan : swing
          bat.quaternion.slerp(racket(1,faceAngle(style?.top??0),1.92,.02),serve.approach*serve.weight)
        }
        if (capturedOrientation) bat.quaternion.slerp(capturedOrientation,capture.recovery)
        if (pose) bat.quaternion.slerp(pose.orientation, pose.armWeight)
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
          bat.rotateOnWorldAxis(v(1, 0, 0), -y * 0.22)
        }
        const blend =
          meeting > .94 || p !== lastPlayer || previousView !== first || age < 0.046
            ? 1
            : 1 -
              Math.exp(-(34 + 150 * (serve?.approach ?? 0) + 85 * anticipation) * Math.max(0, t - lastTime))
        bat.quaternion.copy(lastOrientation.slerp(bat.quaternion, blend))
        lastTime = t
        lastPlayer = p
        previousView = first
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
          const wrist = capture.wrist.clone().add(captureShift).sub(wristOffset.clone().applyQuaternion(bat.quaternion))
          if(guided && serve && hand>0) {
            // Register a single continuous arc to the actual contact.
            // In the mirrored hook, the elbow stays out while the hand
            // sweeps from the right hip across the front of the body.
            const pull = 1-smooth(strikeTime,-.19,.012)
            const finish = smooth(strikeTime,-.012,hookStroke?.17:.14)
            const guide = v(styles[hookStroke?2:0].offset,serving?1.135:swing.y,-.46)
            guide.addScaledVector(hookStroke?v(.37,-.12,.29):v(.12,.11,.52),pull)
            guide.addScaledVector(hookStroke?v(-.39,.08,-.12):v(-.24,-.035,-.14),finish)
            guide.sub(off)
            wrist.sub(guide).clampLength(0,.21).multiplyScalar(hookStroke?.48:.64).add(guide)
          }
          h.lerp(wrist,captureArm)
          if (serve) {
            const point = serve.centre.clone()
            if(guided && hand>0) {
              point.set(styles[hookStroke?2:0].offset,serving?1.135:swing.y,-.46)
              point.x += (hookStroke?-2.10:-1.65)*strikeTime
              point.z -= (hookStroke?.72:1.3)*strikeTime
              point.y += clamp((serving?plan:swing)?.top/160 || 0,-1,1)*strikeTime
            }
            h.lerp(point.sub(off).sub(v(0,0,-hand*contactRadius).applyQuaternion(bat.quaternion)),capture.nearContact*serve.weight)
          }
        }
        if(hookPrep) {
          const readyWrist=v(.50+.045*wind,.97+.025*wind,.035+.105*wind)
            .sub(wristOffset.clone().applyQuaternion(bat.quaternion))
          h.lerp(readyWrist,hookPrep)
        }
        if (pose) h.lerp(pose.target.clone().sub(off), pose.armWeight)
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
          const seat = hit && !hit.tracking ? 1-smooth(Math.abs(time),0,.075) : 0
          if (seat) h.addScaledVector(v(0,0,hit.hand).applyQuaternion(bat.quaternion),contactRadius*seat)
        }
        h.copy(lastGrip.lerp(h, blend))
        bat.position.copy(h)
        h.add(wristOffset.clone().applyQuaternion(bat.quaternion))
      }
      if (s < 0)
        h.add(v(0, 0, 0.04).applyEuler(new T.Euler(0, serving ? (kind === 1 ? 0.32 : -0.94) : -0.32, 0)))
      const measuredPole = capture ? (s===1?elbowPole:l.pole).clone() : v(s*.59,-1,.42)
      const e = first && !capture ? v(0.3 * s, 0.885, 0.07) : joint(a, h, 0.303, 0.274, measuredPole)
      if (first) l.forearm.mesh.visible = l.cuff.mesh.visible = s > 0 || serving
      if (!rig || first) l.drawArm(a, e, h)
      l.hand.position.copy(h)
      if (s < 0) {
        l.hand.children[0].visible = serving
        l.hand.children[1].visible = !serving
        l.hand.rotation.set(
          serving ? 0 : 0.14,
          serving ? (kind === 1 ? 0.32 : -0.94) : -0.32,
          serving ? 0 : -1.58,
        )
        l.hand.position.sub(v(0, 0, 0.04).applyEuler(l.hand.rotation))
      }
      if (first && s < 0) l.hand.visible = serving
    }
    rig?.(body, head, limbs, hipYaw, elbowPole, first)
    if (!first) {
      const left = limbs[0].shoulder.position,
        right = limbs[1].shoulder.position
      // Solve the obscuring position through the entire crouched torso,
      // then re-solve both arms and both legs. The neck length never changes.
      // The receiver's line of sight is along the player's -Z axis.
      const meta = serving ? plan : swing
      const hook = capture && (serving ? kind : swing.kind) === 2
      const defaultNeck = v(0,compact?.186:.206,-.04).applyQuaternion(body.quaternion)
      const neckOffset = capture ? defaultNeck.clone().lerp(
        capture.neck.clone().multiplyScalar(defaultNeck.length()),capture.recovery*(1-hookPrep)
      ).setLength(defaultNeck.length()) : defaultNeck
      if (rig && hook && meta?.headGap != null && Math.abs(strikeTime)<.22) {
        const collar = left.clone().lerp(right,.5)
        const actual = collar.clone().add(neckOffset)
        const contact = v(styles[2].offset,serving ? 1.135 : swing.y,-.46)
        let correction
        if(meta.hidden) {
          // The front of the head covers the ball, leaving the shoulder
          // behind the wrist so the elbow cannot collapse or invert.
          correction = contact.clone().sub(actual)
          correction.z = contact.z+.19-collar.z
        } else {
          // Leave a visual gap and keep the torso on the player's side of
          // the ball so the open forehand contact is visible to the receiver.
          correction = v(Math.max(0,contact.x+Math.max(.14,meta.headGap)-actual.x),0,
            Math.max(0,contact.z+.13-collar.z))
        }
        body.position.addScaledVector(correction.clampLength(0,.25),1-smooth(Math.abs(strikeTime),.025,.22))
        body.position.y = Math.max(.52,body.position.y)
        pelvis.position.copy(body.position)
        pelvis.position.y -= .045
        rig(body,head,limbs,hipYaw,elbowPole,first)
      }
      dress(body, hipYaw, left, right, track)
      // Anchor the neck at the actual collar, including shoulder protraction.
      chest.lerpVectors(left, right, 0.5)
      if(pose) neckOffset.x+=(pose.headOffset??0)*(pose.weight??0)*.54
      const headCentre = neckOffset.add(chest)
      neck(chest,headCentre)
      head.position.copy(headCentre).sub(body.position).applyQuaternion(body.quaternion.clone().invert())
    }
    // First-person serving uses the same filmed torso and neck, while
    // keeping a forward-facing camera rather than inheriting rapid head yaw.
    if(capture && first) {
      const collar = v(0,.438,0).applyQuaternion(body.quaternion).add(body.position)
      const direction = capture.neck.clone().lerp(v(0,1,-.16).normalize(),hookPrep).normalize()
      const eyes = collar.addScaledVector(direction,.19).add(v(0,0,-.045))
      return {eyes:eyes.applyQuaternion(root.quaternion).add(root.position), blend:capture.recovery}
    }
  }
}
