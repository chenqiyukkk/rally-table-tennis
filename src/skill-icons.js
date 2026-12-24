import { shotIcons } from './shot-icons.js'
import {
  rallySkill, curseSkill,
  athletes, captainSkill, deceptiveHook, chopSkill, heartSkill, jpenSkill, leftHandSkill, reachSkill,
  resilienceSkill, shoutSkill, swapSkill, sixEyesSkill, blueSkill, redSkill, purpleSkill,
} from './characters.js'

// Solid silhouettes with open cuts stay readable at both lineup and cast sizes.
// Keep the art keyed by the same skill objects as the roster, independent of the displayed names.
const glyphs = new Map([
  [sixEyesSkill, ['#8ae7ff',
    'M0 16Q16 -2 32 16Q16 34 0 16ZM4 16Q16 3 28 16Q16 29 4 16Z' +
    'M22 16A6 6 0 1 1 10 16A6 6 0 1 1 22 16ZM16 11L17 15L21 16L17 17L16 21L15 17L11 16L15 15Z' +
    'M12 2L16 5L20 2L16 3ZM12 30L16 27L20 30L16 29Z']],
  [blueSkill, ['#51adff',
    'M20 16A4 4 0 1 1 12 16A4 4 0 1 1 20 16ZM16 2A14 14 0 0 0 2 16L0 14L5 22L10 14L7 16Q7 6 16 2Z' +
    'M16 30A14 14 0 0 0 30 16L32 18L27 10L22 18L25 16Q25 26 16 30Z' +
    'M10 10Q17 1 26 6L23 10Q18 6 10 10ZM22 22Q15 31 6 26L9 22Q14 26 22 22Z']],
  [redSkill, ['#ff506a',
    'M16 0L21 8L18 7V10H14V7L11 8ZM16 32L21 24L18 25V22H14V25L11 24Z' +
    'M0 16L8 11L7 14H10V18H7L8 21ZM32 16L24 11L25 14H22V18H25L24 21Z' +
    'M20 16A4 4 0 1 1 12 16A4 4 0 1 1 20 16ZM3 3L11 8L8 11ZM29 3L21 8L24 11ZM3 29L11 24L8 21ZM29 29L21 24L24 21Z']],
  [purpleSkill, ['#c788ff',
    'M2 16Q2 6 16 0Q8 8 8 12L0 16L8 20Q8 24 16 32Q2 26 2 16Z' +
    'M30 16Q30 6 16 0Q24 8 24 12L32 16L24 20Q24 24 16 32Q30 26 30 16Z' +
    'M16 3L19 13L27 16L19 19L16 29L13 19L5 16L13 13ZM16 13L18 16L16 19L14 16Z']],
  [deceptiveHook, ['#ff9272',
    'M0 16Q7 4 19 7L16 10Q9 9 4 16L8 20L6 22ZM13 25L16 22Q23 23 28 16L24 12L26 10Q30 13 32 16Q25 28 13 25Z' +
    'M10 16A6 6 0 0 1 17 10L10 17ZM22 16A6 6 0 0 1 15 22L22 15ZM3 27L27 3L29 5L5 29Z']],
  [captainSkill, ['#ff5866',
    'M6 16A8.5 8.5 0 0 1 21 8.5Q14 13.5 6 16Z M8 12Q9 6 15 6Q10 8 8 12Z' +
    'M1 25L9 20L2 19Q20 14 31 2Q23 20 1 25Z M9 29Q22 23 29 13L27 19L30 18Q22 27 9 29Z']],
  [resilienceSkill, [athletes.waixie.color,
    'M16 1L29 6L28 16Q27 25 16 31Q5 25 4 16L3 6Z M19 5L8 18H15L12 27L24 13H17Z']],
  [heartSkill, [athletes.heart.color,
    'M16 29L4 17C-4 8 8 -2 16 9C24 -2 36 8 28 17Z' +
    'M5 14H11L14 8L18 18L20 14H27L25 16.5H22L17.5 24L14 14L12.5 16.5H7Z']],
  [chopSkill, [athletes.xiaozhan.color,
    'M22 2Q8 9 9 18L15 15L12 30L1 20L5 20Q3 11 22 2Z' +
    'M17 25Q27 18 30 10Q30 21 17 28Z M25 11A4.5 4.5 0 1 1 16 11A4.5 4.5 0 1 1 25 11Z']],
  [reachSkill, [athletes.gibbon.color,
    'M0 16L10 6L8 13L11 12Q9 16 11 20L8 19L10 26Z M32 16L22 6L24 13L21 12Q23 16 21 20L24 19L22 26Z' +
    'M20 16A4 4 0 1 1 12 16A4 4 0 1 1 20 16Z']],
  [leftHandSkill, ['#ffbc62',
    'M4 17V10A1.8 1.8 0 0 1 7.6 10V13H9V6A1.8 1.8 0 0 1 12.6 6V12H14V3A1.8 1.8 0 0 1 17.6 3V12H19V5' +
    'A1.8 1.8 0 0 1 22.6 5V17L26 13C28 11 31 13 29 16L21 27V30H9V27Q4 22 4 17Z' +
    'M8 19L14 14V17.5H20V20.5H14V24Z']],
  [shoutSkill, [athletes.dazuo.color,
    'M2 11H8V20H2Z M10 11L21 4V27L10 20Z M4 22H9L12 29H7Z' +
    'M23 10L28 4L30 8Z M24 14L31 13V18L24 17Z M23 21L30 23L28 27Z']],
  [jpenSkill, [athletes.liuge.color,
    'M11 11L21 1L31 11L21 21L17 22L10 15Z M24 11A3 3 0 1 1 18 11A3 3 0 1 1 24 11Z' +
    'M9 17L15 23L12 24L5 31L1 27L8 20Z M2 6H5V3H8V6H11V9H8V12H5V9H2Z']],
  [athletes.manong.skill, ['#ff5372',
    'M16 1C14 7 6 13 6 20A10 10 0 0 0 26 20C26 13 18 7 16 1Z' +
    'M10 18Q16 21 22 18L19 26L18 22H14L13 26Z M1 6L9 9L5 14Z M31 6L23 9L27 14Z']],
  [athletes.manong.additionalSkills[0], ['#ff9960',
    'M16 0L19 10L30 2L22 13L32 16L22 19L28 28L19 22L16 32L13 22L2 30L10 19L0 16L10 13L4 4L13 10Z' +
    'M16 12L20 16L16 20L12 16Z']],
  [swapSkill, ['#ff8747',
    'M1 16A15 15 0 0 1 26.6 5.4L30 2V10H22L23.5 8.5A10.6 10.6 0 0 0 5.4 16Z' +
    'M31 16A15 15 0 0 1 5.4 26.6L2 30V22H10L8.5 23.5A10.6 10.6 0 0 0 26.6 16Z' +
    'M16 8.5A7.5 7.5 0 0 0 16 23.5A3.75 3.75 0 0 0 16 16A3.75 3.75 0 0 1 16 8.5Z' +
    'M17.6 12A1.6 1.6 0 1 1 14.4 12A1.6 1.6 0 1 1 17.6 12Z M17.6 20A1.6 1.6 0 1 1 14.4 20A1.6 1.6 0 1 1 17.6 20Z']],
])

