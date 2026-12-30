import * as T from 'three'
import { gripDirection } from './xiaolan-motion.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import bytes from '../assets/xiaolan-match.glb'

let shake, penhold, data
export function xiaoLanGrip(pen) {
  return pen ? penhold : shake
}

// Same geometry + atlas on both seats. No network requests on file://.
new GLTFLoader()
  .parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '')
  .then(({ scene }) => {
    const main = scene.getObjectByName('XiaoLan_Match')
    const lite = scene.getObjectByName('XiaoLan_Compact')
    const material = main.material
    material.roughness = 0.8
    material.map.anisotropy = 2
    const result = {
      main: main.geometry,
      lite: lite.geometry,
      free: scene.getObjectByName('XiaoLan_Free'),
      expression: scene.getObjectByName('XiaoLan_Expression'),
      material,
    }
    if (!result.lite || !result.main) throw new Error('Missing XiaoLan LOD')
    shake = scene.getObjectByName('XiaoLan_Shake')
    penhold = scene.getObjectByName('XiaoLan_Pen')
    main.skeleton.dispose()
    if (lite.skeleton !== main.skeleton) lite.skeleton.dispose()
    data = result
    document.documentElement.dataset.xiaolan = 'ready'
  })
  .catch((error) => {
    if (typeof document !== 'undefined') document.documentElement.dataset.xiaolan = 'fallback'
    console.warn('小蓝比赛模型不可用，沿用基础球衣', error)
    return null
  })
let compact = false
export function setXiaoLanQuality(scale) {
  compact = scale < 0.93
}
const vec = (x, y, z) => new T.Vector3(x, y, z)
const up = vec(0, 1, 0)
const one = vec(1, 1, 1)
const hips = vec(0, 0.936, 0)
const shoulder = vec(0, 1.414267, -0.014012)
const face = vec(0, 1.646, -0.056)
const spine = face.clone().sub(shoulder).normalize()
const cervical = shoulder.clone().lerp(face, 0.44)
const ribs = hips.clone().lerp(shoulder, 0.55)

// The near camera must never see the inside of the shirt or face. Reuse
// the same skin, wristbands and vertex buffers, selecting only arm faces.
const armViews = new WeakMap()
function firstPerson(skin, showFree) {
  if (!armViews.has(skin)) {
    const joints = skin.attributes.skinIndex
    const right = [],
      left = []
    const { array } = skin.index
    const arm = (i) => {
      const bone = joints.getX(i)
      if (bone === 9 || bone === 10) return right
      if (bone === 4 || bone === 5) return left
    }
    for (let i = 0; i < array.length; i += 3) {
      const a = array[i],
        b = array[i + 1],
        c = array[i + 2]
      const group = arm(a)
      if (group && group === arm(b) && group === arm(c)) group.push(a, b, c)
    }
    function view(faces) {
      const geometry = new T.BufferGeometry()
      for (const [name, attribute] of Object.entries(skin.attributes)) geometry.setAttribute(name, attribute)
      return geometry.setIndex(faces)
    }
    armViews.set(skin, { right: view(right), both: view(right.concat(left)) })
  }
  const arms = armViews.get(skin)
  return showFree ? arms.both : arms.right
}

