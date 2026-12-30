import * as T from 'three'
import { athletes, skillsOf, swapSkill } from './characters.js'
import { skillColor, skillIcon } from './skill-icons.js'
import { actorKey, incomingStriker } from './doubles.js'

// In doubles the team that just hit may be represented by either racket.
// Resolve the contact once so the HUD and trail agree across all four views.
export function criticalSwing(g) {
  if (g.phase !== 'play' || !(g.ball?.critical || g.hell && g.receiver === 1)) return null
  const d = g.doubles
  const hitter = d ? g[actorKey(d, (d.active + 3) % 4)] : g.receiver === -1 ? g.human : g.ai
  return hitter?.swing?.critical ? hitter.swing : null
}

export const criticalFlight = g => !!criticalSwing(g)

// Sample the real ball at physics frequency. The two tapered ribbons keep
// the kink at the bounce, even if several ticks pass between rendered frames.
export function criticalTrail(scene) {
  const length = 24
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(length * 4 * 3), 3)
  position.setUsage(T.DynamicDrawUsage)
  const colors = []
  const indices = []
  for (let i = 0; i < length; i++) {
    const f = 1 - i / (length - 1)
    for (let j = 0; j < 4; j++) {
      colors.push(1, 0.018 + 0.7 * f ** 4, 0.015 + 0.18 * f ** 6, f ** 0.7)
    }
    if (i) for (const k of [4 * i, 4 * i + 2]) indices.push(k - 4, k - 3, k, k, k - 3, k + 1)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position', position)
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  const flame = new T.Mesh(geometry, new T.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide,
    blending: T.AdditiveBlending, forceSinglePass: true,
  }))
  flame.frustumCulled = false
  flame.visible = false
  scene.add(flame)
  const path = Array.from({ length }, () => new T.Vector3())
  let contact, count = 0
  return {
    clear() {
      flame.visible = false
      count = 0
    },
    sample(ball, swing) {
      if (!count || contact !== swing.time) {
        contact = swing.time
        path[0].copy(swing)
        count = 1
      }
      count = Math.min(length, count + 1)
      for (let i = count - 1; i > 0; i--) path[i].copy(path[i - 1])
      path[0].copy(ball)
      for (let i = 0; i < count; i++) {
        const { x, y, z } = path[i]
        const r = 0.043 * (1 - i / (count - 1))
        position.setXYZ(i * 4, x - r, y, z)
        position.setXYZ(i * 4 + 1, x + r, y, z)
        position.setXYZ(i * 4 + 2, x, y - r, z)
        position.setXYZ(i * 4 + 3, x, y + r, z)
      }
      geometry.setDrawRange(0, 12 * (count - 1))
      position.needsUpdate = true
      flame.visible = true
    },
  }
}

const $ = id => document.getElementById(id)
export function drawManong(g, camera, reduced, set) {
  const state = g.hell && g.manong
  const status = $('hellStatus')
  const shock = !g.spectating && incomingStriker(g)?.shock
  if (!state && status.hidden && !shock && $('shockShade').hidden) return
  const inversion = $('inversion')
  const shade = $('shockShade')
  status.toggleAttribute('hidden', !state)
  const swapping = state?.swapFrom && g.phase === 'point'
  inversion.toggleAttribute('hidden', !swapping)
  const live = g.phase === 'toss' || g.phase === 'play'
  const shaking = (state?.shock || shock) && live && !g.review && !g.timeout && g.diveCut == null
  shade.toggleAttribute('hidden', !shaking)
  if (swapping) {
    set('scoreBefore', state.swapFrom.join(' ∶ '))
    set('scoreAfter', g.score.join(' ∶ '))
  }
  // Apply after input yaw is computed. Shake the view without introducing
  // an artificial input, moving the reticle or changing the ball's path.
  if (shaking && !reduced) {
    const t = g.time
    camera.rotateZ(0.007 * Math.sin(23 * t))
    camera.rotateY(0.004 * Math.sin(41 * t))
    camera.rotateX(0.005 * Math.sin(32 * t))
  }
  if (!state) return
  const icons = $('hellIcons')
  if (!icons.childElementCount) {
    for (const skill of skillsOf(athletes.manong)) {
      const icon = skillIcon(skill)
      icon.style.color = skillColor(skill)
      icons.append(icon)
    }
    inversion.querySelector('strong').prepend(skillIcon(swapSkill))
  }
  const hit = g.receiver === 1 && criticalFlight(g)
  const pending = state.shockNext || (state.shock && g.phase === 'point' && !g.warning)
  const drain = state.drain
  const normal = '泣血 · ' + (2 - (g.score[0] + g.score[1]) % 2) + ' 分后'
  const passive = hit ? '会心 · 致命一击' : drain
    ? '泣血　体力 −' + Math.round(drain.stamina) + '　士气 −' + Math.round(drain.morale)
    : swapping ? '乾坤 · 比分互换' : normal
  set('hellPassive', passive)
  set('hellActive', pending ? '下回合震荡' : state.shock ? '本回合震荡' : state.swapUsed ? '乾坤已用' : '乾坤 × 1')
  status.classList.toggle('triggered', hit || !!drain || !!swapping)
  status.classList.toggle('shocked', !!(pending || state.shock))
  icons.children[0].classList.toggle('lit', !!drain)
  icons.children[1].classList.toggle('lit', hit || !!(pending || state.shock))
  icons.children[2].classList.toggle('lit', !!swapping)
  icons.children[2].classList.toggle('spent', state.swapUsed && !swapping)
}
