import { Vector3, MathUtils } from 'three'
import { clamp, mix } from './physics.js'
import { crouchTiming, serveHoldY } from './motion.js'
import { athlete, handedness } from './characters.js'
import { myServe, seatCode, serverKey } from './doubles.js'
import { replayTiming, reviewLimit } from './review.js'

const $ = id => document.getElementById(id)
const projected = new Vector3()

export function reviewHud(g, set) {
  const r = g.review
  const d = g.doubles
  const receiver = d && (d.server + 1) % 4
  // A seat always receives from its predecessor, even when the lead
  // opponent changes between the toss and an appeal.
  const limit = reviewLimit(d ? d.athleteIds[(d.seat + 3) % 4] : g.rivalId, g.career)
  const live = g.phase === 'toss' || (g.phase === 'play' && g.rally === 1)
  const button = $('challengeServe')
  button.toggleAttribute('hidden', !g.canChallengeServe)
  if (!button.hidden) {
    set('challengeAction', r ? '提出异议' : '质疑发球遮挡')
    set('reviewLeft', g.credits[0] + ' / ' + limit)
  }
  const watchingServe = d && d.seat !== d.server && d.seat !== receiver
  $('serveCards').toggleAttribute('hidden', !!g.spectating || !g.hookRules || !!g.timeout ||
    (!!d && !!r) || (watchingServe && !g.reviewQueued) || !(live || g.phase === 'ready') || !button.hidden)
  if (!$('serveCards').hidden) {
    set('serveCards', g.reviewQueued ? (d ? seatCode(receiver) : '') + '已申请鹰眼 · 等待触球' :
      d ? '你的剩余质疑　' + g.credits[0] + ' / ' + limit :
      '剩余质疑　我方 ' + g.credits[0] + '　对方 ' + g.credits[1])
  }
  $('serveCall').toggleAttribute('hidden', !r || r.stage === 'replay')
  const replay = r?.stage === 'replay'
  $('reviewPanel').toggleAttribute('hidden', !replay)
  document.body.classList.toggle('reviewing', replay)
  if (!r) return
  if (!replay) {
    const mine = !g.spectating && myServe(g)
    const left = d ? g.reviewCredits[d.server] : g.credits[mine ? 0 : 1]
    const resume = r.stage === 'resume'
    set('callTitle', resume ? '继续比赛' : '裁判判罚 · 遮挡发球')
    set('callInfo', resume ? (d ? seatCode(receiver) + ' 准备接发' : mine ? '对方准备接发' : '准备接发') :
      !left ? '发球方已用完质疑次数' : mine ? '按空格申请鹰眼复核' : d ? '等待 ' + seatCode(d.server) + ' 确认' : '等待发球方确认')
    $('callTime').style.transform = 'scaleX(' + Math.max(0, 1 - r.age / r.duration) + ')'
    return
  }
  const mine = (g.server === 1) === r.appeal
  const seat = d && (r.appeal ? d.server : receiver)
  const who = d ? seatCode(seat) : mine ? '我方' : '对方'
  const { contact, verdict, end } = replayTiming
  const result = r.age >= verdict
  const success = r.hidden !== r.appeal
  const remaining = (d ? g.reviewCredits[seat] : g.credits[mine ? 0 : 1]) - (success ? 0 : 1)
  set('reviewBy', who + (r.appeal ? '申诉' : '质疑'))
  set('reviewAngle', r.age < 1 && !g.launch.captainHook ? '侧面慢放' : r.age < contact ? '接发视角' : '触球定格')
  const verdictText = !r.hidden ? (g.launch.captainHook ? '未判遮挡' : '未见遮挡')
    : g.launch.coverage < 1 ? '确认遮挡 · 部分球体' : '确认遮挡'
  set('reviewTitle', result ? verdictText : '发球可见性复核')
  set('reviewDetail', result ?
    (r.hidden ? (r.appeal ? '维持原判' : '接发方得分') : (r.appeal ? '撤销判罚 · 重发' : '继续接发')) +
    '　·　' + who + (success ? '保留次数' : '剩余 ' + remaining + ' 次')
    : '观察发球方头部与球的位置')
  $('reviewPanel').dataset.result = !result ? '' : r.hidden ? 'fault' : 'legal'
  $('reviewProgress').style.transform = 'scaleX(' + Math.min(1, r.age / end) + ')'
}

// Reconstruct the actual parabola and replay the captured stroke on the same
// player rig. Neither the game ball nor either live swing is rewound.
export function drawReview(g, camera, ball, drawPlayer, profile, reduced, screenHeight) {
  const { launch, server: s, review: r, doubles: d } = g
  const equipment = d ? d.equipment[d.server] : s === 1 ? g.equipment : g.rivalEquipment
  if (d) profile = athlete(d.athleteIds[d.server], equipment)
  const hit = g[serverKey(g)].swing
  const u = Math.min(1, r.age / replayTiming.contact)
  const time = launch.contactTime * u
  const tossing = u < 1
  const originY = launch.originY ?? serveHoldY
  const b = { ...hit, originY, vx: 0, vz: 0, vy: launch.velocity - 9.81 * time }
  if (tossing) b.y = originY + time * (launch.velocity - 4.905 * time)
  const depth = launch.crouch ?? 0
  const p = { x: hit.originX, z: hit.originZ, vx: 0, vz: 0, phase: 0, grip: hit.hand,
    crouch: launch.rising ? Math.max(0, depth - time / crouchTiming.rise) : depth,
    swing: tossing ? null : hit, wind: tossing ? launch.wind : 0 }
  const plan = { ...launch.stroke, phase: 'toss', hook: launch.hook, contactY: hit.y }
  drawPlayer(p, b, hit.time - (launch.contactTime - time), false, tossing,
    clamp((b.y - originY) / launch.height, 0, 1), launch.kind, launch.draw ?? launch.charge,
    plan, null, null, profile.track, profile.id, null, equipment)
  ball.position.set(b.x, b.y, b.z)
  const zoom = reduced ? 1 : MathUtils.smoothstep(r.age, 0.77, 1.49)
  const dir = handedness(profile.id)
  // For the captain's hook only the lens zooms. The entire replay uses
  // the receiver's eye at contact, rotated into the local seat's court.
  const eye = launch.eye
  const view = launch.captainHook ? 1 : zoom
  camera.position.set(
    mix(hit.x + s * dir * 1.76, eye.x * s, view),
    mix(1.51, eye.y, view),
    mix(hit.z - s * 2.35, eye.z * s, view),
  )
  camera.lookAt(mix((p.x + b.x) / 2, b.x, zoom), mix(1.23 + (b.y - serveHoldY) * 0.55, b.y + 0.03, zoom), b.z)
  // Crop without dollying closer, which changes parallax.
  const closeup = 2 * Math.atan(0.35 / camera.position.distanceTo(ball.position)) * 180 / Math.PI
  camera.fov = mix(41 + launch.height * 10, closeup, zoom) * Math.max(1, Math.min(1.55, 0.95 / camera.aspect))
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  projected.copy(ball.position).project(camera)
  const ring = $('reviewBall')
  ring.style.left = 50 * (1 + projected.x) + '%'
  ring.style.top = 50 * (1 - projected.y) + '%'
  ring.style.width = Math.max(28, (screenHeight ?? innerHeight) * 0.033 / (camera.position.distanceTo(ball.position) *
    Math.tan(camera.fov * Math.PI / 360))) + 'px'
}
