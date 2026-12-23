import * as T from 'three'
import { clamp, mix } from './physics.js'
import { styles, zone } from './motion.js'
const smooth = T.MathUtils.smoothstep
const v = (...xyz) => new T.Vector3(...xyz)
const pi = Math.PI

// Local Y runs along the handle. Roll the gripped bat around that axis
// to change rubber, then tilt the face independently of the blade tip.
export function racket(hand, opening, azimuth, tip) {
  const q = new T.Quaternion().setFromEuler(new T.Euler(opening, azimuth, hand * (tip - pi / 2), 'YXZ'))
  if (hand < 0) q.multiply(new T.Quaternion().setFromAxisAngle(v(0, 1, 0), pi))
  return q
}
export function faceAngle(top) {
  return top < 0 ? 1.23 * smooth(-top, 4, 98) : -0.32 * smooth(top, 4, 112)
}

// All targets are racket centres in the server's facing frame, in metres.
// Release the non-playing arm on the toss. The stroke remains steerable
// through the descent, including when an early click is being assisted.
export function servicePose(kind, plan, wind, ball, toss, swing, age) {
  const live = !swing
  if (!live && age >= 0.39) return null
  const style = styles[kind]
  const profile = kind === 0
  const { hand = style.hand, top = 0, side = 0, power = 0.25 } = live ? (plan ?? {}) : swing
  const bh = hand < 0,
    hook = kind === 2 && !bh,
    axe = kind === 3 && !bh
  const loading = clamp(wind, 0, 1)
  const remaining = (ball.vy + Math.sqrt(Math.max(0, ball.vy ** 2 + 19.62 * (ball.y - zone.ideal)))) / 9.81
  const approach = live ? (ball.vy < 0 ? 1 - smooth(remaining, 0, 0.145) : 0) : 1
  const time = live ? 0 : age
  const stand = 1 - smooth(time, 0.008, 0.235)
  const weight = 1 - smooth(time, 0.108, 0.39)
  const follow = Math.sin(clamp(time / (0.315 - 0.06 * power), 0, 1) * pi)
  const horizontal = clamp(side / 100, -1, 1)
  const vertical = clamp(top / 122, -1, 1)
  const open = faceAngle(top)
  // The hook starts by the ribs, elbow close. Sweep the forearm out and
  // forward with a small change in azimuth, never fold the wrist down.
  const change = hand !== style.hand
  const windup = change
    ? bh
      ? profile
        ? v(0.338 - 0.055 * loading, 1.065, -0.19 + 0.1 * loading)
        : v(0.115 - 0.05 * loading, 1.14, -0.35 + 0.06 * loading)
      : v(0.36 + 0.07 * loading, 1.08, -0.29 + 0.08 * loading)
    : bh
      ? v(-0.338 - 0.102 * loading, 0.984 + 0.036 * loading, -0.4 + 0.117 * loading)
      : hook
        ? v(0.35 + 0.055 * loading, 1.28 + 0.085 * loading, 0.012 + 0.07 * loading)
        : axe
          ? v(0.568 + 0.04 * loading, 1.362 + 0.218 * loading, -0.215 + 0.115 * loading)
          : v(0.573 + 0.082 * loading, 1.035 + 0.108 * loading, -0.152 + 0.24 * loading)
  windup.y -= vertical * 0.082
  const target = v(style.offset, live ? zone.ideal : swing.y, -0.46)
  const centre = windup.lerp(target, approach)
  centre.x += follow * (change ? 0.34 : 1) * ((hook ? 0.26 : bh ? 0.225 : -0.215) + horizontal * 0.127)
  centre.y += follow * (vertical * 0.188 + (axe ? -0.103 : 0.016))
  centre.z -= follow * (0.079 + 0.07 * power)
  const startYaw = bh ? (profile ? -1.26 : -0.59) : hook ? 1.17 : axe ? 0.58 : change ? 0.96 : 0.51
  const yaw =
    mix(startYaw, hand * (change ? 1.17 : hook ? 1.08 : 0.82) + horizontal * 0.14, approach) +
    follow * (hook ? -0.25 : hand * 0.38)
  const pitch = mix(open * 0.77, open, approach) + follow * 0.07
  const tip =
    mix(
      bh ? 0.225 : hook ? 0.45 : axe ? 0.9 : change ? 0.14 : -0.23,
      bh || change ? 0.26 : 0.015,
      approach,
    ) +
    follow * 0.12
  const firstTurn = change ? (bh ? 0.04 : -0.26) : style.yaw + (bh ? 0.14 : -0.1) * loading
  const finalTurn = bh ? 0.28 : change ? 0.155 : hook ? -0.08 : -0.25
  // Local +X is across the end line and -Z is the opponent. Keep the
  // left shoulder down the table until impact, even on a backhand serve.
  const coil = loading * (1 - approach) * (bh ? 0.35 : 1)
  const pivot = profile ? style.yaw - 0.125 * coil : mix(firstTurn, finalTurn, approach)
  const lateral = profile ? (bh ? 0.065 : -0.025) : change ? (bh ? 0.152 : -0.26) : 0
  const free = v(style.offset - (kind === 1 ? -0.016 : 0.045), 1.093 + 0.165 * toss, -0.431 + 0.04 * toss)
  free.lerp(
    v(kind === 0 ? 0.04 : -0.274, 1.08, -0.31),
    live ? (ball.vy < 0 ? 1 : smooth(toss, 0.18, 0.97)) : 1,
  )
  return {
    approach,
    hand,
    centre,
    free,
    weight,
    stand,
    profile,
    orientation: racket(hand, pitch, yaw, tip),
    yaw: pivot,
    hips: profile ? style.yaw - 0.055 * coil : pivot * 0.82,
    depth: profile ? -0.038 - 0.048 * approach : hook ? -0.02 - 0.13 * approach : 0.094,
    x: lateral + 0.041 * loading * hand * (1 - approach),
    height: (kind === 1 ? 0.67 : hook ? mix(0.718, 0.63, approach) : 0.732) - loading * 0.026 * (1 - approach),
    lean: kind === 1 ? -0.65 : hook ? mix(-0.42, -0.94, approach) : -0.552,
    pole: hook ? v(0.15, -0.82, 0.58) : bh ? v(0.44, -1, -0.26) : v(0.12, -1, 0.18),
    stance: profile ? style.yaw : kind === 1 ? 0.16 : kind === 2 ? -0.33 : -0.52,
    width: profile ? 0.4 : kind === 1 ? 0.368 : 0.316,
  }
}

