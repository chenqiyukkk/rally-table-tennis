import * as T from 'three'
import { setCard } from './card-art.js'
import { makeAthlete } from './athlete.js'
import { athlete, athletes, captainSkill, reachSkill, shoutSkill, chopSkill, heartSkill, jpenSkill, leftHandSkill, playerModel, rivalModel, playableId, resilienceSkill, skillsOf } from './characters.js'
import { skillColor, skillIcon } from './skill-icons.js'
import { skillBinding } from './gojo-hud.js'
import { conditionProfile, form, shoutBoost } from './condition.js'
import { shoutDuration } from './emotes.js'
import { bindingLabel, bindingText } from './keybindings.js'
import { seatCode } from './doubles.js'

const $ = (id) => document.getElementById(id)
const key = 'rally.athlete'
const players = Object.values(athletes)
const pct = (n) => Math.round(100 * n) + '%'
const chopBonus = '下旋 +' + pct(chopSkill.backspinScale - 1) + '　体耗 −' + pct(1 - chopSkill.costScale)
const shoutEffect = '我方士气 +' + shoutSkill.gain + '，落后时额外恢复差值的 ' +
  pct(shoutSkill.catchUpRate) + '。体力 +' + shoutSkill.stamina + '，对手士气 −' + shoutSkill.loss + '。'
const descriptions = new Map([
  [jpenSkill, '装备日式直板时，六项能力各提升 ' + jpenSkill.bonus + ' 点。接出台球时按住右键，力度达到 ' +
    pct(jpenSkill.attackPower) + ' 即可打出直板反手攻。轻打可推挡，仍不能拧拉。'],
  [leftHandSkill, '左手持拍，身体左侧打正手，右侧打反手。左键仍为正手，右键仍为反手。双击并按住 A 扑正手，双击并按住 D 侧身。'],
  [shoutSkill, '局内随时按 C 连喊三声，双方都能听到。振臂 ' + shoutDuration + ' 秒，期间不能发球或回球。' + shoutEffect + '冷却从下一分开始，重发不计。'],
  [reachSkill, '正反手横向触球半径、短球前伸距离和高球触球上限各增加 ' + Math.round(reachSkill.extra * 100) + ' 厘米。回球更稳，极限伸手时仍有失误风险。'],
  [captainSkill, '己方抛球前发动。人机和联机都适用，四种发球都能让球在对手接发触拍后向随机方向弹出。接发前隐藏旋转，与遮挡叠加只弹一次。长胶或宿傩的「捌」可化解。人机时，电脑质疑勾手发球的概率额外降低 80%。'],
  [resilienceSkill, '正反手后摇缩短 ' + pct(1 - resilienceSkill.recoveryScale) + '。接球按错键时，触球前按另一键即可换手并保留蓄力。刚松开原键也能补救。'],
  [heartSkill, '士气越低，换向和刹车越快，提前松键的容错时间越长，落点越准。55 点时手感正常，超过 55 点后效果反转。'],
  [chopSkill, '出台球下切力度达到 ' + pct(chopSkill.cutPower) + ' 即可削球。远台平挥从 ' + pct(chopSkill.farMin) + ' 到不足 ' + pct(chopSkill.farMax) + ' 也能削。削球' + chopBonus + '。'],
])

function element(tag, text) {
  const node = document.createElement(tag)
  if (text != null) node.textContent = text
  return node
}

