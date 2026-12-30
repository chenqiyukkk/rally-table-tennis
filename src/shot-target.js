import { clamp } from './physics.js'

export const fullWidth = 0.659

// The center of the intended shot, before dispersion, imperfect contact,
// residual spin and deflections. Depth is positive into the opponent's half.
export function shotCenter(aim, label, forcedLob = false) {
  if (label === '拧拉冒高') return { aim: aim * 0.23, depth: 0.88 }
  if (forcedLob) return { aim: aim * 0.44, depth: 0.91 }
  const depth = label === '摆短' ? 0.405 : label === '放高球' ? 1.14 : 1
  return { aim: aim * fullWidth, depth }
}

export function criticalTarget(x) {
  return { aim: clamp(x, -0.57, 0.57), depth: 1.18 }
}

export function previewTarget(g, windup) {
  const { aim, pitch } = g.motion
  if (!g.training && g.striker?.curse && g.striker.armed === 'fire') return criticalTarget(aim * fullWidth)
  const stroke = windup && !windup.tracking && !g.hideServeSpin ? windup : null
  const target = shotCenter(aim, stroke?.label, stroke?.forcedLob)
  if (stroke?.label !== '拧拉冒高' && !stroke?.forcedLob) target.depth += pitch * 0.13
  return target
}
