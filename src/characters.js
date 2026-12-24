// Ratings (0–100) are shared by the roster and simulation. Stamina starts
// at its character-specific maximum. Morale can rise above its opening value.
export const captainSkill = { name: '藏锋', cooldown: 2, challengeFactor: 0.2 }
export const deceptiveHook = {
  name: '真假难辨', passive: true, status: '勾手发球时生效', passChance: 0.5, opponentReviews: 5,
  description: '勾手发球时，两种动作几乎一样，直到触球前才有细微差别。裁判不会直接判罚。对手每场有 5 次鹰眼质疑机会，失败才扣次数。',
}
export const rallySkill = {
  name: '连击', passive: true, status: '每分最多 3 层',
  description: '每次回球叠一层，当拍起球速和旋转各加 4%。每分重新累积。',
}
export const strikerShots = [
  { kind: 'slice', name: '侧切', label: '切', key: 'KeyQ', bit: 1, cooldown: 3,
    description: '下一拍在对方台面反弹后变线。正手向右偏，反手向左偏，箭头提示方向。' },
  { kind: 'drive', name: '破旋', label: '破', key: 'KeyE', bit: 2, cooldown: 4,
    description: '下一拍减弱来球旋转干扰，球速额外提高 20%。仍需移动到合适的击球位置。' },
  { kind: 'fire', name: '焰击', label: '焰', key: 'KeyC', bit: 4, cooldown: 5,
    description: '下一拍总提速 35%，消耗自身上限 15% 的体力。对方成功回球再扣其体力上限的 15% 和 10 点士气。' },
]
export const curseSkill = {
  ...rallySkill, name: '诅咒之王', maxStacks: 5, step: .05, regen: 8, costScale: .3, status: '每分最多 5 层',
  description: '每次回球全属性 +5%，最多 +25%。满层每秒回复 8 点士气，体力消耗降低 70%。每分清零。',
}
export const techniques = strikerShots.map((shot, i) => {
  const name = ['解', '捌', '開'][i]
  const skill = { ...shot, name, label: name }
  if (shot.kind === 'drive') return {
    ...skill, cooldown: 2, castDetail: '无视来旋 · 免疫弹飞',
    description: '下一拍无视来球旋转，化解遮挡发球和「藏锋」的弹飞。额外提速 20%，与被动合计最多提速 35%。',
  }
  if (shot.kind === 'fire') return {
    ...skill, castDetail: '燃尽士气 · 会心一击',
    description: '随时可选，含自己发球。下一次击球耗尽全部士气，打出会心一击。若对手成功接回，下一分其视野震荡。',
  }
  return { ...skill, duration: 1.5, castDetail: '斩击遮蔽 · 1.5 秒',
    description: '立即以斩击遮挡对手视线 1.5 秒。对电脑使用时干扰追球和判断，不影响已选的下一拍。' }
})
export const resilienceSkill = { name: '高额韧性', passive: true, recoveryScale: 0.35 }
export const heartSkill = { name: '大心脏', passive: true }
export const chopSkill = {
  name: '削球手', passive: true, cutPower: 0.35, farMin: 0.28, farMax: 0.70,
  backspinScale: 1.4, costScale: 0.30,
}
export const reachSkill = { name: '长臂护台', passive: true, extra: 0.14, quality: 0.055 }
export const leftHandSkill = { name: '天生的左手将', passive: true }
export const shoutSkill = { name: '哟西！', cooldown: 3, gain: 12, catchUpRate: 0.20, loss: 8, stamina: 5 }
export const jpenSkill = { name: '日直精通', passive: true, bonus: 3, attackPower: 0.55 }
export const sixEyesSkill = {
  name: '六眼', passive: true, rate: 0.25, status: '来球过网进入己方半台',
  description: '来球过网后，离五条先生越近，球速越慢，近身最低降至 0.25 倍。双方行动速度不变，回击后球速立即恢复。',
}
export const blueSkill = {
  name: '术式顺转「苍」', kind: 'blue', label: '苍', cooldown: 3, duration: 0.85, radius: 3.25,
  description: '球会吸引 3.25 米内的双方球员，持续 0.85 秒。救大角度来球时可借力补位。',
}
export const redSkill = {
  name: '术式反转「赫」', kind: 'red', label: '赫', cooldown: 4, duration: 0.85, radius: 3.25,
  description: '按下立即推开球周围 3.25 米内的双方球员，持续 0.85 秒。瞄准两侧，球过网时发动，能把对手推离球路。',
}
export const purpleSkill = {
  name: '虚式「茈」', kind: 'purple', label: '茈', window: 0.18, duration: 2.35, status: '苍、赫同时进入冷却',
  description: '两式就绪时，0.18 秒内连按或同时按下两键。爆发后本分作废，原发球方重发。对手损失 60% 体力、40% 士气，自身损失 30% 体力、20% 士气。均按各自上限扣除，最低为 0。',
}
export const manongSkills = { drain: 3, criticalChance: 0.15 }
export const swapSkill = {
  name: '乾坤', status: '每局限 1 次',
  description: '落后 1 至 5 分时，可以交换双方比分，代价是当前体力和士气各减半。',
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
    id: 'captain', name: '队长', track: 1, color: '#ff5866', style: '左手勾手 · 发抢进攻',
    type: '气势型', trait: '两面能攻，正手更有把握。高士气时跑得快、出球重、体力省，低迷时及时叫暂停。',
    forehand: 94, backhand: 85, power: 92,
    stamina: 80, morale: 65, speed: 84, cost: 1, decay: 0.64, sensitivity: 1.35,
    leftHanded: true, skill: captainSkill, additionalSkills: [deceptiveHook],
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
  gibbon: {
    id: 'gibbon', name: '长臂猿', track: 1, color: '#55ebc0', style: '长臂护台 · 两面强攻',
    type: '覆盖型', trait: '四肢修长，站在中台就能照顾两侧大角度来球。移速较慢，击球后尽早回中。',
    forehand: 98, backhand: 92, power: 90,
    stamina: 93, morale: 75, speed: 52, cost: 1.09, decay: 0.59, sensitivity: 0.8,
    skill: reachSkill,
  },
  dazuo: {
    id: 'dazuo', name: '大左', track: 1, color: '#ffd360', style: '左手持拍 · 正手抢攻',
    type: '鼓舞型', trait: '擅长从左侧发起正手抢攻。多打对手的空当，在关键分前提振士气。',
    forehand: 95, backhand: 80, power: 87,
    stamina: 83, morale: 67, speed: 88, cost: 1.02, decay: 0.62, sensitivity: 1.1,
    leftHanded: true, skill: shoutSkill,
  },
  liuge: {
    id: 'liuge', name: '柳哥', track: 1, color: '#c6ef54', style: '高速步法 · 日直快攻',
    type: '速攻型', trait: '启动快，擅长侧身抢攻。用反手推挡压住对手，等来球出台，再突然加力打直线。',
    forehand: 94, backhand: 76, power: 86,
    stamina: 81, morale: 66, speed: 97, cost: 1.04, decay: 0.61, sensitivity: 0.98,
    jpenBackhandAttack: true, skill: jpenSkill,
  },
  gojo: {
    id: 'gojo', name: '五条先生', track: 1, color: '#80e5ff', style: '限定 · 六眼洞察 · 引力控场',
    type: '控场型', trait: '正反手均衡，靠术式改变双方站位。留住「苍」和「赫」，危急时就能用「茈」重打这一分。',
    forehand: 75, backhand: 75, power: 75,
    stamina: 75, morale: 75, speed: 75, cost: 1.04, decay: 0.63, sensitivity: 1,
    limited: true, skill: sixEyesSkill, additionalSkills: [blueSkill, redSkill, purpleSkill],
  },
  sukuna: {
    id: 'sukuna', name: '两面宿傩', track: 1, color: '#ff5361', style: '限定 · 伏魔御厨子 · 连续强攻',
    type: '强攻型', trait: '回球叠加全属性，满层回士气并节省体力。自己发球时可选「開」，其余阶段三招均可用。',
    forehand: 85, backhand: 80, power: 90, speed: 70, stamina: 65, morale: 60,
    cost: 1.08, decay: .65, sensitivity: 1, limited: true, skill: curseSkill, additionalSkills: techniques,
  },
  manong: {
    id: 'manong', name: '码农', track: 1, color: '#ff785e', style: '地狱难度 · 人机专属',
    type: '全能型', trait: '两面强攻，擅长在相持中突然提速。等他使出乾坤，趁他体力减半时抢攻。',
    forehand: 100, backhand: 100, power: 100,
    stamina: 100, morale: 100, speed: 100, cost: 1, decay: 0.5, sensitivity: 1,
    cpuOnly: true,
    skill: {
      name: '泣血', passive: true, status: '每 2 回合',
      description: '每打完 2 分，吸取对手体力和士气各 ' + manongSkills.drain + ' 点。重发不计。',
    },
    additionalSkills: [
      {
        name: '会心', passive: true, status: '回球时触发',
        description: '回球时有 ' + Math.round(manongSkills.criticalChance * 100) +
          '% 概率打出带拖尾的致命一击，球速与旋转拉满。对手若接回，下一回合视线会震荡。',
      },
      swapSkill,
    ],
  },
}