function showSkills(profile) {
  const list = $('skillList')
  const skills = skillsOf(profile)
  const touch = document.documentElement.classList.contains('touch-play')
  list.replaceChildren()
  if (!skills.length) {
    list.append(element('p', '基础角色，无专属技能。'))
    return
  }
  for (const skill of skills) {
    const item = element('article')
    item.className = 'skill-details ' + (skill.passive ? 'passive' : 'active')
    const title = element('div')
    item.style.setProperty('--skill', skillColor(skill))
    title.append(skillIcon(skill), element('span', skill.passive ? '被动' : '主动'), element('b', skill.name))
    if (!touch && !skill.passive && !profile.cpuOnly) title.append(element('kbd', skillBinding(skill)))
    const status = skill === jpenSkill ? (profile.blade === 'jpen' ? '日直已装备 · 已生效' : '需装备日式直板')
      : skill.cooldown ? '冷却 ' + skill.cooldown + ' 回合' : '无冷却'
    title.append(element('small', skill.status ?? status))
    let description = descriptions.get(skill) ?? skill.description
    if (touch && skill.kind === 'purple') description = description.replace('0.18 秒内连按或同时按下两键', '点「茈」或快速连点「苍」「赫」')
    if (touch && skill === leftHandSkill)
      description = '左手持拍，身体左侧打正手，右侧打反手。摇杆向左快移可扑正手，向右快移可侧身。'
    if (touch && skill === shoutSkill) description = description.replace('按 C ', '点技能图标')
    if (touch && skill === jpenSkill) description = description.replace('右键', '「反手」')
    item.append(title, element('p', touch ? description : bindingText(description)))
    list.append(item)
  }
}

export function showChoice(button, profile, subtitle) {
  button.style.setProperty('--player', profile.color)
  setCard(button.querySelector('img'), profile.id)
  button.querySelector('b').textContent = profile.name + '　' + profile.type
  button.querySelector('small').textContent = subtitle ?? profile.style
}

// Allocate the preview only on the first visit. Its own scene keeps the match
// skeleton and camera untouched, including while a room is being set up.
function makePreview(canvas, actionPreview = false, showcase) {
  const scene = new T.Scene()
  const draw = makeAthlete(scene, false)
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true })
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 12)
  const light = new T.DirectionalLight(0xfff6ee, 2.5)
  light.position.set(-2, 4, -3)
  const rim = new T.DirectionalLight(0xa2d6ff, 3.6)
  rim.position.set(1, 3, 3)
  scene.add(light, rim, new T.HemisphereLight(0xffffff, 0xd2deff, 1.8))
  showcase?.attach(scene, renderer, draw)
  const p = { x: 0, z: 2, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0.22 }
  const target = { x: 0.33, y: 1.39, z: 0.2, vz: 0, vy: 0 }
  let angle = actionPreview ? 0.12 : 0.36, lastX, last = -Infinity
  const rotate = (step) => {
    angle += step
    last = -Infinity
  }
  if (!actionPreview) {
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
  }
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  return (profile, now, equipment, emote) => {
    if (now - last < 1000 / 24) return
    last = now
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    const ratio = Math.min(devicePixelRatio, 2)
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setSize(w * ratio, h * ratio, false)
    }
    // Three skills make the detail panel taller. Keep the opponent over the floor ring.
    const limited = profile.limited && !actionPreview
    const half = actionPreview ? 1.36 : Math.max(limited ? 1.065 : 0.98, (profile.cpuOnly || limited ? 0.65 : 0.8) * h / w)
    camera.right = half * w / h
    camera.left = -camera.right
    camera.top = half
    camera.bottom = -half
    camera.position.set(4 * Math.sin(angle), 1.38, 1.84 - 4 * Math.cos(angle))
    camera.lookAt(0, actionPreview ? 0.945 : limited ? 0.952 : 0.745, 1.84)
    camera.updateProjectionMatrix()
    p.emote = emote
    draw(p, target, reduced.matches ? 1 : now / 1000, false, false, 0, 0, 0, null, null, null, profile.track, profile.id, null, equipment, null,
      limited ? { kind: 'portrait', age: 1 } : null)
    renderer.render(scene, camera)
  }
}