// The hip turns first, then the shoulders, then the forearm. Keep a
// compact drive in front of the chest. A loop loads lower and finishes higher.
export function rallyPath(pose, hit, age, dx, depth) {
  const { hand, power = 0.45, label = '' } = hit
  const drive = label === '正手攻球'
  const loop = /拉|弧圈|扑正手|倒地爆冲/.test(label) && !label.includes('拧')
  const fore = hand === 1
  const load = 1 - clamp(1 + age / 0.157, 0, 1) ** 2
  const hip = smooth(age, -0.16, 0.054)
  const torso = smooth(age, -0.12, 0.091)
  const end = 1 - (1 - clamp(age / (loop ? 0.177 : 0.137), 0, 1)) ** 2
  const ready = v(0.205, 1.102, -0.57)
  const point = v(dx, hit.y, -depth)
  const base = point.clone().add(pose.path)
  let back, finish
  if (fore) {
    back = v(
      0.5 + power * 0.139,
      Math.max(0.68, hit.y - (loop ? 0.16 + 0.16 * power : 0.075)),
      -0.24 + 0.255 * power,
    )
    finish = v(loop ? -0.028 : 0.059, clamp(hit.y + (loop ? 0.427 : 0.268), loop ? 1.31 : 1.19, 1.59), -0.542)
  } else {
    back = v(-0.1 - 0.096 * power, Math.max(0.755, hit.y - 0.164), -0.423 + 0.124 * power)
    finish = v(0.221, hit.y + (loop ? 0.34 : 0.196), -0.605)
  }
  const curve = age < 0 ? point.lerp(back, load) : point.lerp(finish, end)
  curve.z -= Math.sin(pi * end) * 0.078
  pose.path.copy(curve.lerp(base, 0.19)).sub(v(dx, hit.y, -depth))
  const recover = smooth(age, loop ? 0.181 : 0.146, loop ? 0.351 : 0.318)
  pose.path.lerp(ready.sub(v(dx, hit.y, -depth)), recover)
  pose.armWeight = pose.weight
  if (fore) {
    const amplitude = loop ? 1.16 : 1
    pose.hips = mix(pose.hips, (-0.47 + 0.74 * hip) * amplitude, 0.84)
    pose.shoulders = mix(pose.shoulders, (-0.69 + 1.17 * torso) * amplitude, 0.86)
    pose.shift.x = mix(pose.shift.x, (0.102 - 0.2 * hip) * amplitude, 0.85)
    pose.shift.y = loop ? -0.079 * load + 0.015 * end : -0.022 * load
    pose.shift.z -= 0.032 * hip
    pose.elbow.lerp(v(0.235, -0.95, 0.245), 0.65)
  }
  const opening = loop ? -0.315 : drive ? -0.184 : -0.105
  const angle = hand * (0.28 + 0.41 * load + 0.54 * end)
  const tip = -0.25 * load + (loop ? 0.64 : 0.42) * end
  pose.orientation.slerp(racket(hand, opening, angle, tip), 0.84)
}

