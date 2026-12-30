import * as T from 'three'
import { makeAthlete } from '../src/athlete.js'
import { setXiaoLanQuality } from '../src/xiaolan.js'
import { demoServe } from '../src/service-motion.js'
import { styles } from '../src/motion.js'
import { normalizeEquipment } from '../src/equipment.js'

const seats = [1, -1].map((side) => {
  const scene = new T.Scene()
  return { scene, side, update: makeAthlete(scene, side < 0, () => document.documentElement.dataset.renderStyle || 'cel') }
})
const v = (...xyz) => new T.Vector3(...xyz)
const face = v(0, 1.646, -0.056)

function serve(
  { side, scene, update },
  kind,
  ms,
  crouch,
  equipment,
  id = 'ma',
  first = false,
  variation = {},
) {
  const age = ms / 1000
  const hand = kind === 1 ? -1 : 1
  const hit = {
    hand,
    kind,
    x: side * styles[kind].offset,
    y: 1.135,
    z: side * 1.54,
    top: -95,
    side: -41,
    label: styles[kind].name,
    power: 0.78,
    time: 1,
    impact: 0.85,
    ...variation,
  }
  const p = {
    x: 0,
    z: side * 2,
    vx: 0,
    vz: 0,
    phase: 0,
    grip: hand,
    wind: 0,
    swing: age < 0 ? null : hit,
    crouch,
  }
  const demo = age < 0 ? demoServe(age) : null
  if (demo) hit.phase = demo.phase
  const ball = {
    ...hit,
    vy: demo?.vy ?? 0.85,
    vz: demo ? 0 : -6 * side,
    y: demo?.y ?? hit.y,
    z: hit.z - Math.max(0, age) * 6 * side,
  }
  update(
    p,
    ball,
    1 + age,
    first,
    !!demo,
    demo?.progress ?? 0,
    kind,
    demo?.charge ?? 0,
    hit,
    null,
    null,
    id === 'fan' ? -1 : 1,
    id,
    null,
    equipment,
  )
  scene.updateMatrixWorld(true)
}

// Weld texture seams by bind position. Every edge of the hand, including
// the wrist cap and the fingertips, must have two incident faces.
function handTopology(hand) {
  const geo = hand.geometry
  const points = new Map(),
    edges = new Map(),
    adj = []
  const ids = Array.from({ length: geo.attributes.position.count }, (_, i) => {
    const key = v()
      .fromBufferAttribute(geo.attributes.position, i)
      .toArray()
      .map((n) => n.toFixed(6))
      .join(',')
    if (!points.has(key)) {
      points.set(key, points.size)
      adj.push(new Set())
    }
    return points.get(key)
  })
  const n = geo.index?.count ?? ids.length
  for (let i = 0; i < n; i++) {
    const next = i % 3 === 2 ? i - 2 : i + 1
    const a = ids[geo.index?.getX(i) ?? i],
      b = ids[geo.index?.getX(next) ?? next]
    const k = Math.min(a, b) * ids.length + Math.max(a, b)
    edges.set(k, (edges.get(k) ?? 0) + 1)
    adj[a].add(b)
    adj[b].add(a)
  }
  const visit = new Set([0])
  for (const id of visit) for (const nb of adj[id]) visit.add(nb)
  return { boundaries: [...edges.values()].filter((n) => n !== 2).length, detached: adj.length - visit.size }
}

