import { Vector3 } from 'three'
import { clamp, visualRadius } from './physics.js'
import { force, sixEyes } from './gojo-energy.js'
import { purple } from './gojo-purple.js'
import { domain } from './gojo-domain.js'
import { createEyeLayer } from './eye-layer.js'
import { actorKey } from './doubles.js'

export function gojoEffects(reduceMotion, parent, viewport) {
  // A single transparent layer, separate from #court's WebGL canvas and its
  // touch handlers. Don't allocate its backing store until a technique fires.
  const canvas = document.createElement('canvas')
  canvas.id = parent ? 'gojoDemoFx' : 'gojoFx'
  canvas.hidden = true
  canvas.lang = 'ja'
  canvas.setAttribute('aria-hidden', 'true')
  canvas.style.cssText =
    'pointer-events:none;inset:0;width:100%;height:100%;position:' + (parent ? 'absolute' : 'fixed')
  if (parent) parent.append(canvas)
  else {
    const style = document.createElement('style')
    style.textContent = 'body:has(#menu[open]) #gojoFx{visibility:hidden}'
    document.head.append(style)
    document.body.append(canvas)
  }
  const light = new Vector3()
  const eyeLayer = createEyeLayer()
  let c,
    elapsed = 0,
    dissolve = 0
  function clear() {
    if (canvas.hidden) return
    dissolve = 0
    canvas.style.opacity = ''
    canvas.hidden = true
    delete canvas.dataset.technique

  }
  return {
    clear,
    resetPoint() {
      if (canvas.dataset.technique !== 'purple' || reduceMotion.matches) clear()

    },
    victory(g, reaction) {
      if (reaction?.kind !== 'match' || g.hasNextGame || reduceMotion.matches) return
      if (reaction.athleteId !== 'gojo') return
      reaction.domain = true
      reaction.duration = 4.45
    },
    draw(g, camera, delta, reaction) {
      const expanded = reaction?.domain && reaction.age < reaction.duration
      const own = g.gojo?.field, partner = g.partnerGojo?.field
      const rival = g.rivalGojo?.field, other = g.rivalPartnerGojo?.field
      const near = Math.max(g.striker?.flare || 0, g.partnerStriker?.flare || 0)
      const far = Math.max(g.rivalStriker?.flare || 0, g.rivalPartnerStriker?.flare || 0)
      const mine = near > far
      const flare = (g.phase === 'play' || g.phase === 'point') && Math.max(near, far)
      const fire = flare && !g.purpleActive && { kind: 'fire', age: Math.max(.045, .9 - flare), duration: .9 }
      const field = own || rival || partner || other || fire
      // Only reveal the court once the server and receiver are back in place.
      // The last painted frame is passive and never intercepts a new serve.
      if (
        !parent &&
        !field &&
        g.phase === 'ready' &&
        !reduceMotion.matches &&
        canvas.dataset.technique === 'purple'
      ) {
        dissolve += delta
        if (dissolve >= 0.18) return clear()
        canvas.style.opacity = String((1 - dissolve / 0.18) ** 2)
        return
      }
      if ((!field && !expanded && !g.sixEyes) || g.review || g.diveCut != null) return clear()
      const reduced = reduceMotion.matches
      const kind = expanded ? 'domain' : (fire?.kind ?? field?.kind ?? 'sixEyes')
      const w = parent ? parent.clientWidth : viewport.width
      const h = parent ? parent.clientHeight : viewport.height
      if (!w || !h) return clear()
      if (canvas.dataset.technique !== kind) {
        dissolve = 0
        canvas.style.opacity = ''
        canvas.dataset.technique = kind
        canvas.hidden = false
        canvas.style.zIndex = !parent && (expanded || kind === 'purple') ? '9' : '1'
      }
      const scale = Math.min(viewport?.dpr ?? devicePixelRatio, 1.6, Math.sqrt(1750000 / (w * h)))
      if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale)
      if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale)
      c ??= canvas.getContext('2d')
      eyeLayer.begin(c, scale, !parent && kind === 'sixEyes', document.timeline?.currentTime)

      if (expanded) return domain(c, reduced ? 3.1 : reaction.age, w, h)
      if (kind === 'purple') {
        // Only the caster and the next seat lose resources on a void point.
        const d = g.doubles
        const incoming = d && (actorKey(d, (d.seat + 3) % 4) === 'ai' ? rival : other)
        const affected = !g.spectating && (!d || own || incoming)
        return purple(c, affected ? field : { ...field, losses: null }, w, h, !!own, reduced)
      }
      elapsed += delta
      camera.updateMatrixWorld()
      light.copy(g.ball).applyMatrix4(camera.matrixWorldInverse)
      const depth = Math.max(-light.z, 0.01)
      const radius = Math.max(3, (h * 0.5 * visualRadius * camera.projectionMatrix.elements[5]) / depth)
      light.applyMatrix4(camera.projectionMatrix)
      const visible = Math.abs(light.z) < 1 && Math.abs(light.x) < 1.06 && Math.abs(light.y) < 1.06
      const x = (1 + clamp(light.x, -1, 1)) * w * 0.5,
        y = (1 - clamp(light.y, -1, 1)) * h * 0.5
      if (fire && (!visible || !g.ball.critical)) {
        force(c, fire, w, h, w * .5, h * .5, 0, mine, reduced)
      }
      if (!visible) return
      eyeLayer.track(x, y, radius)
      if (g.sixEyes) sixEyes(c, x, y, radius, reduced ? 0 : elapsed * 4, g.ballRate)
      if (own) force(c, own, w, h, x, y, radius, true, reduced)
      if (rival) force(c, rival, w, h, x, y, radius, false, reduced)
      if (partner) force(c, partner, w, h, x, y, radius, true, reduced)
      if (other) force(c, other, w, h, x, y, radius, false, reduced)
      if (fire && g.ball.critical) force(c, fire, w, h, x, y, radius, mine, reduced)
      // Preserve the original ball and its spin seam, even when both seats
      // cast at once or a player's camera moves in very close.
      c.save()
      c.globalCompositeOperation = 'destination-out'
      c.fillStyle = '#fff'
      c.beginPath()
      c.arc(x, y, radius, 0, Math.PI * 2)
      c.fill()
      c.restore()
    },
  }
}