// Keep the roster, match intro and court effects on the same skill list.
export function skillsOf(profile) {
  return [profile.leftHanded && leftHandSkill, profile.skill, ...(profile.additionalSkills ?? [])].filter(Boolean)
}

// The two seats can pick the same character with different blades. Keep the
// base roster untouched and resolve each seat from its own equipment.
const penLiuge = { ...athletes.liuge, blade: 'jpen' }
for (const key of ['speed', 'forehand', 'backhand', 'power', 'morale', 'stamina']) {
  penLiuge[key] = Math.min(100, penLiuge[key] + jpenSkill.bonus)
}

export function athlete(id, equipment) {
  const profile = typeof id === 'string' && Object.hasOwn(athletes, id) ? athletes[id] : athletes.ma
  return profile === athletes.liuge && equipment?.blade === 'jpen' ? penLiuge : profile
}

// The gallery renders every profile. Only human-playable IDs may enter a player seat.
export function playableId(id) {
  const profile = athlete(id)
  return profile.cpuOnly ? athletes.ma.id : profile.id
}

// Convert court X to the player's forehand side. Mouse buttons always name the stroke.
export const handedness = (id) => athlete(id).leftHanded ? -1 : 1
export const extraReach = (id) => athlete(id).skill?.extra ?? 0

export function opponentOf(game) {
  return athlete(game.rivalId ?? (game.athleteId === 'fan' ? 'ma' : 'fan'), game.rivalEquipment)
}

// Career models keep their colours and animations without altering hitboxes or skills.
export const playerModel = game => athlete(game.career?.athleteId ?? game.athleteId)
export const rivalModel = game => game.career ? athlete(game.career.rivalId) : opponentOf(game)