// Backhand flick, viewed from the player's end (+Z points back at the player).
// The elbow leads over the table. Hold the blade tucked inside the wrist,
// then uncurl it across the ball before extending the forearm to the right.
export function bananaFlickPath(pose, hit, age, dx, depth, track) {
  const { y, power = 0.55 } = hit
  const compact = track < 0
  const reach = smooth(depth, 0.38, 0.79)
  const load = 1 - clamp(1 + age / 0.106, 0, 1) ** 2
  const u = clamp(age / 0.15, 0, 1)
  const sweep = u * (0.72 + u * (1.56 - 1.28 * u))
  const recover = smooth(age, 0.141, 0.329)
  const turn = smooth(age, -0.08, 0.122)
  const point = v(dx, y, -depth)
  const tuck = v(
    -0.067 + 0.53 * (dx + 0.15),
    clamp(y - 0.094, 0.858, 1.05),
    -mix(0.305, 0.514, reach),
  )
  const finish = v(
    0.408 + 0.16 * power + 0.25 * (dx + 0.15) - (compact ? 0.043 : 0),
    clamp(y + 0.248 + 0.128 * power, 1.15, 1.46),
    -0.742 - 0.084 * reach,
  )
  const center = point.clone().lerp(tuck, load).lerp(finish, sweep)
  // Round the bottom of the arc just before contact, keeping the rubber
  // above the table and the contact point fixed at age zero.
  center.x -= 0.074 * Math.sin(pi * load)
  center.y += 0.057 * Math.sin(pi * sweep)
  center.z -= 0.112 * Math.sin(pi * sweep)
  center.lerp(v(compact ? 0.1 : 0.15, compact ? 0.99 : 1.04, -0.53), recover)
  pose.path.copy(center.sub(point))
  const release = 1 - (1 - u) ** 2
  const yaw = 0.065 + 1.02 * load - 0.99 * release
  const tip = -0.33 + 0.09 * load + 1.26 * sweep
  pose.orientation.copy(racket(-1, -0.19 - 0.23 * load - 0.14 * sweep, yaw, tip))

  pose.raisedElbow = true
  pose.elbow.set(1.05, 0.6, -0.95).lerp(v(0.18, -1, -0.18), sweep).normalize()
  pose.weight = smooth(age, -0.32, -0.164) * (1 - recover)
  pose.armWeight = pose.weight
  pose.shoulders = 0.315 - 0.56 * turn
  pose.hips = 0.144 - 0.25 * smooth(age, -0.127, 0.078)
  pose.roll = 0.044 - 0.09 * turn
  pose.lean = (compact ? -0.59 : -0.54) - 0.15 * reach + 0.136 * turn
  pose.shift.set(0.34 * (dx + 0.15) - 0.025 * load, -0.052 + 0.053 * turn, 0.065 - 0.119 * reach)
  pose.balance = v(-0.26 - 0.18 * turn, 0.385, -0.459 + 0.28 * turn)
  pose.balanceWeight = 1
  pose.freePole = v(-0.39, 0.22, 0.22)
}

