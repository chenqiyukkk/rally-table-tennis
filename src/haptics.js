import { clamp } from './physics.js'

const key = 'rally.haptics.v1'

// A doubles snapshot can contain several racket contacts, and its active
// seat has already changed. Route by the actual striking seat.
export function localContact(game, hit) {
  if (!hit || game.spectating || game.review || game.timeout || hit.miss) return false
  if (game.doubles) return Number.isInteger(hit.seat) && hit.seat === game.doubles.seat
  return hit.z > 0
}

export function pulse(level, speed, hit) {
  if (level !== 1 && level !== 2) return null
  const power = Number.isFinite(hit.power) ? clamp(hit.power, 0, 1) : 0.4
  const pace = Number.isFinite(speed) ? clamp(speed / 17, 0, 1) : 0.4
  const load = hit.critical ? 1 : power * 0.5 + pace * 0.4
  const gain = level === 1 ? 0.48 : 1
  return {
    startDelay: 0,
    duration: Math.round((10 + 32 * load) * (level === 1 ? 0.7 : 1)),
    strongMagnitude: gain * (0.04 + 0.74 * load ** 2),
    weakMagnitude: gain * (0.23 + 0.59 * load),
  }
}

export function createHaptics({ pad, phone, storage }) {
  let level = 0,
    last = -Infinity
  try {
    storage ??= window.localStorage
    const n = Number(storage.getItem(key))
    if (n === 1 || n === 2) level = n
  } catch {
    /* Private browsing. */
  }

  function actuator() {
    try {
      const motor = pad.controller?.vibrationActuator
      return motor?.playEffect && (!motor.effects?.length || motor.effects.includes('dual-rumble'))
        ? motor
        : null
    } catch {
      return null
    }
  }
  return {
    get level() {
      return level
    },
    available: () => !!(phone || actuator()),
    change(value) {
      level = value === 1 || value === 2 ? value : 0
      try {
        storage.setItem(key, String(level))
      } catch {
        /* Session only. */
      }
    },
    hit(g, speed, contact, now) {
      if (!level || !localContact(g, contact) || now - last < 65) return
      const effect = pulse(level, speed, contact)
      last = now
      try {
        if (pad.active) {
          // No fallback to a phone sitting on the desk when a pad disconnects.
          actuator()
            ?.playEffect('dual-rumble', effect)
            ?.catch?.(() => {})
        } else phone?.(effect.duration)
      } catch {
        /* Optional hardware must never interrupt play. */
      }
    },
  }
}
