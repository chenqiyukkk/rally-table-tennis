import * as T from 'three'
import { makeAthlete } from './athlete.js'
import { athlete, athletes, opponentOf, resilienceSkill } from './characters.js'

const $ = (id) => document.getElementById(id)
const key = 'rally.athlete'
const players = Object.values(athletes)
const skillText = {
  captain: {
    summary: 'C  藏锋 · 抛球前发动，勾手遮挡判罚概率降低 80%',
    detail: '己方抛球前按 C，本分勾手发球因遮挡被判罚的概率降低 80%。人机和好友对战均有效，重发不计冷却。',
  },
  waixie: {
    summary: '被动 · 高额韧性　换手保留蓄力',
    detail: `正反手后摇缩短 ${Math.round(100 * (1 - resilienceSkill.recoveryScale))}%。接球按错键时，触球前按另一键即可换手并保留蓄力。刚松开原键也能补救。`,
  },
}

// Allocate the preview only on the first visit. Its own scene keeps the match
// skeleton and camera untouched, including while a room is being set up.
function makePreview(canvas) {
  const scene = new T.Scene()
  const draw = makeAthlete(scene, false)
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 12)
  const light = new T.DirectionalLight(0xfff6ee, 2.5)
  light.position.set(-2, 4, -3)
  const rim = new T.DirectionalLight(0xa2d6ff, 3.6)
  rim.position.set(1, 3, 3)
  scene.add(light, rim, new T.HemisphereLight(0xffffff, 0xd2deff, 1.8))
  const p = { x: 0, z: 2, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0.22 }
  const target = { x: 0.33, y: 1.39, z: 0.2, vz: 0, vy: 0 }
  let angle = 0.36, lastX, last = -Infinity
  const rotate = (step) => {
    angle += step
    last = -Infinity
  }
  $('rotateLeft').onclick = () => rotate(-Math.PI / 4)
  $('rotateRight').onclick = () => rotate(Math.PI / 4)
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    lastX = e.clientX
  }
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    rotate((e.clientX - lastX) * 6 / canvas.clientWidth)
    lastX = e.clientX
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  return (profile, now) => {
    if (now - last < 1000 / 24) return
    last = now
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    const ratio = Math.min(devicePixelRatio, 2)
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setSize(w * ratio, h * ratio, false)
    }
    const half = Math.max(0.98, 0.8 * h / w)
    camera.right = half * w / h
    camera.left = -camera.right
    camera.top = half
    camera.bottom = -half
    camera.position.set(4 * Math.sin(angle), 1.38, 1.84 - 4 * Math.cos(angle))
    camera.lookAt(0, 0.745, 1.84)
    camera.updateProjectionMatrix()
    draw(p, target, reduced.matches ? 1 : now / 1000, false, false, 0, 0, 0, null, null, null, profile.track, profile.id)
    renderer.render(scene, camera)
  }
}

