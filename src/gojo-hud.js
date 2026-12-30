import { blueSkill, redSkill, purpleSkill, sixEyesSkill } from './characters.js'
import { bindingLabel, bindingVersion } from './keybindings.js'
import { skillColor, skillIcon } from './skill-icons.js'
import { myReturn } from './doubles.js'

export function skillBinding(skill) {
  if (skill.key) return bindingLabel(skill.key)
  if (skill === blueSkill) return bindingLabel('KeyQ')
  if (skill === redSkill) return bindingLabel('KeyE')
  if (skill === purpleSkill) return bindingLabel('KeyQ') + '+' + bindingLabel('KeyE')
  return bindingLabel('KeyC')
}

// The three techniques share the existing skill slot. On phones the two
// extra buttons are positioned by the same safe-area layout as the joystick.
export function setupGojoDock(cast, touch) {
  const dock = document.getElementById('gojoDock')
  const eye = document.createElement('span')
  eye.title = `六眼 · 来球过网进入己方半台后，离五条越近球速越慢，最低 ${sixEyesSkill.rate} 倍。移动和挥拍保持正常速度。`
  eye.style.setProperty('--skill', skillColor(sixEyesSkill))
  eye.append(skillIcon(sixEyesSkill))
  dock.append(eye)
  const buttons = [blueSkill, redSkill, purpleSkill].map(skill => {
    const button = document.createElement('button')
    button.type = 'button'
    button.dataset.technique = skill.kind
    button.id = 'cast-' + skill.kind
    button.style.setProperty('--skill', skillColor(skill))
    const label = document.createElement('b')
    label.textContent = skill.label
    const key = document.createElement('kbd')
    const badge = document.createElement('small')
    button.append(skillIcon(skill), label, key, badge)
    // A second finger often has no click while another is holding a stroke.
    // Use pointerdown once for touch, while retaining keyboard activation.
    if (touch) button.onpointerdown = e => {
      if (e.button !== 0 || button.disabled) return
      e.preventDefault()
      cast(skill.kind)
    }
    button.onclick = e => {
      if (!touch || !e.detail) cast(skill.kind)
    }
    dock.append(button)
    return { skill, button, key, badge, remaining: 0 }
  })
  let lastVersion
  return game => {
    const state = game.gojo
    const active = game.sixEyes && myReturn(game)
    eye.classList.toggle('lit', active)
    const rate = active ? (game.ballRate ?? 1).toFixed(2) + '×' : ''
    if (eye.dataset.rate !== rate) {
      eye.dataset.rate = rate
      buttons[2].button.dataset.rate = rate
    }
    const updating = lastVersion !== bindingVersion
    for (const entry of buttons) {
      const { skill, button, key, badge } = entry
      const { kind } = skill
      if (updating) {
        key.textContent = skillBinding(skill)
        button.title = skill.name + (touch ? '' : ' · ' + key.textContent)
        button.setAttribute('aria-label', button.title)
      }
      // Purple needs both techniques. Show the longer wait in turns and
      // reveal only as much of the icon as the less recharged technique.
      const combo = skill === purpleSkill
      const cooldown = !state || (combo && state.pending?.kind === 'red') ? 0
        : combo ? Math.max(state.blue, state.red) : state[kind]
      const remaining = !cooldown ? 0 : combo
        ? Math.max(state.blue / blueSkill.cooldown, state.red / redSkill.cooldown)
        : cooldown / skill.cooldown
      const ready = !!state && game.canUseGojo(kind)
      if (button.disabled === ready) button.disabled = !ready
      button.classList.toggle('lit', state?.pending?.kind === kind)
      if (entry.remaining !== remaining) {
        entry.remaining = remaining
        button.classList.toggle('cooling', remaining > 0)
        button.style.setProperty('--remaining', remaining * 100 + '%')
      }
      const text = cooldown ? String(cooldown) : ''
      if (badge.textContent !== text) {
        badge.textContent = text
        button.setAttribute('aria-description', text ? '冷却 ' + text + ' 回合' : '')
      }
    }
    lastVersion = bindingVersion
  }
}
