import { Vector3 } from 'three'
import { actionFor, physicalLabel } from './keybindings.js'
import { secondBindings } from './team-controls.js'
import { standardPad } from './gamepad.js'
import { athlete } from './characters.js'
import { styles } from './motion.js'
import { frameCourt } from './stands.js'

const $ = (id) => document.getElementById(id)
export function teamDevices() {
  try {
    return Array.from(navigator.getGamepads?.() ?? []).filter(standardPad)
  } catch {
    return []
  }
}

const padNames = {
  KeyW: '左摇杆',
  Forehand: 'RT',
  Backhand: 'LT',
  Space: 'A',
  KeyC: 'Y',
  KeyQ: 'LB',
  KeyE: 'RB',
  ShiftLeft: 'B',
  KeyB: '↑',
  KeyT: '↓',
}
const names = new WeakMap()
function label(bindings, key, pad) {
  if (pad) return padNames[key]
  if (!names.has(bindings))
    names.set(bindings, new Map([...bindings].map(([physical, id]) => [id, physicalLabel(physical)])))
  return names.get(bindings).get(key)
}
function hints(friend, key) {
  return label(friend.bindings, key, friend.padIndex != null)
}

export function setupTeamPanel() {
  const panel = $('teamSetup'),
    device = $('teamDevice'),
    grid = $('teamKeys')
  let bindings, done
  function refresh() {
    const pad = device.value !== 'keys'
    const keys = (...actions) => actions.map((id) => label(bindings, id, pad)).join(' ')
    const rows = [
      ['移动', pad ? '左摇杆' : keys('KeyW', 'KeyA', 'KeyS', 'KeyD')],
      ['正手 / 反手', keys('Forehand', 'Backhand')],
      ['抛球 / 起跳 / 质疑', keys('Space')],
      ['发动技能', keys('KeyC')],
      ['换发球 / 招式', keys('KeyQ', 'KeyE')],
      ['下蹲 / 遮挡', keys('ShiftLeft', 'KeyB')],
      ['战术暂停', keys('KeyT')],
      ['瞄准加旋', pad ? '右摇杆' : '击球时按方向'],
    ]
    grid.replaceChildren(
      ...rows.map(([action, key]) => {
        const item = document.createElement('div')
        const text = document.createElement('span'),
          caps = document.createElement('kbd')
        text.textContent = action
        caps.textContent = key
        item.append(text, caps)
        return item
      }),
    )
    $('teamNote').textContent = pad
      ? '2P 用右摇杆控制落点和摩擦，X 回中。1P 用原有操作或另一只手柄。'
      : '2P 击球时按移动键，左右选落点、前后加旋。接入手柄后按一下按键即可选择。'
  }
  function scan(pick) {
    const pads = teamDevices()
    device.replaceChildren(
      new Option('共用键盘', 'keys'),
      ...pads.map((p) => new Option('手柄 ' + (p.index + 1), String(p.index))),
    )
    device.value = pads.some((p) => String(p.index) === pick) ? pick : 'keys'
    refresh()
  }
  const change = () => {
    if (panel.open) scan(device.value)
  }
  window.addEventListener('gamepadconnected', change)
  window.addEventListener('gamepaddisconnected', change)
  device.onchange = refresh
  $('teamCancel').onclick = () => panel.close()
  $('teamStart').onclick = () => {
    const padIndex = device.value === 'keys' ? null : Number(device.value)
    if (padIndex != null && !teamDevices().some((p) => p.index === padIndex)) {
      scan('keys')
      $('teamNote').textContent = '手柄已断开，请重选设备。'
      return
    }
    panel.close()
    done({ shared: true, bindings, padIndex })
  }
  return (settings, friend, accept) => {
    bindings = secondBindings(actionFor)
    done = accept
    $('teamLeader').textContent = athlete(settings.lineup[0]).name
    $('teamPartner').textContent = athlete(settings.lineup[2]).name
    $('teamStart').textContent = friend ? '保存设置' : '两人开赛'
    scan(String(friend?.padIndex))
    panel.showModal()
  }
}