window.checkHands = () => {
  const reports = []
  for (const seat of seats)
    for (const blade of ['shake', 'jpen']) {
      const equipment = normalizeEquipment({ blade })
      const getGrip = () => seat.scene.getObjectByName('Racket').getObjectByName('Grip')
      serve(seat, 0, -500, 0, equipment)
      const hand = getGrip()
      const { geometry, material } = hand
      const result = handTopology(hand)
      serve(seat, 0, 310, 0, equipment, 'ma', true)
      const closed = getGrip() === hand && hand.morphTargetInfluences[0] === 0
      // The free arm is still up during follow-through. Wait for ready
      // stance before checking that the view contains only the bat arm.
      const p = { x: 0, z: seat.side * 2, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0, swing: null }
      seat.update(
        p,
        { x: 0.2, y: 1.14, z: 0, vy: 0, vz: 0 },
        2,
        true,
        false,
        0,
        0,
        0,
        null,
        null,
        null,
        1,
        'ma',
        null,
        equipment,
      )
      const arms = seat.scene.getObjectByName('XiaoLanArms')
      const first =
        closed &&
        getGrip() === hand &&
        arms?.material === material &&
        !seat.scene.getObjectByName('XiaoLanMatch') &&
        Array.from(arms.geometry.index.array).every((i) =>
          [9, 10].includes(arms.geometry.attributes.skinIndex.getX(i)),
        )
      serve(seat, 0, -500, 0, equipment, 'ma', true)
      const tossArm = seat.scene.getObjectByName('XiaoLanArms')
      const tossBones = new Set(
        Array.from(tossArm?.geometry.index.array ?? [], (i) => tossArm.geometry.attributes.skinIndex.getX(i)),
      )
      const toss = [4, 5, 9, 10].every((i) => tossBones.has(i)) && tossBones.size === 4
      serve(seat, 0, 0, 0, equipment, 'fan')
      // Illustrated regular players share the closed hand mesh. A
      // special uniform should still swap it out and back on this seat.
      const anime = document.documentElement.dataset.renderStyle === 'anime'
      const shared = getGrip().geometry === geometry && getGrip().material === material
      if (anime) serve(seat, 0, 0, 0, equipment, 'gojo')
      const swapped = shared === anime && getGrip().geometry !== geometry && getGrip().material !== material
      serve(seat, 0, -500, 0, equipment)
      const restored = getGrip() === hand && hand.geometry === geometry && hand.material === material
      reports.push({
        side: seat.side,
        blade,
        ...result,
        first,
        toss,
        swapped,
        restored,
        release: hand.morphTargetInfluences[0],
      })
    }
  return reports
}

// Track the actual skinned triangles, not just the two endpoints of the IK chain.
function measureSkin(mesh) {
  const {
    attributes: { position, uv, skinIndex, color },
    index,
  } = mesh.geometry
  const rest = new Map(),
    jaw = [],
    band = [],
    edges = [],
    actual = new Map()
  for (let i = 0; i < position.count; i++) {
    const point = v().fromBufferAttribute(position, i)
    const sculpted = skinIndex.getX(i) === 3 && color.getX(i) > 0.25
    if ((!sculpted && uv.getX(i) >= 0.5) || Math.abs(point.x) > 0.08 || point.y < 1.45 || point.y > 1.59)
      continue
    rest.set(i, point)
    actual.set(i, v())
    if (point.z < -0.127) jaw.push(i)
    if (point.y > 1.498 && point.y < 1.527 && Math.abs(point.x) > 0.039) band.push(i)
  }
  for (let i = 0; i < index.count; i++) {
    const a = index.getX(i),
      b = index.getX(i % 3 === 2 ? i - 2 : i + 1)
    if (!rest.has(a) || !rest.has(b) || a >= b) continue
    const len = rest.get(a).distanceTo(rest.get(b))
    if (len > 0.005) edges.push([a, b, len])
  }
  if (jaw.length < 3 || band.length < 4 || edges.length < 10) throw new Error('Missing skin samples')
  const delta = v(),
    world = v(),
    base = v(),
    axis = v()
  const stats = { poses: 0, headError: 0, chinError: 0, longest: 1, narrowest: 1 }
  return () => {
    const bones = mesh.skeleton.bones
    stats.poses++
    const head = bones[3].matrixWorld
    mesh.parent.getObjectByName('HeadCentre').getWorldPosition(world)
    stats.headError = Math.max(stats.headError, 1000 * delta.copy(face).applyMatrix4(head).distanceTo(world))
    for (const [i, point] of actual) mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld)
    for (const i of jaw)
      stats.chinError = Math.max(
        stats.chinError,
        1000 * delta.copy(rest.get(i)).applyMatrix4(head).distanceTo(actual.get(i)),
      )
    for (const [a, b, len] of edges)
      stats.longest = Math.max(stats.longest, actual.get(a).distanceTo(actual.get(b)) / len)
    base.set(0, 1.414267, -0.014012).applyMatrix4(bones[1].matrixWorld)
    axis.subVectors(world, base).normalize()
    const width = (vertices, transverse) => {
      let lo = Infinity,
        hi = -Infinity
      for (const i of band) {
        const d = transverse.dot(vertices.get(i))
        lo = Math.min(d, lo)
        hi = Math.max(d, hi)
      }
      return hi - lo
    }
    const right = v(1, 0, 0).transformDirection(bones[2].matrixWorld)
    right.addScaledVector(axis, -right.dot(axis)).normalize()
    stats.narrowest = Math.min(stats.narrowest, width(actual, right) / width(rest, v(1, 0, 0)))
    return stats
  }
}

