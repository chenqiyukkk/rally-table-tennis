import {createLessons,homeControls} from './coach.js'
import { setupReplay } from './replay-ui.js'
import { setupUpdates } from './updates.js'
import { setupCareer } from './career-ui.js'
import { HELL_LEVEL, isRankedLevel, levelNames, rankedLevels } from './difficulty.js'
import { localSoloBoard } from './solo-board.js'
import { rememberRankedPick, setupSoloPicks } from './rank-loadout.js'
import { serveCamera } from './service-motion.js'
import { receiveEye, receivingServe } from './receive-view.js'
import { readLevels, saveLevels } from './audio-mixer.js'
import { audioPanel } from './audio-panel.js'
import { courtAudio } from './court-audio.js'
import * as T from 'three'
import { Game, isMoveKey, overTable, technique } from './game.js'
import { airShot, jumpAge, jumpLift, longDepth, shortDepth, smashCue } from './tactics.js'
import { multiplayer, phonePreview, web } from './online.js'
import { setupEmotes } from './emote-ui.js'
import { emoteCamera } from './emote-pose.js'
import { canEmote, emotes } from './emotes.js'
import { courtVoices } from './voices.js'
import { Tutorial, lessons } from './tutorial.js'
import { Camp } from './camp.js'
import { campMenu, campHud, campReport } from './camp-ui.js'
import { makeCampView } from './camp-view.js'
import { H, W, L, dt, clamp, mix } from './physics.js'
import { divePose, divePoseTime, viewYaw, movementYaw, turnView, ViewMotion, styles, serveHoldY, serviceStroke, zone, spinName } from './motion.js'
import { reviewHud, drawReview } from './review-view.js'
import { diveCamera } from './dive-view.js'
import { makeArena, mesh, shadow, material, PI } from './arena.js'
import { readArenaTheme, saveArenaTheme } from './arena-theme.js'
import { predictedContact, prepareStroke } from './capture.js'
import { makeAthlete } from './athlete.js'
import { athlete, playerModel, rivalModel, handedness, extraReach, captainSkill, shoutSkill } from './characters.js'
import { setupRoster, showPlayers, skillHud } from './roster.js'
import { setupEquipment } from './equipment-ui.js'
import { normalizeEquipment, equippedServe, isLongPips, longPipsLabel, penBackhand } from './equipment.js'
import { conditionHud } from './condition-ui.js'
import { canTakeTimeout } from './condition.js'
import { gojoCheerCamera, pointReaction } from './celebration.js'
import { playerEffects } from './player-effects.js'
import { skillView } from './skill-view.js'
import { gojoEffects } from './gojo-fx.js'
import { setupGojoDock } from './gojo-hud.js'
import { armShot, canArm, cleavesSpin } from './striker.js'
import { windCamera } from './wind-victory.js'
import { shotView } from './shot-view.js'
import { domainCamera, setupShowcase } from './gojo-showcase.js'
import { criticalFlight, criticalTrail, drawManong } from './manong-view.js'
import { criticalServe } from './manong.js'
import { curseView } from './curse-view.js'
import { courtPointer } from './pointer.js'
import { actionFor, bindingHint, bindingLabel } from './keybindings.js'
import { setupTouch, touchEnabled } from './touch.js'
import { setupControlSettings } from './control-settings.js'
import { installTouchCopy, touchHint } from './touch-copy.js'
import { trainingBall, resetBall, spinBall, spinLens, contactEffect, ballTrail } from './feedback.js'
import { createResolutionScaler } from './resolution.js'
const $ = (id) => document.getElementById(id)
const touchMode = touchEnabled()
if (touchMode) {
  document.documentElement.classList.add('touch-play')
  installTouchCopy()
}
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(40, 1, 0.03, 42)
const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
$('court').append(renderer.domElement)
const resolution = createResolutionScaler()
function resize() {
  const pixelBudget = touchMode ? 1800000 : 3600000
  renderer.setPixelRatio(resolution.scale * Math.min(devicePixelRatio, 1.65, Math.sqrt(pixelBudget / (innerWidth * innerHeight))))
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
function adaptResolution(now, seconds) {
  const midRally = game?.phase === 'play' || game?.phase === 'toss'
  if (resolution.step(now, seconds, midRally, document.hidden) != null) resize()
}
resize()
window.addEventListener('resize', resize)
const stands = makeArena(scene, readArenaTheme())
// The arena is static. Reuse its transforms across frames.
scene.updateMatrixWorld(true)
scene.traverse((node) => {
  if (node.isMesh) {
    node.matrixAutoUpdate = false
    node.matrixWorldAutoUpdate = false
  }
})
const playerGroup = new T.Group(), opponentGroup = new T.Group()
scene.add(playerGroup, opponentGroup)
const human = makeAthlete(playerGroup, false),
  ai = makeAthlete(opponentGroup, true)
let drawCamp
const ball = trainingBall()
scene.add(ball)
const shotEffects = new T.Group()
scene.add(shotEffects)
const impact = contactEffect(shotEffects)
const drawEffects = playerEffects(scene)
const fireTrail = criticalTrail(scene)
const drawCurse = curseView(scene)
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')
const skillEffects = skillView(scene, reduceMotion)
let reaction = null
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
  shotEffects,
)
through.renderOrder = 5
const shade = shadow(scene, 0.1, 0.1, 0.9)
const marker = mesh(new T.RingGeometry(0.063, 0.071, 40), material(0xd6ff66, true), shotEffects)
marker.rotation.x = -PI / 2
const target = marker.clone()
target.scale.setScalar(0.71)
shotEffects.add(target)
target.material = new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.66 })
const trail = ballTrail(shotEffects)
function whenIdle(prepare) {
  if (window.requestIdleCallback) window.requestIdleCallback(prepare, { timeout: 500 })
  else setTimeout(prepare, 0)
}
const levels = readLevels()
let muted = levels.muted, ctx, sounds
const audioPosition = new T.Vector3()
function unlock() {
  if (muted) return
  if (!ctx) {
    try {
      ctx = new AudioContext({ latencyHint: 'interactive' })
      sounds = courtAudio(ctx, p => audioPosition.set(p.x, p.y ?? 1, p.z).project(camera).x * .65, levels)
    } catch { return }
  }
  if (ctx.state === 'suspended' || ctx.state === 'interrupted') ctx.resume().catch(() => {})
}
document.addEventListener('visibilitychange', () => { if (document.hidden) sounds?.stop() })
window.addEventListener('pointerdown', unlock, true)
// Touch browsers can defer audio activation until the gesture ends.
window.addEventListener('touchend', unlock, { capture: true, passive: true })
window.addEventListener('keydown', unlock, true)
const voices = courtVoices(() => sounds)
const effectAudio = kind => sounds?.preview(kind)
const sorcery = gojoEffects(reduceMotion)
const signal = id => sounds?.play(id)
paintSound()
const gojoHud = setupGojoDock(kind => {
  if (paused || result.open) return
  unlock()
  control('gojo', kind)
}, touchMode)
const shots = shotView(kind => {
  if (!paused && !result.open) control('armShot', kind)
}, touchMode, reduceMotion)
$('skipWind').addEventListener('click', () => sounds?.skipVictory())
function resetMatchEffects() {
  replay.reset()
  sounds?.stop()
  shots.clear()
  voices.reset()
  skillEffects.clear()
  sorcery.clear()
  document.body.classList.remove('in-domain', 'gojo-cheer')
}
function event(name, val, contact) {
  if (name === 'reset') sounds?.reset()
  else if (name === 'skillCast' && val.athleteId === 'sukuna' && val.skill === '解') {
    // An instant cast has no matching bat event. Reuse the court mixer and
    // leave any in-flight attack on its existing audio timeline.
    if (sounds && !paused && !muted && !document.hidden) {
      const source = val.mine ? game.human : game.ai
      sounds.play('slash', source, 1, 0, 'rally')
      sounds.play('slash.short', source, .78, .14, 'rally')
      sounds.play('ja.sukuna.slice', source, .95, .16, 'rally')
    }
  }
  else if (sounds && !paused && !muted && !document.hidden) sounds.event(name, val, contact, game)
  if (name === 'skillCast' && val.athleteId !== 'striker') skillEffects.cast(val, game)
  if (name === 'shout') {
    voices.shout(val.mine)
    skillEffects.shout(val)
  }
  if (name === 'bat') {
    fireTrail.clear()
    const swing = contact ?? (game.receiver === -1 ? game.human : game.ai).swing
    impact.hit(game.ball, swing?.power ?? .5, val)
  }
  if (name === 'point') {
    fireTrail.clear()
    if (game.isPvp && game.phase === 'over' && $('menu').open) {
      $('menu').close()
      paused = false
      last = performance.now()
    }
    reaction = reduceMotion.matches ? null : pointReaction(game)
    if (reaction?.kind === 'match') sorcery.victory(game, reaction)
    if (reaction?.kind === 'match' && !shots.simple &&
        (game.winner === 1 ? game.striker : game.rivalStriker)) {
      reaction.wind = true
      reaction.duration = 3.6
    }
    if (game.phase === 'over' && !game.training) pointer.leave()
    if (game.career && game.phase === 'over') career.finish(game)
    if (game.localRank && game.phase === 'over') submitLocalRank(game)
  }
  if (name === 'reset') {
    shots.clear()
    sorcery.resetPoint()
    $('diveCut').hidden = true
    document.body.classList.remove('diving', 'reviewing')
    $('reviewPanel').hidden = $('serveCall').hidden = true
    reaction = null
    fireTrail.clear()
    impact.clear()
    resetBall(ball)
    trail.clear()
  }
}
const solo = new Game(event),
  look = new ViewMotion()
