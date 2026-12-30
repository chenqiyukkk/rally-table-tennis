import { athlete, captainSkill, shoutSkill, skillsOf, swapSkill } from './characters.js'
import { shoutDuration } from './emotes.js'
import { longPipsLabel } from './equipment.js'
import { setCard } from './card-art.js'
import { skillBurst } from './skill-burst.js'
import { skillColor, skillIcon } from './skill-icons.js'
import { seatCode } from './doubles.js'

// Only accepted casts reach this view. Do not infer them from the cooldown
// or skillActive flags, which can span multiple serves after a let.
export function skillView(scene, reduceMotion) {
  const burst = skillBurst(scene)
  const flash = document.createElement('div')
  flash.className = 'skill-flash'
  document.getElementById('court').append(flash)
  const stack = document.getElementById('skillCasts')
  const shouts = document.getElementById('shout')
  const notices = new Map()

  function remove(key) {
    const notice = notices.get(key)
    if (!notice) return
    clearTimeout(notice.timer)
    notice.node.remove()
    notices.delete(key)
    shouts.hidden = !shouts.childElementCount
  }

  function announce(mine, profile, skill, detail, seat) {
    const key = seat ?? mine
    remove(key)
    const chant = skill === shoutSkill
    const duration = chant ? shoutDuration : 1.65
    const node = document.createElement('div')
    node.className = 'skill-cast'
    node.dataset.side = mine ? 'mine' : 'rival'
    if (seat != null) node.dataset.seat = seatCode(seat)
    node.dataset.athlete = profile.id
    node.style.setProperty('--skill', skillColor(skill))
    node.style.setProperty('--life', duration + 's')
    const portrait = document.createElement('img')
    setCard(portrait, profile.id)
    portrait.alt = ''
    const who = document.createElement('strong')
    who.textContent = (seat != null ? seatCode(seat) + ' · ' : mine ? '我方' : '对手') + profile.name
    const title = document.createElement('b')
    title.textContent = chant ? skill.name.repeat(3) : skill.name
    node.append(portrait, who, skillIcon(skill), title)
    if (detail) {
      const line = document.createElement('span')
      line.textContent = detail
      node.append(line)
    }
    const container = chant ? shouts : stack
    container.append(node)
    container.hidden = false
    notices.set(key, { node, timer: setTimeout(() => remove(key), duration * 1000) })
  }

  return {
    cast({ mine, athleteId, skill: name, seat }, game) {
      const profile = athlete(athleteId)
      const skill = skillsOf(profile).find(s => s.name === name)
      if (!skill) return
      const slot = game.doubles && seat != null ? (seat - game.doubles.seat + 4) % 4 : undefined
      if (mine && !slot && !reduceMotion.matches) {
        flash.style.color = skillColor(skill)
        flash.animate([
          { opacity: 0, transform: 'scale(1.15)' },
          { opacity: 0.6, transform: 'scale(1)', offset: 0.22 },
          { opacity: 0, transform: 'scale(1.12)' },
        ], { duration: 700, easing: 'ease-out' })
      }
      // The three timed fist pumps already have their own waves and a
      // separate event with the actual morale and stamina changes.
      if (skill === shoutSkill) return
      burst.start(mine, skillColor(skill), slot)
      if (skill === swapSkill) return // The live score exchange has its own title.
      let detail = skill.castDetail ?? skill.status
      if (skill === captainSkill) {
        const kit = game.doubles ? game.doubles.equipment[(seat + 1) % 4] : mine ? game.rivalEquipment : game.equipment
        const face = longPipsLabel(kit)
        detail = face ? face + '可防弹飞' : '触拍后随机弹飞'
      }
      announce(mine, profile, skill, detail, seat)
    },
    shout({ mine, gain, loss, stamina = 0, seat }) {
      const energy = stamina >= 0.05 ? '体力 +' + Math.round(stamina * 10) / 10 : '体力已满'
      const target = seat != null ? seatCode((seat + 1) % 4) + ' ' : mine ? '对手' : '我方'
      const detail = (gain ? '士气 +' + gain : '士气已满') +
        '　' + energy + '　' + target + '士气 ' + (loss < 0 ? '−' + -loss : '0')
      announce(mine, athlete('dazuo'), shoutSkill, detail, seat)
    },
    draw: burst.draw,
    clear() {
      for (const key of notices.keys()) remove(key)
      for (const animation of flash.getAnimations()) animation.cancel()
      burst.clear()
    },
  }
}
