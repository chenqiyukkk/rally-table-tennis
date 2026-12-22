import {createLessons,homeControls} from './coach.js'
import { serveCamera } from './service-motion.js'
import { playContact } from './contacts.js'
import * as T from 'three'
import { Game, technique } from './game.js'
import { multiplayer } from './online.js'
import { Tutorial, lessons } from './tutorial.js'
import { H, W, L, dt, clamp, mix } from './physics.js'
import { turnView, ViewMotion, styles, serviceStroke, tossHeight, zone, spinName } from './motion.js'
import { makeArena, mesh, shadow, material, PI } from './arena.js'
import { prepareStroke } from './capture.js'
import { makeAthlete } from './athlete.js'
import { courtPointer } from './pointer.js'
import { trainingBall, resetBall, spinBall, spinLens, contactEffect } from './feedback.js'
const $ = (id) => document.getElementById(id)
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(40, 1, 0.03, 42)
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
$('court').append(renderer.domElement)
function resize() {
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65, Math.sqrt(3600000 / (innerWidth * innerHeight))))
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
resize()
window.addEventListener('resize', resize)
makeArena(scene)
const human = makeAthlete(scene, false),
  ai = makeAthlete(scene, true)
const ball = trainingBall()
scene.add(ball)
const impact = contactEffect(scene)
// Keep a soft silhouette visible when the player's own body blocks the ball.
const through = mesh(
  ball.geometry,
  new T.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.86,
    depthFunc: T.GreaterDepth,
    depthWrite: false,
  }),
  scene,
)
through.renderOrder = 5
const shade = shadow(scene, 0.1, 0.1, 0.9)
const marker = mesh(new T.RingGeometry(0.063, 0.071, 40), material(0xd6ff66, true), scene)
marker.rotation.x = -PI / 2
const target = marker.clone()
target.scale.setScalar(0.71)
scene.add(target)
target.material = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.66 })
const trail = Array.from({ length: 13 }, (_, i) => {
  const dot = mesh(
    ball.geometry,
    new T.MeshBasicMaterial({
      color: 0xfff9d0,
      transparent: true,
      depthWrite: false,
      opacity: (1 - i / 13) * 0.33,
    }),
    scene,
  )
  dot.scale.setScalar(1 - i / 14)
  return dot
})
let muted = false,
  ctx
function unlock() {
  if (muted) return
  ctx ??= new AudioContext()
  if (ctx.state === 'suspended') ctx.resume()
}
function tone(freq, volume, length, type = 'sine', delay = 0) {
  if (!ctx || muted) return
  const t = ctx.currentTime + delay,
    osc = ctx.createOscillator(),
    gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  osc.frequency.exponentialRampToValueAtTime(freq * 0.83, t + length)
  gain.gain.setValueAtTime(volume, t)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(gain).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + length)
}
function event(name, val) {
  if (name === 'bat') {
    const swing = (game.receiver === -1 ? game.human : game.ai).swing
    const power = swing.power
    impact.hit(game.ball, power, val)
    if (ctx && !muted) playContact(ctx, val, game.ball.x, game.receiver === 1, swing)
  }
  if (name === 'bounce') {
    if (ctx && !muted) playContact(ctx, val, game.ball.x, game.ball.z < 0)
  }
  if (name === 'miss') tone(183, 0.05, 0.12, 'triangle')
  if (name === 'point') {
    if (game.localRank && game.phase === 'over') {
      pointer.leave()
      submitLocalRank(game)
    }
    tone(val > 0 ? 660 : 430, 0.13, 0.24)
    tone(val > 0 ? 990 : 290, 0.11, 0.26, 'sine', 0.107)
  }
  if (name === 'reset') {
    impact.clear()
    resetBall(ball)
    for (const dot of trail) dot.visible = false
  }
}
const solo = new Game(event),
  look = new ViewMotion()
let game = solo
// The profile is cosmetic and local, including in network matches.
const profileKey = 'rally.athlete'
const athleteChoices = document.querySelectorAll('[data-athlete-id]')
function selectAthlete(fan) {
  $('swapMotion').checked = fan
  $('myAthlete').textContent = fan ? '小橙' : '小蓝'
  $('theirAthlete').textContent = fan ? '小蓝' : '小橙'
  $('scoreboard').classList.toggle('fan', fan)
  for (const choice of athleteChoices)
    choice.setAttribute('aria-pressed', String((choice.dataset.athleteId === 'fan') === fan))
  try { localStorage.setItem(profileKey, fan ? 'fan' : 'ma') } catch {}
}
for (const choice of athleteChoices)
  choice.onclick = () => selectAthlete(choice.dataset.athleteId === 'fan')
$('swapMotion').onchange = () => selectAthlete($('swapMotion').checked)
try { selectAthlete(localStorage.getItem(profileKey) === 'fan') } catch {}

