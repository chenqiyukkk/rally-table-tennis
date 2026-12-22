// Ratings (0–100) are shared by the roster and simulation. Stamina starts
// at its character-specific maximum. Morale can rise above its opening value.
export const captainSkill = { name: '藏锋', cooldown: 2, penaltyFactor: 0.2 }
export const resilienceSkill = { name: '高额韧性', passive: true, recoveryScale: 0.35 }
export const athletes = {
  ma: {
    id: 'ma', name: '小蓝', track: 1, color: '#41d6f1', style: '舒展引拍 · 正手抢攻',
    type: '稳定型', trait: '体力和士气消耗慢，适合控制落点，打连续相持。',
    stamina: 88, morale: 72, speed: 82, cost: 0.90, decay: 0.42, sensitivity: 0.72,
  },
  fan: {
    id: 'fan', name: '小橙', track: -1, color: '#ffad65', style: '低重心 · 反手快拨',
    type: '爆发型', trait: '启动快，体力充足时强攻更快更转。连续发力容易疲劳。',
    stamina: 72, morale: 78, speed: 100, cost: 1.16, decay: 0.76, sensitivity: 1,
  },
  captain: {
    id: 'captain', name: '队长', track: 1, color: '#ff5866', style: '勾手发球 · 发抢进攻',
    type: '气势型', trait: '士气越高，跑动越快、出球越强、体力越省。低迷时及时叫暂停。',
    stamina: 80, morale: 65, speed: 84, cost: 1, decay: 0.64, sensitivity: 1.35,
    skill: captainSkill,
  },
  waixie: {
    id: 'waixie', name: '外协', track: -1, color: '#b79bff', style: '快速还原 · 正反手切换',
    type: '耐力型', trait: '体力上限最高，低士气时手感平稳。跑动稍慢，宜提前站位。',
    stamina: 100, morale: 60, speed: 64, cost: 0.86, decay: 0.52, sensitivity: 0.40,
    skill: resilienceSkill,
  },
}

export function athlete(id) {
  return typeof id === 'string' && Object.hasOwn(athletes, id) ? athletes[id] : athletes.ma
}

export function opponentOf(game) {
  return athlete(game.rivalId ?? (game.athleteId === 'fan' ? 'ma' : 'fan'))
}
