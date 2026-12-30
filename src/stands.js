import * as T from 'three'

// Keep the first row in the aisle between the 4.2 m surrounds and the fixed
// grandstand. The seat map is in player one's frame, from far end to near end.
const aisle = 5.29
const deck = 0.56
const lane = (index) => ((index % 4) - 1.5) * 1.16
const flank = (index) => (index < 4 ? -1 : 1)
const graphite = 0x121d33
const denim = 0x263a5a
const ice = 0xd1e1f2

export function makeCourtsideSeating(solid, lights, box) {
  for (const side of [-1, 1]) {
    const row = new T.Group()
    row.position.set(side * aisle, deck, 0)
    row.rotation.y = (-side * Math.PI) / 2
    solid.add(row)
    const strips = row.clone()
    lights.add(strips)
    const accent = side < 0 ? 0x64d4eb : 0xfd6383
    box(row, graphite, 0, -deck / 2, 0.06, 4.73, deck, 1.31)
    box(row, 0x243551, 0, -0.025, 0.06, 4.76, 0.05, 1.34)
    for (const s of [-1, 1]) {
      for (let step = 0; step < 2; step++) {
        const x = s * (2.53 + step * 0.3)
        const height = (deck * (2 - step)) / 3
        box(row, graphite, x, -deck + height / 2, 0.06, 0.3, height, 1.24)
        box(strips, accent, x + s * 0.12, height - deck, 0.06, 0.04, 0.009, 1.19)
      }
    }
    for (let i = 0; i < 4; i++) {
      const x = side * lane(i)
      box(row, 0x0a1221, x, 0.012, 0.04, 0.55, 0.024, 0.49)
      box(row, denim, x, 0.21, 0, 0.18, 0.4, 0.18)
      box(row, graphite, x, 0.385, 0.03, 0.61, 0.08, 0.5)
      box(row, 0x355079, x, 0.435, 0.035, 0.54, 0.078, 0.45)
      box(row, denim, x, 0.688, -0.18, 0.555, 0.6, 0.087).rotation.x = -0.12
      box(row, 0x182943, x, 0.726, -0.131, 0.445, 0.44, 0.042).rotation.x = -0.12
      box(strips, accent, x, 0.959, -0.162, 0.407, 0.019, 0.013)
      for (const s of [-1, 1]) {
        box(row, graphite, x + s * 0.309, 0.52, 0.11, 0.045, 0.26, 0.047)
        box(row, denim, x + s * 0.309, 0.651, 0.05, 0.069, 0.038, 0.363)
      }
    }
  }
}

// Two batches let each person have a stable team colour without tinting
// their skin, trainers or jeans. All joints are in seat-local metres.
function supporters(scene, { mesh, box, batch }) {
  const body = new T.Group()
  const kit = new T.Group()
  const skin = 0xc68c6e
  const sphere = new T.SphereGeometry(1, 8, 6)
  function oval(group, color, x, y, z, w, h, d, pitch = 0) {
    const part = mesh(sphere, color, group, x, y, z)
    part.scale.set(w, h, d)
    part.rotation.x = pitch
    return part
  }
  oval(kit, 0xffffff, 0, 0.778, 0.025, 0.196, 0.298, 0.141, 0.17)
  oval(kit, 0xffffff, 0, 0.942, 0.05, 0.218, 0.115, 0.128)
  oval(body, ice, 0, 1.039, 0.068, 0.102, 0.029, 0.101)
  oval(body, skin, 0, 1.075, 0.074, 0.065, 0.094, 0.067)
  oval(body, skin, 0, 1.2, 0.112, 0.108, 0.136, 0.113, 0.14)
  oval(body, 0x1c1723, 0, 1.225, 0.058, 0.114, 0.119, 0.1)
  oval(kit, 0xffffff, 0, 1.279, 0.103, 0.122, 0.092, 0.133)
  oval(kit, 0xcccccc, 0, 1.26, 0.214, 0.112, 0.013, 0.083, 0.1)
  for (const s of [-1, 1]) {
    oval(body, graphite, s * 0.04, 1.205, 0.216, 0.009, 0.013, 0.009)
    oval(body, skin, s * 0.107, 1.19, 0.093, 0.017, 0.03, 0.02)
    // Lower arms angle toward the hands resting together above the knees.
    oval(kit, 0xffffff, s * 0.195, 0.863, 0.092, 0.073, 0.148, 0.085, -0.29)
    oval(body, skin, s * 0.203, 0.755, 0.133, 0.058, 0.106, 0.059, -0.3)
    oval(body, skin, s * 0.137, 0.702, 0.241, 0.048, 0.048, 0.15).rotation.y = -s * 0.64
    oval(body, skin, s * 0.05, 0.709, 0.348, 0.052, 0.042, 0.07)
    oval(body, denim, s * 0.105, 0.553, 0.174, 0.103, 0.099, 0.247).rotation.y = s * 0.13
    oval(body, denim, s * 0.132, 0.328, 0.362, 0.079, 0.273, 0.085, 0.1)
    oval(body, ice, s * 0.132, 0.074, 0.413, 0.074, 0.074, 0.143)
    box(body, 0x75869b, s * 0.132, 0.021, 0.413, 0.13, 0.04, 0.241)
    box(body, ice, s * 0.047, 0.917, 0.172, 0.019, 0.073, 0.013).rotation.z = -0.32
  }
  return [body, kit].map((group, i) => {
    batch(group)
    const { geometry, material } = group.children[0]
    const crowd = new T.InstancedMesh(geometry, material, 8)
    crowd.name = i ? 'CourtsideShirts' : 'CourtsideFans'
    crowd.count = 0
    crowd.visible = false
    scene.add(crowd)
    return crowd
  })
}

