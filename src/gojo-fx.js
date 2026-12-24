import { Vector3 } from 'three'
import { clamp, visualRadius } from './physics.js'
import { force, sixEyes } from './gojo-energy.js'
import { purple } from './gojo-purple.js'
import { domain } from './gojo-domain.js'
import { createEyeLayer } from './eye-layer.js'

// Audio follows the same clock as the picture, including remote snapshots.
// Start each cue on crossing its timestamp, never on field object identity.
const score = {
  blue: [
    [0, 94, 641, 0.48, 0.085],
    [0, 520, 1050, 0.5, 0.043],
    [0.41, 170, 58, 0.23, 0.09],
  ],
  red: [
    [0, 520, 40, 0.48, 0.095],
    [0, 1240, 185, 0.33, 0.05],
    [0.08, 124, 50, 0.54, 0.12],
  ],
  purple: [
    [0, 96, 264, 0.66, 0.061],
    [0.07, 1320, 510, 0.28, 0.032],
    [0.29, 91, 470, 0.62, 0.078],
    [0.33, 580, 1046, 0.61, 0.045],
    [0.44, 1650, 1046, 0.5, 0.039],
    [0.85, 1046, 196, 0.19, 0.065],
    [1.045, 2580, 320, 0.085, 0.087],
    [1.048, 170, 38, 0.87, 0.18],
    [1.08, 570, 130, 0.64, 0.074],
    [1.29, 366, 1050, 0.31, 0.043],
    [1.49, 115, 34, 0.81, 0.18],
    [1.54, 380, 50, 0.63, 0.086],
    [1.58, 788, 781, 0.74, 0.03],
    [1.66, 1176, 1175, 0.56, 0.022],
  ],
  domain: [
    [0, 131, 68, 1.23, 0.14],
    [0.14, 140, 69, 1.12, 0.056],
    [0.6, 110, 770, 0.67, 0.047],
    [1.1, 1342, 1318, 0.74, 0.044],
    [1.15, 655, 659, 0.72, 0.047],
    [1.46, 128, 60, 0.47, 0.07],
    [1.84, 208, 34, 1.98, 0.24],
    [1.86, 110, 55, 2.42, 0.12],
    [2.24, 217, 220, 2.07, 0.084],
    [2.33, 329, 330, 1.96, 0.07],
    [2.42, 488, 494, 1.88, 0.054],
    [2.51, 650, 659, 1.76, 0.047],
  ],
}

function audioTrack(getContext) {
  const playing = new Set()
  let previous,
    time = -1
  function stop() {
    for (const osc of playing) osc.stop()
    playing.clear()
  }
  return (field) => {
    if (!field) {
      previous = undefined
      if (playing.size) stop()
      return
    }
    const { kind, age } = field
    if (kind !== previous || age < time - 0.16) time = -1
    const ctx = getContext?.()
    if (!ctx) stop()
    else
      for (const [at, start, end, length, volume] of score[kind]) {
        if (time >= at || age < at || age - at > 0.24) continue
        const osc = ctx.createOscillator(),
          gain = ctx.createGain(),
          now = ctx.currentTime
        osc.type = start > 820 ? 'sine' : 'triangle'
        osc.frequency.setValueAtTime(start, now)
        osc.frequency.exponentialRampToValueAtTime(end, now + length)
        gain.gain.setValueAtTime(0, now)
        gain.gain.linearRampToValueAtTime(volume, now + 0.026)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + length)
        osc.connect(gain).connect(ctx.destination)
        osc.start(now)
        osc.stop(now + length)
        playing.add(osc)
        osc.onended = () => playing.delete(osc)
      }
    previous = kind
    time = Math.max(time, age)
  }
}

export function gojoEffects(reduceMotion, getContext, parent) {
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
  const sound = audioTrack(getContext)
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
    sound(null)
  }
  return {
    clear,
    resetPoint() {
      if (canvas.dataset.technique !== 'purple' || reduceMotion.matches) clear()
      else sound(null)
    },
    victory(g, reaction) {
      if (reaction?.kind !== 'match' || g.hasNextGame || reduceMotion.matches) return
      if ((g.winner === 1 ? g.athleteId : g.rivalId) !== 'gojo') return
      reaction.domain = true
      reaction.duration = 4.45
    },
    draw(g, camera, delta, reaction) {
      const expanded = reaction?.domain && reaction.age < reaction.duration
      const own = g.gojo?.field,
        rival = g.rivalGojo?.field
      const field = own || rival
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
      const kind = expanded ? 'domain' : (field?.kind ?? 'sixEyes')
      const w = parent ? parent.clientWidth : innerWidth
      const h = parent ? parent.clientHeight : innerHeight
      if (!w || !h) return clear()
      if (canvas.dataset.technique !== kind) {
        dissolve = 0
        canvas.style.opacity = ''
        canvas.dataset.technique = kind
        canvas.hidden = false
        canvas.style.zIndex = !parent && (expanded || kind === 'purple') ? '9' : '1'
      }
      const scale = Math.min(devicePixelRatio, 1.6, Math.sqrt(1750000 / (w * h)))
      if (canvas.width !== Math.round(w * scale)) canvas.width = Math.round(w * scale)
      if (canvas.height !== Math.round(h * scale)) canvas.height = Math.round(h * scale)
      c ??= canvas.getContext('2d')
      eyeLayer.begin(c, scale, !parent && kind === 'sixEyes')
      sound(expanded ? { kind, age: reaction.age } : field)
      if (expanded) return domain(c, reduced ? 3.1 : reaction.age, w, h)
      if (kind === 'purple') return purple(c, field, w, h, !!own, reduced)
      elapsed += delta
      camera.updateMatrixWorld()
      light.copy(g.ball).applyMatrix4(camera.matrixWorldInverse)
      const depth = Math.max(-light.z, 0.01)
      const radius = Math.max(3, (h * 0.5 * visualRadius * camera.projectionMatrix.elements[5]) / depth)
      light.applyMatrix4(camera.projectionMatrix)
      const visible = Math.abs(light.z) < 1 && Math.abs(light.x) < 1.06 && Math.abs(light.y) < 1.06
      const x = (1 + clamp(light.x, -1, 1)) * w * 0.5,
        y = (1 - clamp(light.y, -1, 1)) * h * 0.5
      if (!visible) return
      eyeLayer.track(x, y, radius)
      if (g.sixEyes) sixEyes(c, x, y, radius, reduced ? 0 : elapsed * 4, g.ballRate)
      if (own) force(c, own, w, h, x, y, radius, true, reduced)
      if (rival) force(c, rival, w, h, x, y, radius, false, reduced)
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