// Specialist strokes keep the filmed stance but have their own racket
// path. The training video does not provide isolated samples of these.
export function shortAndDefensivePath(pose, hit, age, dx, depth, track) {
  const { hand, label, y } = hit
  const fore = hand===1, compact = track<0
  const chop = label==='削球'
  const push = /摆短|劈长|搓球/.test(label)
  const flick = label.includes('挑打')
  const smash = label.includes('扣杀')
  const jumpSmash = label === '大力扣杀'
  const lob = label==='放高球'
  const scoop = lob && y <= 0.485
  const block = label.includes('挡球')
  const brush = label==='摆短' ? .055 : label==='劈长' ? .215 : .13
  const rise = flick ? .24 : lob ? .4 : block ? .065 : 0
  const point = v(dx,y,-depth)
  const load = 1-clamp(1+age/(block?.096:chop?.195:.145),0,1)**2
  const follow = 1-(1-clamp(age/(block?.103:chop?.204:.148),0,1))**2
  const recover = smooth(age,block?.08:.155,block?.255:.343)
  const end = follow*(1-recover)
  const reach = smooth(depth,.46,.78)
  const back = v(
    fore ? .42 : -.15,
    y+(chop?.34:push?.085:smash?.16:lob?-.24:flick?-.095:-.04),
    -Math.max(fore?.19:.37,depth-(block?.095:push?.19:.35))
  )
  if (flick) back.x -= .08*hand
  if (scoop) back.y = Math.max(0.14, y - 0.075)
  if (block) back.x = mix(back.x,dx,.69)
  if (smash) {
    // On the backhand the elbow stays in front and the wrist loads by
    // the left shoulder, not behind the right side of the torso.
    if (jumpSmash) back.set(.59, Math.min(2.01, y + .36), .095)
    else if (fore) back.set(.55,Math.min(1.73,y+.22),.04)
    else back.set(-.235,Math.min(1.61,y+.128),-.345)
  }
  const finish = v(
    clamp(dx + (flick?.29:smash?-.38:chop?-.15:-.045)*hand,-.46,.57),
    chop ? Math.max(.634,y-.26) : y+(push?-.042:smash?-.38:rise),
    -Math.min(.725,depth+(push?brush:chop?.19:block?.055:.155))
  )
  if (jumpSmash) {
    finish.x -= .12
    finish.y -= .14
  }
  if(depth>.62) {
    finish.y = Math.max(.851,finish.y)
    back.y = Math.max(.855,back.y)
  }
  const center=age<0 ? point.clone().lerp(back,load) : point.clone().lerp(finish,follow)
  center.lerp(v(compact?.095:.145,compact?.99:1.04,-.53),recover)
  pose.path.copy(center.sub(point))
  const pitch = chop?.73:push?.89:flick?-.22:lob?.58:smash?-.36:-.11
  const tip = scoop ? -.83 + .26*load + .98*end :
    flick ? -.73*load+.59*end : (chop?.27:-.16)*load+(chop?-.38:.12)*end
  const yaw = .29+(fore?.44:.27)*load+(flick?1.13:.41)*end
  pose.orientation.copy(racket(hand,pitch+(flick?.45*load-.185*end:0),hand*yaw,tip))
  const turn = (fore?-1:1)*(load-end)
  pose.shoulders = turn*(smash?(fore?.86:.45):chop?.58:flick?.34:.18)-.075
  pose.hips = pose.shoulders*.58
  pose.roll = hand*(load-.45*end)*.09
  pose.shift.x = clamp(dx-(fore?.38:-.14),-.35,.35)*.32 + (load-end)*hand*(smash?.12:.043)
  pose.shift.y = -(chop?.105*end:smash?-.07:.036) - .058*reach
  pose.shift.z = -.12*reach-.052*end
  pose.lean = (compact?-.51:-.45) - .19*reach - .12*end + (smash?.19:0)
  pose.elbow.copy(fore?v(.47,-.94,.21):v(.92,-.39,-.46)).normalize()
  pose.free.clampLength(0,.13)
  pose.armWeight = pose.weight
}