// Stretch along the bone without scaling its transverse dimensions.
function segment(matrix, start, end) {
  const u = end.clone().sub(start)
  const size = u.length()
  u.normalize()
  const dest = vec(),
    reference = vec(),
    delta = new T.Quaternion(),
    offset = vec()
  const rotate = new T.Matrix4(),
    stretch = new T.Matrix4()
  const { x, y, z } = u
  return function fit(a, b, base) {
    dest.subVectors(b, a)
    const length = Math.max(0.00001, dest.length())
    const k = length / size - 1
    dest.multiplyScalar(1 / length)
    if (base) delta.setFromUnitVectors(reference.copy(u).applyQuaternion(base), dest).multiply(base)
    else delta.setFromUnitVectors(u, dest)
    stretch.set(
      1 + k * x * x,
      k * x * y,
      k * x * z,
      0,
      k * y * x,
      1 + k * y * y,
      k * y * z,
      0,
      k * z * x,
      k * z * y,
      1 + k * z * z,
      0,
      0,
      0,
      0,
      1,
    )
    matrix.multiplyMatrices(rotate.makeRotationFromQuaternion(delta), stretch)
    matrix.setPosition(offset.copy(start).applyMatrix4(matrix).negate().add(a))
    return delta
  }
}
export function xiaoLan(root, limbs, bat) {
  let mesh, palm, expression
  const hand = limbs[0].hand
  const bones = Array.from({ length: 24 }, () => new T.Bone())
  for (const bone of bones) bone.matrixAutoUpdate = false
  const origin = vec(),
    span = vec(),
    axis = vec(),
    scale = vec()
  const hipRotation = new T.Quaternion(),
    faceRotation = new T.Quaternion(),
    chestRotation = new T.Quaternion()
  const headAt = vec(),
    direction = vec(),
    middle = vec(),
    cuff = vec()
  const belt = vec(),
    thoracic = new T.Quaternion()
  const lean = new T.Quaternion(),
    collarRotation = new T.Quaternion(),
    neckRotation = new T.Quaternion()
  function anchor(i, from, to, quaternion, size = one) {
    const matrix = bones[i].matrix
    matrix.compose(origin.set(0, 0, 0), quaternion, size)
    matrix.setPosition(origin.copy(from).applyMatrix4(matrix).negate().add(to))
  }
  const links = limbs.map(({ s, shoe, joints, hand: localHand }, i) => {
    const off = 4 + i * 5
    const a = vec(s * 0.195594, 1.398267, -0.014012),
      b = vec(s * 0.364229, 1.206721, -0.012844),
      c = vec(s * 0.496787, 1.080719, -0.19982)
    const h = vec(s * 0.111536, 0.93417, 0.010514),
      k = vec(s * 0.152982, 0.504444, -0.031632),
      f = vec(s * 0.199521, 0.071054, -0.012009)
    const upper = segment(bones[off].matrix, a, b)
    const lower = segment(bones[off + 1].matrix, b, c)
    const axis = c.clone().sub(b).normalize()
    const forearm = vec(),
      tangent = vec()
    const swing = new T.Quaternion(),
      hinge = new T.Quaternion()
    const thigh = segment(bones[off + 2].matrix, h, k)
    const shin = segment(bones[off + 3].matrix, k, f)
    const socket = vec(),
      twist = new T.Quaternion(),
      turn = new T.Quaternion()
    // In guard only the tendons next to the kneecap should bend.
    // As the thigh approaches the calf, let the rear tissue fold over
    // a longer arc. Each helper follows its own bone up to this point.
    const tendon = 20 + 2 * i
    const top = segment(bones[tendon].matrix, k, h)
    const bottom = segment(bones[tendon + 1].matrix, k, f)
    const proximal = h.clone().sub(k),
      distal = f.clone().sub(k)
    const support = new T.Quaternion(),
      end = vec(),
      from = vec(),
      to = vec()
    const hingeOffset = vec(),
      hingeScale = vec()
    function fold(fit, bind, target, orientation, weight) {
      support.slerpQuaternions(orientation, twist, weight)
      const length = T.MathUtils.lerp(target.distanceTo(joints.knee), bind.length(), weight)
      end.copy(bind).setLength(length).applyQuaternion(support).add(joints.knee)
      fit(joints.knee, end, support)
    }
    const foot = vec(),
      align = new T.Quaternion().setFromAxisAngle(up, -s * 0.174533),
      rotation = new T.Quaternion()
    return function solve(first, wristCentre) {
      upper(joints.shoulder, joints.elbow)
      // Fit the visible skin to the hand's cut edge in bat space. Keep the
      // original IK marker for the contact calculation and first person.
      if (wristCentre) cuff.fromArray(wristCentre).applyQuaternion(bat.quaternion).add(bat.position)
      lower(joints.elbow, wristCentre ? cuff : joints.wrist)
      if (wristCentre || s < 0) {
        // At the heel of the hand the radius bends away from the flared
        // end of the handle. Transport the existing roll across the joint.
        if (s < 0) {
          cuff.copy(joints.wrist)
          tangent.set(0, 0, -1).applyQuaternion(localHand.quaternion)
        } else {
          gripDirection(wristCentre[0] > 0, bat.quaternion, tangent)
        }
        forearm.subVectors(cuff, joints.elbow).normalize()
        swing.setFromUnitVectors(axis, forearm)
        hinge.setFromUnitVectors(forearm, tangent)
        anchor(s < 0 ? 16 : 15, c, cuff, hinge.multiply(swing))
      }
      if (first) return
      // Keep the thigh seated in the pelvis during a side-on pivot.
      // Carry the turn of the planted shoe up to the kneecap, instead of
      // independently rotating both bones from the world-facing bind pose.
      socket.copy(h).applyMatrix4(bones[0].matrix).lerp(joints.hip, 0.19)
      turn.setFromAxisAngle(up, shoe.rotation.y + 0.19 * s)
      twist.slerpQuaternions(hipRotation, turn, 0.46)
      const upperLeg = thigh(socket, joints.knee, twist)
      foot.copy(joints.ankle)
      foot.y -= 0.0205
      const lowerLeg = shin(joints.knee, foot, turn)
      from.subVectors(joints.knee, socket)
      to.subVectors(foot, joints.knee)
      const angle = from.angleTo(to)
      const compression = T.MathUtils.smoothstep(angle, 0.97, 1.92)
      // The back of the knee compresses between the two shafts. Leave
      // the front of the patella in place while supporting the crease.
      twist.slerpQuaternions(upperLeg, lowerLeg, 0.52)
      const fill = 0.0058 * T.MathUtils.smoothstep(angle, 0.22, 1.15) * (1 - 0.6 * compression)
      hingeOffset.set(0, 0, fill).applyQuaternion(twist).add(joints.knee)
      anchor(17 + i, k, hingeOffset, twist, hingeScale.set(1, 1, 1 + fill / 0.061))
      fold(top, proximal, socket, upperLeg, compression)
      fold(bottom, distal, foot, lowerLeg, compression)
      anchor(off + 4, f, foot, rotation.copy(shoe.quaternion).multiply(align))
    }
  })
  function setup() {
    mesh = new T.SkinnedMesh(data.main, data.material)
    mesh.name = 'XiaoLanMatch'
    mesh.frustumCulled = false
    mesh.add(...bones)
    mesh.bind(new T.Skeleton(bones), new T.Matrix4())
    makePalm()
    if (data.expression) {
      expression = data.expression.clone()
      expression.frustumCulled = false
      bones[3].add(expression)
    }
  }
  function makePalm() {
    if (!palm) {
      palm = data.free.clone()
      palm.frustumCulled = false
    }
  }
  function useHand(active) {
    // The palm marker still measures release position for both views.
    // Keep a single visible mesh as the fingers curl into the follow-through.
    for (let i = 0; i < 3; i++) hand.children[i].children[0].visible = !active
    if (active) hand.add(palm)
    else palm.removeFromParent()
  }
  return (active, body, yaw, head, chest, wristCentre, first, open, fist, intent, handsOnly = false) => {
    if (!data || (!active && !handsOnly)) {
      if (mesh?.parent) root.remove(mesh)
      if (palm?.parent) useHand(false)
      return false
    }
    makePalm()
    if (!palm.parent) useHand(true)
    palm.morphTargetInfluences[0] = open * (1 - fist)
    palm.morphTargetInfluences[1] = fist
    if (handsOnly) {
      if (mesh?.parent) root.remove(mesh)
      return false
    }
    if (!mesh) setup()
    if (!mesh.parent) root.add(mesh)
    const skin = compact ? data.lite : data.main
    mesh.name = first ? 'XiaoLanArms' : 'XiaoLanMatch'
    mesh.geometry = first ? firstPerson(skin, limbs[0].hand.visible) : skin
    body.visible = false
    limbs[0].shoe.visible = limbs[1].shoe.visible = false
    hipRotation.setFromAxisAngle(up, yaw)
    // The captured trunk is longer than the fitted jersey. Place the belt
    // along the pelvis-to-collar line. Avoid stretching the waist under
    // the ribs and keep the weight shift over the original planted shoes.
    direction.subVectors(chest, body.position)
    const takeup = T.MathUtils.clamp(direction.length() - 0.48, 0, 0.042)
    belt.copy(body.position).addScaledVector(direction.normalize(), takeup)
    anchor(0, hips, belt, hipRotation)
    links[0](first)
    links[1](first, wristCentre)
    if (expression) expression.visible = !first
    if (first) return true
    span.subVectors(limbs[1].joints.shoulder, limbs[0].joints.shoulder)
    const width = T.MathUtils.clamp(span.length() / 0.391188, 0.84, 0.89)
    axis.set(1, 0, 0).applyQuaternion(body.quaternion)
    chestRotation.setFromUnitVectors(axis, span.normalize()).multiply(body.quaternion)
    anchor(1, shoulder, chest, chestRotation, scale.set(width, 1, 1))
    thoracic.slerpQuaternions(hipRotation, chestRotation, 0.61)
    middle.lerpVectors(belt, chest, 0.55)
    anchor(19, ribs, middle, thoracic, scale.set(0.956, 1, 1))
    headAt.copy(head.position).applyQuaternion(body.quaternion).add(body.position)
    faceRotation.multiplyQuaternions(body.quaternion, head.quaternion)
    // Swing the neckline with the upper spine. Keep its twist in chest
    // space, even when the player turns side-on to toss the ball.
    direction.subVectors(headAt, chest).normalize()
    axis.copy(spine).applyQuaternion(chestRotation)
    lean.setFromUnitVectors(axis, direction)
    collarRotation.identity().slerp(lean, 0.68).multiply(chestRotation)
    anchor(14, shoulder, chest, collarRotation)
    // Near the apex of an unusually high toss the eyes finish the gaze.
    // Limit the extension of the head against the moving collar.
    const bend = collarRotation.angleTo(faceRotation)
    if (bend > 0.92) faceRotation.slerp(collarRotation, ((bend - 0.92) / bend) * 0.95)
    // Distribute the turn through the throat without pulling on the jaw.
    neckRotation.slerpQuaternions(collarRotation, faceRotation, 0.43)
    middle.lerpVectors(chest, headAt, 0.44)
    anchor(2, cervical, middle, neckRotation)
    anchor(3, face, headAt, faceRotation)
    if (expression) {
      const { target, t, effort, breath, smile } = intent
      // Eye movement is relative to the *solved* head. Both seats and
      // replay use simulation time, including for the short idle blink.
      direction.copy(target).sub(headAt).applyQuaternion(faceRotation.invert())
      const range = Math.max(0.29, -direction.z)
      const glance = 1 - 0.81 * smile
      const phase = (t + 0.87) % 3.91
      const blink =
        (1 - T.MathUtils.smoothstep(Math.abs(phase - 3.25), 0.009, 0.084)) *
        (1 - T.MathUtils.smoothstep(effort, 0.12, 0.44))
      const weights = expression.morphTargetInfluences
      weights[0] = effort * (1 - blink)
      weights[1] = blink
      weights[2] = breath
      weights[3] = smile
      const across = glance * Math.tanh((2.35 * direction.x) / range)
      const elevation = glance * Math.tanh((2.1 * direction.y) / range)
      weights[4] = Math.max(0, across)
      weights[5] = Math.max(0, -across)
      weights[6] = Math.max(0, elevation)
      weights[7] = Math.max(0, -elevation)
    }
    return true
  }
}
