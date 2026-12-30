import * as T from 'three'
import { makeAthlete } from '../src/athlete.js'
import { athletes, handedness } from '../src/characters.js'
import { normalizeEquipment } from '../src/equipment.js'
import { styles } from '../src/motion.js'
import { demoServe } from '../src/service-motion.js'
import { bladeCenter } from '../src/details.js'
import { freeHand } from '../art-review/xiaolan/guide.js'

const v = (...args) => new T.Vector3(...args)
const deg = T.MathUtils.radToDeg
const seats = [1, -1].map((side) => {
  const scene = new T.Scene()
  const update = makeAthlete(scene, side < 0, () => 'anime')
  const bat = scene.getObjectByName('Racket')
  return { side, scene, update, bat }
})
const samples = [
  ...[false, true].flatMap((read) => [-1, 1].map((hand) => ({ hand, read }))),
  ...[0, 1, 2, 3].flatMap((kind) =>
    [-1350, -445, -160, -55, 0, 65, 140, 305, 475].map((ms) => ({ kind, ms, hand: kind === 1 ? -1 : 1 })),
  ),
  ...['正手弧圈', '反手快拨', '摆短', '上步拧拉', '扑正手', '侧身抢拉'].flatMap((shot, i) =>
    [-220, -130, -45, 0, 55, 145, 310, 520].map((ms) => ({ ms, shot, hand: [1, -1, -1, -1, 1, 1][i] })),
  ),
]
function draw(seat, id, kit, { hand, read, ms, kind, shot }) {
  const { scene, side, bat, update } = seat,
    dir = handedness(id),
    sign = side * dir
  const serve = kind != null,
    age = (ms ?? 0) / 1000,
    hold = serve && age < 0
  const frame = hold ? demoServe(age) : null
  const x = sign * (serve ? styles[kind].offset : hand > 0 ? 0.43 : -0.16)
  const contact = {
    hand,
    kind,
    x,
    y: serve ? 1.135 : 1.04,
    z: side * (serve ? 1.54 : 1.55),
    top: serve ? -95 : 72,
    side: dir * (serve ? -41 : 0),
    time: 1,
    impact: 0.85,
    power: 0.78,
    label: serve ? styles[kind].name : (shot ?? (hand > 0 ? '正手挡球' : '反手推挡')),
  }
  if (frame) contact.phase = frame.phase
  const p = {
    x: 0,
    z: 2 * side,
    vx: 0,
    vz: 0,
    phase: 0,
    grip: hand,
    wind: shot && age < 0 ? 0.78 * T.MathUtils.smoothstep(age, -0.3, -0.15) : 0,
    swing: ms >= 0 ? contact : null,
  }
  const b = {
    ...contact,
    y: frame?.y ?? contact.y,
    vy: frame?.vy ?? 0,
    vz: hold ? 0 : (read || age < 0 ? 5 : -6) * side,
  }
  const incoming = read
    ? { ...contact, tracking: true, age: -0.16, power: 0 }
    : shot && age < 0
      ? { ...contact, age }
      : null
  update(
    p,
    b,
    1 + age,
    false,
    hold,
    frame?.progress ?? 0,
    kind ?? 0,
    frame?.charge ?? 0,
    serve ? contact : null,
    incoming,
    null,
    athletes[id].track,
    id,
    null,
    kit,
  )
  scene.updateMatrixWorld(true)
  const point = (name) => scene.getObjectByName(name).getWorldPosition(v())
  const at = (name) => point('Bip01_' + name)
  const left = at('L_UpperArm'),
    right = at('R_UpperArm'),
    chest = left.clone().lerp(right, 0.5)
  const elbow = at('R_Forearm'),
    wrist = at('R_Hand'),
    palm = at('L_Hand'),
    free = at('L_Forearm')
  const normal = v(0, 0, 1).transformDirection(bat.matrixWorld)
  const grip = kit.blade === 'jpen' ? v(0.051, -0.004, 0.043) : v(-0.028, -0.041, 0.016)
  const tip = bat.localToWorld(v(0, bladeCenter, -(kit.blade === 'jpen' ? 0.0288 : 0.027 * hand)))
  const tilt = deg(Math.asin(Math.abs(normal.y)))
  const arm = palm.clone().sub(free)
  const freeAxis = freeHand(bat).getWorldPosition(v()).sub(palm)
  // Compare the visible sleeves with the solved bones, independently of
  // the headless motion rig. The grip mesh has its own authored cuff.
  const outfit = scene.getObjectByName('AnimeKit')
  let sleeve = 0
  if (outfit?.visible) {
    const sleeves = outfit.getObjectsByProperty('name', 'MatchSleeve')
    const cuff = bat.getObjectByName('Grip').userData.wrist
    const end = bat.localToWorld(v(...cuff))
    sleeve =
      1000 *
      Math.max(
        ...sleeves.map((mesh, i) => {
          const [upper, , lower] = mesh.skeleton.bones
          return Math.max(
            upper.getWorldPosition(v()).distanceTo(i ? right : left),
            lower.localToWorld(v(0, -0.58, 0)).distanceTo(i ? end : palm),
          )
        }),
      )
  }
  const canonical = (point) => [point.x * sign, point.y, point.z * side - 2]
  return {
    tilt,
    sleeve,
    span: 1000 * left.distanceTo(right),
    wrist: 1000 * wrist.distanceTo(bat.localToWorld(grip)),
    arm: 1000 * (right.distanceTo(elbow) + elbow.distanceTo(wrist)),
    impact: !serve && ms === 0 ? tip.distanceTo(v(x, contact.y, contact.z)) * 1000 : 0,
    bend: deg(freeAxis.angleTo(arm)),
    neck: deg(chest.clone().sub(at('Pelvis')).angleTo(point('HeadCentre').sub(chest))),
    points: [
      left,
      free,
      palm,
      right,
      elbow,
      wrist,
      at('L_Thigh'),
      at('L_Calf'),
      at('L_Foot'),
      at('R_Thigh'),
      at('R_Calf'),
      at('R_Foot'),
    ].map(canonical),
  }
}

