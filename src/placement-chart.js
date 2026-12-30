import { W, L } from './physics.js'
import { zones, landingZone } from './court-zones.js'

// Screen left/right always match the local player. In the opponent's half
// the net is at the bottom, and a deeper shot goes higher up the chart.
export function placementChart(svg, shots, fixedTarget = null) {
  const ns = 'http://www.w3.org/2000/svg'
  const fragment = document.createDocumentFragment()
  const scale = 200
  const add = (tag, attrs) => {
    const node = document.createElementNS(ns, tag)
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value)
    fragment.append(node)
  }
  const position = (x, z) => ({ x: (W + x) * scale, y: (L - Math.abs(z)) * scale })
  const counts = Array(9).fill(0)
  const valid = shots.filter((s) => s.spot)
  for (const { spot } of valid) counts[landingZone(spot)]++
  const most = Math.max(...counts)
  svg.setAttribute('viewBox', '0 0 ' + 2 * W * scale + ' ' + L * scale)
  for (const [i, zone] of zones.entries()) {
    const focused = fixedTarget === i
    add('rect', {
      ...position(zone.x - zone.width / 2, zone.z + zone.depth / 2),
      width: zone.width * scale,
      height: zone.depth * scale,
      fill: focused ? '#cbfa4d' : '#4ccaff',
      'fill-opacity': focused ? 0.26 : most ? 0.05 + (0.32 * counts[i]) / most : 0.05,
      stroke: focused ? '#e1ff80' : '#a2d8ff85',
      'stroke-width': focused ? 3 : 1.4,
    })
  }
  const size = valid.length > 120 ? 3.5 : valid.length > 35 ? 5 : 8
  for (const { spot, hit, core } of valid) {
    const { x, y } = position(spot.x, spot.z)
    add('circle', {
      cx: x,
      cy: y,
      r: size,
      fill: core ? '#fff8c4' : hit ? '#d6ff64' : '#ff9b69',
      stroke: '#062444',
      'stroke-width': 1.8,
    })
  }
  svg.replaceChildren(fragment)
  const hotspot = most ? zones[counts.indexOf(most)].name : ''
  const desc = most ? '上台 ' + valid.length + ' 球，' + hotspot + '区 ' + most + ' 球' : '本组尚未上台'
  svg.setAttribute('aria-label', desc)
  return { hotspot, most }
}
