import { Vector3 } from 'three'
import { curseSkill, rallySkill, strikerShots, techniques } from './characters.js'
import { bindingVersion, bindingLabel } from './keybindings.js'
import { skillColor, skillIcon } from './skill-icons.js'
import { canArm } from './striker.js'
import { visualRadius } from './physics.js'
import { shotIcons } from './shot-icons.js'
import { windVictory } from './wind-victory.js'
import { prepareShrine } from './sukuna-domain.js'
import { incomingStriker, seatCode } from './doubles.js'

const $ = id => document.getElementById(id)
const slots = ['blue', 'red', 'purple']
const label = (id, kind) => (id === 'sukuna' ? techniques : strikerShots).find(s => s.kind === kind)?.name

export function shotView(select, touch, reduced, viewport) {
  const court = $('court'), dock = $('shotDock'), lite = $('liteShots')
  const setting = 'rally.shots.lite'
  try { lite.checked = localStorage.getItem(setting) === '1' } catch {}
  lite.onchange = () => {
    try { localStorage.setItem(setting, lite.checked ? '1' : '0') } catch {}
  }
  const badge = document.createElement('span')
  const stack = skillIcon(rallySkill)
  badge.append(stack)
  dock.append(badge)
  const buttons = strikerShots.map((shot, index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.id = 'arm-' + shot.kind
    button.dataset.shotSlot = slots[index]
    button.style.setProperty('--skill', skillColor(shot))
    const caption = document.createElement('b')
    caption.textContent = shot.label
    const key = document.createElement('kbd'), turns = document.createElement('small')
    button.append(skillIcon(shot), caption, key, turns)
    if (touch) button.onpointerdown = event => {
      if (button.disabled || event.button !== 0) return
      event.preventDefault()
      select(shot.kind)
    }
    button.onclick = event => {
      if (!touch || !event.detail) select(shot.kind)
    }
    dock.append(button)
    return { button, shot, key, turns, caption, index }
  })
  const info = document.createElement('div')
  info.id = 'shotInfo'
  info.hidden = true
  $('rally').append(info)
  let version, message = '', count = -1, lastProfile
  function hud(game, show) {
    if (dock.hidden === show) dock.hidden = !show
    const me = game.striker, them = incomingStriker(game)
    const d = game.doubles
    if (game.phase === 'ready' && (d ? d.athleteIds.includes('sukuna') : me?.curse || them?.curse)) prepareShrine()
    const casting = me?.curse && (me.armed || me.veil) || them?.curse && (them.armed || them.veil)
    if ((!me && !them) || game.training || game.phase === 'over' || (game.phase !== 'play' && !casting) || game.review) {
      if (!info.hidden) info.hidden = true
    } else {
      const own = me ? '连击 ' + me.stacks + '/' + me.maxStacks + (me.armed ? ' · ' + label(game.athleteId,me.armed) + '待发' : '') : ''
      const opponent = d ? seatCode((d.seat + 3) % 4) : '对方'
      const rival = them ? opponent + ' ' + them.stacks + '/' + them.maxStacks +
        (them.armed ? ' · ' + label(them.curse ? 'sukuna' : 'striker', them.armed) : '') : ''
      const cut = game.ball.slash
      const hint = cut ? (cut > 0 ? '　落台后 →' : '　← 落台后') : ''
      const status = me?.veil ? ' · 解已发动' : them?.veil ? ' · 解遮蔽' : them?.shock ? ' · 震荡' :
        me?.curse && me.stacks === me.maxStacks ? ' · 回气减耗' : ''
      const text = own + (own && rival ? '　' : '') + rival + hint + status
      if (info.hidden) info.hidden = false
      if (message !== text) info.textContent = message = text
    }
    if (!show) return
    if (count !== me.stacks || lastProfile !== game.athleteId) {
      count = me.stacks
      // The crest has three prongs. Reserve the fully lit version for max stacks.
      stack.src = shotIcons['p' + (count === me.maxStacks ? 3 : count ? (count >= me.maxStacks / 2 ? 2 : 1) : 0)]
      badge.dataset.rate = '+' + count * (me.curse ? curseSkill.step * 100 : 4) + '%'
      badge.title = '连击 ' + count + ' 层 · ' + (me.curse ? '全属性 ' : '球速与旋转 ') + badge.dataset.rate
      badge.classList.toggle('lit', count > 0)
    }
    for (const { button, shot, key, turns, caption, index } of buttons) {
      const kind = shot.kind
      const skill = game.athleteId === 'sukuna' ? techniques[index] : shot
      if (version !== bindingVersion || lastProfile !== game.athleteId) {
        caption.textContent = skill.label
        key.textContent = bindingLabel(shot.key)
        button.title = skill.name + (touch ? '' : ' · ' + key.textContent)
        button.setAttribute('aria-label', button.title)
      }
      const active = me.armed === kind || (kind === 'slice' && me.veil > 0)
      const ready = canArm(game, me, kind)
      if (button.disabled === ready) button.disabled = !ready
      if (button.ariaPressed !== String(active)) {
        button.ariaPressed = String(active)
        button.classList.toggle('lit', active)
      }
      const left = me[kind] ? String(me[kind]) : ''
      if (turns.textContent !== left) {
        turns.textContent = left
        button.classList.toggle('cooling', !!left)
        button.style.setProperty('--remaining', 100 * me[kind] / skill.cooldown + '%')
        button.setAttribute('aria-description', left ? '冷却 ' + left + ' 回合' : '')
      }
    }
    version = bindingVersion
    lastProfile = game.athleteId
  }

  // A single projected sprite per cue. No screen capture, postprocessing,
  // scene lighting, timeline timers, or input locks. The ball stays visible.
  function sprite(key) {
    const el = document.createElement('img')
    el.src = shotIcons[key]
    el.alt = ''
    el.hidden = true
    el.className = 'shot-cue'
    el.dataset.cue = key
    court.append(el)
    return el
  }
  const slash = sprite('q-cut'), grid = sprite('e-grid'), fire = sprite('c-trail')
  const win = windVictory(viewport)
  const mark = new Vector3(), pos = new Vector3(), next = new Vector3(), center = new Vector3()
  let last, seq, clock = 0, hit = null, bounce = false, sign = 1
  function clear() {
    last = seq = hit = null
    win.clear()
    for (const el of [info, slash, grid, fire]) el.hidden = true
  }
  function draw(g, camera, reaction, hide) {
    win.draw(reaction)
    const ball = g.ball
    const kind = !hide && g.phase === 'play' && !g.review && !g.timeout && ball.attack
    if (!kind && !last) return
    if (!kind || last !== kind || seq !== g.rally) {
      if (hit) hit.hidden = true
      last = kind
      if (!kind) return
      seq = g.rally
      hit = kind === 'slice' ? slash : kind === 'drive' ? grid : fire
      mark.copy(ball)
      sign = ball.slash || 1
      clock = g.time
      bounce = false
    }
    if (kind === 'slice' && !bounce && !g.remaining) {
      mark.copy(g.landing ?? ball)
      clock = g.time
      bounce = true
    }
    const age = (g.time - clock) / g.rate
    const duration = kind === 'drive' ? .165 : kind === 'slice' ? (bounce ? .155 : .075) : .240
    if (age >= duration || age < 0) {
      if (!hit.hidden) hit.hidden = true
      return
    }
    camera.updateMatrixWorld()
    pos.copy(kind === 'fire' ? ball : mark).project(camera)
    if (Math.abs(pos.z) > 1) { hit.hidden = true; return }
    const {width,height}=viewport
    const x = (pos.x + 1) * .5 * width, y = (1 - pos.y) * .5 * height
    let angle = 0
    if (kind === 'fire') {
      next.set(ball.x - ball.vx * .015, ball.y - ball.vy * .015, ball.z - ball.vz * .015).project(camera)
      angle = Math.atan2((next.y - pos.y) * height, (pos.x - next.x) * width)
    }
    if (hit.hidden) hit.hidden = false
    const scale = kind === 'fire' ? 1 : .65 + age / duration * .6
    const mirror = kind === 'slice' && bounce ? sign : 1
    const pivot = kind === 'fire' ? '90%' : '50%'
    hit.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0) rotate(' + angle + 'rad) scale(' +
      scale * mirror + ',' + scale + ') translate(-' + pivot + ',-50%)'
    // Mask the real screen-space ball even when its impact cue stays behind.
    center.copy(ball).applyMatrix4(camera.matrixWorldInverse)
    const radius = visualRadius * .5 * height * camera.projectionMatrix.elements[5] / Math.max(.05, -center.z)
    const gap = Math.max(radius + 3, 1.7 * radius)
    center.applyMatrix4(camera.projectionMatrix)
    const dx = (center.x - pos.x) * width * .5 * mirror / scale
    const dy = (pos.y - center.y) * height * .5 / scale
    hit.style.maskImage = 'radial-gradient(circle at calc(' + pivot + ' + ' + dx + 'px) calc(50% + ' +
      dy + 'px),transparent ' + gap / scale + 'px,#000 ' + (gap + 1) / scale + 'px)'
    hit.style.opacity = String(.9 * (1 - age / duration))
  }
  return { hud, clear, draw, get simple() { return lite.checked || reduced.matches } }
}
