import { clamp } from './physics.js'

export const bladeNames = { shake: '横板', jpen: '日式直板' }
export const rubberNames = { inverted: '反胶', short: '正胶', medium: '生胶', long: '长胶' }

function normalizeFace(face, fallback) {
  const type = typeof face?.type === 'string' && Object.hasOwn(rubberNames, face.type) ? face.type : 'inverted'
  const color = typeof face?.color === 'string' && /^#[0-9a-f]{6}$/i.test(face.color)
    ? face.color.toLowerCase() : fallback
  return { type, color }
}

// A penholder has exactly one playable surface, even with a forged client payload.
export function normalizeEquipment(raw) {
  const blade = raw?.blade === 'jpen' ? 'jpen' : 'shake'
  return {
    blade,
    forehand: normalizeFace(raw?.forehand, '#d82e3f'),
    backhand: blade === 'jpen' ? null : normalizeFace(raw?.backhand, '#22252b'),
  }
}

export function equipmentName(raw) {
  const { blade, forehand, backhand } = normalizeEquipment(raw)
  const name = (blade === 'jpen' ? '日直' : '横板') + ' · ' + rubberNames[forehand.type]
  return backhand ? name + ' / ' + rubberNames[backhand.type] : name
}

export const faceFor = (equipment, hand) =>
  hand < 0 && equipment?.blade !== 'jpen' ? equipment?.backhand : equipment?.forehand

export const penBackhand = (equipment, hand) => equipment?.blade === 'jpen' && hand < 0

// Relative gameplay coefficients, with the existing inverted rubber as the unit.
// grip creates rotation, carry preserves the incident angular velocity, kick
// controls how much an unread spin changes the line of the outgoing ball.
const surfaces = {
  inverted: { grip: 1,    carry: 0,    kick: 1,    rebound: 1,    brushLoss: 0 },
  short:    { grip: 0.59, carry: 0.07, kick: 0.65, rebound: 1.08, brushLoss: 0.10 },
  medium:   { grip: 0.34, carry: 0.24, kick: 0.44, rebound: 1.11, brushLoss: 0.18 },
  long:     { grip: 0.10, carry: 0.79, kick: 0.22, rebound: 0.85, brushLoss: 0.13 },
}
export function surfaceFor(equipment, hand) {
  const type = faceFor(equipment, hand)?.type
  return Object.hasOwn(surfaces, type) ? surfaces[type] : surfaces.inverted
}

// Drag and the service solver both use the actual spin off the racket.
export function equippedServe(equipment, stroke) {
  const { grip, rebound } = surfaceFor(equipment, stroke.hand)
  if (grip === 1) return stroke
  const top = stroke.top * grip
  const power = clamp(stroke.power * (1 + (rebound - 1) * 0.45), 0, 1)
  const depth = clamp(stroke.depth + 0.00165 * (top - stroke.top) + 0.66 * (power - stroke.power), 0.42, 1.27)
  return { ...stroke, top, side: stroke.side * grip, power, depth }
}

export function rubberReturn(equipment, hand, label, incoming, stroke, power, motion) {
  const rubber = surfaceFor(equipment, hand)
  const brush = clamp(Math.hypot(motion.up, motion.across), 0, 1)
  const chop = label === '削球'
  const attack = equipment?.blade === 'jpen' && hand > 0 && !/搓球|削球|摆短|劈长|放高球|挡球/.test(label)
  const drive = attack ? 1.07 + 0.05 * power : 1
  const gain = rubber.grip * (attack ? 1.09 : 1)
  // Hard active hits straighten the pips sooner. A yielding block or a
  // drawing chop retains more rotation. Spin-free feeds contribute none.
  const pace = clamp(Math.abs(incoming.vz) / 10, 0, 1)
  const carry = rubber.carry * (0.86 + 0.24 * pace) * (chop ? 1.08 : 1 - 0.32 * power - 0.12 * brush)
  return {
    speed: stroke.speed * drive * (rubber.rebound - brush * rubber.brushLoss),
    // 'top' is measured relative to travel, 'side' around the world Y axis.
    top: stroke.top * gain - incoming.top * carry,
    side: stroke.side * gain + incoming.side * carry,
  }
}