let game = solo
function configuredSolo() {
  solo.assist = $('assist').checked
  solo.easyServe = $('easyServe').checked
  return solo
}
const equipmentKey = 'rally.equipment'
let storedEquipment, selectedId
try { storedEquipment = JSON.parse(localStorage.getItem(equipmentKey)) } catch {}
solo.equipment = normalizeEquipment(storedEquipment)
let savedBackhand = normalizeEquipment({backhand: storedEquipment?.backhand ?? storedEquipment?.savedBackhand}).backhand
const equipmentEditor = setupEquipment({
  getEquipment: () => ({...solo.equipment, savedBackhand}),
  getProfile: () => athlete(selectedId),
  onSave(draft) {
    savedBackhand = normalizeEquipment({backhand: draft.backhand}).backhand
    solo.equipment = normalizeEquipment(draft)
    try { localStorage.setItem(equipmentKey, JSON.stringify({...solo.equipment, savedBackhand})) } catch {}
  },
})
const result = $('matchResult')
const replay = setupReplay(() => stands.theme)
const showcase = setupShowcase(reduceMotion, unlock, effectAudio)
const roster = setupRoster((profile) => {
  selectedId = profile.id
  // Opening a room from a match must not change or reset the game it interrupted.
  if ($('lobby').open) return
  if ($('soloMenu').open) rankPicks.choose(profile.id)
  if (solo.athleteId !== profile.id && !game.training) { solo.reset(); if (game === solo) replay.reset() }
  solo.athleteId = game.athleteId = profile.id
  showPlayers(game)
}, () => solo.equipment, showcase)
const rankPicks = setupSoloPicks(roster, equipmentEditor, () => ({
  athleteId: selectedId, equipment: solo.equipment,
}), () => net.profile?.name)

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
let firstPerson = false,
  paused = false,
  aimed = false,
  last = performance.now(),
  acc = 0
