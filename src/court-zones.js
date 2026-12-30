import { L, W } from './physics.js'
import { shortDepth, longDepth } from './tactics.js'

// Rows are measured from the net on either side. Left/right always refer to the player.
const edges = [0, shortDepth, longDepth, L]
export const zones = Array.from({ length: 9 }, (_, id) => {
  const row = Math.floor(id / 3),
    col = id % 3
  return {
    name: ['左', '中', '右'][col] + ['短', '半长', '长'][row],
    x: (col - 1) * ((2 * W) / 3),
    z: (edges[row] + edges[row + 1]) / 2,
    width: (2 * W) / 3,
    depth: edges[row + 1] - edges[row],
    row,
  }
})
export function landingZone({ x, z }) {
  const depth = Math.abs(z)
  return (depth < edges[1] ? 0 : depth < edges[2] ? 3 : 6) + (x < -W / 3 ? 0 : x > W / 3 ? 2 : 1)
}
