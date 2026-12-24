// Only the isolated model and shot tests opt into this unapproved appearance.
import { athletes, rallySkill, strikerShots } from '../src/characters.js'
athletes.striker = {
  id: 'striker', name: '凌风', track: 1, color: '#66e9d4', style: '限定 · 流风逐日 · 连续抢攻',
  type: '强攻型', trait: '发球离拍后选择下一板的技能，触拍前可改选。每拍只发动一种，最多提速 35%。',
  forehand: 85, backhand: 80, power: 90, speed: 70, stamina: 65, morale: 60,
  cost: 1.08, decay: 0.65, sensitivity: 1, limited: true, skill: rallySkill, additionalSkills: strikerShots,
}