const pointer = courtPointer($('court'), look, {
  touchMode,
  onAim: () => (aimed = true),
  onEscape: () => menu(),
  playable: () => !paused && !result.open && !game.spectating,
  onPress(hand) {
    unlock()
    control('press', hand)
  },
  onRelease(hand, time) {
    game.motion = look.read(time)
    control('release', hand, game.motion)
  },
  onDown: desktopDown,
  onUp: desktopUp,
  onCancel(hand) {
    if (game.held?.hand === -hand || game.receiveHand === -hand) return
    game.held = null
    net.input('cancel')
  },
})
const canOpenWheel = () => !paused && !result.open && !game.spectating && !pointer.free && canEmote(game)
const wheel = setupEmotes({
  canOpen: canOpenWheel,
  onTap() { look.center(); aimed = false; touch?.recenter() },
  onToggle: () => { look.clearStroke(); signal('ui.swipe') },
  onPlay(id) { if (canOpenWheel()) control('emote', id) },
  onPreview(id, canvas) {
    const stop = roster.previewEmote(id, canvas)
    unlock()
    voices.preview(id)
    return () => { stop(); voices.silence() }
  },
})
const set = (id, val) => {
  if (touchMode) val = touchHint(id, val, touch?.tilt, touch?.split)
  else val = bindingHint(id, val)
  const e = $(id)
  if (e.textContent !== String(val)) e.textContent = val
}
let touch
const readMotion = time => touch ? touch.read(time) : look.read(time)
const net = multiplayer({
  event,
  signal,
  unlock,
  hud,
  home: () => openHome(),
  look: { read: readMotion },
  roster,
  selectedAthlete: () => selectedId,
  selectedEquipment: () => solo.equipment,
  selectedWheel: () => wheel.slots,
  voices,
  equipmentEditor,
  showPlayers,
  accountChanged(profile) {
    $('accountTitle').textContent = profile ? '我的账号' : '球员登录'
    $('accountName').textContent = profile?.name ?? '登录 / 注册'
    $('homeAccount').title = profile ? '当前账号 · ' + profile.name : '登录或创建球员账号'
    $('homeAccount').classList.toggle('signed-in', !!profile)
    $('rankName').textContent = profile?.name ?? '登录后参加排位'
    if (soloMenu.open) rankPicks.current()
  },
  freeze(value) {
    if (value) sounds?.stop()
    if (value) touch?.reset()
    paused = value
    if (value) {
      pointer.leave()
      game.stopInput()
      game.charging = null
    }
    last = performance.now()
  },
  switchGame(next) {
    touch?.reset()
    wheel.cancel()
    resetMatchEffects()
    result.close()
    $('menu').close()
    $('homeMenu').close()
    $('soloMenu').close()
    $('lessonPanel').hidden = true
    pointer.leave()
    game = next || configuredSolo()
    document.body.classList.toggle('in-menu', !next)
    document.body.classList.toggle('pvp', game.isPvp)
    $('pingMs').textContent = game.isPvp ? '测速中' : ''
    $('online').title = game.isPvp ? '服务器往返延迟 · 点击打开联机设置' : '联机对战'
    if (next) game.athleteId = selectedId
    showPlayers(game)
    game.assist = !game.spectating && $('assist').checked
    look.center()
    aimed = false
    acc = 0
    event('reset')
    set('opponent', next && !next.ranked ? next.rivalName || '对手' : '电脑')
    set('restart', next?.rated ? '认输并退出' : next?.ranked ? '退出排位' : next ? '退出房间' : '重新开局')
    $('difficulty').parentElement.hidden = !!next
    $('easyServe').parentElement.hidden = !!next
  },
})
audioPanel(levels,()=>sounds?.refresh(),sound,signal)
function receivingChallenge() {
  return game.hookRules && game.server === -1 &&
    (game.phase === 'toss' || (game.phase === 'play' && game.rally === 1))
}
if (touchMode) touch = setupTouch({
  sample: time => look.read(time),
  playable: () => !paused && !result.open && !game.spectating && !game.timeout && !game.review &&
    game.diveCut == null && game.phase !== 'over',
  control(op, value, time) {
    if (op === 'jump' && receivingChallenge()) return
    // Measure a flick at finger-up, not after a busy WebGL frame.
    if (op === 'release') game.motion = readMotion(time)
    control(op, value, op === 'release' ? game.motion : undefined)
  },
  move(code, down, time, walk, outer) {
    if (down) {
      const input = { touch: true, walk, outer }
      game.keyDown(code, time, input)
      if (game.online) net.input('down', code, { ...readMotion(time / 1000), ...input })
    } else {
      game.keyUp(code)
      net.input('up', code)
    }
  },
  brush(dx, dy, time) {
    look.relative(dx, dy, time, !touch.split)
    aimed = true
  },
  cancel(hand) {
    if (hand && game.held && game.held.hand !== hand) return
    if (hand) game.held = null
    else game.charging = null
    look.clearStroke()
    net.input('cancel')
  },
  center() { look.center(); aimed = false },
  wheel, unlock,
})
function control(op, v, motion) {
  if (result.open || game.spectating) return
  if (op === 'armShot' && !canArm(game, game.striker, v)) return
  const chant = op === 'skill' && game.skill === shoutSkill
  if (!chant && op !== 'armShot' && (game.timeout || game.diveCut != null || (game.review && op !== 'challenge'))) return
  if (op === 'skill' || op === 'gojo' || op === 'armShot' || op === 'press' || op === 'charge') wheel.cancel()
  if (game.phase === 'over' && !game.training) {
    if (op === 'charge' || op === 'press') {
      if (reaction?.wind || reaction?.domain) sounds?.skipVictory()
      reaction = null
    }
    return
  }
  if (game.online) return net.input(op, v, motion)
  if (activeLesson() && !['charge','press','release','toss'].includes(op)) return
  if (op === 'charge') game.beginToss()
  if (op === 'jump') game.jump()
  if (op === 'timeout') game.requestTimeout()
  if (op === 'toss') game.releaseToss()
  if (op === 'press') game.press(v)
  if (op === 'release') game.release(v)
  if (op === 'skill') game.useSkill()
  if (op === 'gojo') game.useGojo(v)
  if (op === 'armShot') armShot(game, v)
  if (op === 'conceal') game.setConcealment(v)
  if (op === 'challenge') game.challenge()
  if (op === 'cycle') game.cycle(v)
}
$('online').onclick = () => (game.online || game.localRank || game.career ? menu() : net.open())
function previewServe(g, y = zone.ideal) {
  const stroke = equippedServe(g.equipment, serviceStroke(
    g.launch?.kind ?? g.kind,
    g.power,
    g.launch?.height ?? g.plannedTossHeight(),
    y,
    g.motion,
    g.pendingServe?.hand ?? g.held?.hand,
    g.direction,
  ))
  return g.striker?.curse && g.striker.armed === 'fire' ? criticalServe(stroke, g.ball.x) : stroke
}
function emoteCaption(id, player) {
  const line = $(id)
  let displayed
  return action => {
    if (displayed === action?.id) return
    displayed = action?.id
    line.hidden = !displayed
    if (displayed) line.textContent = player + '  ·  ' + emotes[displayed].line
  }
}
const myCaption = emoteCaption('myEmote', '我方')
const rivalCaption = emoteCaption('theirEmote', '对手')
let lastFillPct = -1, lastWinOp = '', lastWinLeft = '', lastWinWidth = '', lastCursorLeft = '', lastSmashScale = ''
function hud(elapsed = 0) {
  const g = game,
    p = g.human
  if (g.spectating) return
  touch?.update(g)
  const series = g.series
  const multi = series.bestOf > 1
  $('seriesLine').toggleAttribute('hidden', !multi)
  set('formatLabel', g.isPvp ? $('roomName').textContent + ' · 11 分制' :
    multi ? '第 ' + (series.scores.length + Number(g.phase !== 'over')) + ' 局' : '11 分制')
  if (multi) {
      set('seriesMode', g.career ? '高级 · BO3' : g.rated ? '全局 BP · BO' + series.bestOf : 'BO' + series.bestOf + '　先赢 ' + series.target + ' 局')
    set('seriesWins', '局分  ' + series.wins.join(' ∶ '))
  }
  $('middle').classList.toggle('playing', g.phase === 'play' || g.phase === 'toss')
  set('me', g.score[0])
  set('them', g.score[1])
  if (!g.isPvp) set('opponent', g.career?.club || (g.hell ? '地狱' : '电脑'))
  skillHud(g, set, gojoHud, shots.hud)
  myCaption(g.phase === 'over' ? null : p.emote)
  rivalCaption(g.phase === 'over' ? null : g.ai.emote)
  conditionHud(g, set, elapsed)
  $('myServe').toggleAttribute('hidden', g.server !== 1)
  $('cpuServe').toggleAttribute('hidden', g.server !== -1)
  set('movement', g.step)
  $('movement').classList.toggle('special', !!g.special && g.time < g.special.until)
  set('distance', (p.z - L).toFixed(2) + ' m')
  const charging = g.charging !== null,
    tossing = g.phase === 'toss' && g.server === 1
  const swing = g.strokeMotion
  const stroke = tossing || charging ? previewServe(g, tossing ? g.ball.y : zone.ideal) : null
  const pct = Math.round(
    100 *
      (charging
        ? g.tossPower
        : tossing
          ? stroke.power
          : g.phase === 'play' && g.receiver === 1
            ? clamp(g.power + 0.38 * swing.speed, 0, 1)
            : 0),
  )
  set('percent', pct + '%')
  if (pct !== lastFillPct) {
    lastFillPct = pct
    $('fill').style.width = pct + '%'
  }
  set('powerText', g.held ? (g.held.hand === 1 ? '正手蓄力' : '反手蓄力') : '击球力度')
  $('timing').toggleAttribute('hidden', !charging && !tossing)
  if (charging || tossing) {
    const hit = g.canServe
    const floor = zone.min - 0.065
    const apex = tossing ? (g.launch.originY ?? serveHoldY) + g.launch.height : 0
    const range = apex - floor
    $('timing').classList.toggle('hit', hit)
    const heightText = charging ? '+' + g.plannedTossHeight().toFixed(2) + ' m' : g.ball.y.toFixed(2) + ' m'
    set('height', touchMode ? pct + '% · ' + heightText : heightText)
    const quick = touch?.quickHand
    const hand = quick === 1 ? '正手' : '反手'
    set(
      'stage',
      quick && charging ? hand + ' · 按住自动抛球'
        : quick && g.forgiving ? hand + ' · 自动发球'
        : g.pendingServe
        ? '已预击 · 等球下落'
        : charging
          ? g.crouching ? '下蹲中 · 起身时抛得更高'
            : p.crouch ? '起身借力 · 松开空格抛球' : '引拍中 · 松开空格抛球'
          : hit
            ? g.held
              ? '现在松开'
              : '现在点击击球'
            : g.ball.vy > 0
              ? '上升中 · 等待下落'
              : '下降中 · 准备击球',
    )
    const winOp = tossing && g.ball.vy > 0 ? '0.35' : '1'
    const winLeft = charging ? '0' : (100 * (zone.min - floor)) / range + '%'
    const winWidth = charging
      ? g.tossPower * 100 + '%'
      : (100 * (Math.min(zone.max, apex) - zone.min)) / range + '%'
    const curLeft = 100 * (charging ? g.tossPower : clamp((g.ball.y - floor) / range, 0, 1)) + '%'
    if (winOp !== lastWinOp) { lastWinOp = winOp; $('window').style.opacity = winOp }
    if (winLeft !== lastWinLeft) { lastWinLeft = winLeft; $('window').style.left = winLeft }
    if (winWidth !== lastWinWidth) { lastWinWidth = winWidth; $('window').style.width = winWidth }
    if (curLeft !== lastCursorLeft) { lastCursorLeft = curLeft; $('cursor').style.left = curLeft }
    set(
      'brush',
      quick && g.forgiving ? '滑动加旋 · 不滑直接发球' :
      g.skill === captainSkill && g.skillActive
        ? '藏锋 · 长胶可防弹飞'
        : g.hookRules && g.kind === 2 && g.hideServe
          ? '部分遮挡也会弹飞 · 长胶可防'
          : charging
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
  $('spin').toggleAttribute('hidden', g.server !== 1 || g.phase === 'over')
  $('hookOption').toggleAttribute('hidden', !g.hookRules || g.kind !== 2 || g.server !== 1 || g.phase !== 'ready')
  if (!$('hookOption').hidden) set('hookRisk', g.athleteId === 'captain' ? '（对手可质疑）' : '（有判罚风险）')
  $('hideServe').checked = !!g.hideServe
  reviewHud(g, set)
  $('servePanel').toggleAttribute('hidden', activeLesson() || charging || g.phase !== 'ready' || !!g.timeout)
  set('kind', styles[g.kind].name)
  if (!g.machine) set('action', g.server === 1 ? '按住引拍' :
    g.isPvp ? (g.serverCharging ? '对手正在引拍' : '等待对手发球') : '准备接发')
  if (g.rated && g.serveTime != null) {
    set('action', (g.server === 1 ? '按住引拍' : '等待发球') + ' · ' + g.serveTime + ' 秒')
    if (charging && !touch?.quickHand) set('brush', '松开空格抛球 · 剩余 ' + g.serveTime + ' 秒')
  }
  const finishing = g.phase === 'over' && reaction && reaction.age < reaction.duration
  $('toast').toggleAttribute('hidden', activeLesson() || (g.phase !== 'point' && !finishing) || !!g.timeout ||
    !!reaction?.domain || !!reaction?.wind || g.purpleActive)
  if (g instanceof Camp) {
    campHud(g, set)
    if (g.phase === 'over' && !$('campResult').open) {
      freezeForScreen()
      campReport(g, set)
    }
  } else if (!$('toast').hidden) {
    const who = g.winner === 1 ? '你' : g.isPvp ? '对手' : g.hell ? '码农' : '电脑'
    set('outcome', g.warning ? '裁判判定 · 重发' : who + (reaction?.title ?? '得分'))
    set('pointReason', g.cause + '　·　' + g.rally + ' 拍')
  }
  if (g.phase === 'over' && !g.training && (!reaction || reaction.age >= reaction.duration)) showResult(g)
  else if (result.open) {
    result.close()
    look.center()
    aimed = false
  }
  const hideSpin = g.hideServeSpin
  const selectedHand = g.held?.hand ?? g.queue?.hand ?? g.receiveHand
  const serveRead =
    !hideSpin &&
    g.assist &&
    !!g.launch?.stroke &&
    ((g.phase === 'toss' && g.server === -1) || (g.phase === 'play' && g.receiver === 1 && g.rally === 1))
  const longFace = (serveRead || hideSpin) && longPipsLabel(g.equipment, selectedHand)
  $('readServe').toggleAttribute('hidden', !serveRead)
  if (serveRead) {
    const { top, side, depth } = g.launch.stroke
    const length = g.landing ? Math.abs(g.landing.z) : depth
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
      (length < shortDepth ? '短球 · 上步　' : length < longDepth ? '半长球　' :
        g.equipment?.blade === 'jpen' ? '长球 · 退半步　' : '长球 · 别贴台拧　') +
        (longFace ? longFace + '可消旋' :
          (down ? '向上提拉' : up ? '压拍挡回' : '稳定拍面') +
          (lateral ? (side > 0 ? ' · 向左修正' : ' · 向右修正') : '')),
    )
    $('readServe').dataset.spin = down ? 'down' : up ? 'up' : 'side'
  }
  const cue = activeLesson() || g.shouting ? null : smashCue(g)
  const banner = $('smashCue')
  banner.toggleAttribute('hidden', !cue)
  if (cue) {
    banner.dataset.phase = cue.airborne ? 'air' : cue.now ? 'go' : 'prepare'
    set('smashTitle', cue.airborne ? '空中击球' : cue.now ? '现在起跳' : '扣杀机会')
    const action = cue.backhand ? (g.equipment?.blade === 'jpen' ? '侧身正手扣杀' : '右键弧圈') : '左键扣杀'
    set('smashAction', cue.airborne ? action :
      cue.move ? cue.move + ' · 调整站位' : cue.now ? '空格 → ' + action :
      cue.backhand ? (g.direction < 0 ? 'D' : 'A') + ' 侧身或准备反手' : '准备按空格')
    const smashScale = 'scaleX(' + clamp(1 - cue.left / 1.25, 0, 1) + ')'
    if (smashScale !== lastSmashScale) { lastSmashScale = smashScale; $('smashFill').style.transform = smashScale }
  }
  $('rally').toggleAttribute('hidden', !!g.review || !['toss', 'play'].includes(g.phase))
  if (!$('rally').hidden) {
    let hint = g.feedback || (g.receiver === 1 ? '对方来球' : '等待回球')
    if (g.receiver === 1 && $('assist').checked) {
      const extra = extraReach(g.athleteId)
      const future = predictedContact(g, p, extra, g.elapsed)
      if (future) {
        const dx = (future.x - p.x) * g.direction
        const short = overTable(future)
        const profile = athlete(g.athleteId, g.equipment)
        if (g.held) {
          const hand = g.held.hand
          const power = clamp(g.power + 0.38 * swing.speed, 0, 1)
          const stroke = (!penBackhand(g.equipment, hand) && airShot(jumpAge(p, g.time), hand, future.y)) ||
            technique(p.z, short, hand, power, future.y > 1.39, hideSpin || cleavesSpin(g) ? 0 : future.top, swing.up,
              g.skill, g.equipment, profile)
          set('powerText', g.divingDrive(hand, power, stroke) ? '倒地爆冲' : stroke)
        }
        const backhand = g.equipment?.blade !== 'jpen' ? '右键 反手'
          : profile.jpenBackhandAttack && !short ? '右键 推挡 / 蓄力反手攻' : '右键 推挡'
        const hand = selectedHand ?? (dx > 0.145 ? 1 : -1)
        hint =
          (future.z < p.z - 0.83 - extra ? 'W 上步 · ' : dx > 0.74 + extra || dx < -0.5 - extra
            ? (future.x < p.x ? 'A 左移 · ' : 'D 右移 · ') : '') +
          (hand === 1 ? '左键 正手' : backhand) +
          (cleavesSpin(g) ? ' ·「捌」无视来旋' : isLongPips(g.equipment, hand) ? ' · 长胶消旋' :
            hideSpin ? '' : future.top < -33 ? ' · 上刷托球' : future.top > 67 ? ' · 压拍' : '')
      }
    }
    if (g.gojo && g.queue) set('powerText', g.queue.hand === 1 ? '正手预击' : '反手预击')
    if (g.phase === 'toss') {
      set('shot', g.server === 1 ? '我方发球' : '对方发球')
      set('hint', styles[g.launch.kind].name + ' · 抛高 ' + g.launch.height.toFixed(2) + ' m')
      if (g.isPvp && g.server === -1) {
        set('powerText', g.receiveHand ? (g.receiveHand === 1 ? '正手待接' : '反手待接') : '可提前按住接发')
      }
    } else {
      const shot = criticalFlight(g) ? '会心' : g.last
      set('shot', g.rally + ' 拍  ·  ' + shot + (!hideSpin && !serveRead && $('assist').checked ? ' · ' + g.spin : ''))
      if (hideSpin) {
        hint = cleavesSpin(g) ? '「捌」待发 · 可防弹飞' : g.launch.captainServe
          ? '藏锋 · ' + (longFace ? longFace + '可防弹飞' : '触拍后随机弹飞')
          : longFace ? longFace + '可防弹飞' : '观察拍面和球路'
      }
      if (g.rally === 2 && g.launch?.deflected)
        hint = (g.launch.captainServe ? '藏锋' : '遮挡发球') + ' · 触拍弹飞　' + hint
      if (g.rally === 2 && g.launch?.neutralized)
        hint = (g.receiver === 1 ? '对手' : '') + (g.launch.neutralizedBy === 'drive' ? '「捌」化解' : '长胶化解') +
          (g.launch.captainServe ? '藏锋' : '遮挡发球') + ' · ' + hint
      if (cue) hint = g.equipment?.blade === 'jpen' ? '侧身起跳 · 左键大力扣杀' : '空格起跳 · 左键大力扣杀 / 右键反手弧圈'
      if (g.receiver === 1 && g.last === '大力扣杀') hint = '快速退台 · 对准来球轻挡'
      if (g.receiver === 1 && !g.remaining && g.ball.y < 0.7 && g.ball.z < p.z + 0.09)
        hint = p.crouch ? '对准来球 · 左键或右键救球' : '低球 · 按住 Shift 下蹲救球'
      set('hint', g.recovering ? '倒地爆冲 · 起身后才能再次击球' : g.note || hint)
    }
  }
  if (g.shouting) {
    set('powerText', '振臂中 · 暂不能击球')
    if (g.server === 1) {
      if (g.phase === 'ready') set('action', '振臂结束后可发球')
      if (tossing) set('stage', '振臂中 · 暂不能击球')
    }
    if (!$('rally').hidden) set('hint', '振臂中 · 暂不能击球')
  }
}
const cameraTarget = new T.Vector3()
const tagPoint = new T.Vector3()
function placeWatchNames(g) {
  const tags = $('watchPlayers')
  if (tags.hidden || innerHeight <= 410) return
  for (let i = 0; i < 2; i++) {
    const player = i ? g.ai : g.human
    tagPoint.set(player.x, 1.86, player.z).project(camera)
    const x = Math.round((1 + tagPoint.x) * innerWidth / 2)
    const y = Math.round((1 - tagPoint.y) * innerHeight / 2)
    const transform = 'translate(clamp(4px,' + x + 'px - 50%,100vw - 100% - 4px),max(80px,' + y + 'px - 100%))'
    const tag = tags.children[i]
    if (tag.dataset.point !== transform) {
      tag.dataset.point = transform
      tag.style.transform = transform
    }
  }
}
// Side-on service cameras were framed for landscape. In portrait, fit the
// player's stance and the far corners without changing aim or movement yaw.
function frameTouchServe(p, amount) {
  camera.updateMatrixWorld()
  const halfWidth = camera.aspect * Math.tan(camera.fov * PI / 360)
  let left = Infinity, right = -Infinity
  function include(x, z) {
    const v = cameraTarget.set(x, 1, z).applyMatrix4(camera.matrixWorldInverse)
    const projected = -v.x / (v.z * halfWidth)
    left = Math.min(left, projected)
    right = Math.max(right, projected)
  }
  include(p.x - 0.53, p.z)
  include(p.x + 0.53, p.z)
  include(-W, -L)
  include(W, -L)
  include(-W, L)
  include(W, L)
  camera.zoom = mix(1, Math.min(1, 1.83 / (right - left)), amount)
  camera.setViewOffset(innerWidth, innerHeight,
    innerWidth * (left + right) * 0.25 * camera.zoom * amount,
    innerHeight * 0.055 * amount, innerWidth, innerHeight)
}
function draw(elapsed = 0) {
  const g = game,
    p = g.human,
    b = g.ball
  const cut = g.diveCut != null
  const cutPanel = $('diveCut')
  cutPanel.toggleAttribute('hidden', !cut || g.spectating)
  document.body.classList.toggle('diving', cut)
  if (reaction && (g.phase === 'point' || g.phase === 'over')) reaction.age += elapsed
  else reaction = null
  const cheer = reaction && (reaction.domain || reaction.gojo || reaction.wind || !p.emote) && reaction.age < reaction.duration ? reaction : null
  const domain = cheer?.domain ? { kind: 'domain', age: cheer.age, duration: cheer.duration } : null
  const fusion = g.purpleActive
  document.body.classList.toggle('in-domain', !!domain || fusion)
  document.body.classList.toggle('gojo-cheer', !!cheer?.gojo)
  const highlight = cheer && (cheer.gojo || cheer.kind !== 'point')
  const reviewing = g.review?.stage === 'replay'
  stands.sync(g.seats, g.ownSeat, g.mirrored)
  const receiving = !g.spectating && receivingServe(g)
  const first = !g.spectating && (receiving || firstPerson) && !cheer && !cut && !reviewing
  const viewButton = $('view')
  if (viewButton.disabled !== receiving) {
    viewButton.disabled = receiving
    viewButton.title = receiving ? '接发时锁定第一人称，对方击球后恢复原视角' : '切换视角 (' + bindingLabel('KeyV') + ')'
    viewButton.querySelector('kbd').hidden = receiving
    viewButton.querySelector('span').textContent = receiving || firstPerson ? '第一人称' : '第三人称'
  }
  const poseTime = g.time + (cheer && (g.timeout || (g.online && g.phase === 'over')) ? cheer.age * g.rate : 0)
  const humanTime = divePoseTime(p, poseTime, g.receiver === -1 ? g.diveCut : null)
  const rivalTime = divePoseTime(g.ai, poseTime, g.receiver === 1 ? g.diveCut : null)
  const display = cheer?.kind ?? ''
  if (renderer.domElement.dataset.celebration !== display) renderer.domElement.dataset.celebration = display
  document.body.classList.toggle('celebrating', !!cheer || (!!reaction && g.phase === 'point'))
  const shoutAges = [p.shoutAge, g.ai.shoutAge]
  const hideEffects = !!domain || fusion || cut || reviewing || reduceMotion.matches
  drawEffects(g, cheer, elapsed, first, hideEffects, shoutAges)
  skillEffects.draw(g, elapsed, first, hideEffects)
  drawCurse(g, first, domain || fusion || reviewing || cut, reduceMotion.matches || shots.simple)
  const camp = g instanceof Camp
  const feeding = g.training && g.server === -1
  if (camp) drawCamp ??= makeCampView(scene)
  drawCamp?.(camp ? g : null)
  // The review camera ends at the receiver's eyes, inside their model.
  playerGroup.visible = !reviewing || g.server === 1
  opponentGroup.visible = !camp && (!reviewing || g.server === -1)
  const setup = !feeding && ['ready', 'toss'].includes(g.phase),
    toss = g.phase === 'toss' ? clamp((b.y - (g.launch.originY ?? serveHoldY)) / g.launch.height, 0, 1) : 0
  const style = g.launch?.kind ?? g.kind
  const preview = setup && g.server === 1 ? previewServe(g) : null
  const incoming = prepareStroke(g)
  const player = playerModel(g), rival = rivalModel(g)
  const dir = g.direction
  const emoteEyes = human(
    p,
    b,
    humanTime,
    first,
    setup && g.server === 1,
    toss,
    style,
    g.launch?.charge ?? g.tossPower,
    preview
      ? { ...preview, phase: g.phase, hook: g.launch?.hook }
      : null,
    g.receiver === 1 ? incoming : null,
    setup || g.phase === 'play' ? look.hand : null,
    player.track,
    player.id,
    domain ? null : cheer,
    g.equipment,
    shoutAges[0],
    domain && cheer.side === 1 ? domain : fusion ? null : g.gojo?.field,
  )
  if (!camp) ai(
    g.ai,
    b,
    rivalTime,
    false,
    setup && g.server === -1,
    toss,
    g.cpuStyle,
    g.online && !g.ranked ? (g.launch?.charge ?? g.ai.tossPower ?? 0) : (g.launch?.draw ?? g.aiDraw),
    { ...g.launch?.stroke, phase: g.phase, hook: g.launch?.hook },
    g.receiver === -1 ? incoming : null,
    null,
    rival.track,
    rival.id,
    domain ? null : cheer,
    g.rivalEquipment,
    shoutAges[1],
    domain && cheer.side === -1 ? domain : fusion ? null : g.rivalGojo?.field,
  )
  const server = g.server === 1 ? p : g.ai
  const stowed = g.phase === 'ready' && (feeding || server.emote || server.shoutAge != null)
  ball.visible = g.phase !== 'point' && g.phase !== 'over' && !stowed
  ball.position.set(b.x, b.y, b.z)
  // At contact the tracking silhouette used to draw the ball on top
  // of the red back of the racket, even when it hit the black face.
  const hookContact = p.swing?.kind === 2 && g.time - p.swing.time < 0.085
  through.visible = !g.spectating && ball.visible && !first && b.z > 0 && !setup && !hookContact
  through.position.copy(ball.position)
  through.quaternion.copy(ball.quaternion)
  shade.visible = ball.visible
  const over = Math.abs(b.z) < L && Math.abs(b.x) < W
  shade.position.set(b.x, over ? H + 0.002 : 0.01, b.z)
  shade.material.opacity = over ? 0.8 - clamp(b.y - H, 0, 0.6) : 0.28
  marker.visible = !!(!g.spectating && g.landing && g.remaining && g.receiver === 1 && $('assist').checked)
  if (marker.visible) marker.position.set(g.landing.x, H + 0.003, g.landing.z)
  target.visible = !g.spectating && !stowed && !g.shouting && (aimed || camp) && ((setup && g.server === 1) || (g.phase === 'play' && g.receiver === 1))
  target.position.set(
    preview?.aim ?? g.motion.aim * 0.659,
    H + 0.003,
    -(preview?.depth ?? 1 + g.motion.pitch * 0.13),
  )
  const narrow = Math.max(0, 1.31 - camera.aspect)
  const drop = g.recovering ? divePose(humanTime - p.swing.time).drop : 0
  const crouch = T.MathUtils.smoothstep(p.crouch ?? 0, 0, 1)
  const lift = jumpLift(jumpAge(p, poseTime))
  const highTrack = g.phase === 'play' ? Math.max(0, b.y - 1.82) : 0
  if (camera.view?.enabled) {
    camera.zoom = 1
    camera.clearViewOffset()
  }
  if (first) {
    receiveEye(p, poseTime, 1, camera.position)
    camera.position.x -= dir * 0.14 * drop
    camera.position.y -= 0.44 * drop
    camera.fov = (receiving ? 52 : 67) + narrow * 24
    if (receiving) {
      // Look along the toss line from the player's stance, keeping the
      // service contact just above the reticle, even on a wide receive.
      const range = Math.hypot(b.x - camera.position.x, b.z - camera.position.z)
      const gaze = 0.87 + 0.65 * Math.max(0, b.y - 1.5)
      // At the near corner a high toss can otherwise disappear behind the score.
      camera.lookAt(b.x, Math.max(gaze, b.y - 0.26 * range), b.z)
    } else {
      camera.lookAt(mix(0, p.x, 0.33), 0.74 + 0.6 * lift + 0.82 * highTrack - 0.48 * crouch, p.z - 2.39)
    }
    camera.rotation.reorder('YXZ')
    if (g.server===1 && (setup || p.swing?.kind!=null)) {
      serveCamera(camera,p,b,setup?style:p.swing.kind,toss,setup?0:g.time-p.swing.time,setup,dir)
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
    const k = feeding || camp ? 1 :
      g.phase === 'point'
        ? 1 - T.MathUtils.smoothstep(g.clock, 0.81, 1.22)
        : T.MathUtils.smoothstep(progress, 0, 1)
    // Frame the player and the table together even outside the sidelines
    // or after a full retreat. Keep the original near-table serve angles.
    const flank = serving ? 0 : T.MathUtils.smoothstep(Math.abs(p.x), 0.95, 2.85)
    const deep = T.MathUtils.smoothstep(p.z, 3.05, 5.65)
    camera.fov = 43 + 2 * k + narrow * 29 + (feeding && !camp ? 5 : 0) + 8 * flank + 4 * deep
    const serveKind = g.phase === 'point' ? g.kind : style
    const armSide = serveKind === 1 ? -1.88 : 0.38
    const shift = g.server === 1 ? (1 - k) * armSide : 0
    // The apex of a rising toss can exceed 3 m. Follow it gradually and
    // widen the view so the tossing arm stays in frame on the way down.
    const highToss = serving ? Math.max(0, b.y - 1.5) : 0
    const followToss = highToss < 0.4 ? highToss ** 2 / 0.8 : highToss - 0.2
    const track = serving ? followToss * (serveKind === 2 ? 0.8 : 1) : 0.52 * highTrack
    camera.position.set(
      p.x * (0.38 + 0.42 * flank) + dir * (0.224 + shift),
      2.48 + 1.03 * k + (armSide < 0 ? 0.35 * (1 - k) : 0) + (camp && !feeding ? 0.64 : 0) + 0.65 * deep,
      p.z + 2.36 + 0.83 * k + (feeding && !camp ? .51 : 0) + 0.52 * flank,
    )
    const profile = g.server === 1 && serveKind === 0 ? 1 - k : 0
    if (profile) {
      camera.position.lerp(cameraTarget.set(p.x + dir * 1.3, 2.19, p.z + 3.54), profile)
    }
    const hookProfile = g.server === 1 && serveKind === 2 ? 1 - k : 0
    if(hookProfile) {
      // Leave a clear sight line between the head, tossing palm and playing arm.
      camera.position.lerp(cameraTarget.set(p.x + dir * 2.65, 2.34, p.z + 2.11), hookProfile)
      camera.fov = mix(camera.fov,52,hookProfile)
    }
    // Frame the whole stance, keeping the shoes clear of the serve panel.
    const wide = g.server === 1 && (serveKind === 1 || serveKind === 3) ? 1 - k : 0
    const back = serveKind === 1
    if (wide) {
      camera.position.lerp(cameraTarget.set(p.x + dir * (back ? -2.25 : 1.68), 2.34, p.z + 3.26), wide)
      camera.fov = mix(camera.fov, 46 + narrow * 25, wide)
    }
    camera.fov += 7 * T.MathUtils.smoothstep(highToss, 0, 1.8)
    const targetX = mix(mix(p.x * (0.17 + 0.12 * flank) + dir * 0.097, p.x + dir * 1.27, profile), p.x + dir * 0.38, hookProfile * 0.75)
    const targetY = mix(mix(1.087 - 0.68 * k, 0.72, profile), 1.04, hookProfile)
    camera.lookAt(
      mix(targetX, p.x + dir * (back ? -0.88 : 0.91), wide),
      mix(targetY, 0.63, wide) + track - 0.36 * drop - 0.14 * crouch,
      p.z - mix(mix(mix(2.36, 1.7, profile), 1.36, hookProfile), 1.47, wide) - 0.84 * deep,
    )
    if (touchMode && camera.aspect < 0.9 && g.server === 1 && k < 1 && !cut && !reviewing && !cheer)
      frameTouchServe(p, (1 - k) * (1 - T.MathUtils.smoothstep(camera.aspect, 0.6, 0.9)))
  }
  const baseYaw = viewYaw(camera)
  turnView(camera, look.camera, sensitivity.valueAsNumber / 100)
  if (!cut && !g.review) g.moveYaw = movementYaw(camera, baseYaw)
  // Keep the animated turn out of WASD, aim and network input. A stroke
  // cancels the pose and immediately restores the normal court camera.
  if (emoteEyes) {
    emoteCamera(camera, emoteEyes)
    if (receiving) receiveEye(p, poseTime, 1, camera.position)
  }
  if (highlight) {
    // Cut to a courtside camera on dead balls only. The next rally uses
    // the untouched gameplay view and mouse aim.
    const winner = cheer.side === 1 ? p : g.ai
    if (domain) domainCamera(camera, winner, cheer.side, cheer.age)
    else if (cheer.wind) windCamera(camera, winner, cheer)
    else if (cheer.gojo) gojoCheerCamera(camera, winner, cheer)
    else {
      const u = cheer.age / cheer.duration
      camera.position.set(winner.x + cheer.cameraSide * (2.85 - 0.35 * u), 1.42, winner.z - cheer.side * 2.09)
      camera.lookAt(winner.x, 1.04, winner.z)
      camera.fov = 41 + narrow * 21
    }
  }
  const view = reviewing ? 'review' : g.spectating ? (g.ownSeat == null ? 'overview' : 'seat-' + g.ownSeat)
    : cut ? 'dive' : first ? 'first' : 'third'
  if (renderer.domElement.dataset.view !== view) renderer.domElement.dataset.view = view
  if (reviewing) {
    drawReview(g, camera, ball, g.server === 1 ? human : ai, g.server === 1 ? player : rival, reduceMotion.matches)
    through.visible = marker.visible = target.visible = shade.visible = false
    trail.clear()
    impact.clear()
  } else if (g.spectating) {
    stands.camera(camera, g.ownSeat, g)
  } else if (cut) {
    const striker = g.receiver === -1 ? player : rival
    const progress = diveCamera(camera, g, striker, reduceMotion.matches)
    set('divePlayer', striker.name)
    set('diveSpeed', Math.round(3.6 * Math.hypot(b.vx, b.vy, b.vz)))
    $('diveProgress').style.transform = 'scaleX(' + progress + ')'
    through.visible = marker.visible = target.visible = false
    trail.clear()
  }
  drawManong(g, camera, reduceMotion.matches, set)
  impact.draw(camera, cut ? elapsed * 0.18 : elapsed)
  $('spinMonitor').toggleAttribute('hidden', !!g.review || cut || g.phase !== 'play' || !g.assist || g.hideServeSpin)
  if (!$('spinMonitor').hidden) {
    spinLens($('spinLens'), ball, camera)
    set('liveRotation', spinName(b.top, b.side))
    set('liveSpeed', Math.round(Math.hypot(b.top, b.side) / (2 * PI)) + ' 转/秒')
  }
  camera.updateProjectionMatrix()
  shots.draw(g, camera, shots.simple ? null : cheer, hideEffects || shots.simple)
  const covered = sorcery.draw(g, camera, elapsed, cheer)
  if (g.spectating) placeWatchNames(g)
  else if (!g.training && !paused && !result.open) replay.tape.capture(g, elapsed, humanTime, rivalTime, toss, incoming, cheer, preview, ball.quaternion)
  hud(elapsed)
  lessonUI()
  if (covered) return
  if (!reduceMotion.matches && elapsed > 0) stands.tick(elapsed)
  renderer.render(scene, camera)
}
function frame(now) {
  if (replay.open) { last = now; requestAnimationFrame(frame); return }
  if (touchMode) { syncControls(); touch.input(game) }
  // A mode switch can reset last after the browser sampled this frame's
  // timestamp. Never let the first frame subtract time from the next stroke.
  const elapsed = clamp((now - last) * 0.001, 0, 0.083)
  last = now
  if (paused && !showcase.draw(now)) roster.draw(now)
  if (!paused) {
    game.motion = readMotion(performance.now() / 1000)
    look.animate(elapsed, game.motion)
    if (game.online) net.frame(now, elapsed)
    if (game.phase !== 'over') adaptResolution(now, elapsed)
    acc += game.online && (game.waiting || game.timeout) ? 0 : elapsed * (game.simRate ?? game.rate)
    if (game.online) {
      const steps = Math.floor(acc / dt)
      if (steps > 0) {
        acc -= steps * dt
        if (!game.review && game.diveCut == null) {
          if (game.phase === 'play') {
            spinBall(ball, game.ball, steps * dt * (game.ballRate ?? 1))
            if (criticalFlight(game)) {
              fireTrail.sample(game.ball, (game.receiver === -1 ? game.human : game.ai).swing)
              trail.clear()
            } else {
              fireTrail.clear()
              trail.sample(game.ball)
            }
          } else {
            fireTrail.clear()
            trail.clear()
          }
        }
      }
    } else {
      while (acc >= dt) {
        game.tick(dt)
        acc -= dt
        if (game.review || game.diveCut != null) continue
        if (game.phase === 'play') spinBall(ball, game.ball, dt * (game.ballRate ?? 1))
        if (criticalFlight(game)) {
          fireTrail.sample(game.ball, (game.receiver === -1 ? game.human : game.ai).swing)
          trail.clear()
          continue
        }
        fireTrail.clear()
        if (game.phase === 'play') trail.sample(game.ball)
        else trail.clear()
      }
    }
    if (!muted) sounds?.frame(game)
    if (result.open && game.phase === 'over') showResult(game)
    else draw(elapsed)
  }
  requestAnimationFrame(frame)
}
function menu(showGuide = false) {
  if (paused || result.open || game.spectating) return
  touch?.reset()
  wheel.cancel()
  net.input('pause', true)
  sounds?.stop()
  paused = true
  game.held = null
  game.charging = null
  pointer.leave()
  game.queue = null
  game.stopInput()
  $('guide').open = showGuide
  const peaks = game.isPvp && net.peaks()
  $('networkStats').hidden = !peaks
  if (peaks) {
    for (const el of $('networkStats').querySelectorAll('[data-metric]')) {
      const ms = peaks[el.dataset.metric]
      el.textContent = ms == null ? '—' : ms + ' ms'
    }
  }
  set('title', game instanceof Camp ? '暂停训练' : game.online && !game.ranked ? '联机设置 · 比赛继续' : '暂停比赛')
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
  if (game.diveCut != null || game.review || receivingServe(game)) return
  firstPerson = !firstPerson
  document.querySelector('#view span').textContent = firstPerson ? '第一人称' : '第三人称'
}
function sound() {
  muted = levels.muted = !muted
  saveLevels(levels)
  sounds?.refresh()
  if (muted) {
    sounds?.stop()
    voices.silence()
  }
  paintSound()
  unlock()
  if (!muted) signal('ui.select')
}
function paintSound() {
  $('homeAudio').querySelector('span').textContent=muted?'声音关闭':'声音开启'
  $('homeAudio').querySelector('.soundwave').setAttribute('d', muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8M19 5q7 7 0 14')
  $('waves').setAttribute('d', muted ? 'M16 9l6 6m0-6-6 6' : 'M16 8q4 4 0 8M19 5q7 7 0 14')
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
  if (game.career) return openCareer()
  if (game instanceof Camp) return startCamp(game.settings)
  if (game.localRank) return openHome()
  if (game.online) return leaveTable()
  if (activeLesson()) { game.next(game.lesson); return resume() }
  resetMatchEffects()
  game.reset()
  resume()
}
$('assist').onchange = () => (game.assist = $('assist').checked)
$('easyServe').onchange = () => (game.easyServe = $('easyServe').checked)
$('hideServe').onchange = () => control('conceal', $('hideServe').checked)
$('challengeServe').onclick = () => control('challenge')
$('skillButton').onclick = () => control('skill')
$('timeoutButton').onclick = () => control('timeout')
$('sound').onclick = sound
$('view').onclick = view
let servePointer
if (!touchMode) $('start').onpointerdown = (e) => {
  if (e.button !== 0) return
  servePointer = e.pointerId
  e.preventDefault()
  pointer.enter()
  unlock()
  control('charge')
}
if (!touchMode) window.addEventListener('pointerup', e => {
  if (e.button !== 0 || e.pointerId !== servePointer) return
  servePointer = null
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
const arenaButtons = [...document.querySelectorAll('#arenaTheme button')]
function paintArenaTheme(theme) {
  for (const button of arenaButtons) {
    const selected = button.dataset.arena === theme
    button.classList.toggle('selected', selected)
    button.setAttribute('aria-pressed', String(selected))
  }
}
function setArenaTheme(theme) {
  const active = saveArenaTheme(stands.setTheme(theme))
  paintArenaTheme(active)
  if (!home.open && !replay.open) renderer.render(scene, camera)
}
paintArenaTheme(stands.theme)
for (const button of arenaButtons) button.onclick = () => setArenaTheme(button.dataset.arena)
const options = [...$('difficulty').children]
function setPracticeLevel(i) {
  game.level = i
  $('easyServe').disabled = false
  set('serveLabel', '发球辅助 · 提前点按或按住')
  options.forEach((b, j) => b.classList.toggle('selected', j === i))
}
options.forEach((button, i) => {
  button.onclick = () => {
    if (game.training || game.online || game.ranked || game.career || game.level === i) return
    const changeOpponent = game.level === HELL_LEVEL || i === HELL_LEVEL
    if (changeOpponent && (game.phase !== 'ready' || game.score.some(Boolean) || game.series.scores.length) &&
        !window.confirm('切换地狱难度将更换对手，并从 0 比 0 重开整场比赛。确认切换吗？')) return
    setPracticeLevel(i)
    soloLevel = i
    if (changeOpponent) {
      resetMatchEffects()
      game.reset()
      showPlayers(game)
    }
  }
})
function desktopDown(e, code) {
  if (paused || result.open || e.ctrlKey || e.metaKey || e.isComposing) return
  if (game.spectating) {
    if (code === 'KeyM' && !e.repeat) sound()
    return
  }
  if (reaction?.wind && (code === 'Space' || e.key === 'Escape')) {
    e.preventDefault()
    sounds?.skipVictory()
    reaction = null
    shots.clear()
    return
  }
  if (e.altKey && e.key !== 'Alt') return
  if (wheel.keyDown(e, code) || !code) return
  e.preventDefault()
  if (code === 'KeyC' && game.skill === shoutSkill) {
    if (!e.repeat && game.canUseSkill) control('skill')
    return
  }
  if (game.striker?.curse && !game.training && (code === 'KeyC' ||
      (['KeyQ','KeyE'].includes(code) && !(game.server === 1 && ['ready','toss'].includes(game.phase))))) {
    if (!e.repeat) control('armShot', code === 'KeyC' ? 'fire' : code === 'KeyQ' ? 'slice' : 'drive')
    return
  }
  if (code === 'Space' && (receivingChallenge() || game.review)) {
    if (!e.repeat && game.canChallengeServe) control('challenge')
    return
  }
  if ((game.review || game.diveCut != null) && !['Escape', 'KeyM', 'AltLeft', 'AltRight'].includes(code)) {
    return
  }
  if (code === 'KeyT' && game instanceof Camp) {
    if (!e.repeat) openCamp()
    return
  }
  if (e.key === 'Alt') {
    if (!e.repeat) {
      game.held = null
      net.input('cancel')
      pointer.holdAlt(true)
    }
    return
  }
  if (code === 'Forehand' || code === 'Backhand' || code === 'KeyF') {
    if (touchMode || pointer.free || game.timeout) return
    if (!e.repeat) pointer.press(code)
    return
  }
  if (e.repeat) return
  if(activeLesson()&&['ArrowLeft','ArrowRight','KeyT'].includes(code)){
    if(code==='KeyT')$('lessonMap').click()
    else if(code==='ArrowRight')$('lessonNext').click()
    else $('lessonPrev').click()
    return
  }
  if (code === 'KeyT') {
    if (canTakeTimeout(game, 0)) control('timeout')
    return
  }
  if (game.timeout && !['Escape', 'KeyH', 'KeyM', 'KeyV'].includes(code)) return
  game.keyDown(code, e.timeStamp)
  if (isMoveKey(code)) net.input('down', code)
  switch (code) {
    case 'Space':
      pointer.enter()
      unlock()
      control(game.phase === 'play' ? 'jump' : 'charge')
      break
    case 'KeyC':
      if (game.striker) control('armShot', 'fire')
      else if (game.canUseSkill) control('skill')
      break
    case 'KeyB':
      control('conceal', !game.hideServe)
      break
    case 'KeyR':
      look.center()
      aimed = false
      break
    case 'KeyQ':
    case 'KeyE':
      if (game.striker && game.phase === 'play' && !game.training) {
        control('armShot', code === 'KeyQ' ? 'slice' : 'drive')
      } else if (game.athleteId === 'gojo' && game.phase === 'play' && !game.training) {
        unlock()
        control('gojo', code === 'KeyQ' ? 'blue' : 'red')
      } else cycle(code === 'KeyQ' ? -1 : 1)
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
}
function desktopUp(e, code, aborted = false) {
  if (!code || game.spectating) return
  if (aborted) wheel.cancel()
  if (wheel.keyUp(e, code)) return
  if (code === 'Forehand' || code === 'Backhand' || code === 'KeyF') return pointer.release(code, e.timeStamp)
  if (e.key === 'Alt' && pointer.free) {
    pointer.holdAlt(false)
    return
  }
  const held = game.keys.has(code)
  game.keyUp(code)
  if (!paused && isMoveKey(code)) net.input('up', code)
  if (!paused && (held || game.charging != null) && code === 'Space' && game.phase === 'ready' && game.server === 1) {
    if (aborted) {
      game.charging = null
      net.input('cancel')
    } else control('toss')
  }
}
window.addEventListener('keydown', e => desktopDown(e, actionFor(e.code)))
window.addEventListener('keyup', e => desktopUp(e, actionFor(e.code)))
window.addEventListener('blur', () => {
  if (game.spectating) return
  if (game.online && !paused) {
    for (const code of game.keys) if (isMoveKey(code)) net.input('up', code)
    net.input('cancel')
  }
  game.stopInput()
  game.held = null
  game.charging = null
  pointer.leave()
  if (!game.online && (['play', 'toss'].includes(game.phase) || (game instanceof Camp && game.phase === 'point'))) menu()
})
const home = $('homeMenu'), soloMenu = $('soloMenu'), panel = $('lessonPanel')
const activeLesson = () => game instanceof Tutorial
export function currentMode() {
  if ($('lobby').open || game.online || net.inHall) return 'pvp'
  if (home.open || soloMenu.open || $('campMenu').open || $('careerMenu').open) return 'menu'
  if (activeLesson()) return 'tutorial'
  if (game instanceof Camp) return 'camp'
  return game.ranked ? 'rank' : 'solo'
}
const offlineSolo = location.protocol === 'file:'
const canRankSolo = offlineSolo || web
if (offlineSolo) {
  $('rankBoard').querySelector('summary').textContent = '本机净得分榜'
  $('rankTable').setAttribute('aria-label', '本机净得分榜')
  set('rankRetry', '重试保存')
}
let soloLevel = 1, boardLevel = rankedLevels[0], boardRequest = 0
function showResult(g) {
  if (!result.open) {
    replay.finish(g)
    sorcery.clear()
    document.body.classList.remove('in-domain', 'gojo-cheer')
    pointer.leave()
    g.stopInput()
    result.style.setProperty('--mine', playerModel(g).color)
    result.style.setProperty('--rival', rivalModel(g).color)
    const opponent = g.career?.club || (g.isPvp ? g.rivalName || '对手' : g.hell ? '码农' : '电脑')
    const series = g.series, multi = series.bestOf > 1
    set('resultStage', multi ? 'BO' + series.bestOf + '　·　' + (g.hasNextGame ? '第 ' + series.scores.length + ' 局结束' : '全场结束') : '本局结束')
    if (g.career) set('resultStage', g.career.stage + (g.hasNextGame ? ' · 局间' : ' · 完赛'))
    set('resultTitle', g.hasNextGame ? (g.winner === 1 ? '你拿下这局' : opponent + '拿下这局') : g.winner === 1 ? '你赢了！' : opponent + '获胜')
    set('resultOpponent', opponent)
    const [me, them] = multi ? series.wins : g.score
    set('resultMine', me)
    set('resultTheirs', them)
    $('resultMine').classList.toggle('won', g.rated ? g.winner === 1 : me > them)
    $('resultTheirs').classList.toggle('won', g.rated ? g.winner === -1 : them > me)
    const history = $('seriesResults')
    history.hidden = !multi
    history.replaceChildren()
    if (multi) series.scores.forEach(([a, b], i) => {
      const item = document.createElement('span')
      item.className = a > b ? 'won' : 'lost'
      item.textContent = '第' + (i + 1) + '局　' + a + ' ∶ ' + b
      history.append(item)
    })
    $('rematch').disabled = false
    result.showModal()
  }
  const between = g.bpPending
  const friend = g.online && !g.ranked && !between
  $('postMatch').hidden = !friend
  $('nextRival').hidden = !friend || !g.randomPair || !!g.offline
  if(friend) {
    $('likeRival').disabled = !!(g.liked || g.likePending || g.offline)
    set('likeLabel',g.liked?'已点赞':g.likePending?'保存中…':'给对手点赞')
    set('resultLikes',g.likeError || ('我方获赞 '+g.myLikes+'　·　对手获赞 '+g.rivalLikes))
  }
  const stale = g.career && career.conflictMessage
  const message = stale || g.career?.message || (g.ranked ? g.rankMessage || '正在记录净得分…' : g.cause + (g.rally ? ' · ' + g.rally + ' 拍' : ''))
  const forfeit = g.rated && ['中途退出','发球超时'].includes(g.cause)
  set('reason', forfeit ? (g.winner === 1 ? '对手' : '我方') + g.cause + ' · 弃权判负'
    : g.disconnected && !g.rated ? '对手已离开房间' : message)
  $('ratingResult').hidden = !g.rated || between
  $('rematch').hidden = !!g.rated && !between
  set('resultHome',between?'认输并退出':'返回主界面')
  set('nextRival', g.rated ? '继续排位' : '换个对手')
  if (between) {
    const seconds = Math.max(0, Math.ceil((g.bpDeadline - performance.now()) / 1000))
    set('reason',(g.requested?'对手已就绪 · ':'') + seconds + ' 秒后按排阵自动开局')
    $('rematch').disabled = !!g.voted
    set('rematch',g.voted?'等待对手':'准备下一局')
    $('rankRetry').hidden = true
    return
  }
  if (g.rated) {
    const r = g.ratingResult
    if (g.rivalForfeit) {
      set('resultTitle', '你赢了！')
      $('resultMine').classList.add('won')
      $('resultTheirs').classList.remove('won')
    }
    set('resultStage', g.series.bestOf > 1 ? '全局 BP · BO' + g.series.bestOf + ' · 全场结束'
      : offlineSolo ? '本机排位 · 本局结束' : '联机排位 · 本局结束')
    set('ratingChange', !r ? '积分结算中…' : r.error ? '积分未能保存，本场不计分'
      : '积分  ' + r.before + ' → ' + r.after + '  (' + (r.delta > 0 ? '+' : '') + r.delta + ')')
    $('ratingChange').classList.toggle('loss', r?.delta < 0)
    $('ratingMargin').hidden = !r?.marginDelta
    if (r?.marginDelta) {
      const bonus = r.marginDelta, base = r.delta - bonus
      set('ratingMargin', '基础 ' + (base > 0 ? '+' : '') + base + ' 分 · ' +
        (bonus > 0 ? '净胜' : '净负') + ' ' + Math.abs(bonus) + ' 局 ' + (bonus > 0 ? '+' : '') + bonus + ' 分')
    }
  }
  $('rankRetry').hidden = !g.localRank || !g.rankFailed
  $('rematch').disabled = !!(friend && (g.voted || g.disconnected || g.waiting))
  const next = stale ? '重新载入赛季' : g.hasNextGame ? '下一局 · ' + (g.series.opener === 1 ? '我方先发' : '电脑先发')
    : g.career ? '返回赛季' : g.series.bestOf > 1 ? '再来一场' : '再来一局'
  set('rematch', g.disconnected ? '房间已关闭' : g.voted ? '等待对手同意' : g.requested ? '接受再战' : friend ? '邀请再战' : next)
}
$('rematch').onclick = () => {
  if (!result.open || game.phase !== 'over') return
  if (game.bpPending) return net.nextGame()
  if (game.rated) return
  if (game.online && !game.ranked) return net.rematch()
  if (game.localRank) {
    const next = () => startRanked(game.localRank.name, game.localRank.level, game)
    return net.profile ? next() : net.rankAccount(next, game.localRank.name)
  }
  if (game.online) return net.leave()
  if (game.career && (!game.hasNextGame || !career.isCurrent())) return openCareer()
  if (!game.nextGame()) game.reset()
  beginMode()
}
$('resultHome').onclick = leaveTable
result.oncancel = (e) => {
  e.preventDefault()
  leaveTable()
}
function freezeForScreen() {
  sounds?.stop()
  touch?.reset()
  paused = true
  game.stopInput()
  game.charging = game.queue = null
  pointer.leave()
}
function openHome() {
  document.body.classList.add('in-menu')
  resetMatchEffects()
  result.close()
  $('campMenu').close()
  $('campResult').close()
  if (game.online) net.leave()
  if (game.training || game.localRank || game.career) game = configuredSolo()
  document.body.classList.remove('career-playing')
  $('careerMenu').close()
  $('campBoard').hidden = $('campPauseEdit').hidden = true
  $('scoreboard').hidden = false
  set('resume', '继续比赛')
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
  document.body.classList.remove('in-menu')
  resetMatchEffects()
  if (!game.localRank && !game.career) game.athleteId = selectedId
  if (game.career) set('restart', '返回赛季')
  else if (!game.training && !game.online && !game.ranked) set('restart', game.series.bestOf > 1 ? '整场重开' : '重新开局')
  document.body.classList.toggle('career-playing', !!game.career)
  showPlayers(game)
  result.close()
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
const career = setupCareer({
  home: openHome,
  pick: () => ({ athleteId: selectedId, equipment: solo.equipment }),
  start(entry) {
    game = new Game(event)
    game.career = entry
    // Use standard reach and strokes for both seats, retaining the selected hand.
    game.athleteId = handedness(entry.athleteId) === -1 ? 'dazuo' : 'ma'
    game.equipment = entry.equipment
    game.rivalId = handedness(entry.rivalId) === -1 ? 'dazuo' : 'fan'
    game.rivalEquipment = entry.rivalEquipment
    game.assist = $('assist').checked
    game.easyServe = $('easyServe').checked
    game.reset(3)
    game.credits = [...entry.credits]
    for (const score of entry.scores) game.series.record(score)
    if (entry.scores.length) game.newGame()
    $('difficulty').parentElement.hidden = true
    beginMode()
  },
})
function openCareer() {
  if (game.career) openHome()
  home.close()
  career.open()
}
$('homeCareer').onclick = openCareer
const showCamp = campMenu(startCamp, () => {
  $('campMenu').close()
  if (game instanceof Camp && !game.done) resume()
  else openHome()
})
function openCamp() {
  freezeForScreen()
  home.close()
  $('menu').close()
  $('campResult').close()
  showCamp(game instanceof Camp ? game : null)
}
function startCamp(settings) {
  $('campMenu').close()
  $('menu').close()
  $('campResult').close()
  game = new Camp(settings, event)
  game.equipment = solo.equipment
  game.assist = $('assist').checked
  game.easyServe = $('easyServe').checked
  $('difficulty').parentElement.hidden = true
  $('easyServe').parentElement.hidden = game.machine
  $('scoreboard').hidden = true
  $('campBoard').hidden = $('campPauseEdit').hidden = false
  set('restart', '重新练习')
  set('resume', '继续训练')
  beginMode()
}
$('homeCamp').onclick = $('campEdit').onclick = $('campAdjust').onclick = $('campPauseEdit').onclick = openCamp
$('campAgain').onclick = () => startCamp(game.settings)
$('campHome').onclick = openHome
$('campResult').oncancel = (e) => { e.preventDefault(); openCamp() }
function selectLesson(i) {
  if(!activeLesson()||!lessons[i])return
  touch?.reset()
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
  panel.toggleAttribute('hidden', !mode)
  if (mode)updateLesson(game,athlete(game.athleteId).track,set)
}
$('lessonMap').onclick=()=>{
  freezeForScreen()
  $('curriculum').showModal()
}
$('closeMap').onclick=closeMap
$('curriculum').oncancel=e=>{e.preventDefault();closeMap()}
function leaveTable() {
  if (game.rated && (game.phase !== 'over' || game.bpPending) && !window.confirm('排位赛进行中，退出将判负并扣除积分。确认退出吗？')) return
  openHome()
}
$('homeButton').onclick = $('backHomeFromPause').onclick = leaveTable
home.oncancel = e => e.preventDefault()
soloMenu.oncancel = e => {e.preventDefault();openHome()}
$('homeTutorial').onclick = () => {
  game = new Tutorial(event, solo.equipment)
  document.body.classList.add("training")
  $("difficulty").parentElement.hidden=true
  $("easyServe").parentElement.hidden=true
  beginMode()
  lessonUI()
}
$('homeSolo').onclick = () => {
  home.close()
  rankPicks.open()
  soloMenu.showModal()
  pickLevel(soloLevel)
}
for (const [id, target] of [['homePvp','pvp'], ['homeHall','hall'], ['homeAccount','account']]) {
  $(id).disabled = !canRankSolo
  $(id).onclick = () => {
    home.close()
    net.open('',true,target)
  }
}
if (offlineSolo) set('roomCaption','本机双窗')
else if (phonePreview) {
  set('roomCaption','局域网对战')
  $('rankBoard').querySelector('summary').textContent = '局域网净得分榜'
  $('homePvp').title = '联机仅限同一台电脑提供的预览房间'
}
else if(!web)set('roomCaption','联机请使用在线版')
homeControls(home,sound)
const syncControls = setupControlSettings(touchMode)
$('soloBack').onclick = openHome
let bestOf = 1
const formatButtons = [...document.querySelectorAll('#formats button')]
for (const button of formatButtons) button.onclick = () => {
  bestOf = Number(button.dataset.bo)
  for (const other of formatButtons) other.setAttribute('aria-pressed', String(button === other))
  set('formatHint', bestOf === 1 ? '单局 · 11 分制，成绩不入榜' :
    'BO' + bestOf + ' · ' + button.querySelector('small').textContent + '，每局 11 分')
}
$('soloPractice').onclick = () => {
  game = configuredSolo()
  setPracticeLevel(soloLevel)
  game.reset(bestOf)
  beginMode()
}
$('lessonPrev').onclick = () =>selectLesson(game.lesson-1)
if (!touchMode) $('lessonFeed').onpointerdown = e=>{
  if(e.button !== 0 || !activeLesson() || lessons[game.lesson].serve==null)return
  servePointer = e.pointerId
  e.preventDefault()
  unlock()
  game.beginToss()
}
$('lessonFeed').onclick = e=>{
  if (touchMode && e.detail !== 0) return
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
  set('levelHint', [
    '节奏舒缓，适合熟悉击球时机。',
    '加强落点变化，适合连续攻防。',
    '回球更快，接发球时更擅长判断旋转。',
    '对手为码农，六项能力全满。小心会心一击和比分互换。',
  ][i])
  document.querySelectorAll('#soloLevels button').forEach(b => {
    const selected = Number(b.dataset.level) === i
    b.classList.toggle('selected', selected)
    b.setAttribute('aria-pressed', String(selected))
  })
  const ranked = isRankedLevel(i)
  $('rankPlay').disabled = !canRankSolo || !ranked
  set('rankLabel', ranked ? '排位挑战 · ' + levelNames[i] : '排位挑战')
  set('rankHint', !canRankSolo ? '请从在线版参加排位。' : !ranked ? '选高级或地狱可参加排位。'
    : offlineSolo ? '固定单局，成绩仅保存在本机浏览器。' : '固定单局，结束后上传比分。')
  set('soloMenuStatus', '')
  if (ranked) boardLevel = i
  if ($('rankBoard').open) showBoard(boardLevel)
}
document.querySelectorAll('#soloLevels button').forEach(b => (b.onclick = () => pickLevel(Number(b.dataset.level))))
$('rankAccount').disabled = !canRankSolo
$('rankAccount').onclick = () => net.rankAccount()
$('rankForm').onsubmit = e => {
  e.preventDefault()
  if (!canRankSolo || !isRankedLevel(soloLevel)) return
  const start = name => startRanked(name, soloLevel, rankPicks.current())
  if (net.profile) start(net.profile.name)
  else net.rankAccount(start)
}
function startRanked(name, level, pick) {
  game = new Game(event)
  game.athleteId = pick.athleteId
  game.equipment = normalizeEquipment(pick.equipment)
  game.level = level
  game.assist = $('assist').checked
  game.easyServe = $('easyServe').checked
  game.ranked = true
  game.localRank = {name, level}
  game.reset()
  $('difficulty').parentElement.hidden = true
  $('easyServe').parentElement.hidden = true
  set('restart','退出排位')
  beginMode()
  rememberRankedPick('solo', name, game)
}
async function submitLocalRank(g) {
  if (!g.localRank || g.phase!=='over' || g.rankSending || g.rankSaved) return
  const [mine, cpu] = g.score
  const diff=mine-cpu, score='净得分 '+(diff>0?'+':'')+diff
  g.rankFailed = false
  g.rankSending = true
  g.rankMessage = score + (offlineSolo ? ' · 正在保存…' : ' · 正在上传…')
  try {
    if (offlineSolo) {
      const { level, name } = g.localRank
      if (!localSoloBoard().record(level, name, mine, cpu)) throw Error('Invalid score')
    } else await net.submitRank({...g.localRank,mine,cpu})
    g.rankSaved = true
    g.rankMessage = score + (offlineSolo ? ' · 已计入本机榜' : ' · 已计入排行榜')
  } catch {
    g.rankFailed = true
    g.rankMessage = score + (offlineSolo ? ' · 本机保存失败，可点重试' : ' · 上传失败，可点重试')
  } finally {
    g.rankSending = false
    if (game === g && result.open) showResult(g)
  }
}
$('rankRetry').onclick = () => {
  const retry = () => submitLocalRank(game)
  if (net.profile || offlineSolo) retry()
  else net.rankAccount(retry, game.localRank.name)
}
async function showBoard(level) {
  boardLevel = level
  const id = ++boardRequest
  document.querySelectorAll('[data-board]').forEach(b => {
    const selected = Number(b.dataset.board) === level
    b.classList.toggle('selected', selected)
    b.setAttribute('aria-pressed', String(selected))
  })
  $('rankRows').replaceChildren()
  set('rankBoardStatus', canRankSolo ? '读取榜单…' : '共享排行榜请从在线游戏打开。')
  if (!canRankSolo) return
  try {
    const rows = offlineSolo ? localSoloBoard().list(level) : await net.board(level)
    if(id!==boardRequest) return
    set('rankBoardStatus',rows.length ? '每个账号保留最好一场。' : '还没人完成排位。')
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
  } catch {
    if (id === boardRequest) set('rankBoardStatus', offlineSolo
      ? '无法读取本机榜，请检查浏览器存储权限。' : '暂时连不上排行服务，稍后再试。')
  }
}
$('rankBoard').ontoggle = () => {if(soloMenu.open && $('rankBoard').open) showBoard(boardLevel)}
document.querySelectorAll('[data-board]').forEach(b=>(b.onclick=()=>showBoard(Number(b.dataset.board))))

if (!$('lobby').open) openHome()
setupUpdates(home)
draw()
// These meshes are hidden until contact. Three r180 defers link checks and
// uniform discovery until first use even after compileAsync completes.
// Warm only the new programs, without drawing or disabling error checks.
whenIdle(async () => {
  const existing = new Set(renderer.info.programs)
  const ready = renderer.compileAsync(shotEffects, camera, scene)
  const added = renderer.info.programs.filter(program => !existing.has(program))
  await ready
  if (renderer.getContext().isContextLost()) return
  for (const program of added) {
    if (renderer.info.programs.includes(program)) program.getUniforms?.()
  }
})
requestAnimationFrame(frame)