// Sample real transverse sections of the skin. Each ring above the
// kneecap should stay centred on the femur when the athlete bends.
function checkProportions(seat, quality) {
  setXiaoLanQuality(quality)
  const { side, scene, update } = seat
  const player = { x: 0, z: 2 * side, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0, swing: null }
  const ready = (crouch, dx = 0, now = 2, reaction = null) =>
    update(
      { ...player, crouch },
      { x: side * dx, y: 1.14, z: 0, vy: 0, vz: 0 },
      now,
      false,
      false,
      0,
      0,
      0,
      null,
      null,
      null,
      1,
      'ma',
      reaction,
    )
  ready(0)
  const mesh = scene.getObjectByName('XiaoLanMatch')
  const bones = mesh.skeleton.bones
  const { position, color, uv } = mesh.geometry.attributes
  const expressions = scene.getObjectByName('XiaoLan_Expression')
  const keys = expressions.morphTargetInfluences
  const rings = []
  for (const sign of [-1, 1])
    for (const h of [0.653, 0.601]) {
      const ids = []
      for (let i = 0; i < position.count; i++) {
        if (
          position.getX(i) * sign > 0 &&
          Math.abs(position.getY(i) - h) < 1e-5 &&
          uv.getX(i) > 0.8 &&
          color.getX(i) > 0.2 &&
          color.getZ(i) < 0.41
        )
          ids.push(i)
      }
      if (ids.length < 14) throw new Error('Missing quadriceps ring')
      rings.push({ ids, sign, h })
    }
  const stats = { side, quality, near: Infinity, far: 0, axis: 0, guard: 0, hookWrist: 0 }
  const pivot = (bone, x, y, z) => v(x, y, z).applyMatrix4(bones[bone].matrixWorld)
  const point = v(),
    centre = v()
  function sample(guard, brush = false) {
    scene.updateMatrixWorld(true)
    const span =
      1000 * pivot(4, -0.195594, 1.398267, -0.014012).distanceTo(pivot(9, 0.195594, 1.398267, -0.014012))
    stats.near = Math.min(stats.near, span)
    stats.far = Math.max(stats.far, span)
    if (brush) {
      const wrist = pivot(5, -0.496787, 1.080719, -0.19982)
      const forearm = wrist.clone().sub(pivot(5, -0.364229, 1.206721, -0.012844))
      const palm = scene.getObjectByName('XiaoLan_Free').parent.getWorldPosition(point).sub(wrist)
      stats.hookWrist = Math.max(stats.hookWrist, T.MathUtils.radToDeg(forearm.angleTo(palm)))
    }
    for (const { ids, sign } of rings) {
      const j = sign < 0 ? 6 : 11
      const hip = pivot(j, sign * 0.111536, 0.93417, 0.010514)
      const axis = pivot(j, sign * 0.152982, 0.504444, -0.031632)
        .sub(hip)
        .normalize()
      centre.set(0, 0, 0)
      for (const id of ids) centre.add(mesh.getVertexPosition(id, point).applyMatrix4(mesh.matrixWorld))
      centre.divideScalar(ids.length).sub(hip)
      const dist = 1000 * centre.cross(axis).length()
      stats.axis = Math.max(stats.axis, dist)
      if (guard) stats.guard = Math.max(stats.guard, dist)
    }
    if (!expressions.visible || !keys.every((x) => Number.isFinite(x) && x >= 0 && x <= 1))
      throw new Error('Invalid expression')
  }
  for (let crouch = 0; crouch <= 10; crouch++) {
    ready(crouch / 10)
    sample(!crouch)
  }
  for (const blade of ['shake', 'jpen']) {
    const equipment = normalizeEquipment({ blade })
    for (let ms = -1200; ms <= 500; ms += 10) {
      serve(seat, 2, ms, 0, equipment)
      sample(false, ms >= -420 && ms <= 360)
      if (ms === 0 && (keys[0] < 0.6 || keys[1] > 0.005)) throw new Error('Lost focus at contact')
    }
  }
  ready(0, -0.91)
  const left = keys[4] - keys[5]
  ready(0, 0.91)
  stats.tracking = Math.abs(left - keys[4] + keys[5])
  ready(0, 0, 2.38)
  stats.blink = keys[1]
  ready(0, 0, 2, { side, kind: 'match', age: 0.46, duration: 1.8 })
  stats.smile = keys[3]
  serve(seat, 2, -600, 0, undefined, 'ma', true)
  if (expressions.visible) throw new Error('Eyes visible in first person')
  const free = scene.getObjectByName('XiaoLan_Free')
  const topology = handTopology(free)
  if (topology.boundaries || topology.detached) throw new Error('Detached toss hand')
  return stats
}
window.checkBuild = () => seats.flatMap((seat) => [1, 0.8].map((q) => checkProportions(seat, q)))

