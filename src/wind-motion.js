import { tracks } from './wind-timing.js'
import { clamp, mix } from './physics.js'
import { MathUtils } from 'three'

// The source is a timing guide. Let the original contact solver own reach,
// blade position, surface normal, step direction and emergency recoveries.
const smooth = MathUtils.smoothstep
const degrees = Math.PI / 180
export function windStroke(stroke, age, wind, speed, time) {
  const back = stroke?.hand < 0
  const table = back ? tracks.backhand : tracks.forehand
  // Up to 0.32s to draw, shorter after a late read. The two rates meet on F12.
  const span = (back ? .335 : .39) - .06*(stroke?.power ?? .5)
  const frame = clamp(12 + (age < 0 ? age*37.5 : 13*age/span), 0, 25)
  const j = Math.min(24, Math.floor(frame))
  const value = i => mix(table[j][i],table[j+1][i],frame-j)
  const influence = stroke && !stroke.tracking && stroke.kind == null
    ? smooth(frame,0,4)*(1-smooth(frame,19,25)) : 0
  const idle = ((time % 2) + 2) % 2 * 4
  const k = Math.floor(idle)
  const breathe = i => mix(tracks.idle[k][i],tracks.idle[k+1][i],idle-k)
  const rest = (1-influence)*(1-speed)*(1-wind)
  const turn = value(2)*degrees*influence
  const weight = (value(0)-50)*.01*influence
  return {
    frame, influence,
    chest:turn, pelvis:value(1)*degrees*influence, elbow:(value(3)-101)*degrees*influence,
    shift:weight*.24 + (breathe(0)-50)*.005*rest,
    dip:Math.abs(weight)*.13,
    lift:breathe(1)*.001*rest, gaze:breathe(2)*.001*rest, blade:breathe(3)*.001*rest,
    pinch:(1-smooth(Math.abs(frame-12),0,3))*influence,
    arc:smooth(frame,12,16)*(1-smooth(frame,17,25))*influence,
    closure:(value(4)-5)*degrees*influence*smooth(Math.abs(age),.025,.092),
  }
}