export function setupRoster(onSelect) {
  const dialog = $('characters')
  let selected = athletes.ma, preview, render
  const choices = document.querySelector('.athlete-choice')
  const list = $('characterList')
  for (const profile of players) {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.athleteId = profile.id
    const label = document.createElement('b')
    label.textContent = profile.name
    button.append(label)
    button.onclick = () => select(profile)
    choices.append(button)
    const option = document.createElement('button')
    option.dataset.profile = profile.id
    const pic = document.createElement('img')
    pic.src = 'assets/' + profile.id + '.webp'
    pic.alt = ''
    option.append(pic, label.cloneNode(true))
    option.onclick = () => inspect(profile)
    list.append(option)
  }
  function select(profile) {
    selected = profile
    $('homePortrait').src = 'assets/' + selected.id + '.webp'
    $('homeCharacterName').textContent = selected.name
    document.querySelector('.blue-shot').src = selected.id === 'captain' ? 'assets/captain-shot.webp' : 'assets/ma-shot.webp'
    $('roomCharacters').textContent = '出场角色　' + selected.name + '　›'
    $('soloTrait').textContent = skillText[selected.id]?.summary ?? selected.type + '　/　' + selected.style
    for (const button of choices.children)
      button.setAttribute('aria-pressed', String(button.dataset.athleteId === selected.id))
    onSelect(selected)
    try { localStorage.setItem(key, selected.id) } catch {}
  }
  function inspect(profile) {
    preview = profile
    const { skill, id, name } = profile
    dialog.style.setProperty('--player', profile.color)
    $('characterIndex').textContent = String(players.indexOf(profile) + 1).padStart(2, '0')
    $('characterName').textContent = name
    $('characterStyle').textContent = profile.style
    $('characterType').textContent = profile.type
    $('characterTrait').textContent = profile.trait
    showRatings(profile)
    $('skillKey').hidden = !skill || !!skill.passive
    $('skillName').textContent = skill?.name || '默认角色'
    $('skillTime').textContent = skill?.passive ? '被动 · 无冷却' : skill ? '冷却 ' + skill.cooldown + ' 回合' : '无主动技能'
    $('skillDescription').textContent = skillText[id]?.detail ??
      (id === 'ma'
        ? '引拍幅度大，转肩后向前送拍。适合练习正手进攻和连续弧圈。'
        : '站位更宽，重心更低，反手收拍紧凑。适合练习近台快拨和反手衔接。')
    $('useCharacter').textContent = selected === profile ? '已选用 · 返回' : '选用' + name
    for (const option of list.children) {
      option.setAttribute('aria-pressed', String(option.dataset.profile === id))
      option.classList.toggle('equipped', option.dataset.profile === selected.id)
    }
  }
  function open() {
    inspect(selected)
    dialog.showModal()
    render ??= makePreview($('characterModel'))
    render(preview, performance.now())
    list.children[players.indexOf(selected)].focus({ preventScroll: true })
  }
  dialog.onkeydown = (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const i = (players.indexOf(preview) + (e.key === 'ArrowLeft' ? -1 : 1) + players.length) % players.length
    inspect(players[i])
    list.children[i].focus({ preventScroll: true })
  }
  $('homeCharacters').onclick = $('soloCharacters').onclick = $('roomCharacters').onclick = open
  $('closeCharacters').onclick = () => dialog.close()
  $('useCharacter').onclick = () => {
    select(preview)
    dialog.close()
  }
  $('swapMotion').onchange = () => select($('swapMotion').checked ? athletes.fan : athletes.ma)
  let saved
  try { saved = localStorage.getItem(key) } catch {}
  select(athlete(saved))
  return (now) => {
    if (dialog.open) render(preview, now)
  }
}

function showRatings({ speed, stamina, morale }) {
  $('ratingSpeed').textContent = speed
  $('ratingStamina').textContent = stamina
  $('ratingMorale').textContent = morale
  $('attributeChart').setAttribute('aria-label', `基础速度 ${speed}，体力上限 ${stamina}，初始士气 ${morale}，满分 100`)
  // Linear interpolation from the centroid to each vertex of the 100 ring.
  const points = [[0, -70, speed], [-60, 35, stamina], [60, 35, morale]].map(([dx, dy, value], i) => {
    const x = 100 + dx * value / 100, y = 94 + dy * value / 100
    const circle = $('ratingDots').children[i]
    circle.setAttribute('cx', x)
    circle.setAttribute('cy', y)
    return x + ',' + y
  })
  $('attributeShape').setAttribute('points', points.join(' '))
}

export function showPlayers(game) {
  const mine = athlete(game.athleteId), rival = opponentOf(game)
  $('myAthlete').textContent = mine.name
  $('theirAthlete').textContent = rival.name
  $('scoreboard').style.setProperty('--mine', mine.color)
  $('scoreboard').style.setProperty('--rival', rival.color)
  $('swapMotion').checked = mine.id === 'fan'
  $('motionSetting').hidden = !!game.online || !!game.ranked || !!mine.skill
  $('motionSetting').querySelector('label').textContent = game.training ? '使用小橙动作' : '小橙出场（换角重开）'
  const settings = game.online && !game.ranked ? '设置 · 比赛继续' : '暂停'
  $('pause').title = settings + ' (Esc)'
  $('pause').setAttribute('aria-label', settings)
}

export function skillHud(game, set) {
  const skill = game.skill, button = $('skillButton')
  button.hidden = !skill || game.phase === 'over'
  if (button.hidden) return
  button.disabled = !game.canUseSkill
  button.classList.toggle('active', game.skillActive)
  button.classList.toggle('passive', !!skill.passive)
  set('skillLabel', skill.name)
  if (skill.passive) {
    const hand = game.phase === 'play' && game.receiver === 1 && (game.held ?? game.queue)?.hand
    set('skillStatus', hand ? (hand === 1 ? '右键换反手' : '左键换正手') : '被动常驻')
    return
  }
  const status = game.skillCooldown ? '冷却 ' + game.skillCooldown + ' 回合'
    : game.skillActive ? (game.kind === 2 ? '本分已生效' : game.phase === 'ready' ? '切换勾手' : '未用勾手')
    : game.canUseSkill ? '抛球前发动' : '等待发球'
  set('skillStatus', status)
}