const fallback = ['#7adce9', 'M16 1L21 11L31 16L21 21L16 31L11 21L1 16L11 11Z M16 10L20 16L16 22L12 16Z']
const svgNS = 'http://www.w3.org/2000/svg'

export function skillColor(skill) {
  if (skill === rallySkill || skill === curseSkill || skill.key) return skill.kind === 'fire' ? '#ffad38' : '#ff5361'
  return (glyphs.get(skill) ?? fallback)[0]
}

export function skillIcon(skill) {
  if (skill === rallySkill || skill === curseSkill || skill.key) {
    const img = document.createElement('img')
    img.className = 'skill-icon'
    img.width = img.height = 32
    img.style.cssText = 'width:1em;height:1em;pointer-events:none'
    img.alt = ''
    img.src = shotIcons[skill.key ? skill.key.slice(-1).toLowerCase() : 'p0']
    return img
  }
  const icon = document.createElementNS(svgNS, 'svg')
  icon.setAttribute('class', 'skill-icon')
  icon.setAttribute('aria-hidden', 'true')
  icon.setAttribute('viewBox', '0 0 32 32')
  icon.setAttribute('width', '1em')
  icon.setAttribute('height', '1em')
  icon.setAttribute('fill', 'currentColor')
  const path = document.createElementNS(svgNS, 'path')
  path.setAttribute('fill-rule', 'evenodd')
  path.setAttribute('d', (glyphs.get(skill) ?? fallback)[1])
  icon.append(path)
  return icon
}
