import {createLessons,homeControls} from './coach.js'
import { setupReplay } from './replay-ui.js'
import { setupUpdates } from './updates.js'
import { setupCareer } from './career-ui.js'
import { HELL_LEVEL, isRankedLevel, levelNames, rankedLevels } from './difficulty.js'
import { createEndgame, finishEndgame } from './endgame.js'
import { setupEndgames, nextEndgame } from './endgame-ui.js'
import { PracticeTable, partnerLevels, practiceTitle, practiceLabel } from './partner-practice.js'
import { setupPartners } from './partner-ui.js'
import { secondBindings } from './team-controls.js'
import { setupTeamPanel, teamCamera, teamDevices, teamMeter } from './team-ui.js'
import { localSoloBoard } from './solo-board.js'
import { rememberRankedPick, setupSoloPicks } from './rank-loadout.js'
import { serveCamera } from './service-motion.js'
import { receiveEye, receivingServe } from './receive-view.js'
import { actorKey, castKey, myServe, myReturn, firstReceiver, serverKey } from './doubles.js'
import { doublesHud, doublesView, showTeams, teamNames } from './doubles-view.js'
import { readLevels, saveLevels } from './audio-mixer.js'
import { audioPanel } from './audio-panel.js'
import { courtAudio } from './court-audio.js'
import * as T from 'three'
import { Game, isMoveKey, overTable, returnStroke } from './game.js'
import { timeToSample } from './gojo.js'
import { jumpAge, jumpLift, longDepth, shortDepth, smashCue } from './tactics.js'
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
import { makeArena, mesh, shadow, PI } from './arena.js'
import { courtMarkers } from './court-markers.js'
import { previewTarget } from './shot-target.js'
import { readArenaTheme, saveArenaTheme } from './arena-theme.js'
import { predictedContact, prepareStroke } from './capture.js'
import { scoreSituation, receiveCue, pointAdvice } from './match-cues.js'
import { ballFocus, setupCourtOptions } from './visibility.js'
import { makeAthlete } from './athlete.js'
import { athlete, playerModel, rivalModel, handedness, extraReach, captainSkill, shoutSkill } from './characters.js'
import { setupRoster, showPlayers, skillHud } from './roster.js'
import { setupEquipment } from './equipment-ui.js'
import { normalizeEquipment, equippedServe, isLongPips, longPipsLabel } from './equipment.js'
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
import { criticalFlight, criticalSwing, criticalTrail, drawManong } from './manong-view.js'
import { criticalServe } from './manong.js'
import { curseView } from './curse-view.js'
import { courtPointer } from './pointer.js'
import { actionFor, bindingHint, bindingLabel, setPadLabels } from './keybindings.js'
import { setupGamepad } from './gamepad-controls.js'
import { createHaptics } from './haptics.js'
import { padAim } from './gamepad.js'
import { setupTouch, touchEnabled } from './touch.js'
import { setupControlSettings } from './control-settings.js'
import { installTouchCopy, touchHint } from './touch-copy.js'
import { trainingBall, resetBall, spinBall, spinLens, contactEffect, ballTrail } from './feedback.js'
import { repaintCards } from './card-art.js'
import { setupRenderStyle } from './render-style.js'
import { setXiaoLanQuality } from './xiaolan.js'
import { inkAthlete, inkMode } from './cel.js'
import { createResolutionScaler } from './resolution.js'
import { detailScale, frameMeter, readQuality, renderRatio, saveQuality } from './render-policy.js'
import { setupQuality } from './quality-ui.js'
import { advanceSolo } from './court-clock.js'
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
let graphicsLost = false
let courtPainted = false
let paintingFrame = false, needsRepaint = false, failedFrame = false
let lastFailure = -Infinity, retryAt = 0
const resolution = createResolutionScaler()
const frames = frameMeter()
let quality = readQuality()
// Mobile browsers can synchronously lay out the entire HUD when reading
// innerWidth between style writes. Only resize measures the live viewport.
const viewport = { width:1, height:1, ratio:0, dpr:1 }
let touchSize
function resize(force = false) {
  if (graphicsLost) return false
  scene.userData.compactLines = quality === 'smooth'
  const valid = innerWidth > 0 && innerHeight > 0
  const width = valid ? innerWidth : viewport.width
  const height = valid ? innerHeight : viewport.height
  const dpr = devicePixelRatio || 1
  const ratio = renderRatio(quality,resolution.scale,width,height,dpr,touchMode)
  viewport.dpr = dpr
  if (!force && width === viewport.width && height === viewport.height && ratio === viewport.ratio) return false
  if (touchMode && valid && (width!==viewport.width || height!==viewport.height || !touchSize)) {
    // A mobile frame can start before resize/ResizeObserver. Reading a cached
    // media query catches rotation without flushing styles between HUD writes.
    // Allow for integer window sizes at fractional zoom factors.
    const query = matchMedia('(min-width:'+(width-.51)+'px) and (max-width:'+(width+.51)+'px) and '+
      '(min-height:'+(height-.51)+'px) and (max-height:'+(height+.51)+'px)')
    touchSize = query.matches ? query : null
  }
  Object.assign(viewport, {width,height,ratio})
  setXiaoLanQuality(detailScale(quality,resolution.scale))
  // The canvas already fills #court via CSS. setPixelRatio would also
  // call setSize, allocating the previous dimensions before the new ones.
  renderer.setDrawingBufferSize(width, height, ratio)
  if ($('qualityPanel').open) displaySize()
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  return true
}
function adaptResolution(now, seconds) {
  const midRally = game?.phase === 'play' || game?.phase === 'toss'
  if (resolution.step(now, seconds, midRally, document.hidden) != null) resize()
}
const displaySize=setupQuality(renderer.domElement, frames, () => quality, mode=>{
  if (quality === mode) return
  quality = mode
  saveQuality(mode)
  frames.clear()
  if (resize() && !failedFrame) draw(0)
})
resize()
document.addEventListener('visibilitychange', () => frames.interrupt())
window.addEventListener('resize', () => {
  if (!resize()) return
  // Keep camera framing and the serve controls in the same orientation,
  // including a redraw from a paused menu before the next animation frame.
  if (touchMode) syncControls(viewport)
  if (paused && $('menu').open && !replay.open) draw()
})
const stands = makeArena(scene, readArenaTheme(), inkMode())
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
let drawCamp, partners
const ball = trainingBall()
const paintBall = inkAthlete(ball, true)
scene.add(ball)
const shotEffects = new T.Group()
scene.add(shotEffects)
const impact = contactEffect(shotEffects)
const drawEffects = playerEffects(scene)
const fireTrail = criticalTrail(scene)
const drawCurse = curseView(scene)
const drawFocus = ballFocus(shotEffects)
const reduceMotion = setupCourtOptions(touchMode, id => {
  if (id === 'assist' || id === 'easyServe') game[id] = $(id).checked
  if (id === 'easyServe' && localTable) {
    localTable.match.games[0].easyServe = game.easyServe
    if (localTable.friend) localTable.friend.player.easyServe = game.easyServe
  }
  if (id === 'calmCamera') {
    if (reduceMotion.matches) {
      reaction = null
      stands.clearNet()
    }
    impact.setCel(reduceMotion.matches ? false : inkMode())
  }
  if (paused && !replay.open && !home.open) draw()
})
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
const {marker,target,update:updateMarkers} = courtMarkers(shotEffects)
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
const sorcery = gojoEffects(reduceMotion, null, viewport)
const signal = id => sounds?.play(id)
paintSound()
const gojoHud = setupGojoDock(kind => {
  if (paused || result.open) return
  unlock()
  control('gojo', kind)
}, touchMode)
const shots = shotView(kind => {
  if (!paused && !result.open) control('armShot', kind)
}, touchMode, reduceMotion, viewport)
$('skipWind').addEventListener('click', () => sounds?.skipVictory())
function resetMatchEffects(previous) {
  resetFrameRecovery()
  frames.clear()
  if (!drillOrigin) replay.reset(previous)
  sounds?.stop()
  shots.clear()
  voices.reset()
  skillEffects.clear()
  sorcery.clear()
  document.body.classList.remove('in-domain', 'gojo-cheer')
}
function event(name, val, contact) {
  if (contact?.landingShot && !paused && !game.training && !game.spectating && !replay.open)
    replay.tape.place(contact)
  if (name==='bounce' && !paused && (contact?.surface==='net' || contact?.surface==='clipnet')) {
    if (!reduceMotion.matches) stands.hitNet(contact)
    if (!game.training && !game.spectating && !replay.open) replay.tape.hitNet(contact)
  }
  if (name === 'reset') sounds?.reset()
  else if (name === 'skillCast' && val.athleteId === 'sukuna' && val.skill === '解') {
    // An instant cast has no matching bat event. Reuse the court mixer and
    // leave any in-flight attack on its existing audio timeline.
    if (sounds && !paused && !muted && !document.hidden) {
      const source = game[castKey(game, val)]
      sounds.play('slash', source, 1, 0, 'rally')
      sounds.play('slash.short', source, .78, .14, 'rally')
      sounds.play('ja.sukuna.slice', source, .95, .16, 'rally')
    }
  }
  else if (sounds && !paused && !muted && !document.hidden) sounds.event(name, val, contact, game)
  if (name === 'skillCast' && val.athleteId !== 'striker') skillEffects.cast(val, game)
  if (name === 'shout') {
    voices.shout(val.mine, game.doubles ? (val.seat - game.doubles.seat + 4) % 4 : undefined)
    skillEffects.shout(val)
  }
  if (name === 'bat') {
    if (!paused && !document.hidden && document.hasFocus() && !replay.open)
      haptics.hit(game, val, contact, performance.now())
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
    if (reaction?.kind === 'match' && !shots.simple && ['striker', 'sukuna'].includes(reaction.athleteId)) {
      reaction.wind = true
      reaction.duration = 3.6
    }
    if (game.phase === 'over' && !game.training) pointer.leave()
    if (game.career && game.phase === 'over') career.finish(game)
    if (game.endgame && game.phase === 'over') finishEndgame(game)
    if (game.localRank && game.phase === 'over') submitLocalRank(game)
  }
  if (name === 'reset') {
    stands.clearNet()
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
let drillOrigin = null
const replay = setupReplay(() => stands.theme, {
  available: () => home.open || (result.open && (!game.online || game.localPractice) && !game.localRank),
  start(exercise, back) {
    // Neither an open online room nor a pending ranked result can be
    // suspended here. Their saved files still work from the home screen.
    drillOrigin = {
      game, localTable, back, home:home.open, paused, restart:$('restart').textContent,
      difficulty:$('difficulty').parentElement.hidden, easy:$('easyServe').parentElement.hidden,
    }
    localTable = null
    $('teamMeter').hidden = $('teamHelp').hidden = true
    document.body.classList.remove('pvp','partner-table','shared-court')
    const sequence = Array.isArray(exercise) ? exercise : null
    const drill = sequence ? sequence[0] : exercise
    startCamp({mode:'replay', drill, sequence, count:5, interval:0, zone:drill.zone})
  },
})
const showcase = setupShowcase(reduceMotion, unlock, effectAudio)
const roster = setupRoster((profile) => {
  selectedId = profile.id
  $('quickName').textContent = profile.name
  // Opening a room from a match must not change or reset the game it interrupted.
  if ($('lobby').open) return
  if ($('soloMenu').open) rankPicks.choose(profile.id)
  const restart = (game.freePractice || game.endgame) && game.athleteId !== profile.id
  if (game === solo && solo.athleteId !== profile.id) {
    solo.reset()
    replay.reset()
  }
  solo.athleteId = game.athleteId = profile.id
  if (restart) {
    resetMatchEffects()
    game.reset()
  }
  showPlayers(game)
  if (restart) draw()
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
  servePointer = null,
  last = performance.now(),
  acc = 0
const pointer = courtPointer($('court'), look, {
  touchMode,
  onAim: () => (aimed = true),
  onEscape: () => menu(),
  playable: () => !graphicsLost && !paused && !result.open && !game.spectating,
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
    courtInput('cancel')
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
let localTable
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
      servePointer = null
      pointer.leave()
      game.stopInput()
    }
    last = performance.now()
  },
  switchGame,
})
function switchGame(next, previous) {
  servePointer = null
  touch?.reset()
  wheel.cancel()
  resetMatchEffects(previous)
  result.close()
  $('menu').close()
  $('homeMenu').close()
  $('soloMenu').close()
  $('lessonPanel').hidden = true
  pointer.leave()
  game = next || configuredSolo()
  $('teamHelp').hidden = !game.sharedCourt
  $('teamMeter').hidden = !game.sharedCourt
  document.body.classList.toggle('in-menu', !next)
  document.body.classList.toggle('pvp', game.isPvp)
  document.body.classList.toggle('partner-table', !!game.localPractice)
  $('pingMs').textContent = game.isPvp && !game.localPractice ? '测速中' : ''
  $('online').title = game.isPvp && !game.localPractice ? '服务器往返延迟 · 点击打开联机设置' : '联机对战'
  // A recovered local table owns its lineup across rematches, even if the
  // default character was changed in the menu while the match was parked.
  if (next && !previous && !game.localPractice) game.athleteId = selectedId
  showPlayers(game)
  game.assist = !game.spectating && $('assist').checked
  look.center()
  aimed = false
  acc = 0
  event('reset')
  showTeams(game)
  set('restart', game.practiceSingles ? '更换对手' : game.localPractice ? '调整阵容' : next?.rated ? '认输并退出' : next?.ranked ? '退出排位' : next ? '退出房间' : '重新开局')
  $('difficulty').parentElement.hidden = !!next
  $('easyServe').parentElement.hidden = !!next && !game.localPractice
}
function courtInput(op, v, motion) {
  if (!localTable) return net.input(op, v, motion)
  localTable.input(op, v, motion ?? readMotion(performance.now()/1000), game.moveYaw)
}
function localStep(elapsed) {
  if (paused || !localTable || game.phase === 'over') return
  localTable.input('motion', null, game.motion, game.moveYaw)
  localTable.advance(elapsed)
  const state = localTable.read()
  const changed = game.doubles?.rival !== state.doubles?.rival
  if (state.timeout && !game.timeout) game.stopInput()
  if (state.phase === 'play' && (game.phase !== 'play' || state.rally !== game.rally)) {
    // Full local samples already start at contact. The receiver owns +Z.
    const samples = localTable.match.current.samples
    game.samples = state.receiver === 1 ? samples : samples.map(k => ({
      ...k, x:-k.x, z:-k.z, vx:-k.vx, vz:-k.vz,
    }))
  }
  Object.assign(game, state)
  if (changed) showPlayers(game)
  for (let i = 0; i < localTable.match.games.length; i++) {
    const player = game.doubles ? game[actorKey(game.doubles, i)] : i ? game.ai : game.human
    voices.sync(i, player.emote)
  }
  for (const [name, value, contact] of state.events) event(name, value, contact)
}
function beginPartners(settings, again = false) {
  if (again) localTable.rematch()
  else localTable = new PracticeTable({...settings, equipment:solo.equipment, wheel:wheel.slots})
  localTable.match.games[0].easyServe = $('easyServe').checked
  if (localTable.friend) localTable.friend.player.easyServe = $('easyServe').checked
  const next = new Game()
  next.sharedCourt=!!localTable.friend
  next.online = true
  next.easyServe = $('easyServe').checked
  if (localTable.settings.singles) next.practiceSingles = localTable.settings
  else next.practiceDoubles = localTable.settings
  next.playerNames = localTable.settings.lineup.map(id => athlete(id).name)
  next.rivalName = next.practiceSingles ? next.playerNames[1] : '对方'
  Object.assign(next, localTable.read())
  switchGame(next)
  paused = false
  last = performance.now()
  hud()
  unlock()
}
function receivingChallenge() {
  return game.hookRules && firstReceiver(game) &&
    (game.phase === 'toss' || (game.phase === 'play' && game.rally === 1))
}
function stickMove(code, down, time, walk, outer) {
  if (down) {
    const input = { touch: true, walk, outer }
    game.keyDown(code, time, input)
    if (game.online) courtInput('down', code, { ...readMotion(time / 1000), ...input })
  } else {
    game.keyUp(code)
    courtInput('up', code)
  }
}
if (touchMode) touch = setupTouch({
  viewport,
  sample: time => look.read(time),
  playable: () => !graphicsLost && !paused && !result.open && !game.spectating && !game.timeout && !game.review &&
    game.diveCut == null && game.phase !== 'over',
  control(op, value, time) {
    if (op === 'jump' && receivingChallenge()) return
    // Measure a flick at finger-up, not after a busy WebGL frame.
    if (op === 'release') game.motion = readMotion(time)
    control(op, value, op === 'release' ? game.motion : undefined)
  },
  move: stickMove,
  brush(dx, dy, time) {
    look.relative(dx, dy, time, !touch.split)
    aimed = true
  },
  cancel(hand) {
    if (hand && game.held && game.held.hand !== hand) return
    if (hand) game.held = null
    else game.charging = null
    look.clearStroke()
    courtInput('cancel')
  },
  center() { look.center(); aimed = false },
  wheel, unlock,
})
function control(op, v, motion) {
  if (result.open || game.spectating) return
  if (op === 'conceal' && !myServe(game)) return
  if (op === 'challenge' && !game.canChallengeServe) return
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
  if (game.online) return courtInput(op, v, motion)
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
$('online').onclick = () => (game.online || game.localRank || game.career || game.endgame || game.drill ? menu() : net.open())
function previewServe(g, y = zone.ideal) {
  let stroke = equippedServe(g.equipment, serviceStroke(
    g.launch?.kind ?? g.kind,
    g.power,
    g.launch?.height ?? g.plannedTossHeight(),
    y,
    g.strokeMotion,
    g.pendingServe?.hand ?? g.held?.hand,
    g.direction,
  ))
  if (g.doubles) stroke = g.doublesServe(stroke)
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
  if (g.spectating) {
    if (g.doubles) reviewHud(g, set)
    return
  }
  touch?.update(g)
  const series = g.series
  const multi = series.bestOf > 1
  const situation = scoreSituation(g)
  $('pressure').toggleAttribute('hidden', !situation)
  if (situation) {
    set('pressure', situation)
    $('pressure').classList.toggle('against', g.score[1] > g.score[0])
    $('pressure').classList.toggle('deuce', g.score[1] === g.score[0])
  }
  $('seriesLine').toggleAttribute('hidden', !multi)
  set('formatLabel', g.localPractice ? practiceLabel(g) : g.endgame ? g.endgame.label + ' · ' + levelNames[g.level] : g.isPvp ? $('roomName').textContent + ' · 11 分制' :
    multi ? '第 ' + (series.scores.length + Number(g.phase !== 'over')) + ' 局' : '11 分制')
  if (multi) {
    set('seriesMode', g.career ? '高级 · BO3' : 'BO' + series.bestOf + '　先赢 ' + series.target + ' 局')
    set('seriesWins', '局分  ' + series.wins.join(' ∶ '))
  }
  $('middle').classList.toggle('playing', g.phase === 'play' || g.phase === 'toss')
  $('middle').classList.toggle('shared-toss', !!g.sharedCourt && g.phase==='toss')
  set('me', g.score[0])
  set('them', g.score[1])
  $('me').classList.toggle('ahead', g.score[0] > g.score[1])
  $('them').classList.toggle('ahead', g.score[1] > g.score[0])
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
  const secondServe = g.sharedCourt && g.doubles.server===2 && (g.phase==='ready'||g.phase==='toss')
  const server = secondServe ? localTable.friend.player : g
  const charging = server.charging !== null,
    tossing = g.phase === 'toss' && (secondServe || myServe(g))
  const swing = g.strokeMotion
  const stroke = tossing || charging ? previewServe(server, tossing ? g.ball.y : zone.ideal) : null
  const pct = Math.round(
    100 *
      (charging
        ? server.tossPower
        : tossing
          ? stroke.power
          : g.phase === 'play' && myReturn(g)
            ? clamp(g.power + 0.38 * swing.speed, 0, 1)
            : 0),
  )
  set('percent', pct + '%')
  if (touchMode) $('force').toggleAttribute('hidden', g.phase === 'play' && !myReturn(g))
  if (pct !== lastFillPct) {
    lastFillPct = pct
    $('fill').style.width = pct + '%'
  }
  let powerText = g.held ? (g.held.hand === 1 ? '正手蓄力' : '反手蓄力') :
    g.queue ? (g.queue.hand === 1 ? '正手待击' : '反手待击') : '击球力度'
  $('timing').toggleAttribute('hidden', !charging && !tossing)
  if (charging || tossing) {
    const hit = server.canServe
    const floor = zone.min - 0.065
    const apex = tossing ? (g.launch.originY ?? serveHoldY) + g.launch.height : 0
    const range = apex - floor
    $('timing').classList.toggle('hit', hit)
    const heightText = charging ? '+' + server.plannedTossHeight().toFixed(2) + ' m' : g.ball.y.toFixed(2) + ' m'
    set('height', touchMode ? pct + '% · ' + heightText : heightText)
    const quick = touch?.quickHand
    const hand = quick === 1 ? '正手' : '反手'
    if (!secondServe) set(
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
      ? server.tossPower * 100 + '%'
      : (100 * (Math.min(zone.max, apex) - zone.min)) / range + '%'
    const curLeft = 100 * (charging ? server.tossPower : clamp((g.ball.y - floor) / range, 0, 1)) + '%'
    if (winOp !== lastWinOp) { lastWinOp = winOp; $('window').style.opacity = winOp }
    if (winLeft !== lastWinLeft) { lastWinLeft = winLeft; $('window').style.left = winLeft }
    if (winWidth !== lastWinWidth) { lastWinWidth = winWidth; $('window').style.width = winWidth }
    if (curLeft !== lastCursorLeft) { lastCursorLeft = curLeft; $('cursor').style.left = curLeft }
    if (!secondServe) set(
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
    powerText = charging
      ? '抛球力度'
      : g.held || g.pendingServe
        ? (stroke.hand === 1 ? '正手' : '反手') + '发球'
        : '左正手 · 右反手'
  }
  $('spin').toggleAttribute('hidden', !myServe(g) || g.phase === 'over')
  $('start').toggleAttribute('disabled', !!g.doubles && !myServe(g))
  $('hookOption').toggleAttribute('hidden', !g.hookRules || g.kind !== 2 || !myServe(g) || g.phase !== 'ready')
  if (!$('hookOption').hidden) set('hookRisk', g.athleteId === 'captain' ? '（对手可质疑）' : '（有判罚风险）')
  $('hideServe').checked = !!g.hideServe
  reviewHud(g, set)
  $('servePanel').toggleAttribute('data-partner', !!secondServe)
  $('servePanel').toggleAttribute('hidden', activeLesson() || charging || g.phase !== 'ready' || !!g.timeout)
  set('kind', styles[g.kind].name)
  if (!g.machine && (!g.doubles || myServe(g))) set('action', g.server === 1 ? '按住引拍' :
    g.isPvp ? (g.serverCharging ? '对手正在引拍' : '等待对手发球') : '准备接发')
  if (g.rated && g.serveTime != null) {
    set('action', (g.server === 1 ? '按住引拍' : '等待发球') + ' · ' + g.serveTime + ' 秒')
    if (charging && !touch?.quickHand) set('brush', '松开空格抛球 · 剩余 ' + g.serveTime + ' 秒')
  }
  const finishing = g.phase === 'over' && reaction && reaction.age < reaction.duration
  $('toast').toggleAttribute('hidden', activeLesson() || (g.phase !== 'point' && !finishing) || !!g.timeout ||
    !!reaction?.domain || !!reaction?.wind || g.purpleActive)
  const advice = $('toast').hidden ? '' : pointAdvice(g)
  $('pointAdvice').toggleAttribute('hidden', !advice)
  if (advice) set('pointAdvice', advice)
  if (g instanceof Camp) {
    campHud(g, set)
    if (g.phase === 'over' && !$('campResult').open) {
      freezeForScreen()
      campReport(g, set)
    }
  } else if (!$('toast').hidden) {
    const who = g.winner === 1 ? (g.doubles ? '我方' : '你') : g.isPvp ? '对手' : g.hell ? '码农' : '电脑'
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
    ((g.phase === 'toss' && firstReceiver(g)) || (g.phase === 'play' && myReturn(g) && g.rally === 1))
  const longFace = (serveRead || hideSpin) && longPipsLabel(g.equipment, selectedHand)
  $('readServe').toggleAttribute('hidden', !serveRead)
  if (serveRead) {
    // The ball can pick up a different rotation at its second bounce.
    // From then on, cue the stroke against the ball actually approaching.
    const bounced = g.phase === 'play' && g.remaining === 0
    const { top, side } = bounced ? g.ball : g.launch.stroke
    const { depth } = g.launch.stroke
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
    set('spinSpeed', (bounced ? '落台后 ' : '出手 ') + rps + ' 转/秒')
    const shortPanel = touchMode && viewport.width <= 480 && viewport.height <= 780 && viewport.height >= viewport.width
    set(
      'counter',
      shortPanel ? (length < shortDepth ? '短球上步' : length < longDepth ? '半长球' : '长球退步') +
        (longFace ? ' ' + longFace + '可消旋' :
          (down ? ' 提拉' : up ? ' 压拍' : ' 稳拍') + (lateral ? (side > 0 ? ' 左修' : ' 右修') : '')) :
      (length < shortDepth ? '短球 · 上步　' : length < longDepth ? '半长球　' :
        g.equipment?.blade === 'jpen' ? '长球 · 退半步　' : '长球 · 别贴台拧　') +
        (longFace ? longFace + '可消旋' :
          (down ? '向上提拉' : up ? '压拍挡回' : '稳定拍面') +
          (lateral ? (side > 0 ? ' · 向左修正' : ' · 向右修正') : '')),
    )
    const spin = down ? 'down' : up ? 'up' : 'side'
    if ($('readServe').dataset.spin !== spin) $('readServe').dataset.spin = spin
  }
  const cue = activeLesson() || g.shouting || (g.doubles && !myReturn(g)) ? null : smashCue(g)
  const banner = $('smashCue')
  banner.toggleAttribute('hidden', !cue)
  if (cue) {
    const phase = cue.airborne ? 'air' : cue.now ? 'go' : 'prepare'
    if (banner.dataset.phase !== phase) banner.dataset.phase = phase
    set('smashTitle', cue.airborne ? '空中击球' : cue.now ? '现在起跳' : '扣杀机会')
    const action = cue.backhand ? (g.equipment?.blade === 'jpen' ? '侧身正手扣杀' : '右键弧圈') : '左键扣杀'
    set('smashAction', cue.airborne ? action :
      cue.move ? cue.move + ' · 调整站位' : cue.now ? '空格 → ' + action :
      cue.backhand ? (g.direction < 0 ? 'D' : 'A') + ' 侧身或准备反手' : '准备按空格')
    const smashScale = 'scaleX(' + clamp(1 - cue.left / 1.25, 0, 1) + ')'
    if (smashScale !== lastSmashScale) { lastSmashScale = smashScale; $('smashFill').style.transform = smashScale }
  }
  let timing = null
  $('rally').toggleAttribute('hidden', !!g.review || !['toss', 'play'].includes(g.phase))
  if (!$('rally').hidden) {
    let hint = g.feedback || (g.receiver === 1 ? '对方来球' : '等待回球')
    if (myReturn(g) && $('assist').checked) {
      const extra = extraReach(g.athleteId)
      const future = predictedContact(g, p, extra, g.elapsed)
      if (future) {
        const dx = (future.x - p.x) * g.direction
        const short = overTable(future)
        const profile = athlete(g.athleteId, g.equipment)
        if (g.held) {
          const hand = g.held.hand
          const power = clamp(g.power + 0.38 * swing.speed, 0, 1)
          const { label: stroke } = returnStroke(g, p, 1, future, hand, power, {
            motion: swing, profile, equipment: g.equipment, skill: g.skill,
            age: jumpAge(p, g.time + timeToSample(g, future)), top: hideSpin || cleavesSpin(g) ? 0 : future.top,
          })
          powerText = g.divingDrive(hand, power, stroke) ? '倒地爆冲' : stroke
        }
        const backhand = g.equipment?.blade !== 'jpen' ? '右键 反手'
          : profile.jpenBackhandAttack && !short ? '右键 推挡 / 蓄力反手攻' : '右键 推挡'
        const hand = selectedHand ?? (dx > 0.145 ? 1 : -1)
        if (!cue && !activeLesson()) timing = receiveCue(g, future, hand)
        hint =
          (future.z < p.z - 0.83 - extra ? 'W 上步 · ' : dx > 0.74 + extra || dx < -0.5 - extra
            ? (future.x < p.x ? 'A 左移 · ' : 'D 右移 · ') : '') +
          (hand === 1 ? '左键 正手' : backhand) +
          (cleavesSpin(g) ? ' ·「捌」无视来旋' : isLongPips(g.equipment, hand) ? ' · 长胶消旋' :
            hideSpin ? '' : future.top < -33 ? ' · 上刷托球' : future.top > 67 ? ' · 压拍' : '')
      }
    }
    if (g.queue && myReturn(g)) powerText = g.queue.hand === 1 ? '正手预击' : '反手预击'
    if (g.phase === 'toss') {
      if (!g.doubles || myServe(g)) set('shot', g.server === 1 ? '我方发球' : '对方发球')
      if (!g.shouting && !secondServe) set('hint', styles[g.launch.kind].name + ' · 抛高 ' + g.launch.height.toFixed(2) + ' m')
      if (g.isPvp && firstReceiver(g)) {
        powerText = g.receiveHand ? (g.receiveHand === 1 ? '正手待接' : '反手待接') : '可提前按住接发'
      }
    } else {
      const shot = criticalFlight(g) ? '会心' : g.last
      set('shot', g.rally + ' 拍' + (shot ? '  ·  ' + shot : '') +
        (g.spin && !hideSpin && !serveRead && $('assist').checked ? ' · ' + g.spin : ''))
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
      if (!g.shouting && (!g.doubles || g.doubles.active === g.doubles.seat))
        set('hint', g.recovering ? '倒地爆冲 · 起身后才能再次击球' : g.note || hint)
    }
  }
  const gauge = $('receiveTiming')
  gauge.toggleAttribute('hidden', !timing)
  if (timing) {
    if (gauge.dataset.state !== timing.state) gauge.dataset.state = timing.state
    set('receiveLabel', timing.label)
    $('receiveFill').style.transform = 'scaleX(' + timing.fill + ')'
  }
  if (g.doubles) doublesHud(g, set)
  if (g.sharedCourt) teamMeter(g,localTable.friend,set)
  set('powerText', g.shouting ? '振臂中 · 暂不能击球' : powerText)
  if (g.shouting) {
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
  if (tags.hidden || viewport.height <= 410) return
  for (let i = 0; i < (g.doubles ? 4 : 2); i++) {
    const player = g.doubles ? g[actorKey(g.doubles, i)] : i ? g.ai : g.human
    tagPoint.set(player.x, 1.86, player.z).project(camera)
    const x = Math.round((1 + tagPoint.x) * viewport.width / 2)
    const y = Math.round((1 - tagPoint.y) * viewport.height / 2)
    const transform = 'translate(clamp(4px,' + x + 'px - 50%,100vw - 100% - 4px),max(80px,' + y + 'px - 100%))'
    const tag = tags.children[i]
    if (tag.dataset.point !== transform) {
      tag.dataset.point = transform
      tag.style.transform = transform
    }
  }
}
let serveBarTop = Infinity
// Side-on service cameras were framed for landscape. In portrait, fit the
// player's stance and the far corners without changing aim or movement yaw.
function frameNarrowServe(p, ball, amount, practice = false) {
  camera.updateMatrixWorld()
  const halfHeight = Math.tan(camera.fov * PI / 360)
  const halfWidth = camera.aspect * halfHeight
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity
  function include(x, y, z) {
    const v = cameraTarget.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
    if (v.z >= -.01) return
    const projected = -v.x / (v.z * halfWidth)
    const vertical = -v.y / (v.z * halfHeight)
    top = Math.max(top, vertical)
    bottom = Math.min(bottom, vertical)
    left = Math.min(left, projected)
    right = Math.max(right, projected)
  }
  for (const side of [-1,1]) {
    include(p.x + side * .53, 0, p.z + .34)
    include(p.x + side * .38, 1.8, p.z)
    include(side * W, H, -L)
    include(side * W, H, L)
  }
  if (ball) include(ball.x, ball.y, ball.z)
  const {width,height} = viewport
  // Fit the stance above the actual touch bar. Don't follow a relocated
  // button into the upper half of the viewport, or zoom out for dead balls.
  const floor = touchMode ? clamp(1 - 2 * (serveBarTop - 15) / height, -.84, -.08) : -.87
  const ceiling = practice ? Math.max(.51, 1 - 236 / height) : .91
  const zoom = Math.min(1, 1.83 / (right - left), (ceiling - floor) / (top - bottom))
  const raise = clamp(.11, floor - bottom * zoom, ceiling - top * zoom)
  camera.zoom = mix(1, zoom, amount)
  camera.setViewOffset(width, height,
    width * (left + right) * 0.25 * camera.zoom * amount,
    height * .5 * raise * amount, width, height)
}
function draw(elapsed = 0) {
  if (graphicsLost) return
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
  const receiving = !g.spectating && !g.sharedCourt && receivingServe(g)
  const first = !g.spectating && !g.sharedCourt && (receiving || firstPerson) && !cheer && !cut && !reviewing
  const viewButton = $('view')
  const locked = !!(receiving || g.sharedCourt)
  if (viewButton.disabled !== locked || (!!g.sharedCourt !== viewButton.hasAttribute('data-shared'))) {
    viewButton.disabled = locked
    viewButton.toggleAttribute('data-shared', !!g.sharedCourt)
    viewButton.title = g.sharedCourt ? '同屏双打固定双人视角' : receiving ? '接发时锁定第一人称，对方击球后恢复原视角' : '切换视角 (' + bindingLabel('KeyV') + ')'
    viewButton.querySelector('kbd').hidden = locked
    viewButton.querySelector('span').textContent = g.sharedCourt ? '同屏视角' : receiving || firstPerson ? '第一人称' : '第三人称'
  }
  const poseTime = g.time + (cheer && (g.timeout || (g.online && g.phase === 'over')) ? cheer.age * g.rate : 0)
  const humanTime = divePoseTime(p, poseTime, g.receiver === -1 ? g.diveCut : null)
  const rivalTime = divePoseTime(g.ai, poseTime, g.receiver === 1 ? g.diveCut : null)
  const display = cheer?.kind ?? ''
  if (renderer.domElement.dataset.celebration !== display) renderer.domElement.dataset.celebration = display
  document.body.classList.toggle('celebrating', !!cheer || (!!reaction && g.phase === 'point'))
  const hideEffects = !!domain || fusion || cut || reviewing || reduceMotion.matches
  drawEffects(g, cheer, elapsed, first, hideEffects)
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
  const servingHere = myServe(g)
  const preview = setup && servingHere ? previewServe(g) : null
  const incoming = prepareStroke(g)
  if (g.doubles) partners ??= doublesView(scene, human, ai, playerGroup, opponentGroup)
  const opponent = partners?.draw(g, poseTime, setup, toss, incoming, cheer, domain) ?? ai
  const player = playerModel(g), rival = rivalModel(g)
  const dir = g.direction
  const emoteEyes = human(
    p,
    b,
    humanTime,
    first,
    setup && servingHere,
    toss,
    style,
    g.launch?.charge ?? g.tossPower,
    preview
      ? { ...preview, phase: g.phase, hook: g.launch?.hook }
      : null,
    myReturn(g) ? incoming : null,
    setup || g.phase === 'play' ? look.hand : null,
    player.track,
    player.id,
    domain ? null : cheer,
    g.equipment,
    p.shoutAge,
    domain && cheer.actor === 'human' ? domain : fusion ? null : g.gojo?.field,
  )
  if (!camp) opponent(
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
    g.ai.shoutAge,
    domain && cheer.actor === 'ai' ? domain : fusion ? null : g.rivalGojo?.field,
  )
  const server = g[serverKey(g)]
  const stowed = g.phase === 'ready' && ((feeding && !g.drill) || server.emote || server.shoutAge != null)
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
  const secondActive = g.sharedCourt && g.doubles.active===2
  marker.visible = !!(!g.spectating && g.phase === 'play' && g.landing && g.remaining &&
    (myReturn(g) || (secondActive && g.receiver === 1)) && g.assist)
  if (marker.visible) marker.position.set(g.landing.x, H + 0.003, g.landing.z)
  const aiming = aimed || camp || (g.assist && (g.held || g.queue))
  target.visible = !!(!g.spectating && !stowed && !g.shouting && aiming &&
    ((setup && servingHere) || (g.phase === 'play' && myReturn(g))))
  if (target.visible) {
    const plan = preview ?? previewTarget(g, incoming)
    target.position.set(plan.aim, H + .003, -plan.depth)
  }
  if (secondActive && !stowed && !localTable.friend.player.shouting && (setup || g.phase==='play')) {
    const second=localTable.friend.player
    const plan=setup ? previewServe(second) : previewTarget(second, prepareStroke(second))
    target.visible=true
    target.position.set(plan.aim,H+.003,-plan.depth)
  }
  updateMarkers(viewport.height,g,reduceMotion.matches)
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
    if (servingHere && (setup || p.swing?.kind!=null)) {
      serveCamera(camera,p,b,setup?style:p.swing.kind,toss,setup?0:g.time-p.swing.time,setup,dir)
    }
  } else if (g.sharedCourt) {
    teamCamera(camera,g,viewport)
  } else if (g.doubles) {
    // Frame both lanes during the exchange. A partner crossing behind the
    // receiver should not drag that receiver's camera away from the table.
    const retreat = Math.max(0, p.z - 2.5)
    const high = Math.max(0, b.y - 1.75)
    camera.fov = 46 + narrow * 31 + 4 * high
    camera.position.set(0.42 * p.x, 3.75 + 0.46 * retreat, 5.42 + 0.9 * retreat)
    camera.lookAt(0.25 * p.x, 0.66 + 0.44 * high, 0.21 + 0.55 * retreat)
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
    if (camera.aspect < 1.12 && g.server === 1 && !cut && !reviewing && !cheer) {
      // The serving drill holds the high camera through contact. Keep the
      // ball and the racket above the bar and the far target below its score.
      const practice = camp && touchMode && !feeding
      const amount = (practice ? 1 : 1 - k) * (1 - T.MathUtils.smoothstep(camera.aspect, .84, 1.12))
      if (amount > 0) frameNarrowServe(p, setup ? b : null, amount, practice)
    }
  }
  const baseYaw = viewYaw(camera)
  if (!g.sharedCourt) turnView(camera, look.camera, sensitivity.valueAsNumber / 100)
  if (!cut && !g.review) g.moveYaw = g.sharedCourt ? 0 : movementYaw(camera, baseYaw)
  // Keep the animated turn out of WASD, aim and network input. A stroke
  // cancels the pose and immediately restores the normal court camera.
  if (emoteEyes && !g.sharedCourt) {
    emoteCamera(camera, emoteEyes)
    if (receiving) receiveEye(p, poseTime, 1, camera.position)
  }
  if (highlight) {
    // Cut to a courtside camera on dead balls only. The next rally uses
    // the untouched gameplay view and mouse aim.
    const winner = g[cheer.actor]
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
    const rig = g.doubles ? partners.reviewServer(g.doubles) : g.server === 1 ? human : ai
    drawReview(g, camera, ball, rig, g.server === 1 ? player : rival, reduceMotion.matches,viewport.height)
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
    set('liveSpeed', '实时 ' + Math.round(Math.hypot(b.top, b.side) / (2 * PI)) + ' 转/秒')
  }
  camera.updateProjectionMatrix()
  drawFocus(g, ball, reduceMotion.focus && !domain && !fusion, viewport.height)
  partners?.labels(g, camera, first, viewport)
  shots.draw(g, camera, shots.simple ? null : cheer, hideEffects || shots.simple)
  const covered = sorcery.draw(g, camera, elapsed, cheer)
  if (g.spectating) placeWatchNames(g)
  else if (!g.training && !paused && !result.open) replay.tape.capture(g, elapsed, humanTime, rivalTime, toss, incoming, cheer, preview, ball.quaternion)
  hud(elapsed)
  lessonUI()
  if (covered) return
  if (!reduceMotion.matches && elapsed > 0) stands.tick(elapsed)
  renderer.render(scene, camera)
  courtPainted = true
}
function sampleTrails(g) {
  const swing = criticalSwing(g)
  if (swing) {
    fireTrail.sample(g.ball, swing)
    trail.clear()
  } else {
    fireTrail.clear()
    if (g.phase === 'play') trail.sample(g.ball)
    else trail.clear()
  }
}
function soloTrails(game) {
  if (game.review || game.diveCut != null) return
  if (game.phase === 'play') spinBall(ball, game.ball, dt * (game.ballRate ?? 1))
  sampleTrails(game)
}
function resetFrameRecovery() {
  failedFrame = needsRepaint = false
  lastFailure = -Infinity
  retryAt = 0
  if (!graphicsLost) $('graphicsStatus').hidden = $('watchRecovery').hidden = true
}
function reportFrameFailure(error) {
  // Preserve the original stack and the browser's error event. A handled
  // paint error must remain visible in development and browser tests.
  if (typeof window.reportError === 'function') window.reportError(error)
  else console.error('RALLY frame', error)
}
function paintFrame(elapsed) {
  paintingFrame = true
  draw(elapsed)
  paintingFrame = false
}
function frame(now) {
  paintingFrame = false
  try {
    if (now >= retryAt) updateFrame(now)
    else last = now
  } catch (error) {
    reportFrameFailure(error)
    const isolated = now - lastFailure > 2000
    lastFailure = last = now
    if (graphicsLost) return
    if (paused || replay.open || result.open) {
      // Keep DOM navigation available if a menu preview fails.
      retryAt = now + 500
    } else if (paintingFrame && isolated) {
      // Redraw the same instant once, without advancing a local clock or
      // charging the missed interval to a shot. Never replay simulation work.
      needsRepaint = true
    } else if (game.spectating) {
      $('watchRecovery').hidden = false
      retryAt = now + 500
      needsRepaint = true
    } else {
      failedFrame = true
      const retry = '点「' + $('resume').textContent + '」重试。'
      $('graphicsStatus').textContent = game.isPvp && !localTable
        ? '画面异常，联机比赛仍在继续。' + retry
        : '已暂停，当前进度已保留。' + retry
      $('graphicsStatus').hidden = false
      menu()
    }
  } finally {
    // An exception must never leave a live match without a next frame.
    requestAnimationFrame(frame)
  }
}
function updateFrame(now) {
  if (paused || graphicsLost || replay.open || result.open || document.hidden || game.waiting) frames.interrupt()
  else frames.frame(now)
  if (!graphicsLost) gamepad.poll(now, game, paused)
  if (!graphicsLost && !paused && !result.open && localTable?.friend?.padIndex!=null &&
      !document.hidden && document.hasFocus()) {
    const other=localTable.friend
    if (other.pad(teamDevices().find(p=>p.index===other.padIndex),now)) menu()
  }
  if (replay.open) { last = now; return }
  if (graphicsLost) {
    suspendGraphics()
    last = now
    return
  }
  if (needsRepaint) {
    needsRepaint = false
    last = now
    if (!paused && !result.open) paintFrame(0)
    $('watchRecovery').hidden = true
    return
  }
  if (touchMode) {
    if (touchSize && !touchSize.matches) resize()
    syncControls(viewport)
    touch.input(game)
  }
  // A mode switch can reset last after the browser sampled this frame's
  // timestamp. Never let the first frame subtract time from the next stroke.
  const elapsed = clamp((now - last) * 0.001, 0, 0.083)
  last = now
  if (paused && !showcase.draw(now)) roster.draw(now)
  if (!paused) {
    game.motion = readMotion(performance.now() / 1000)
    look.animate(elapsed, game.motion)
    if (localTable) localStep(elapsed)
    else if (game.online) net.frame(now, elapsed)
    if (game.phase !== 'over') adaptResolution(now, elapsed)
    if (game.online) {
      if (!game.waiting && !game.timeout) acc += elapsed * (game.simRate ?? game.rate)
      const steps = Math.floor(acc / dt)
      if (steps > 0) {
        acc -= steps * dt
        if (!game.review && game.diveCut == null) {
          if (game.phase === 'play') spinBall(ball, game.ball, steps * dt * (game.ballRate ?? 1))
          sampleTrails(game)
        }
      }
    } else acc = advanceSolo(game, elapsed, acc, soloTrails)
    if (!muted) sounds?.frame(game)
    if (result.open && game.phase === 'over') showResult(game)
    else paintFrame(elapsed)
  }
}
function menu(showGuide = false) {
  if (paused || result.open || game.spectating) return
  servePointer = null
  touch?.reset()
  wheel.cancel()
  courtInput('pause', true)
  sounds?.stop()
  paused = true
  pointer.leave()
  game.stopInput()
  $('guide').open = showGuide
  const peaks = game.isPvp && !localTable && net.peaks()
  $('networkStats').hidden = !peaks
  if (peaks) {
    for (const el of $('networkStats').querySelectorAll('[data-metric]')) {
      const ms = peaks[el.dataset.metric]
      el.textContent = ms == null ? '—' : ms + ' ms'
    }
  }
  if (game.sharedCourt) set('teamHelp',localTable.friend.disconnected?'2P 手柄断开 · 现用键盘，点此重选':'2P 设备与按键')
  set('title', game.sharedCourt ? '同屏双打' : game instanceof Camp ? '暂停训练' : game.localPractice ? '暂停' + practiceTitle(game) : game.isPvp ? '联机设置 · 比赛继续' : '暂停比赛')
  $('menu').showModal()
}
function resume() {
  if (graphicsLost) return
  if (failedFrame) {
    try {
      event('reset')
      draw(0)
    } catch (error) {
      reportFrameFailure(error)
      $('graphicsStatus').textContent = '画面仍未恢复，可再次尝试或返回主菜单。' +
        (game.isPvp && !localTable ? '联机比赛仍在继续。' : '')
      return
    }
    resetFrameRecovery()
  }
  if (localTable?.friend) localTable.friend.bindings=secondBindings(actionFor)
  courtInput('pause', false)
  paused = false
  $('menu').close()
  if (!gamepad.active) pointer.enter()
  last = performance.now()
  unlock()
}
function view() {
  if (game.sharedCourt || game.diveCut != null || game.review || receivingServe(game)) return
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
  if (localTable) {
    const singles = !!game.practiceSingles
    openHome()
    $('homeSolo').click()
    return showPartners(singles)
  }
  if (game.online) return leaveTable()
  if (activeLesson()) { game.next(game.lesson); return resume() }
  resetMatchEffects()
  game.reset()
  resume()
}
$('hideServe').onchange = () => control('conceal', $('hideServe').checked)
$('challengeServe').onclick = () => control('challenge')
$('skillButton').onclick = () => control('skill')
$('timeoutButton').onclick = () => control('timeout')
$('sound').onclick = sound
$('view').onclick = view
if (!touchMode) $('start').onpointerdown = (e) => {
  if (e.button !== 0 || servePointer != null) return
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
if (!touchMode) window.addEventListener('pointercancel', e => {
  if (e.pointerId !== servePointer) return
  servePointer = null
  if (paused || game.keys.has('Space')) return
  game.charging = null
  look.clearStroke()
  courtInput('cancel')
}, true)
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
  set('serveLabel', '发球辅助')
  options.forEach((b, j) => b.classList.toggle('selected', j === i))
}
options.forEach((button, i) => {
  button.onclick = () => {
    if (game.training || game.online || game.ranked || game.career || game.endgame || game.level === i) return
    const changeOpponent = game.level === HELL_LEVEL || i === HELL_LEVEL
    if (changeOpponent && (game.phase !== 'ready' || game.score.some(Boolean) || game.series.scores.length) &&
        !window.confirm('切换地狱难度将更换对手，并从 0 比 0 重开整场比赛。确认切换吗？')) return
    setPracticeLevel(i)
    soloLevel = i
    rememberPractice(i, game.series.bestOf)
    if (changeOpponent) {
      resetMatchEffects()
      game.reset()
      showPlayers(game)
    }
  }
})
function desktopDown(e, code) {
  if (graphicsLost || paused || result.open || e.ctrlKey || e.metaKey || e.isComposing) return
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
  if ((!e.pad && wheel.keyDown(e, code)) || !code) return
  e.preventDefault()
  if (code === 'KeyC' && game.skill === shoutSkill) {
    if (!e.repeat && game.canUseSkill) control('skill')
    return
  }
  if (game.striker?.curse && !game.training && (code === 'KeyC' ||
      (['KeyQ','KeyE'].includes(code) && !(myServe(game) && ['ready','toss'].includes(game.phase))))) {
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
      servePointer = null
      game.keyUp('Space')
      game.held = game.charging = null
      courtInput('cancel')
      pointer.holdAlt(true, e)
    }
    return
  }
  if (code === 'Forehand' || code === 'Backhand' || code === 'KeyF') {
    if (touchMode || pointer.free || game.timeout) return
    if (!e.repeat) pointer.press(code)
    return
  }
  if (e.repeat) return
  if (activeLesson() && game.done && code === 'Space') {
    $('lessonNext').click()
    return
  }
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
  if (isMoveKey(code)) courtInput('down', code)
  switch (code) {
    case 'Space':
      if (!e.pad) pointer.enter()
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
  if (!e.pad && wheel.keyUp(e, code)) return
  if (code === 'Forehand' || code === 'Backhand' || code === 'KeyF') return pointer.release(code, e.timeStamp)
  if (e.key === 'Alt' && pointer.free) {
    pointer.holdAlt(false)
    return
  }
  const held = game.keys.has(code)
  game.keyUp(code)
  if (!paused && isMoveKey(code)) courtInput('up', code)
  if (!paused && servePointer == null && (held || game.charging != null) && code === 'Space' && game.phase === 'ready' && myServe(game)) {
    if (aborted) {
      game.charging = null
      courtInput('cancel')
    } else control('toss')
  }
}
function clearDeviceInput() {
  if (paused || result.open || game.spectating) return
  servePointer = null
  wheel.cancel()
  touch?.reset()
  pointer.leave()
  // A device change belongs to 1P. A table-wide pause here also
  // cancels the second player's toss or return while they are holding it.
  if (localTable) localTable.match.input(0,{op:'pause',v:true})
  else if (game.online) courtInput('pause', true)
  game.stopInput()
  look.center()
  aimed = false
}
const gamepad = setupGamepad({
  second: () => !paused && !result.open ? localTable?.friend : null,
  mode(active) {
    document.documentElement.classList.toggle('pad-mode', active)
    $('homeQuick').querySelector('kbd').textContent=active?'A':'P'
    setPadLabels(active)
  },
  enter: clearDeviceInput,
  cancel: clearDeviceInput,
  move: stickMove,
  onAim(sample) {
    aimed = true
    padAim(look, sample)
  },
  onButton(code, down, timeStamp) {
    if (paused || result.open || game.spectating) return
    if (code === 'Forehand' || code === 'Backhand') {
      const hand = code === 'Forehand' ? 1 : -1
      if (down) unlock()
      game.motion = readMotion(timeStamp / 1000)
      control(down ? 'press' : 'release', hand, game.motion)
      return
    }
    const input = {pad:true, timeStamp, preventDefault(){}}
    if (down) desktopDown(input,code)
    else desktopUp(input,code)
  },
})
const haptics = createHaptics({
  pad:gamepad, phone:touchMode && navigator.vibrate ? ms=>navigator.vibrate(ms) : null,
})
audioPanel(levels,()=>sounds?.refresh(),sound,signal,haptics)
function secondInput(e,down) {
  const friend=localTable?.friend
  if (!friend || paused || result.open || graphicsLost || e.isComposing ||
      (down && (e.ctrlKey || e.altKey || e.metaKey)) || friend.padIndex!=null || !friend.bindings.has(e.code))return false
  e.preventDefault()
  if(!e.repeat)friend.key(e.code,down,e.timeStamp)
  return true
}
window.addEventListener('keydown', e => { if(!secondInput(e,true)) desktopDown(e, actionFor(e.code)) })
window.addEventListener('keyup', e => { if(!secondInput(e,false)) desktopUp(e, actionFor(e.code)) })
function releaseCourtInput() {
  gamepad.reset()
  servePointer = null
  if (game.spectating) return
  wheel.cancel()
  pointer.leave()
  if (game.online && !paused) {
    if (game.isPvp) courtInput('pause', true)
    else {
      for (const code of game.keys) if (isMoveKey(code)) courtInput('up', code)
      courtInput('cancel')
    }
  }
  game.stopInput()
  if (localTable) menu()
  else if (!game.online && (['play', 'toss'].includes(game.phase) || (game instanceof Camp && game.phase === 'point'))) menu()
}
window.addEventListener('blur', releaseCourtInput)
window.addEventListener('pagehide', releaseCourtInput)
document.addEventListener('visibilitychange', () => { if (document.hidden) releaseCourtInput() })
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
const practiceKey = 'rally.practice.v1'
function lastPractice() {
  try {
    const p = JSON.parse(localStorage.getItem(practiceKey))
    if (Number.isInteger(p?.level) && levelNames[p.level] && [1, 3, 5, 7].includes(p.bestOf)) return p
  } catch {}
  return { level: 1, bestOf: 1 }
}
let recent = lastPractice()
let soloLevel = recent.level, boardLevel = rankedLevels[0], boardRequest = 0
function quickCaption() {
  $('quickFormat').textContent = levelNames[recent.level] + ' · ' + (recent.bestOf === 1 ? '单局' : 'BO' + recent.bestOf)
}
function rememberPractice(level, bestOf) {
  recent = { level, bestOf }
  quickCaption()
  try { localStorage.setItem(practiceKey, JSON.stringify(recent)) } catch {}
}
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
    if (g.localPractice) set('resultStage', practiceLabel(g))
    if (g.doubles) {
      if (!g.localPractice) set('resultStage', g.coopLevel != null ? '合作双打 · ' + partnerLevels[g.coopLevel] : '四人双打 · 本局结束')
      set('resultTitle', g.winner === 1 ? '我方获胜' : '对方获胜')
    }
    if (g.endgame) {
      set('resultStage', levelNames[g.level] + ' · ' + g.endgame.label + '　' + g.endgame.score.join('∶') + ' 起')
      set('resultTitle', g.winner === 1 ? '挑战成功' : '挑战未过')
    }
    set('resultTeam', g.doubles ? teamNames(g, 0) : '我方')
    set('resultOpponent', g.doubles ? teamNames(g, 1) : opponent)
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
  const friend = g.isPvp && !g.localPractice
  $('postMatch').toggleAttribute('hidden', !friend || !!g.doubles)
  $('nextRival').toggleAttribute('hidden', !friend || !g.randomPair || !!g.offline)
  if(friend && !g.doubles) {
    $('likeRival').toggleAttribute('disabled', !!(g.liked || g.likePending || g.offline))
    set('likeLabel',g.liked?'已点赞':g.likePending?'保存中…':'给对手点赞')
    set('resultLikes',g.likeError || ('我方获赞 '+g.myLikes+'　·　对手获赞 '+g.rivalLikes))
  }
  const stale = g.career && career.conflictMessage
  const message = stale || g.career?.message || (g.ranked ? g.rankMessage || '正在记录净得分…' : g.cause + (g.rally ? ' · ' + g.rally + ' 拍' : ''))
  const forfeit = g.rated && ['中途退出','发球超时'].includes(g.cause)
  set('reason', forfeit ? (g.winner === 1 ? '对手' : '我方') + g.cause + ' · 弃权判负'
    : g.disconnected && !g.rated ? (g.doubles ? '有球员离开，房间已关闭' : '对手已离开房间') : message)
  $('ratingResult').toggleAttribute('hidden', !g.rated)
  $('rematch').toggleAttribute('hidden', !!g.rated)
  set('nextRival', g.doubles ? '重新匹配双打' : g.rated ? '继续排位' : '换个对手')
  if (g.rated) {
    const r = g.ratingResult
    set('resultStage', offlineSolo ? '本机排位 · 本局结束' : '联机排位 · 本局结束')
    set('ratingChange', !r ? '积分结算中…' : r.error ? '积分未能保存，本场不计分'
      : '积分  ' + r.before + ' → ' + r.after + '  (' + (r.delta > 0 ? '+' : '') + r.delta + ')')
    $('ratingChange').classList.toggle('loss', r?.delta < 0)
  }
  $('rankRetry').toggleAttribute('hidden', !g.localRank || !g.rankFailed)
  $('rematch').toggleAttribute('disabled', !!(friend && (g.voted || g.disconnected || g.waiting)))
  const next = stale ? '重新载入赛季' : g.hasNextGame ? '下一局 · ' + (g.series.opener === 1 ? '我方先发' : '电脑先发')
    : g.endgame ? (nextEndgame(g) ? '下一关 · ' + nextEndgame(g).label : g.winner === 1 ? '再打本关' : '重试本关')
    : g.career ? '返回赛季' : g.series.bestOf > 1 ? '再来一场' : '再来一局'
  const votes = g.doubles && g.voteCount ? (g.voted ? '等待再战 ' : '同意再战 ') + g.voteCount + '/' + (g.voterCount ?? 4) : ''
  set('rematch', g.practiceSingles ? '再来一局' : g.practiceDoubles ? '原班再战' : g.disconnected ? '房间已关闭' : votes || (g.voted ? '等待对手同意' : g.requested ? '接受再战' : friend ? '邀请再战' : next))
}
$('rematch').onclick = () => {
  if (!result.open || game.phase !== 'over') return
  if (game.rated) return
  if (localTable) return beginPartners(game.localPractice, true)
  if (game.isPvp) return net.rematch()
  if (game.localRank) {
    const next = () => startRanked(game.localRank.name, game.localRank.level, game)
    return net.profile ? next() : net.rankAccount(next, game.localRank.name)
  }
  if (game.online) return net.leave()
  if (game.endgame && nextEndgame(game)) return startEndgame(nextEndgame(game).id, game.level)
  if (game.career && (!game.hasNextGame || !career.isCurrent())) return openCareer()
  if (!game.nextGame()) game.reset()
  beginMode()
}
$('resultHome').onclick = openHome
result.oncancel = (e) => {
  e.preventDefault()
  openHome()
}
function freezeForScreen() {
  servePointer = null
  sounds?.stop()
  touch?.reset()
  paused = true
  game.stopInput()
  pointer.leave()
}
// Retain one live practice table by reference. It owns its original equipment,
// players, bot decisions, game clock and tape independently of the new menu pick.
let savedPractice
function rememberTable() {
  if (!localTable && !game.freePractice) return
  if (game.phase === 'over' && !game.hasNextGame) return
  if (!localTable && game.phase === 'ready' && !game.score.some(Boolean) && !game.series.scores.length) return
  freezeForScreen()
  if (localTable) courtInput('pause', true)
  savedPractice = {game, localTable, tape: replay.tape}
  const match = game.series
  const label = game.hasNextGame ? '大比分' : localTable ? practiceTitle(game) :
    match.bestOf > 1 ? '第' + (match.scores.length + 1) + '局' : '单局'
  set('continueMode', label)
  set('continueScore', (game.hasNextGame ? match.wins : game.score).join('∶'))
  const name = athlete(game.athleteId).name
  const format = localTable ? '' : ' · BO' + match.bestOf
  $('homeContinue').title = name + format + ' · ' + (game.hasNextGame ? '大比分 · 进入下一局' : '继续比赛') +
    '。只保留本页最近一场未完的练习，刷新后清除。'
  $('homeContinue').hidden = false
}
$('homeContinue').onclick = () => {
  if (!savedPractice || !home.open || graphicsLost) return
  const saved = savedPractice
  savedPractice = null
  $('homeContinue').hidden = true
  localTable = saved.localTable
  game = saved.game
  if (localTable) {
    switchGame(game, saved.tape)
    game.easyServe = $('easyServe').checked
    localTable.match.games[0].easyServe = game.easyServe
    if (localTable.friend) localTable.friend.player.easyServe = game.easyServe
  } else {
    game.assist = $('assist').checked
    game.easyServe = $('easyServe').checked
    setPracticeLevel(game.level)
    const nextGame = game.nextGame()
    beginMode(nextGame ? undefined : saved.tape)
  }
  hud()
  resume()
}
function openHome() {
  if (drillOrigin) leaveDrill(false)
  rememberTable()
  document.body.classList.add('in-menu')
  resetMatchEffects()
  result.close()
  $('campMenu').close()
  $('campResult').close()
  if (localTable) {
    localTable = null
    switchGame(null)
  } else if (game.online) net.leave()
  if (game.training || game.localRank || game.career || game.endgame || game.freePractice) game = configuredSolo()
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
function beginMode(previous) {
  document.body.classList.remove('in-menu')
  resetMatchEffects(previous)
  if (!game.localRank && !game.career && !game.freePractice) game.athleteId = selectedId
  if (game.career) set('restart', '返回赛季')
  else if (activeLesson()) set('restart', '重练本课')
  else if (game.endgame) set('restart', '重试本关')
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
  if (drillOrigin) return leaveDrill(true)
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
  if (game.drill) {
    showTeams(game)
    $('turnOrder').hidden = true
  }
  document.body.classList.toggle('drill-mode',!!game.drill)
  game.equipment = solo.equipment
  game.assist = $('assist').checked
  game.easyServe = $('easyServe').checked
  $('difficulty').parentElement.hidden = true
  $('easyServe').parentElement.hidden = game.machine
  $('scoreboard').hidden = true
  $('campBoard').hidden = $('campPauseEdit').hidden = false
  const back = drillOrigin?.back ? '返回录像' : '返回结算'
  set('campEditLabel', game.drill ? back : '设置')
  set('campAdjust', game.drill ? back : '调整训练')
  set('campPauseEdit', game.drill ? back : '调整训练')
  $('campEdit').title = game.drill ? back : '调整训练'
  set('restart', '重新练习')
  set('resume', '继续训练')
  beginMode()
}
function leaveDrill(restore) {
  const source = drillOrigin
  freezeForScreen()
  resetMatchEffects()
  drillOrigin = null
  $('menu').close()
  $('campResult').close()
  $('campBoard').hidden = $('campPauseEdit').hidden = true
  $('difficulty').parentElement.hidden = source.difficulty
  $('easyServe').parentElement.hidden = source.easy
  $('scoreboard').hidden = false
  game = source.game
  document.body.classList.remove('drill-mode')
  localTable = source.localTable
  $('teamHelp').hidden = !game.sharedCourt
  paused = source.paused
  document.body.classList.toggle('pvp',!!game.isPvp)
  document.body.classList.toggle('partner-table',!!game.localPractice)
  document.body.classList.toggle('career-playing',!!game.career)
  document.body.classList.toggle('in-menu',source.home)
  showTeams(game)
  showPlayers(game)
  set('resume','继续比赛')
  set('restart',source.restart)
  event('reset')
  last = performance.now()
  acc = 0
  if (restore) {
    if (source.home) home.showModal()
    else {
      result.showModal()
      draw(0)
    }
    source.back?.()
  }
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
  if (game.rated && game.phase !== 'over' && !window.confirm('排位赛进行中，退出将判负并扣除积分。确认退出吗？')) return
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
if (offlineSolo || document.querySelector('meta[name="rally-desktop-preview"]')) set('roomCaption','本机多窗口')
else if (phonePreview) {
  set('roomCaption','局域网对战')
  $('rankBoard').querySelector('summary').textContent = '局域网净得分榜'
  $('homePvp').title = '联机仅限同一台电脑提供的预览房间'
}
else if(!web)set('roomCaption','联机请使用在线版')
homeControls(home,sound)
const syncControls = setupControlSettings(touchMode, top => { serveBarTop = top }, look)
$('soloBack').onclick = openHome
let bestOf = recent.bestOf
function startEndgame(id, level) {
  game = createEndgame(id, {
    level, athleteId: selectedId, equipment: solo.equipment,
    assist: $('assist').checked, easyServe: $('easyServe').checked,
  }, event)
  $('difficulty').parentElement.hidden = true
  beginMode()
}
const showEndgames = setupEndgames(startEndgame)
const configureTeam=setupTeamPanel()
const showPartners = setupPartners(() => selectedId, beginPartners, configureTeam)
$('teamHelp').onclick=()=>{
  const friend=localTable?.friend
  if (!friend || !paused)return
  configureTeam(localTable.settings,friend,options=>{
    friend.setDevice(options)
    set('teamHelp','2P 设备与按键')
    draw()
  })
}
const formatButtons = [...document.querySelectorAll('#formats button')]
function selectFormat(n) {
  const button = formatButtons.find(b => Number(b.dataset.bo) === n)
  bestOf = n
  for (const other of formatButtons) other.setAttribute('aria-pressed', String(button === other))
  set('formatHint', bestOf === 1 ? '单局 · 11 分制，成绩不入榜' :
    'BO' + bestOf + ' · ' + button.querySelector('small').textContent + '，每局 11 分')
}
for (const button of formatButtons) button.onclick = () => selectFormat(Number(button.dataset.bo))
selectFormat(bestOf)
quickCaption()
$('homeQuick').onclick = () => {
  soloLevel = recent.level
  selectFormat(recent.bestOf)
  $('soloPractice').click()
}
$('soloPractice').onclick = () => {
  game = new Game(event)
  game.freePractice = true
  game.athleteId = selectedId
  game.equipment = solo.equipment
  game.assist = $('assist').checked
  game.easyServe = $('easyServe').checked
  rememberPractice(soloLevel, bestOf)
  setPracticeLevel(soloLevel)
  game.reset(bestOf)
  beginMode()
}
$('lessonPrev').onclick = () =>selectLesson(game.lesson-1)
if (!touchMode) $('lessonFeed').onpointerdown = e=>{
  if(e.button !== 0 || !activeLesson() || lessons[game.lesson].serve==null)return
  if (servePointer != null) return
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
  showEndgames(i)
  set('levelHint', [
    '节奏舒缓，适合熟悉击球时机。',
    '会打空当和摆短，出手后注意回位。',
    '接发读旋更准，会追身、打回头球。',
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
  // A guide link may open the team picker in the same task. Wait for it
  // before deciding whether the leaderboard is actually on screen.
  queueMicrotask(refreshSoloBoard)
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
function refreshSoloBoard() {
  if (!soloMenu.open || !$('rankBoard').open) return
  const picker = $('partnerSetup')
  if (picker.open) {
    // Returning to the menu loads the board. Starting a game closes the
    // menu too, so its close event won't open a socket during practice.
    picker.addEventListener('close', refreshSoloBoard, { once: true })
    return
  }
  showBoard(boardLevel)
}
$('rankBoard').ontoggle = refreshSoloBoard
document.querySelectorAll('[data-board]').forEach(b=>(b.onclick=()=>showBoard(Number(b.dataset.board))))

function suspendGraphics() {
  if (paused || result.open || replay.open) return
  if (game.spectating) {
    $('watchRecovery').hidden = false
    return
  }
  $('graphicsStatus').textContent = game.isPvp && !game.localPractice
    ? '画面中断，正在恢复。联机比赛仍在继续。'
    : '画面中断，已保留当前进度。画面恢复后可继续。'
  menu()
}
// Three restores its own context first. Pause the court simulation and
// never feed it the time spent waiting for the GPU on the next frame.
renderer.domElement.addEventListener('webglcontextlost', event => {
  event.preventDefault()
  graphicsLost = true
  $('resume').disabled = $('close').disabled = true
  $('graphicsStatus').hidden = false
  suspendGraphics()
})
renderer.domElement.addEventListener('webglcontextrestored', () => {
  graphicsLost = false
  $('graphicsStatus').hidden = $('watchRecovery').hidden = true
  $('resume').disabled = $('close').disabled = false
  last = performance.now()
  acc = 0
  resize(true)
  if (!home.open && !result.open && !replay.open && !game.waiting && ($('menu').open || !paused)) draw()
})

if (!$('lobby').open) openHome()
$('bootScreen')?.remove()
setupUpdates(home, showPartners)
setupRenderStyle(style => {
  const enabled = inkMode(style)
  repaintCards()
  stands.setCel(enabled)
  paintBall(enabled)
  trail.setCel(enabled)
  impact.setCel(reduceMotion.matches ? false : enabled)
  renderer.domElement.dataset.renderStyle = style
  // The first home screen covers the court. Leave that expensive first
  // render to idle time, but still repaint a paused match immediately.
  if (paused && !replay.open && (courtPainted || !home.open)) draw()
})
if (!paused) draw()
whenIdle(async () => {
  if (graphicsLost) return
  // A quick start paints through the normal match loop instead. Never
  // introduce a duplicate frame, simulation step or replay sample.
  if (!courtPainted && paused && home.open && !replay.open && !document.hidden) {
    try {
      draw()
    } catch (error) {
      reportFrameFailure(error)
      return
    }
  }
  // Contact effects stay hidden until the first strike. Three r180 defers
  // uniform discovery until first use, even after compileAsync completes.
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
