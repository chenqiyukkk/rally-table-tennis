import * as T from 'three'
import { form, combine } from './details.js'
import { mesh } from './arena.js'

// Minimal stick-figure mask. The band makes pitch and head turns legible
// from behind, even when a serve hides the face.
export function portrait(ma) {
  const head = new T.Group()
  const w = ma ? 0.094 : 0.101,
    h = ma ? 0.112 : 0.106
  form(head, 0xf4f9ff, [0, 0, 0], [w, h, 0.097])
  const team = ma ? 0x009aed : 0xff5328
  const band = mesh(new T.CylinderGeometry(w * 0.93, w * 1.008, 0.03, 48), team, head, 0, 0.035, 0)
  band.scale.z = 0.097 / w
  const stripe = mesh(new T.CylinderGeometry(w * 0.925, w * 0.94, 0.004, 48), 0xffffff, head, 0, 0.047, 0)
  stripe.scale.z = 0.097 / w
  const details = new T.Group()
  for (const s of [-1, 1])
    form(
      details,
      0x061127,
      [s * 0.032, -0.008, -0.09],
      [0.007, 0.016, 0.006],
      [0, 0, -s * (ma ? 0.08 : 0.22)],
    )
  combine(details)
  head.add(details)
  return head
}