// Check the rendered rubber after wrist correction and the view-specific IK.
// A square face has a horizontal normal, even when the blade tip is angled.
window.checkReady = () => {
  const rows = []
  for (const seat of seats)
    for (const first of [true, false])
      for (const blade of ['shake', 'jpen']) {
        const { scene, update, side } = seat
        const equipment = normalizeEquipment({ blade })
        const row = {
          side,
          first,
          blade,
          guard: 0,
          read: 0,
          serve: 0,
          lean: 0,
          neck: 0,
          serviceNeck: 0,
          hookLean: 0,
        }
        const sample = (key, measure = false) => {
          scene.updateMatrixWorld(true)
          const normal = v(0, 0, 1).transformDirection(scene.getObjectByName('Racket').matrixWorld)
          row[key] = Math.max(row[key], T.MathUtils.radToDeg(Math.asin(Math.abs(normal.y))))
          if (first || !measure) return
          const bones = scene.getObjectByName('XiaoLanMatch').skeleton.bones
          const pivot = (i, p) => p.applyMatrix4(bones[i].matrixWorld)
          const shoulder = pivot(1, v(0, 1.414267, -0.014012))
          const back = shoulder.clone().sub(pivot(0, v(0, 0.936, 0)))
          const neck = pivot(3, face.clone()).sub(shoulder)
          const tilt = T.MathUtils.radToDeg(back.angleTo(v(0, 1, 0)))
          const angle = T.MathUtils.radToDeg(back.angleTo(neck))
          if (key === 'serve') {
            row.serviceNeck = Math.max(row.serviceNeck, angle)
            row.hookLean = Math.max(row.hookLean, tilt)
          } else {
            row.lean = Math.max(row.lean, tilt)
            row.neck = Math.max(row.neck, angle)
          }
        }
        for (const hand of [-1, 1])
          for (const crouch of [0, 1])
            for (const read of [false, true]) {
              const p = {
                x: 0,
                z: 2 * side,
                vx: 0,
                vz: 0,
                phase: 0,
                grip: hand,
                wind: 0,
                swing: null,
                crouch,
              }
              const ball = {
                x: (hand > 0 ? 0.4 : -0.16) * side,
                y: 1.02,
                z: 1.54 * side,
                vy: 0,
                vz: read ? 5 * side : 0,
              }
              const incoming = read
                ? {
                    ...ball,
                    hand,
                    age: -0.16,
                    power: 0,
                    tracking: true,
                    label: hand > 0 ? '正手挡球' : '反手推挡',
                  }
                : null
              update(p, ball, 1, first, false, 0, 0, 0, null, incoming, null, 1, 'ma', null, equipment)
              sample(read ? 'read' : 'guard', !crouch)
            }
        for (let kind = 0; kind < 4; kind++) {
          serve(seat, kind, -1350, 0, equipment, 'ma', first)
          sample('serve', true)
        }
        rows.push(row)
      }
  return rows
}

window.checkXiaoLan = () => {
  const reports = []
  for (const seat of seats)
    for (const quality of [1, 0.8]) {
      setXiaoLanQuality(quality)
      serve(seat, 0, -600, 0)
      const mesh = seat.scene.getObjectByName('XiaoLanMatch')
      const measure = measureSkin(mesh)
      let stats
      for (const crouch of [0, 1])
        for (let kind = 0; kind < 4; kind++)
          for (let ms = -1200; ms <= 500; ms += 20) {
            serve(seat, kind, ms, crouch)
            stats = measure()
          }
      // The receiver's line of sight varies independently of the toss.
      for (const crouch of [0, 1])
        for (const x of [-0.015, -0.28])
          for (const top of [-116, 116]) {
            for (let ms = -310; ms <= 310; ms += 10) {
              serve(seat, 2, ms, crouch, undefined, 'ma', false, {
                top,
                side: 65,
                hook: { x, y: 0.029, z: -0.16 },
              })
              stats = measure()
            }
          }
      reports.push({ side: seat.side, quality, ...stats })
    }
  return reports
}
