import { breakSeconds } from './condition.js'
import { mix } from './physics.js'

// Each HUD row owns one timeline. Retarget from the displayed value on
// a new hit or skill, without restarting for every packet of passive decay.
export function createMeterMotion() {
  let shown, previous, start, duration, age, recovering
  return (target, elapsed, state, clock, from, reduced) => {
    const step = Math.abs(target - previous)
    previous = target
    if (state === 'reset' || reduced || shown == null || ((recovering || state === 'rest') && clock == null)) {
      duration = 0
      recovering = false
      return (shown = target)
    }
    if (state === 'rest' || state === 'timeout') {
      recovering = true
      start = from ?? shown
      duration = state === 'rest' ? 1.1 : breakSeconds - 0.3
      age = clock
    } else if (!recovering && step > 0.5) {
      start = shown
      duration = Math.min(0.75, 0.22 + step * 0.025)
      // A static render can also initialise a fresh scene at a chosen value.
      age = elapsed || duration
    } else if (duration) {
      // A remote timeout clock updates less often than the renderer.
      age = Math.max(age + elapsed, clock ?? 0)
    }
    if (!duration) {
      // Filter small running costs and natural recovery between snapshots.
      if (!elapsed || Math.abs(shown - target) < 0.01) return (shown = target)
      return (shown = mix(shown, target, 1 - Math.exp(-elapsed * 24)))
    }
    if (age >= duration) {
      duration = 0
      return (shown = target)
    }
    const t = age / duration
    return (shown = mix(start, target, t * t * (3 - 2 * t)))
  }
}

// Track the current Animation instance so an earlier animation's asynchronous
// oncancel callback cannot clear the active reference of a newer animation.
export function createPopAnimator(pop) {
  let active = null
  return {
    get active() {
      return active
    },
    cancel() {
      if (!active) return
      const current = active
      active = null
      current.cancel()
    },
    play(duration) {
      this.cancel()
      const anim = pop.animate([{ opacity: 1 }, { opacity: 1, offset: 0.72 }, { opacity: 0 }], { duration })
      active = anim
      const clear = () => {
        if (active === anim) active = null
      }
      anim.onfinish = anim.oncancel = clear
      return anim
    },
  }
}
