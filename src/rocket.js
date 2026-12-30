import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import binary from '../assets/athlete.glb'

const v = (...args) => new T.Vector3(...args)
const q = () => new T.Quaternion()
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
let sourceModel
const source = loader.parseAsync(
  binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength),
  '',
).then(({scene}) => sourceModel = scene)

// The runtime meshes use the articulated skeleton and its bind proportions.
export async function attachAthlete(root, ready) {
  // A new replay or doubles seat may draw immediately. Use the cached
  // skeleton synchronously so its very first frame has the fitted body.
  const model = clone(sourceModel ?? await source)
  model.rotation.y = Math.PI
  model.updateMatrixWorld(true)
  const meshes = []
  const bones = new Map()
  model.traverse((o) => {
    if (o.name.startsWith('Bip01')) {
      bones.set(o.name.replace(/^Bip01_?/, ''), {
        node: o,
        local: o.position.clone(),
        pos: o.getWorldPosition(v()),
        rotation: o.getWorldQuaternion(q()),
      })
    }
    if (o.isMesh) meshes.push(o)
  })
  for (const part of meshes) part.removeFromParent()
  const get = (name) => bones.get(name)
  const pelvis = get('')
  const chains = [-1, 1].map((s) => {
    const bone = (part) => get((s < 0 ? 'L_' : 'R_') + part)
    return {
      leg: [bone('Thigh'), bone('Calf'), bone('Foot')],
      arm: [bone('UpperArm'), bone('Forearm'), bone('Hand')],
    }
  })
  // Deltas are in the athlete's court frame, independent of which end they play.
  // Undo the parent's current world rotation before applying each bind rotation.
  const inverse = q()
  // Each solve proceeds from the pelvis outwards, parent before child.
  // Cache only within that pass. When a joint is adjusted again (shoulder
  // protraction, limb length or fitted pose), mark its transform stale.
  const solved = new Set()
  const local = new T.Matrix4(), xyz = v(), worldRotation = q(), worldScale = v()
  function startPose() {
    root.updateWorldMatrix(true, false)
    solved.clear()
    solved.add(root)
  }
  function world(node) {
    if (!solved.has(node)) {
      if (node.parent) world(node.parent)
      node.updateWorldMatrix(false, false)
      solved.add(node)
    }
    return node.matrixWorld
  }
  const position = node => v().setFromMatrixPosition(world(node))
  const inCourt = bone => position(bone.node).sub(root.position).applyQuaternion(inverse)
  function placeShoulder(node, point) {
    node.position.copy(point).applyMatrix4(local.copy(world(node.parent)).invert())
    solved.delete(node)
  }
  const pose = (bone, delta) => {
    const node = bone.node
    world(node.parent).decompose(xyz, worldRotation, worldScale)
    node.quaternion.copy(worldRotation.invert()).multiply(root.quaternion).multiply(delta).multiply(bone.rotation)
    solved.delete(node)
  }
  function align(bone, child, rest, from, to) {
    pose(bone, q().setFromUnitVectors(rest.normalize(), to.clone().sub(from).normalize()))
    world(bone.node).decompose(xyz, worldRotation, worldScale)
    child.node.position.setLength(from.distanceTo(to) / worldScale.x)
    solved.delete(child.node)
  }
  function solve([upper, lower, end], target, pole, size, offhand = false) {
    const a = inCourt(upper)
    const first = lower.pos.clone().sub(upper.pos)
    const second = end.pos.clone().sub(lower.pos)
    const axis = target.clone().sub(a)
    const distance = Math.max(0.001, axis.length())
    axis.normalize()
    const length = first.length() + second.length()
    const scale = Math.max(size, distance / (length - 0.001))
    const l1 = first.length() * scale,
      l2 = second.length() * scale
    const along = T.MathUtils.clamp((distance * distance + l1 * l1 - l2 * l2) / (2 * distance), 0, l1)
    // Transport the elbow bend plane with the wrist. Simply projecting
    // a fixed down vector flips the elbow when the hand passes under the
    // shoulder. The canonical -Z axis is the athlete's forward direction.
    if (offhand) {
      const reference = v(0, 0, -1)
      pole = pole.clone().setZ(0).normalize().applyQuaternion(q().setFromUnitVectors(reference, axis))
    }
    // The concealment pass solves the same arm again from a shifted shoulder.
    pole = pole.clone().addScaledVector(axis, -pole.dot(axis)).normalize()
    const joint = a
      .clone()
      .addScaledVector(axis, along)
      .addScaledVector(pole, Math.sqrt(l1 * l1 - along * along))
    align(upper, lower, first, a, joint)
    align(lower, end, second, joint, target)
    return joint
  }
  model.visible = false
  root.add(model)
  const update = (
    body,
    head,
    limbs,
    hipYaw,
    elbowPole,
    first,
    lumbarYaw = hipYaw,
    armScale = 1,
    legScale = 1,
  ) => {
    model.visible = !first
    if (first) return
    startPose()
    inverse.copy(root.quaternion).invert()
    pelvis.node.position.copy(body.position).applyQuaternion(model.quaternion.clone().invert())
    const rotation = (lean, yaw, tilt) => q().setFromEuler(new T.Euler(lean, yaw, tilt, 'YXZ'))
    const { x, y, z } = body.rotation
    pose(get('Pelvis'), rotation(x * 0.3, hipYaw, z * 0.3))
    // Both thighs are children of Spine in this skeleton. Keep the
    // hips with the feet and bend the next segment towards the ball.
    const base = rotation(x * 0.64, hipYaw * 0.8 + y * 0.2, z * 0.65)
    pose(get('Spine'), base)
    const lumbar = get('Spine1')
    lumbar.node.position.copy(lumbar.local)
    if (lumbarYaw !== hipYaw) {
      const rest = get('Spine').rotation
      lumbar.node.position
        .applyQuaternion(rest)
        .applyQuaternion(rotation(x * 0.64, lumbarYaw * 0.8 + y * 0.2, z * 0.65))
        .applyQuaternion(base.invert())
        .applyQuaternion(rest.clone().invert())
    }
    pose(get('Spine1'), rotation(x * 0.95, lumbarYaw * 0.34 + y * 0.66, z * 0.85))
    pose(get('Spine2'), body.quaternion)
    pose(get('Head'), rotation(x + head.rotation.x, y + head.rotation.y, z * 0.38))
    limbs.forEach(({ s, shoe, hand }, i) => {
      const { leg, arm } = chains[i]
      const knee = solve(
        leg,
        shoe.position,
        limbs[i].kneePole?.clone() ??
          v(0.38 * s, 0, -1).applyAxisAngle(v(0, 1, 0), shoe.rotation.y + 0.27 * s),
        legScale,
      )
      pose(leg[2], rotation(0, shoe.rotation.y + 0.18 * s, 0))
      const wrist = hand.position.clone()
      if (s < 0) wrist.add(v(0, 0, 0.04).applyQuaternion(hand.quaternion))
      // Protract the shoulder girdle for wide balls before straightening
      // the elbow. Always start from bind space to avoid drift over rallies.
      const shoulder = arm[0].node
      shoulder.position.copy(arm[0].local)
      solved.delete(shoulder)
      if (limbs[i].retraction) {
        const shift = v(0, 0.083, 0.119).multiplyScalar(limbs[i].retraction).applyQuaternion(root.quaternion)
        placeShoulder(shoulder, position(shoulder).add(shift))
      }
      const reach = wrist.clone().sub(inCourt(arm[0]))
      const travel = T.MathUtils.clamp(reach.length() - 0.525 * armScale, 0, 0.074)
      if (travel > 0) {
        reach.setLength(travel).applyQuaternion(root.quaternion)
        placeShoulder(shoulder, position(shoulder).add(reach))
      }
      const elbow = solve(arm, wrist, s === 1 ? elbowPole : limbs[i].pole, armScale, s < 0)
      limbs[i].drawLeg(inCourt(leg[0]), knee)
      limbs[i].drawArm(inCourt(arm[0]), elbow, wrist)
    })
  }
  // An athlete with a fitted shoulder span has different clavicle and
  // elbow positions. Keep the source skeleton registered to that skin.
  update.fitArms = (limbs) => {
    startPose()
    for (const [
      i,
      {
        arm: [upper, lower, end],
      },
    ] of chains.entries()) {
      const { shoulder, elbow, wrist } = limbs[i].joints
      const anchor = shoulder.clone().applyQuaternion(root.quaternion).add(root.position)
      placeShoulder(upper.node, anchor)
      align(upper, lower, lower.pos.clone().sub(upper.pos), shoulder, elbow)
      align(lower, end, end.pos.clone().sub(lower.pos), elbow, wrist)
    }
  }
  ready?.(update)
  return update
}