window.rosterMotion = () => {
  const reports = []
  for (const seat of seats)
    for (const blade of ['shake', 'jpen']) {
      const kit = normalizeEquipment({ blade })
      let standard
      for (const id of Object.keys(athletes)) {
        const poses = samples.map((frame) => draw(seat, id, kit, frame))
        if (id === 'ma') standard = poses
        const peak = (key, filter = () => true) =>
          Math.max(...poses.map((p, i) => (filter(samples[i]) ? p[key] : 0)))
        // Left-handed players reflect the complete chain. Same-proportion
        // players on the same motion track should follow the same stroke.
        const group = ['heart', 'captain', 'dazuo', 'liuge', 'manong'].includes(id)
        const delta = group
          ? Math.max(
              ...poses.map((p, i) =>
                Math.max(...p.points.map((x, j) => v(...x).distanceTo(v(...standard[i].points[j])) * 1000)),
              ),
            )
          : 0
        reports.push({
          id,
          seat: seat.side,
          blade,
          span: peak('span'),
          minimum: Math.min(...poses.map((p) => p.span)),
          guard: peak('tilt', (s) => s.ms == null && !s.read),
          read: peak('tilt', (s) => s.read),
          held: peak('tilt', (s) => s.ms === -1350),
          neck: peak('neck', (s) => s.ms == null && !s.read),
          hook: peak('bend', (s) => s.kind === 2 && s.ms >= -445 && s.ms <= 305),
          wrist: peak('wrist'),
          impact: peak('impact'),
          arm: poses[0].arm,
          sleeve: peak('sleeve'),
          delta,
          frames: poses.length,
        })
      }
    }
  return reports
}
