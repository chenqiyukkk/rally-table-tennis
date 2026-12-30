import * as T from 'three'
import { techniques } from './characters.js'
import { jumpAge, jumpLift } from './tactics.js'
import { incomingStriker } from './doubles.js'

const duration = techniques.find(s => s.kind === 'slice').duration
const tau = 2 * Math.PI

// Geometry is built only for occupied seats. Each band stays in world space
// so the player's body and the table occlude the back of the orbit.
function aura(scene) {
  const root = new T.Group()
  root.name = 'Sukuna'
  scene.add(root)
  function band(radius, width, color, angle, y, tilt) {
    const mesh = new T.Mesh(new T.RingGeometry(radius, radius + width, 80, 1, 0, angle),
      new T.MeshBasicMaterial({ color, side: T.DoubleSide, transparent: true, depthWrite: false, opacity: .84 }))
    mesh.rotation.x = -Math.PI / 2 + tilt
    mesh.position.y = y
    root.add(mesh)
    return mesh
  }
  const seal = band(.46, .014, 0xff3446, tau, .018, 0)
  const ember = new T.InstancedMesh(new T.OctahedronGeometry(1),
    new T.MeshBasicMaterial({ color: 0xff714a, blending: T.AdditiveBlending, transparent: true, depthWrite: false }), 34)
  ember.frustumCulled = false
  root.add(ember)
  const belt = band(.40, .024, 0xff113d, 4.9, .86, .32)
  const blade = band(.53, .015, 0xffcec2, 4.25, 1.0, -.69)
  const crown = band(.27, .017, 0xffc44b, tau, 1.93, .14)
  const edge = band(.50, .014, 0xffce5c, tau, .02, 0)
  const glyphs = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ color: 0xffca58 }), 8)
  root.add(glyphs)
  const tmp = new T.Object3D()
  for (let i = 0; i < glyphs.count; i++) {
    tmp.position.set(.28 * Math.sin(i*tau/8), 0, .28 * Math.cos(i*tau/8))
    tmp.scale.set(.023, i % 2 ? .04 : .073, .023)
    tmp.updateMatrix()
    glyphs.setMatrixAt(i, tmp.matrix)
  }
  return (p, n, time, reduced) => {
    root.visible = n > 0
    if (!root.visible) return
    root.position.set(p.x, 0, p.z)
    const t = reduced ? .3 : time
    const lift = jumpLift(jumpAge(p, time)) - .23 * (p.crouch || 0)
    seal.material.opacity = .75 + .22 * Math.sin(6*t)
    ember.visible = n >= 2
    if (ember.visible) {
      ember.count = n === 5 ? 34 : 16
      for (let i = 0; i < ember.count; i++) {
        const u = (i * .618 + t * (.39 + (i%5)*.042)) % 1
        const a = i * 2.4 + t * 1.9, r = .36 + .13 * Math.sin(i + 4*u)
        tmp.position.set(r * Math.cos(a), .06 + u * (1.32 + lift), r * Math.sin(a))
        tmp.scale.set(.011, .048, .011).multiplyScalar(Math.sin(Math.PI*u))
        tmp.rotation.z = Math.sin(a)*.4
        tmp.updateMatrix()
        ember.setMatrixAt(i, tmp.matrix)
      }
      ember.instanceMatrix.needsUpdate = true
    }
    belt.visible = n >= 3
    belt.position.y = .86 + lift
    belt.rotation.z = t * 4
    blade.visible = n >= 4
    blade.position.y = 1.0 + lift
    blade.rotation.z = -t * 5
    crown.visible = edge.visible = glyphs.visible = n >= 5
    crown.position.y = glyphs.position.y = 1.79 + lift + .03 * Math.sin(t*4)
    glyphs.rotation.set(.14, t * 2, 0)
  }
}

export function curseView(scene) {
  const veil = document.createElement('div')
  veil.id = 'curseVeil'
  veil.hidden = true
  veil.setAttribute('aria-hidden','true')
  for (const [y, angle] of [[27,-23],[65,29],[43,-39],[72,-18],[51,16],[33,44],[47,-10]]) {
    const slash = document.createElement('i')
    slash.style.top = y + '%'
    slash.style.rotate = angle + 'deg'
    veil.append(slash)
  }
  document.body.append(veil)
  function slot() {
    let draw
    return (p, state, visible, time, reduced) => {
      const stacks = visible && state?.curse ? state.stacks : 0
      if (stacks) draw ??= aura(scene)
      draw?.(p, stacks, time, reduced)
    }
  }
  const own = slot(), rival = slot(), partner = slot(), other = slot()
  return (g, first, hidden, reduced) => {
    const count = !hidden && g.phase === 'play' && !g.training
    own(g.human, g.striker, count && !first, g.time, reduced)
    rival(g.ai, g.rivalStriker, count, g.time, reduced)
    partner(g.partner, g.partnerStriker, count && g.doubles, g.time, reduced)
    other(g.rivalPartner, g.rivalPartnerStriker, count && g.doubles, g.time, reduced)
    const left = g.spectating || g.training || g.phase === 'over' ? 0 : incomingStriker(g)?.veil
    veil.toggleAttribute('hidden', !left)
    if (!left) return
    veil.style.opacity = Math.min(1, left * 6)
    for (let i = 0; i < veil.children.length; i++) {
      const t = reduced ? 1 : Math.min(1, Math.max(0, (duration - left - .032*i) * 9 + .3))
      veil.children[i].style.transform = 'scaleX(' + t + ')'
    }
  }
}