const sensitivity = $('sensitivity')
const sensitivityKey = 'rally.cameraSensitivity'
try {
  const saved = localStorage.getItem(sensitivityKey)
  if (saved !== null && Number(saved) >= 0 && Number(saved) <= 100) sensitivity.valueAsNumber = Number(saved)
} catch {
  // Local files can run in browsers with storage disabled.
}
function displaySensitivity() {
  $('sensitivityValue').value = sensitivity.value + '%'
}
displaySensitivity()
sensitivity.oninput = () => {
  displaySensitivity()
  try {
    localStorage.setItem(sensitivityKey, sensitivity.value)
  } catch {
    // The current session still uses the selected value.
  }
}
let first = false,
  paused = false,
  aimed = false,
  last = performance.now(),
  acc = 0
const pointer = courtPointer(
  $('court'),
  look,
  () => (aimed = true),
  () => menu(),
)
const set = (id, val) => {
  const e = $(id)
  if (e.textContent !== String(val)) e.textContent = val
}
const net = multiplayer({
  event,
  look,
  rankStatus(message, busy) {
    rankBusy = busy
    if (message && !soloMenu.open && !home.open) soloMenu.showModal()
    $('rankPlay').disabled = busy || !web || soloLevel === 0
    set('soloMenuStatus', message)
  },
  freeze(value) {
    paused = value
    if (value) {
      pointer.leave()
      game.stopInput()
      game.charging = null
    }
    last = performance.now()
  },
  switchGame(next) {
    $('menu').close()
    $('homeMenu').close()
    $('soloMenu').close()
    $('lessonPanel').hidden = true
    pointer.leave()
    game = next || solo
    game.assist = $('assist').checked
    look.center()
    aimed = false
    acc = 0
    event('reset')
    set('opponent', next && !next.ranked ? '对手' : '电脑')
    set('restart', next?.ranked ? '退出排位' : next ? '退出房间' : '重新开局')
    $('difficulty').parentElement.hidden = !!next
    $('easyServe').parentElement.hidden = !!next
  },
})
function control(op, v) {
  if (game.online) return net.input(op, v)
  if (game.localRank && game.phase === 'over') return
  if (activeLesson() && !['charge','press','release','toss'].includes(op)) return
  if (op === 'charge') game.beginToss()
  if (op === 'toss') game.releaseToss()
  if (op === 'press') game.press(v)
  if (op === 'release') game.release(v)
  if (op === 'cycle') game.cycle(v)
}
$('online').onclick = () => (game.online ? menu() : net.open())
function hud() {
  const g = game,
    p = g.human
  $('middle').classList.toggle('playing', g.phase === 'play' || g.phase === 'toss')
  set('me', g.score[0])
  set('them', g.score[1])
  $('myServe').hidden = g.server !== 1
  $('cpuServe').hidden = g.server !== -1
  set('movement', g.step)
  $('movement').classList.toggle('special', !!g.special && g.time < g.special.until)
  set('distance', (p.z - L).toFixed(2) + ' m')
  const charging = g.charging !== null,
    tossing = g.phase === 'toss' && g.server === 1
  const stroke = serviceStroke(
    g.kind,
    g.power,
    g.launch?.height ?? tossHeight(g.tossPower),
    tossing ? g.ball.y : zone.ideal,
    g.motion,
    g.pendingServe?.hand ?? g.held?.hand,
  )
  const pct = Math.round(
    100 *
      (charging
        ? g.tossPower
        : tossing
          ? stroke.power
          : g.phase === 'play' && g.receiver === 1
            ? clamp(g.power + 0.38 * g.motion.speed, 0, 1)
            : 0),
  )
  set('percent', pct + '%')
  $('fill').style.width = pct + '%'
  set('powerText', g.held ? (g.held.hand === 1 ? '正手蓄力' : '反手蓄力') : '击球力度')
  $('timing').hidden = !charging && !tossing
  if (charging || tossing) {
    const delta = charging ? tossHeight(g.tossPower) : g.ball.y - 1.13
    const hit = g.canServe
    const floor = zone.min - 0.065
    const range = g.launch ? g.launch.height + 1.13 - floor : 1
    $('timing').classList.toggle('hit', hit)
    set('height', charging ? '+' + delta.toFixed(2) + ' m' : g.ball.y.toFixed(2) + ' m')
    set(
      'stage',
      g.pendingServe
        ? '已预击 · 等球下落'
        : charging
          ? '引拍中 · 松开空格抛球'
          : hit
            ? g.held
              ? '现在松开'
              : '现在点击击球'
            : g.ball.vy > 0
              ? '上升中 · 等待下落'
              : '下降中 · 准备击球',
    )
    $('window').style.opacity = tossing && g.ball.vy > 0 ? 0.35 : 1
    $('window').style.left = charging ? '0' : (100 * (zone.min - floor)) / range + '%'
    $('window').style.width = charging
      ? g.tossPower * 100 + '%'
      : (100 * (Math.min(zone.max, g.launch.height + 1.13) - zone.min)) / range + '%'
    $('cursor').style.left = 100 * (charging ? g.tossPower : clamp((g.ball.y - floor) / range, 0, 1)) + '%'
    set(
      'brush',
      charging
        ? '上刷上旋 · 下切下旋 · 横扫侧旋'
        : g.pendingServe
          ? (stroke.hand === 1 ? '正手' : '反手') + '预击 · 仍可上刷或下切'
          : g.forgiving && !g.held && !hit
            ? '可以提前点击，落到合适高度自动击球'
            : spinName(stroke.top, stroke.side) + '　·　挥速 ' + Math.round(g.motion.speed * 100) + '%',
    )
    set(
      'powerText',
      charging
        ? '抛球力度'
        : g.held || g.pendingServe
          ? (stroke.hand === 1 ? '正手' : '反手') + '发球'
          : '左正手 · 右反手',
    )
  }
  $('spin').hidden = g.server !== 1 || g.phase === 'over'
  $('hookOption').hidden = g.online || activeLesson() || g.kind !== 2 || g.server !== 1 || g.phase !== 'ready'
  $('hideServe').checked = !!g.hideServe
  $('challengeServe').hidden = !(g.canChallenge && g.server === -1)
  $('serveCards').hidden = g.online || !g.cards?.some(Boolean)
  if (g.cards) set('serveCards', '黄牌  我方 ' + Math.min(1, g.cards[0]) + ' · 对方 ' + Math.min(1, g.cards[1]))
  $('servePanel').hidden = activeLesson() || (g.ranked && g.phase === 'over') || charging || !['ready', 'over'].includes(g.phase)
  set('kind', styles[g.kind].name)
  set(
    'action',
    g.phase === 'over'
      ? g.online && g.voted
        ? '等待对手同意'
        : g.online && g.requested
          ? '接受再战'
          : '再来一局'
      : g.server === 1
        ? '按住引拍'
        : g.online
          ? '等待对手发球'
          : '准备接发',
  )
  $('toast').hidden = activeLesson() || !['point', 'over'].includes(g.phase)
  $('rankRetry').hidden = !(g.localRank && g.phase === 'over' && g.rankFailed)
  if (!$('toast').hidden) {
    set(
      'outcome',
      g.phase === 'over'
        ? g.winner === 1
          ? '你赢了！'
          : g.online
            ? '对手获胜'
            : '电脑获胜'
        : g.warning ? '裁判判定 · 重发' : g.winner === 1
          ? '你得分'
          : g.online
            ? '对手得分'
            : '电脑得分',
    )
    set('reason', g.ranked && g.phase === 'over' ? (g.rankMessage || '正在记录净得分…') : g.cause + '　·　' + g.rally + ' 拍')
  }
  const hookRead = !g.online && g.server === -1 && g.launch?.kind === 2 && (g.phase === 'toss' || g.rally === 1)
  const serveRead =
    !hookRead &&
    g.assist &&
    !!g.launch?.stroke &&
    ((g.phase === 'toss' && g.server === -1) || (g.phase === 'play' && g.receiver === 1 && g.rally === 1))
  $('readServe').hidden = !serveRead
  if (serveRead) {
    const { top, side, depth } = g.launch.stroke
    const down = top < -19,
      up = top > 19
    const lateral = Math.abs(side) > 23
    const rps = Math.round(Math.hypot(top, side) / (2 * Math.PI))
    set(
      'spinIcon',
      lateral
        ? side > 0
          ? up
            ? '↗'
            : down
              ? '↘'
              : '→'
          : up
            ? '↖'
            : down
              ? '↙'
              : '←'
        : up
          ? '↑'
          : down
            ? '↓'
            : '○',
    )
    set('spinType', spinName(top, side))
    set('spinSpeed', rps + ' 转/秒')
    set(
      'counter',
      (depth < 0.65 ? '短球 · 上步　' : '长球　') +
        (down ? '向上提拉' : up ? '压拍挡回' : '稳定拍面') +
        (lateral ? (side > 0 ? ' · 向左修正' : ' · 向右修正') : ''),
    )
    $('readServe').dataset.spin = down ? 'down' : up ? 'up' : 'side'
  }
  $('rally').hidden = !['toss', 'play'].includes(g.phase)
  if (!$('rally').hidden) {
    let hint = g.feedback || (g.receiver === 1 ? '对方来球' : '等待回球')
    if (g.receiver === 1 && $('assist').checked) {
      const future = g.samples.find((k) => k.t > g.elapsed && k.z > p.z - 0.52) ?? g.samples.at(-1)
      if (future) {
        const dx = future.x - p.x
        if (g.held) {
          const short = future.z < L - 0.13 && Math.abs(future.x) < W
          set(
            'powerText',
            technique(p.z, short, g.held.hand, pct / 100, future.y > 1.39, future.top, g.motion.up),
          )
        }
        hint =
          (future.z < p.z - 0.83 ? 'W 上步 · ' : dx > 0.74 ? 'D 右移 · ' : dx < -0.5 ? 'A 左移 · ' : '') +
          (dx > 0.145 ? '左键 正手' : '右键 反手') +
          (hookRead ? '' : future.top < -33 ? ' · 上刷托球' : future.top > 67 ? ' · 压拍' : '')
      }
    }
    if (g.phase === 'toss') {
      set('shot', g.server === 1 ? '我方发球' : '对方发球')
      set('hint', styles[g.launch.kind].name + ' · 抛高 ' + g.launch.height.toFixed(2) + ' m')
    } else {
      set('shot', g.rally + ' 拍  ·  ' + g.last + (!hookRead && !serveRead && $('assist').checked ? ' · ' + g.spin : ''))
      if (hookRead) hint = '观察拍面和球路 · J 质疑遮挡'
      set('hint', g.note || hint)
    }
  }
}
// Reuse the current skeleton and lighting for a courtside close-up.
const detailCamera = new T.PerspectiveCamera(32, 1.4, 0.025, 32)
function showBlade(g) {
  const frame = $('closeup')
  frame.hidden = !(
    g.assist && g.online &&
    innerWidth >= 820 &&
    innerHeight >= 510 &&
    g.server === -1 &&
    (g.phase === 'toss' || (g.phase === 'play' && g.rally === 1 && g.elapsed < 0.24))
  )
  if (frame.hidden) return
  const { left, bottom, width, height } = frame.getBoundingClientRect()
  const { x, z } = g.ai
  detailCamera.position.set(x - 0.65, 1.32, z + 1.54)
  detailCamera.lookAt(x - styles[g.cpuStyle].offset * 0.74, 1.17, z + 0.31)
  renderer.setScissorTest(true)
  renderer.setViewport(left, innerHeight - bottom, width, height)
  renderer.setScissor(left, innerHeight - bottom, width, height)
  renderer.render(scene, detailCamera)
  renderer.setScissorTest(false)
  renderer.setViewport(0, 0, innerWidth, innerHeight)
}
function draw(elapsed = 0) {
  const g = game,
    p = g.human,
    b = g.ball
  const feeding = activeLesson() && g.server === -1
  const setup = !feeding && ['ready', 'toss'].includes(g.phase),
    toss = g.phase === 'toss' ? clamp((b.y - 1.13) / g.launch.height, 0, 1) : 0
  const style = g.launch?.kind ?? g.kind
  const incoming = prepareStroke(g)
  const playerTrack = $('swapMotion').checked ? -1 : 1
  human(
    p,
    b,
    g.time,
    first,
    setup && g.server === 1,
    toss,
    style,
    g.launch?.charge ?? g.tossPower,
    setup && g.server === 1
      ? { ...serviceStroke(
          style,
          g.power,
          g.launch?.height ?? tossHeight(g.tossPower),
          zone.ideal,
          g.motion,
          g.pendingServe?.hand ?? g.held?.hand,
        ), phase: g.phase, hidden: g.launch?.hidden ?? g.hideServe, headGap: g.launch?.headGap ?? 0.25 }
      : null,
    g.receiver === 1 ? incoming : null,
    setup || g.phase === 'play' ? look.hand : null,
    playerTrack,
  )
  ai(
    g.ai,
    b,
    g.time,
    false,
    setup && g.server === -1,
    toss,
    g.cpuStyle,
    g.online && !g.ranked ? (g.launch?.charge ?? g.ai.tossPower ?? 0) : (g.launch?.draw ?? g.aiDraw),
    g.launch ? { ...g.launch.stroke, phase: g.phase, hidden: g.launch.hidden, headGap: g.launch.headGap } : {phase:g.phase},
    g.receiver === -1 ? incoming : null,
    null,
    -playerTrack,
  )
  ball.visible = g.phase !== 'point' && g.phase !== 'over' && !(feeding && g.phase === 'ready')
  ball.position.set(b.x, b.y, b.z)
  // At contact the tracking silhouette used to draw the ball on top
  // of the red back of the racket, even when it hit the black face.
  const hookContact = p.swing?.kind === 2 && g.time - p.swing.time < 0.085
  through.visible = ball.visible && !first && b.z > 0 && !setup && !hookContact
  through.position.copy(ball.position)
  through.quaternion.copy(ball.quaternion)
  shade.visible = ball.visible
  const over = Math.abs(b.z) < L && Math.abs(b.x) < W
  shade.position.set(b.x, over ? H + 0.002 : 0.01, b.z)
  shade.material.opacity = over ? 0.8 - clamp(b.y - H, 0, 0.6) : 0.28
  marker.visible = !!(g.landing && g.remaining && g.receiver === 1 && $('assist').checked)
  if (marker.visible) marker.position.set(g.landing.x, H + 0.003, g.landing.z)
  target.visible = aimed && ((setup && g.server === 1) || (g.phase === 'play' && g.receiver === 1))
  const preview = setup
    ? serviceStroke(
        style,
        g.power,
        g.launch?.height ?? tossHeight(g.tossPower),
        zone.ideal,
        g.motion,
        g.pendingServe?.hand ?? g.held?.hand,
      )
    : null
  target.position.set(
    preview?.aim ?? g.motion.aim * 0.659,
    H + 0.003,
    -(preview?.depth ?? 1 + g.motion.pitch * 0.13),
  )
  const narrow = Math.max(0, 1.31 - camera.aspect)
  if (first) {
    camera.fov = 67 + narrow * 24
    camera.position.set(p.x, 1.553, p.z + 0.059)
    camera.lookAt(mix(0, p.x, 0.33), 0.74, p.z - 2.39)
    camera.rotation.reorder('YXZ')
    if (g.server===1 && (setup || p.swing?.kind!=null)) {
      serveCamera(camera,p,b,setup?style:p.swing.kind,toss,setup?0:g.time-p.swing.time,setup)
    }
  } else {
    const serving = g.server === 1 && setup
    const progress =
      g.phase === 'ready' || serving
        ? 0
        : g.phase === 'toss'
          ? g.clock / 0.65
          : g.phase === 'play' && g.server === 1
            ? g.clock / 0.65
            : 1
    const k = feeding ? 1 :
      g.phase === 'point'
        ? 1 - T.MathUtils.smoothstep(g.clock, 0.81, 1.22)
        : T.MathUtils.smoothstep(progress, 0, 1)
    camera.fov = 43 + 2 * k + narrow * 29 + (feeding?5:0)
    const armSide = (g.phase === 'point' ? g.kind : style) === 1 ? -1.88 : 0.38
    const shift = g.server === 1 ? (1 - k) * armSide : 0
    const track = serving ? Math.max(0, b.y - 1.95) * 0.48 : 0
    camera.position.set(
      p.x * 0.38 + 0.224 + shift,
      2.48 + 1.03 * k + (armSide < 0 ? 0.35 * (1 - k) : 0),
      p.z + 2.36 + 0.83 * k + (feeding?.51:0),
    )
    const profile = g.server === 1 && (g.phase === 'point' ? g.kind : style) === 0 ? 1 - k : 0
    if (profile) {
      camera.position.lerp(new T.Vector3(p.x + 1.3, 2.19, p.z + 3.54), profile)
    }
    const hookProfile = g.server === 1 && style===2 && (setup || g.phase==='play') ? 1-k : 0
    if(hookProfile) {
      // Leave a clear sight line between the head, tossing palm and playing arm.
      camera.position.lerp(new T.Vector3(p.x + 2.65, 2.34, p.z + 2.11), hookProfile)
      camera.fov = mix(camera.fov,52,hookProfile)
    }
    camera.lookAt(
      mix(mix(p.x * 0.17 + 0.097, p.x + 1.27, profile),p.x + 0.38, hookProfile * 0.75),
      mix(mix(1.087 - 0.68 * k, 0.79, profile),1.04,hookProfile) + track,
      p.z - mix(mix(2.36, 1.7, profile),1.36,hookProfile),
    )
  }
  turnView(camera, look.camera, sensitivity.valueAsNumber / 100)
  const watching = !g.online && g.launch && g.server === -1 &&
    (g.phase === 'toss' || (g.phase === 'play' && g.rally === 1 && g.elapsed < .224))
  const view = watching ? 'receive' : first ? 'first' : 'third'
  if (renderer.domElement.dataset.view !== view) renderer.domElement.dataset.view = view
  if (watching) {
    const contactX = g.ai.x - styles[g.cpuStyle].offset
    const blend = g.phase === 'toss' ? T.MathUtils.smoothstep(g.clock,0,.114) : 1 - T.MathUtils.smoothstep(g.elapsed, 0.052, 0.224)
    camera.position.lerp(new T.Vector3(contactX, 1.22, g.ai.z + 2.43), blend)
    const observation = new T.PerspectiveCamera()
    observation.position.copy(camera.position)
    observation.lookAt(g.ai.x, 1.27 + Math.max(0, b.y - 1.45) * 0.25, g.ai.z + 0.33)
    camera.quaternion.slerp(observation.quaternion, blend)
    camera.fov = mix(camera.fov, 43, blend)
    through.visible = false
    for (const dot of trail) dot.visible = false
  }
  impact.draw(camera, elapsed)
  $('spinMonitor').hidden = g.phase !== 'play' || !g.assist ||
    (!g.online && g.server === -1 && g.launch?.kind === 2 && g.rally === 1)
  if (!$('spinMonitor').hidden) {
    spinLens($('spinLens'), ball, camera)
    set('liveRotation', spinName(b.top, b.side))
    set('liveSpeed', Math.round(Math.hypot(b.top, b.side) / (2 * PI)) + ' 转/秒')
  }
  camera.updateProjectionMatrix()
  hud()
  lessonUI()
  renderer.render(scene, camera)
  showBlade(g)
}
function frame(now) {
  const elapsed = Math.min(0.083, (now - last) * 0.001)
  last = now
  if (!paused) {
    game.motion = look.read(performance.now() / 1000)
    look.animate(elapsed, game.motion)
    if (game.online) net.frame(now, elapsed)
    acc += game.online && game.waiting ? 0 : elapsed * game.rate
    while (acc >= dt) {
      if (!game.online) game.tick(dt)
      if (game.phase === 'play') spinBall(ball, game.ball, dt)
      acc -= dt
      for (let i = trail.length - 1; i > 0; i--) {
        trail[i].position.copy(trail[i - 1].position)
        trail[i].visible = trail[i - 1].visible && game.phase === 'play'
      }
      const b = game.ball
      trail[0].visible = game.phase === 'play'
      trail[0].position.set(b.x, b.y, b.z)
    }
    draw(elapsed)
  }
  requestAnimationFrame(frame)
}
function menu(showGuide = false) {
  if (paused) return
  net.input('pause', true)
  paused = true
  game.held = null
  game.charging = null
  pointer.leave()
  game.queue = null
  game.stopInput()
  $('guide').open = showGuide
  set('title', game.online ? $('roomName').textContent + ' · 暂停' : '暂停比赛')
  $('menu').showModal()
}
function resume() {
  net.input('pause', false)
  paused = false
  $('menu').close()
  pointer.enter()
  last = performance.now()
  unlock()
}
function view() {
  first = !first
  document.querySelector('#view span').textContent = first ? '第一人称' : '第三人称'
}
function sound() {
  muted = !muted
  $('homeAudio').querySelector('span').textContent=muted?'声音关闭':'声音开启'
  $('homeAudio').querySelector('.soundwave').setAttribute('d', muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8M19 5q7 7 0 14')
  $('waves').setAttribute('d', muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8M19 5q7 7 0 14')
  unlock()
  tone(681, 0.086, 0.118)
}
function cycle(d) {
  control('cycle', d)
}
$('pause').onclick = () => menu()
$('help').onclick = () => menu(true)
$('menu').oncancel = (e) => {
  e.preventDefault()
  resume()
}
$('close').onclick = $('resume').onclick = resume
$('restart').onclick = () => {
  if (game.localRank) return openHome()
  if (game.online) return game.ranked ? openHome() : net.leave()
  if (activeLesson()) { game.next(game.lesson); return resume() }
  game.reset()
  resume()
}
$('assist').onchange = () => (game.assist = $('assist').checked)
$('easyServe').onchange = () => (game.easyServe = $('easyServe').checked)
$('hideServe').onchange = () => (game.hideServe = $('hideServe').checked)
$('challengeServe').onclick = () => game.challenge(-1)
$('sound').onclick = sound
$('view').onclick = view
$('start').onpointerdown = (e) => {
  e.preventDefault()
  pointer.enter()
  unlock()
  control('charge')
}
window.addEventListener('pointerup', () => {
  if (!paused && !game.keys.has('Space')) control('toss')
})
$('start').onclick = (e) => {
  if (e.detail === 0) {
    control('charge')
    control('toss')
  }
}
$('next').onclick = () => cycle(1)
$('prev').onclick = () => cycle(-1)
const options = [...$('difficulty').children]
options.forEach(
  (button, i) =>
    (button.onclick = () => {
      game.level = i
      $('easyServe').disabled = false
      set('serveLabel', '发球辅助 · 提前点按或按住')
      options.forEach((b, j) => b.classList.toggle('selected', j === i))
    }),
)
window.addEventListener('keydown', (e) => {
  if (paused) return
  if (e.key === 'Alt') {
    e.preventDefault()
    if (!e.repeat) {
      game.held = null
      net.input('cancel')
      pointer.holdAlt(true)
    }
    return
  }
  if (e.code === 'Space' || e.code === 'Escape') e.preventDefault()
  if (e.repeat) return
  if(activeLesson()&&['ArrowLeft','ArrowRight','KeyT'].includes(e.code)){
    e.preventDefault()
    if(e.code==='KeyT')$('lessonMap').click()
    else if(e.code==='ArrowRight')$('lessonNext').click()
    else $('lessonPrev').click()
    return
  }
  game.keyDown(e.code, e.timeStamp)
  if (/^Key[WASD]$/.test(e.code)) net.input('down', e.code)
  switch (e.code) {
    case 'Space':
      pointer.enter()
      unlock()
      control('charge')
      break
    case 'KeyC':
      look.center()
      aimed = false
      break
    case 'KeyJ':
      game.challenge(-1)
      break
    case 'KeyQ':
      cycle(-1)
      break
    case 'KeyE':
      cycle(1)
      break
    case 'KeyV':
      view()
      break
    case 'KeyM':
      sound()
      break
    case 'KeyH':
      menu(true)
      break
    case 'Escape':
      menu()
      break
  }
})
window.addEventListener('keyup', (e) => {
  if (e.key === 'Alt' && pointer.free) {
    e.preventDefault()
    pointer.holdAlt(false)
    return
  }
  game.keyUp(e.code)
  if (!paused && /^Key[WASD]$/.test(e.code)) net.input('up', e.code)
  if (!paused && e.code === 'Space') control('toss')
})
window.addEventListener('blur', () => {
  if (game.online && !paused) {
    for (const code of game.keys) if (/^Key[WASD]$/.test(code)) net.input('up', code)
    net.input('cancel')
  }
  game.stopInput()
  game.held = null
  game.charging = null
  pointer.leave()
  if (!game.online && ['play', 'toss'].includes(game.phase)) menu()
})
window.addEventListener('contextmenu', (e) => e.preventDefault())
$('court').addEventListener('mousedown', (e) => {
  if (paused || pointer.free || e.button === 1) return
  e.preventDefault()
  pointer.enter()
  unlock()
  control('press', e.button === 0 ? 1 : -1)
})
window.addEventListener('mouseup', (e) => {
  if (!paused && !pointer.free && e.button !== 1) {
    game.motion = look.read(performance.now() / 1000)
    control('release', e.button === 0 ? 1 : -1)
  }
})
const home = $('homeMenu'), soloMenu = $('soloMenu'), panel = $('lessonPanel')
const web = location.protocol === 'https:' || ['localhost','127.0.0.1'].includes(location.hostname)
const activeLesson = () => game instanceof Tutorial
let soloLevel = 1, boardLevel = 1, boardRequest = 0, rankBusy = false
function freezeForScreen() {
  paused = true
  game.stopInput()
  game.charging = game.queue = null
  pointer.leave()
}
function openHome() {
  if (game.online) net.leave()
  else if (rankBusy) { net.cancel(); rankBusy = false }
  if (activeLesson() || game.localRank) game = solo
  $('difficulty').parentElement.hidden = false
  $('easyServe').parentElement.hidden = false
  set('restart', '重新开局')
  panel.hidden = true
  document.body.classList.remove('training')
  $('menu').close()
  soloMenu.close()
  freezeForScreen()
  if (!home.open) home.showModal()
}
function beginMode() {
  home.close()
  soloMenu.close()
  paused = false
  look.center()
  aimed = false
  acc = 0
  last = performance.now()
  event('reset')
  unlock()
}
function selectLesson(i) {
  if(!activeLesson()||!lessons[i])return
  if($('curriculum').open)closeMap()
  game.next(i)
  look.center()
  aimed=false
  event('reset')
  lessonUI()
}
function closeMap(){
  $('curriculum').close()
  last=performance.now()
  paused=false
}
const updateLesson=createLessons(selectLesson)
function lessonUI() {
  const mode = activeLesson()
  panel.hidden = !mode
  if (mode)updateLesson(game,$('swapMotion').checked?-1:1,set)
}
$('lessonMap').onclick=()=>{
  freezeForScreen()
  $('curriculum').showModal()
}
$('closeMap').onclick=closeMap
$('curriculum').oncancel=e=>{e.preventDefault();closeMap()}
$('homeButton').onclick = $('backHomeFromPause').onclick = openHome
home.oncancel = e => e.preventDefault()
soloMenu.oncancel = e => {e.preventDefault();openHome()}
$('homeTutorial').onclick = () => {
  game = new Tutorial(event)
  document.body.classList.add("training")
  $("difficulty").parentElement.hidden=true
  $("easyServe").parentElement.hidden=true
  beginMode()
  lessonUI()
}
$('homeSolo').onclick = () => {
  home.close()
  soloMenu.showModal()
  pickLevel(soloLevel)
  if ($('rankBoard').open) showBoard(boardLevel)
}
$('homePvp').onclick = () => {
  home.close()
  net.open()
}
$('homePvp').disabled = !web
if(!web)set('roomCaption','联机请使用在线版')
homeControls(home,sound)
$('soloBack').onclick = openHome
$('soloPractice').onclick = () => {
  if (rankBusy) { net.cancel(); rankBusy = false }
  game = solo
  options[soloLevel].click()
  game.reset()
  beginMode()
}
$('lessonPrev').onclick = () =>selectLesson(game.lesson-1)
$('lessonFeed').onpointerdown = e=>{
  if(!activeLesson() || lessons[game.lesson].serve==null)return
  e.preventDefault()
  unlock()
  game.beginToss()
}
$('lessonFeed').onclick = e=>{
  if(!activeLesson())return
  if(lessons[game.lesson].serve!=null){
    if(e.detail===0){game.beginToss();game.releaseToss()}
    return
  }
  pointer.enter();unlock();game.beginToss();lessonUI()
}
$('lessonNext').onclick = () => {
  if (game.lesson === lessons.length - 1) return openHome()
  selectLesson(game.lesson+1)
}
function pickLevel(i) {
  soloLevel = i
  set('levelHint',['节奏舒缓，适合熟悉击球时机。','加强落点变化，适合连续攻防。','回球更快，接发球时更擅长判断旋转。'][i])
  document.querySelectorAll('#soloLevels button').forEach(b => b.classList.toggle('selected',Number(b.dataset.level)===i))
  $('rankPlay').disabled = rankBusy || !web || i === 0
  if (rankBusy) return
  set('soloMenuStatus', !web ? '' : i === 0 ? '初级只用于练习，不入榜。' : '')
}
document.querySelectorAll('#soloLevels button').forEach(b => (b.onclick = () => pickLevel(Number(b.dataset.level))))
try { $('rankName').value = localStorage.getItem('rally.rankNickname') || '' } catch {}
$('rankForm').onsubmit = e => {
  e.preventDefault()
  if (rankBusy || !web || soloLevel === 0) return
  const nick = $('rankName').value.trim()
  if (!nick) { set('soloMenuStatus','先填一个昵称。'); $('rankName').focus(); return }
  try {localStorage.setItem('rally.rankNickname',nick)} catch {}
  const name = nick.normalize('NFKC').trim().replace(/ +/g,' ')
  if (!/^[\p{L}\p{N} _.-]{1,16}$/u.test(name)) {
    set('soloMenuStatus','昵称请用文字、数字、空格或 . _ -，最多 16 字。')
    return
  }
  game = new Game(event)
  game.level = soloLevel
  game.assist = $('assist').checked
  game.easyServe = $('easyServe').checked
  game.ranked = true
  game.localRank = {name, level: soloLevel}
  $('difficulty').parentElement.hidden = true
  $('easyServe').parentElement.hidden = true
  set('restart','退出排位')
  beginMode()
}
async function submitLocalRank(g) {
  if (!g.localRank || g.phase!=='over' || g.rankSending || g.rankSaved) return
  const [mine, cpu] = g.score
  const diff=mine-cpu, score='净得分 '+(diff>0?'+':'')+diff
  g.rankFailed = false
  g.rankSending = true
  g.rankMessage = score+' · 正在上传…'
  try {
    await net.submitRank({...g.localRank,mine,cpu})
    g.rankSaved = true
    g.rankMessage = score+' · 已计入排行榜'
  } catch {
    g.rankFailed = true
    g.rankMessage = score+' · 上传失败，可点重试'
  } finally {g.rankSending = false}
}
$('rankRetry').onclick = () => submitLocalRank(game)
async function showBoard(level) {
  boardLevel = level
  const id = ++boardRequest
  document.querySelectorAll('[data-board]').forEach(b=>b.classList.toggle('selected',Number(b.dataset.board)===level))
  $('rankRows').replaceChildren()
  set('rankBoardStatus', web ? '读取榜单…' : '共享排行榜请从在线游戏打开。')
  if(!web) return
  try {
    const rows = await net.board(level)
    if(id!==boardRequest) return
    set('rankBoardStatus',rows.length ? '每个昵称保留最好一场。' : '还没人完成排位。')
    rows.forEach((row, i) => {
      const tr = document.createElement('tr')
      const values = [i + 1, row.name, row.mine + ' : ' + row.cpu, (row.diff > 0 ? '+' : '') + row.diff]
      for (let col = 0; col < values.length; col++) {
        const cell = document.createElement(col === 0 ? 'th' : 'td')
        if (col === 0) cell.scope = 'row'
        cell.textContent = values[col]
        if (col === 3) cell.className = row.diff > 0 ? 'net-positive' : 'net-nonpositive'
        tr.append(cell)
      }
      $('rankRows').append(tr)
    })
  } catch { if(id===boardRequest) set('rankBoardStatus','暂时连不上排行服务，稍后再试。') }
}
$('rankBoard').ontoggle = () => {if($('rankBoard').open) showBoard(soloLevel || 1)}
document.querySelectorAll('[data-board]').forEach(b=>(b.onclick=()=>showBoard(Number(b.dataset.board))))

if (!$('lobby').open) openHome()
draw()
requestAnimationFrame(frame)
