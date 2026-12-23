import {
  athletes, captainSkill, chopSkill, heartSkill, jpenSkill, leftHandSkill, reachSkill,
  resilienceSkill, shoutSkill, swapSkill,
} from './characters.js'

// Solid silhouettes with open cuts stay readable at both lineup and cast sizes.
// Keep the art keyed by the same skill objects as the roster, independent of the displayed names.
const glyphs = new Map([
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
  return (glyphs.get(skill) ?? fallback)[0]
}

export function skillIcon(skill) {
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
