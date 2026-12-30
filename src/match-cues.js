import { contact, returnWindow } from './game.js'
import { myReturn } from './doubles.js'
import { extraReach } from './characters.js'
import { jumpAge, jumpTiming } from './tactics.js'
import { timeToSample } from './gojo.js'
import { clamp } from './physics.js'

// Scores are relative to the local team, including B-side doubles snapshots.
export function scoreSituation(g) {
  if (g.training || g.phase === 'over' || g.spectating) return ''
  const [a, b] = g.score
  if (Math.max(a, b) < 10) return ''
  if (a === b) return '平分 · 每球换发'
  if (Math.max(a, b) >= 11 && Math.abs(a - b) > 1) return ''
  const leader = a > b ? 0 : 1
  const match = !g.series || g.series.wins[leader] + 1 >= g.series.target
  return (leader ? '对方' : '我方') + (match ? '赛点' : '局点')
}

// Give one actionable adjustment. Derive it from the public ruling only:
// positions already reset during this break, and concealed spin stays private.
export function pointAdvice(g) {
  if (
    !g.assist ||
    g.training ||
    g.spectating ||
    g.warning ||
    g.winner !== -1 ||
    (g.phase !== 'point' && g.phase !== 'over')
  )
    return ''
  const d = g.doubles
  if (d) {
    // The server keeps the toss. After contact the turn has already moved.
    const actor = !g.rally ? d.server : g.receiver === 1 ? d.active : (d.active + 3) % 4
    if (d.seat !== actor) return ''
  }
  const reason = g.cause ?? ''
  if (/触拍弹飞|遮挡发球|藏锋/.test(reason)) return ''
  if (reason.includes('下旋未托起')) return '击球时向上刷，托过球网'
  if (reason.includes('上旋未压住')) return '压低拍面，借力挡回'
  if (reason.includes('强拧')) return '长球退半步再拉'
  if (reason.includes('挥拍过早')) return '保持引拍，等球弹起再松开'
  if (reason.includes('挥拍太晚')) return '提前引拍，在身前迎球'
  if (/短球未接|二跳未接|回旋撞网/.test(reason)) return '看到短球就上步，轻触摆短'
  if (reason.includes('低球')) return '早点下蹲，把球托高'
  if (reason.includes('正手够不到')) return '换反手，给球拍留空间'
  if (reason.includes('反手够不到')) return '换正手，给球拍留空间'
  if (/来球偏左|来球偏右/.test(reason)) return '击球后回中，留出两侧移动空间'
  if (reason.includes('双打发球')) return '从右半台斜线发到对方右半台'
  if (/错过击球时机|触球过高|出手过早/.test(reason)) return '抛球后引拍，等球回落到击球区'
  if (reason === '发球下网') return '减少下刷，发球留出过网高度'
  if (reason === '回球下网') return '稍向上刷，给球多一点弧线'
  if (reason === '回球出界') return '缩短蓄力，瞄准台内'
  if (reason === '倒地爆冲后未及还原') return '等对手失位再倒地爆冲'
  if (reason === '未能接到来球' && g.receiver === 1)
    return /扣杀/.test(g.last) ? '遇到扣杀退半步，借力挡回' : '先移动到位，再迎球挥拍'
  return ''
}

// This read-only cue shares the physical contact test. Never turn a
// projected impact into a green light before the actual legal bounce.
export function receiveCue(g, future, hand) {
  if (
    !future ||
    !g.samples?.length ||
    !g.assist ||
    g.spectating ||
    g.phase !== 'play' ||
    !myReturn(g) ||
    g.timeout ||
    g.review ||
    g.diveCut != null ||
    g.recovering ||
    g.shouting ||
    g.hideServeSpin ||
    jumpAge(g.human, g.time) < jumpTiming.land
  )
    return null
  const p = g.human
  const extra = extraReach(g.athleteId)
  const { hit: actual, available } = returnWindow(g, p, 1, hand, g.athleteId)
  const late = !g.remaining && actual.dz <= 0.005 - 0.095 * (p.crouch ?? 0)
  if (late) return { state: 'late', label: '已过身', fill: 1 }
  if (available) return { state: 'hit', label: '可击球', fill: 1 }
  const left = timeToSample(g, future) / Math.max(0.1, g.simRate ?? g.rate)
  const fill = clamp(1 - left / 0.78, 0, 1)
  const reach = contact(p, future, 1, hand, false, 0, g.athleteId)
  if (!reach.valid) {
    // Suggest a change in height only if it actually makes this ball reachable.
    const crouch = future.y < 1 ? 1 : 0
    if (crouch !== (p.crouch ?? 0) && contact({ ...p, crouch }, future, 1, hand, false, 0, g.athleteId).valid)
      return { state: 'move', label: crouch ? '下蹲' : '起身', fill }
    const alternate = contact(p, future, 1, -hand, false, 0, g.athleteId)
    const label =
      reach.dz > 0.82 + extra
        ? '上步'
        : alternate.valid
          ? hand === 1
            ? '反手位'
            : '正手位'
          : future.y > 1.9
            ? '高球'
            : reach.dz < 0
              ? '退台'
              : future.x < p.x
                ? '左移'
                : '右移'
    return { state: 'move', label, fill }
  }
  return {
    state: g.queue ? 'queued' : 'ready',
    label: g.queue ? '已预击' : g.held ? '蓄力中' : left <= 0.25 ? '准备挥拍' : '盯球',
    fill,
  }
}