export function setupRoster(onSelect, getEquipment, showcase) {
  const dialog = $('characters'), list = $('characterList'), search = $('rosterSearch')
  const filters = [...$('rosterFilters').children]
  let selected, current, preview, render, onPick, equipment, renderAction, action
  let visible, savedScroll = 0
  const cards = players.map((profile, i) => {
    const option = element('button')
    option.type = 'button'
    option.dataset.profile = profile.id
    option.style.setProperty('--player', profile.color)
    const pic = element('img')
    pic.loading = 'lazy'
    pic.alt = ''
    setCard(pic, profile.id)
    const caption = element('span')
    caption.append(element('b', profile.name), element('small', profile.type))
    const marker = element('strong', profile.cpuOnly ? '人机专属' : '✓ 出场')
    if (profile.limited) option.classList.add('limited')
    if (profile.cpuOnly) option.classList.add('cpu-only')
    const number = element('i', String(i + 1).padStart(2, '0'))
    number.setAttribute('aria-hidden', 'true')
    option.append(number, pic, marker, caption)
    option.onclick = () => {
      savedScroll = list.scrollTop
      inspect(profile)
    }
    list.append(option)
    const skills = skillsOf(profile)
    const keywords = [profile.name, profile.type, profile.style, ...skills.map(s => s.name),
      profile.id === 'striker' ? '试训选手 striker' : '',
      profile.id === 'sukuna' ? '宿傩 宿儺 sukuna 領域展開 领域展开 伏魔御厨子' : '',
      profile.id === 'gojo' ? '五条悟 gojo 无量空处 领域展开' : '',
      profile.jpenBackhandAttack ? '日式直板 直板反手攻' : ''].join(' ').toLowerCase()
    return { profile, option, marker, skills, keywords }
  })

  function select(profile) {
    selected = profile
    setCard($('homePortrait'), profile.id)
    $('homeCharacterName').textContent = profile.name
    const poster = ['captain', 'heart', 'xiaozhan', 'dazuo', 'gibbon', 'liuge', 'gojo', 'striker', 'sukuna'].includes(profile.id) ? profile.id : 'ma'
    setCard(document.querySelector('.blue-shot'), poster, true)
    $('roomCharacters').textContent = '出场角色　' + profile.name + '　›'
    showChoice($('soloCharacters'), profile)
    onSelect(profile)
    try { localStorage.setItem(key, profile.id) } catch {}
  }

  let activeFilter = 'all'
  function filter(kind = activeFilter) {
    activeFilter = kind
    for (const button of filters) button.setAttribute('aria-pressed', String(button.dataset.filter === kind))
    const term = search.value.trim().toLowerCase()
    visible = cards.filter(({ skills, keywords, option }) => {
      const match = kind === 'all' || (kind === 'basic' ? !skills.length :
        skills.some(skill => kind === (skill.passive ? 'passive' : 'active')))
      option.hidden = !match || !keywords.includes(term)
      return !option.hidden
    })
    list.scrollTop = 0
    $('noPlayers').hidden = visible.length !== 0
    $('rosterCount').textContent = visible.length + ' / ' + players.length + ' 位角色'
  }
  function clearFilters() {
    search.value = ''
    filter('all')
  }
  filters.forEach(button => { button.onclick = () => filter(button.dataset.filter) })
  search.oninput = () => filter()
  $('clearRoster').onclick = () => { clearFilters(); search.focus() }

  function view(detail) {
    $('gallery').hidden = $('rosterTitle').hidden = detail
    $('playerDetails').hidden = $('backCharacters').hidden = $('browsePlayers').hidden = !detail
    dialog.setAttribute('aria-labelledby', detail ? 'characterName' : 'characterHeading')
    dialog.scrollTop = 0
  }
  function inspect(profile) {
    preview = profile
    const i = visible.findIndex(card => card.profile === profile)
    dialog.style.setProperty('--player', profile.color)
    $('playerDetails').classList.toggle('limited', !!profile.limited)
    $('previewGojo').hidden = profile.id !== 'gojo'
    $('skillsHeading').textContent = profile.id === 'gojo' ? '角色技能 · 发球离拍后可发动术式'
      : profile.id === 'sukuna' ? '角色技能 · 解即时释放，捌和開触拍生效'
      : profile.id === 'striker' ? '角色技能 · 发球后选招，触拍前可改选' : '角色技能'
    dialog.querySelector('.character-details > div').scrollTop = 0
    $('characterIndex').textContent = String(players.indexOf(profile) + 1).padStart(2, '0')
    $('playerPosition').textContent = (i + 1) + ' / ' + visible.length
    $('prevPlayer').disabled = $('nextPlayer').disabled = visible.length < 2
    $('characterName').textContent = profile.name
    $('characterStyle').textContent = profile.style
    $('characterType').textContent = profile.type
    $('characterTrait').textContent = profile.trait
    const kit = profile.cpuOnly ? undefined : equipment
    const equipped = athlete(profile.id, kit)
    showRatings(equipped)
    showSkills(equipped)
    $('useCharacter').disabled = !!profile.cpuOnly
    $('useCharacter').textContent = profile.cpuOnly ? '地狱人机专属 · 不可选用' : current === profile ? '已选用 · 返回' :
      (onPick ? '本局选用' : '选用') + profile.name
    const entering = $('playerDetails').hidden
    view(true)
    if (entering) $('backCharacters').focus({ preventScroll: true })
    render ??= makePreview($('characterModel'), false, showcase)
    render(profile, performance.now(), kit)
  }
  function back() {
    const card = visible.find(card => card.profile === preview)
    preview = null
    view(false)
    list.scrollTop = savedScroll
    card.option.focus({ preventScroll: true })
    card.option.scrollIntoView({ block: 'nearest' })
  }
  function browse(step) {
    const index = visible.findIndex(card => card.profile === preview)
    inspect(visible[(index + step + visible.length) % visible.length].profile)
  }
  function open(pick, accept, kit) {
    current = pick ? athlete(playableId(pick.id)) : selected
    onPick = accept
    equipment = kit ?? getEquipment()
    preview = null
    view(false)
    clearFilters()
    for (const { profile, option, marker } of cards) {
      marker.hidden = !profile.cpuOnly && !profile.limited && profile !== current
      if (profile.limited) marker.textContent = profile === current ? '限定 · 已选用' : '限定'
      option.classList.toggle('equipped', profile === current)
    }
    dialog.showModal()
    const card = cards.find(card => card.profile === current).option
    card.focus({ preventScroll: true })
    card.scrollIntoView({ block: 'nearest' })
  }
  dialog.oncancel = e => {
    if (preview) { e.preventDefault(); back() }
  }
  dialog.onkeydown = e => {
    if (e.isComposing) return
    if (e.target === search) {
      if (e.key === 'Escape' && search.value) {
        e.preventDefault()
        search.value = ''
        filter()
      }
      if (e.key === 'Enter' && visible.length) {
        e.preventDefault()
        visible[0].option.click()
      }
      if (e.key === 'ArrowDown' && visible.length) {
        e.preventDefault()
        visible[0].option.focus()
      }
      return
    }
    if (preview && ['ArrowLeft', 'ArrowRight'].includes(e.key)) {
      e.preventDefault()
      browse(e.key === 'ArrowLeft' ? -1 : 1)
      return
    }
    const i = visible.findIndex(card => card.option === e.target)
    if (i < 0 || !e.key.startsWith('Arrow')) return
    e.preventDefault()
    const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns }[e.key]
    visible[(i + step + visible.length) % visible.length].option.focus()
  }
  $('backCharacters').onclick = back
  $('previewGojo').onclick = () => showcase.open(equipment)
  $('prevPlayer').onclick = () => browse(-1)
  $('nextPlayer').onclick = () => browse(1)
  $('homeCharacters').onclick = $('soloCharacters').onclick = $('roomCharacters').onclick = () => open()
  $('closeCharacters').onclick = () => dialog.close()
  $('useCharacter').onclick = () => {
    if (!preview || preview.cpuOnly) return
    if (onPick) onPick(preview.id)
    else if (selected !== preview) select(preview)
    dialog.close()
  }
  $('swapMotion').onchange = () => select($('swapMotion').checked ? athletes.fan : athletes.ma)
  let saved
  try { saved = localStorage.getItem(key) } catch {}
  select(athlete(playableId(saved)))
  return {
    open,
    closePick() { if (onPick && dialog.open) dialog.close() },
    previewEmote(id, canvas) {
      renderAction ??= makePreview(canvas, true)
      action = { id, start: performance.now(), age: 0 }
      renderAction(selected, action.start, getEquipment(), action)
      return () => { action = null }
    },
    draw(now) {
      if (dialog.open && preview) render(preview, now, preview.cpuOnly ? undefined : equipment)
      if (action) {
        action.age = Math.max(0, (now - action.start) / 1000)
        renderAction(selected, now, getEquipment(), action)
      }
    },
  }
}