// Use one stable line of sight for both players. No movement or aim is
// transformed by a turn of the other player's mouse.
const edge = new Vector3()
export function teamCamera(camera, g, { width, height }) {
  const retreat = Math.max(0, g.partner.z - 2.65, g.human.z - 2.65)
  camera.position.set(0, 4.18 + 0.54 * retreat, 6.05 + 0.6 * retreat)
  camera.lookAt(0, 0.58, 0.7 + 0.38 * retreat)
  frameCourt(camera, g, 0.429, null)
  // Reserve a stable lane for a high toss before the ball leaves the
  // palm. The two partners must not need to turn the view independently.
  const tan = Math.tan((camera.fov * Math.PI) / 360)
  function project(y, z) {
    edge.set(0, y, z).applyMatrix4(camera.matrixWorldInverse)
    return edge.y / (-edge.z * tan)
  }
  const bottom = project(0, Math.max(g.human.z, g.partner.z) + 0.24)
  const far = Math.min(g.ai.z, g.rivalPartner.z)
  let top = Math.max(project(1.84, far), project(3.08, -1.84))
  if (g.phase === 'play' && Math.abs(g.ball.z) < 5.9 && g.ball.y < 5)
    top = Math.max(top, project(g.ball.y + 0.1, g.ball.z))
  const portrait = width < height && width <= 680
  const reserve = portrait ? Math.min(171, height * 0.32) : Math.max(20, height * 0.045)
  const cap = 1 - (2 * reserve) / height
  const floor = portrait ? -0.65 : -0.84
  const zoom = Math.min(1, (cap - floor) / Math.max(0.1, top - bottom))
  const shift = Math.min(cap - top * zoom, Math.max(0, floor - bottom * zoom))
  if (zoom < 1 || shift) {
    camera.zoom = zoom
    camera.setViewOffset(width, height, 0, height * shift * 0.5, width, height)
  }
}

export function teamMeter(g, friend, set) {
  const second = friend.player
  const c = second.conditions[0]
  const ready = g.phase === 'ready',
    toss = g.phase === 'toss'
  const own = g.doubles.active === 2
  const serving = own && (ready || toss)
  const visible = !g.review && !g.timeout && g.phase !== 'over'
  $('teamMeter').toggleAttribute('hidden', !visible)
  if (!visible) return
  $('teamMeter').classList.toggle('up', own)
  const key = (k) => hints(friend, k)
  set('teamName', '2P')
  set('teamPlayer', athlete(second.athleteId).name)
  set('teamValue', '体 ' + Math.round(c.stamina) + '　士 ' + Math.round(c.morale))
  let status = second.skillCooldown ? '冷却 ' + second.skillCooldown : ''
  if (second.striker) {
    const s = second.striker
    status = s.armed
      ? { fire: '已蓄力', slice: '切削', drive: '强攻' }[s.armed]
      : s.fire
        ? '冷却 ' + s.fire
        : key('KeyC') + ' 强击'
  } else if (second.gojo) status = key('KeyQ') + ' / ' + key('KeyE') + ' 术式'
  else if (!status && second.skill && !second.skill.passive) status = key('KeyC') + ' ' + second.skill.name
  if (second.held || second.queue || second.pendingServe)
    status = '力度 ' + Math.round(second.power * 100) + '%'
  set('teamSkill', status)
  if (serving && ready && second.charging == null) {
    set('action', '2P · ' + key('Space') + ' 引拍 · ' + styles[second.kind].name.replace('发球', ''))
  }
  if (own && !g.shouting) {
    const hand = key('Forehand') + ' 正手 / ' + key('Backhand') + ' 反手'
    if (g.phase === 'play')
      set('hint', second.queue ? '2P · 已预击' : second.held ? '2P · 松开击球' : '2P · ' + hand)
    if (toss) set('hint', hand)
  }
  if (serving && (second.charging != null || toss)) {
    set(
      'stage',
      '2P · ' +
        (ready
          ? '松开 ' + key('Space') + ' 抛球'
          : second.pendingServe
            ? '已预击'
            : second.canServe
              ? '现在击球'
              : '等球下落'),
    )
    set('brush', key('Forehand') + ' 正手 / ' + key('Backhand') + ' 反手')
  }
}
