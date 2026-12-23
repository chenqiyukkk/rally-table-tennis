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
export const isLongPips = (equipment, hand) => faceFor(equipment, hand)?.type === 'long'

// Before a stroke is selected, tell a mixed-rubber player which side can absorb spin.
export function longPipsLabel(equipment, hand) {
  if (hand) return isLongPips(equipment, hand) ? '长胶' : ''
  const front = isLongPips(equipment, 1), back = isLongPips(equipment, -1)
  if (front && back) return '长胶'
  return front ? '正手长胶' : back ? '反手长胶' : ''
}

// Relative gameplay coefficients, with the existing inverted rubber as the unit.
// grip creates rotation, carry preserves the incident angular velocity, kick
// controls how much an unread spin changes the line of the outgoing ball.
const surfaces = {
  inverted: { grip: 1,    carry: 0,    kick: 1,    rebound: 1,    brushLoss: 0 },
  short:    { grip: 0.59, carry: 0.07, kick: 0.65, rebound: 1.08, brushLoss: 0.10 },
  medium:   { grip: 0.34, carry: 0.24, kick: 0.44, rebound: 1.11, brushLoss: 0.18 },
  // Long pips absorb incident spin on both axes without changing the incoming flight.
  long:     { grip: 0.10, carry: 0,    kick: 0,    rebound: 0.85, brushLoss: 0.13 },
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
  const speed = stroke.speed * drive * (rubber.rebound - brush * rubber.brushLoss)
  // A block can borrow pace without borrowing spin. Ramp each axis in
  // independently so a tiny sideways brush cannot also switch on topspin.
  if (rubber === surfaces.long && /挡球|推挡|摆短/.test(label)) {
    return {
      speed,
      top: motion.up ? stroke.top * rubber.grip * Math.abs(motion.up) : 0,
      side: motion.across ? stroke.side * rubber.grip * Math.abs(motion.across) : 0,
    }
  }
  const gain = rubber.grip * (attack ? 1.09 : 1)
  // Hard active hits straighten the pips sooner. A yielding block or a
  // drawing chop retains more rotation. Spin-free feeds contribute none.
  const pace = clamp(Math.abs(incoming.vz) / 10, 0, 1)
  const carry = rubber.carry * (0.86 + 0.24 * pace) * (chop ? 1.08 : 1 - 0.32 * power - 0.12 * brush)
  return {
    speed,
    // 'top' is measured relative to travel, 'side' around the world Y axis.
    top: stroke.top * gain - incoming.top * carry,
    side: stroke.side * gain + incoming.side * carry,
  }
}