// Clockwise from the top. The outer ring also defines the 100-point axes.
const axes = [
  ['speed', '基础速度'], ['forehand', '正手'], ['backhand', '反手'],
  ['power', '力量'], ['morale', '初始士气'], ['stamina', '体力上限'],
]
function showRatings(profile) {
  const chart = $('attributeChart')
  const vertices = $('ratingRing').points
  const labels = chart.querySelectorAll('tspan')
  chart.setAttribute('aria-label', axes.map(([key, title]) => title + ' ' + profile[key]).join('，') + '，单项满分 100')
  $('ratingTotal').textContent = axes.reduce((sum, [key]) => sum + profile[key], 0)
  $('ratingContext').textContent = profile.blade === 'jpen' ? '含日直加成' : '单项上限 100'
  const points = axes.map(([key], i) => {
    const value = profile[key]
    labels[i].textContent = value
    const vertex = vertices.getItem(i)
    const x = vertex.x * value / 100, y = vertex.y * value / 100
    const circle = $('ratingDots').children[i]
    circle.setAttribute('cx', x)
    circle.setAttribute('cy', y)
    return x + ',' + y
  })
  $('attributeShape').setAttribute('points', points.join(' '))
}

export function showPlayers(game) {
  const mine = playerModel(game), rival = rivalModel(game)
  $('myAthlete').textContent = mine.name
  $('theirAthlete').textContent = rival.name
  $('scoreboard').style.setProperty('--mine', mine.color)
  $('scoreboard').style.setProperty('--rival', rival.color)
  $('swapMotion').checked = mine.id === 'fan'
  $('motionSetting').hidden = !!game.online || !!game.ranked || !!game.career || !!mine.skill
  $('motionSetting').querySelector('label').textContent = game.training ? '使用小橙动作' : '换小橙并重开'
  const settings = game.isPvp && !game.localPractice ? '设置 · 比赛继续' : '暂停'
  $('pause').title = document.documentElement.classList.contains('touch-play') ? settings : settings + ' (Esc)'
  $('pause').setAttribute('aria-label', settings)
}