const colors = [0xde3452, 0x137bbb, 0x20a398, 0xd78b22, 0x8e6cca, 0x678823]
function shirt(name) {
  let n = 0
  for (let i = 0; i < name.length; i++) n = (31 * n + name.charCodeAt(i)) >>> 0
  return colors[n % colors.length]
}

export function makeCourtside(scene, solid, lights, geometry) {
  if (solid && lights) makeCourtsideSeating(solid, lights, geometry.box)
  const crowd = supporters(scene, geometry)
  const pose = new T.Object3D()
  const tint = new T.Color()
  const occupants = new Array(8).fill(null)
  let flipped = false
  function sync(seats, ownSeat = null, mirrored = false) {
    let dirty = flipped !== mirrored
    flipped = mirrored
    for (let i = 0; i < occupants.length; i++) {
      const name = ownSeat === i ? null : (seats?.[i] ?? null)
      if (occupants[i] !== name) dirty = true
      occupants[i] = name
    }
    if (!dirty) return
    let count = 0
    for (let i = 0; i < occupants.length; i++) {
      if (!occupants[i]) continue
      const sign = mirrored ? -1 : 1
      const x = sign * flank(i) * aisle
      const z = sign * lane(i)
      pose.position.set(x, deck, z)
      pose.rotation.y = Math.atan2(-x, -0.54 * z)
      pose.updateMatrix()
      for (const mesh of crowd) mesh.setMatrixAt(count, pose.matrix)
      crowd[1].setColorAt(count++, tint.setHex(shirt(occupants[i])))
    }
    for (const mesh of crowd) {
      mesh.visible = count > 0
      mesh.count = count
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
  // Give the lens time to settle after a lob or retreat. Open it immediately
  // when needed, and never carry the zoom over to a different position.
  let previousSeat, previousTime, previousFov, previousAspect
  function camera(view, seat, game) {
    watchCamera(view, seat, game)
    const now = performance.now()
    if (
      previousSeat === seat &&
      previousAspect === view.aspect &&
      now - previousTime < 200 &&
      view.fov < previousFov
    )
      view.fov = T.MathUtils.damp(previousFov, view.fov, 6, (now - previousTime) / 1000)
    previousSeat = seat
    previousTime = now
    previousFov = view.fov
    previousAspect = view.aspect
  }
  return { sync, camera }
}

const point = new T.Vector3()
export function watchCamera(camera, seat, game) {
  const seated = Number.isInteger(seat) && seat >= 0 && seat < 8
  camera.zoom = 1
  if (camera.view?.enabled) camera.clearViewOffset()
  if (seated) {
    // Each seat looks down the sightline from just under the cap brim.
    const side = flank(seat)
    const x = aisle - 0.22
    const z = lane(seat)
    camera.position.set(side * x, deck + 1.205, z)
    // Aim midway between the two bearings so the near player still fits
    // after running back to the corner closest to this section.
    let left = Math.atan2(-2.5 - z, x)
    let right = Math.atan2(2.5 - z, x)
    for (const p of [game?.human, game?.ai, game?.partner, game?.rivalPartner]) {
      if (!p) continue
      const a = Math.atan2(p.z - z, x - side * p.x)
      left = Math.min(left, a - 0.08)
      right = Math.max(right, a + 0.08)
    }
    camera.lookAt(0, 0.95, z + x * Math.tan((left + right) / 2))
  } else {
    // Turn the raised overview towards the long axis on upright phones.
    const wide = T.MathUtils.smoothstep(camera.aspect, 0.52, 1.55)
    camera.position.set(-1 - 3.85 * wide, 5.35, 6.45 - 2.6 * wide)
    camera.lookAt(0, 0.71, 0)
  }
  frameCourt(camera, game, seated ? Math.max(0.342, 0.607 / camera.aspect) : 0.422)
}

export function frameCourt(camera, game, tan, ball=game?.ball) {
  camera.updateMatrixWorld()
  function include(p, y, width, height) {
    if (!p) return
    point.set(p.x, y, p.z).applyMatrix4(camera.matrixWorldInverse)
    const depth = Math.max(0.8, -point.z)
    tan = Math.max(
      tan,
      (Math.abs(point.x) + width) / (camera.aspect * depth),
      (Math.abs(point.y) + height) / depth,
    )
  }
  for (const player of [game?.human, game?.ai, game?.partner, game?.rivalPartner]) {
    include(player, 0, 0.51, 0.28)
    include(player, 1.77, 0.56, 0.28)
  }
  // A missed smash can fly well past the players before it touches down.
  // Do not follow it out of play or zoom through the seats behind the camera.
  if (
    ball &&
    (game.phase === 'play' || game.phase === 'toss') &&
    Math.abs(ball.x) < 3.2 &&
    Math.abs(ball.z) < 5.9 &&
    ball.y < 5
  ) {
    include(ball, ball.y, 0.18, 0.32)
  }
  camera.fov = T.MathUtils.radToDeg(2 * Math.atan(tan))
}
