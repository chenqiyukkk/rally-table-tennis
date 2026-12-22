// Ratings (0–100) are shared by the roster and simulation. Stamina starts
// at its character-specific maximum. Morale can rise above its opening value.
export const captainSkill = { name: '藏锋', cooldown: 2, penaltyFactor: 0.2 }
export const resilienceSkill = { name: '高额韧性', passive: true, recoveryScale: 0.35 }
export const heartSkill = { name: '大心脏', passive: true }
export const chopSkill = {
  name: '削球手', passive: true, cutPower: 0.35, farMin: 0.28, farMax: 0.70,
  backspinScale: 1.4, costScale: 0.30,
}
export const athletes = {
  ma: {
    id: 'ma', name: '小蓝', track: 1, color: '#41d6f1', style: '舒展引拍 · 正手抢攻',
    type: '稳定型', trait: '正手最稳，体力和士气消耗慢。用旋转调动对手，找机会连续抢攻。',
    forehand: 97, backhand: 81, power: 75,
    stamina: 88, morale: 72, speed: 82, cost: 0.90, decay: 0.42, sensitivity: 0.72,
  },
  fan: {
    id: 'fan', name: '小橙', track: -1, color: '#ffad65', style: '低重心 · 反手快拨',
    type: '爆发型', trait: '启动快，力量最强，反手抢点更稳。趁体力充足抢前三板，避免正手硬拼。',
    forehand: 65, backhand: 86, power: 94,
    stamina: 72, morale: 78, speed: 100, cost: 1.16, decay: 0.76, sensitivity: 1,
  },
  captain: {
    id: 'captain', name: '队长', track: 1, color: '#ff5866', style: '勾手发球 · 发抢进攻',
    type: '气势型', trait: '两面能攻，正手更有把握。高士气时跑得快、出球重、体力省，低迷时及时叫暂停。',
    forehand: 94, backhand: 85, power: 92,
    stamina: 80, morale: 65, speed: 84, cost: 1, decay: 0.64, sensitivity: 1.35,
    skill: captainSkill,
  },
  waixie: {
    id: 'waixie', name: '外协', track: -1, color: '#b79bff', style: '快速还原 · 正反手切换',
    type: '耐力型', trait: '反手和耐力最强，低士气时手感平稳。跑动偏慢，提前站位，靠换手防反。',
    forehand: 93, backhand: 99, power: 84,
    stamina: 100, morale: 60, speed: 64, cost: 0.86, decay: 0.52, sensitivity: 0.40,
    skill: resilienceSkill,
  },
  heart: {
    id: 'heart', name: '大心脏', track: 1, color: '#ff7767', style: '快速侧身 · 正手强攻',
    type: '逆境型', trait: '连丢几分也敢抢攻。靠灵活的脚步绕到正手位，士气高时给边线多留点余地。',
    forehand: 96, backhand: 74, power: 89,
    stamina: 82, morale: 68, speed: 91, cost: 1.06, decay: 0.68, sensitivity: 1.2,
    skill: heartSkill,
  },
  xiaozhan: {
    id: 'xiaozhan', name: '削站', track: -1, color: '#d29aff', style: '远台防守 · 反手重削',
    type: '防守型', trait: '反手稳，体力足。退台削出重下旋，等对手回球冒高再上步反攻。',
    forehand: 84, backhand: 95, power: 68,
    stamina: 96, morale: 70, speed: 87, cost: 0.96, decay: 0.48, sensitivity: 0.85,
    skill: chopSkill,
  },
}

export function athlete(id) {
  return typeof id === 'string' && Object.hasOwn(athletes, id) ? athletes[id] : athletes.ma
}

export function opponentOf(game) {
  return athlete(game.rivalId ?? (game.athleteId === 'fan' ? 'ma' : 'fan'))
}