let dockProfile
function equipDock(profile, skill) {
  dockProfile = profile
  const button = $('skillButton')
  button.style.setProperty('--skill', skillColor(skill))
  $('skillEmblem').replaceChildren(skillIcon(skill))
  $('skillLabel').textContent = skill.name
  const shortcut = bindingLabel('KeyC')
  $('skillKey').textContent = shortcut
  if (skill.passive || shortcut.length !== 1) button.removeAttribute('aria-keyshortcuts')
  else button.setAttribute('aria-keyshortcuts', shortcut)
  button.classList.toggle('passive', !!skill.passive)
  const extras = $('skillExtras')
  extras.replaceChildren()
  for (const other of skillsOf(profile)) {
    if (other === skill || !other.passive) continue
    const badge = element('span')
    badge.title = '被动 · ' + other.name
    badge.setAttribute('role', 'img')
    badge.setAttribute('aria-label', badge.title)
    badge.style.setProperty('--skill', skillColor(other))
    badge.append(skillIcon(other))
    extras.append(badge)
  }
}

export function skillHud(game, set, gojoHud, shotHud) {
  const skill = game.skill, button = $('skillButton'), dock = $('skillDock')
  const hidden = !skill || game.phase === 'over' || !!game.training
  const techniques = !hidden && game.athleteId === 'gojo'
  const shots = !hidden && !!game.striker
  shotHud(game, shots)
  if (dock.hidden !== hidden) dock.hidden = hidden
  if (button.hidden !== (hidden || techniques || shots)) button.hidden = hidden || techniques || shots
  const extra = $('gojoDock')
  if (extra.hidden === techniques) extra.hidden = !techniques
  if (hidden || shots) return
  if (techniques) return gojoHud(game)
  const profile = athlete(game.athleteId)
  if (dockProfile !== profile) equipDock(profile, skill)
  const ready = game.canUseSkill
  if (button.disabled !== !ready) button.disabled = !ready
  button.classList.toggle('active', game.skillActive)
  const inactive = skill === jpenSkill && game.equipment.blade !== 'jpen'
  const cooldown = game.skillCooldown
  button.classList.toggle('waiting', inactive || (!skill.passive && button.disabled && !game.skillActive))
  const arc = (cooldown && skill.cooldown ? 1 - cooldown / skill.cooldown : 1) + 'turn'
  if (button.style.getPropertyValue('--arc') !== arc) button.style.setProperty('--arc', arc)
  set('skillState', skill.passive ? '被动' : cooldown ? '冷却中' : game.skillActive ? '已发动'
    : ready ? '就绪' : '待命')
  if (skill === jpenSkill) {
    const attack = '反手攻 ≥ ' + pct(skill.attackPower)
    set('skillStatus', inactive ? '需装备日式直板' : '六维 +' + skill.bonus + ' · ' + attack)
    return
  }
  if (skill === reachSkill) {
    set('skillStatus', '范围 +' + Math.round(reachSkill.extra * 100) + ' cm · 回球增强')
    return
  }
  if (skill === shoutSkill) {
    if (game.shouting) {
      set('skillStatus', '无法击球 · ' + (Math.ceil((shoutDuration - game.human.shoutAge) * 10) / 10).toFixed(1) + ' 秒')
      return
    }
    const me = game.conditions[0]
    const target = game.doubles && (game.doubles.seat + 1) % 4
    const rival = game.doubles && game.doubles.rival !== target ? game.rivalPartnerCondition : game.conditions[1]
    const gain = Math.min(shoutBoost([me, rival]), 100 - Math.round(me.morale))
    const loss = Math.min(skill.loss, Math.round(rival.morale))
    const energy = Math.min(skill.stamina, conditionProfile(me).stamina - Math.round(me.stamina))
    const preview = '士气 +' + gain + ' / ' + (game.doubles ? seatCode(target) + ' ' : '') +
      '−' + loss + (energy ? '　体力 +' + energy : '')
    set('skillStatus', game.skillCooldown ? '冷却 ' + game.skillCooldown + ' 回合'
      : game.skillActive ? '本分已发动' : ready ? preview : '等待开球')
    return
  }
  if (skill === heartSkill) {
    const state = form(game.conditions[0])
    const delta = (value) => (Math.round(value * 100) > 0 ? '+' : '') + pct(value)
    set('skillStatus', '响应 ' + delta(state.response - 1) + '　偏差 ' + delta(state.spread - 1))
    return
  }
  if (skill === chopSkill) {
    const chopped = game.human.swing?.label === '削球' && game.time - game.human.swing.time < 0.85
    set('skillStatus', chopped ? chopBonus : '出台下切 ≥ ' + pct(chopSkill.cutPower))
    return
  }
  if (skill === resilienceSkill) {
    const hand = game.phase === 'play' && game.receiver === 1 && (game.held ?? game.queue)?.hand
    set('skillStatus', hand ? (hand === 1 ? '右键换反手' : '左键换正手') : '被动常驻')
    return
  }
  if (skill !== captainSkill) {
    set('skillStatus', cooldown ? '冷却 ' + cooldown + ' 回合' : skill.status ?? '')
    return
  }
  const status = game.skillCooldown ? '冷却 ' + game.skillCooldown + ' 回合'
    : game.skillActive && game.launch?.neutralized ? (game.launch.neutralizedBy === 'drive' ? '已被「捌」化解' : '已被长胶化解')
    : game.skillActive ? (game.launch?.deflected ? '触拍弹飞已发动' : '触拍弹飞已就绪')
    : ready ? '抛球前发动 · 触拍弹飞' : '等待发球'
  set('skillStatus', status)
}
