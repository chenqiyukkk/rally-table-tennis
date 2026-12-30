import './trial-profile.js'
import * as T from 'three'
import { Match } from '../server/match.js'
import { Game } from '../src/game.js'
import { prepareStroke } from '../src/capture.js'
import { diveTiming, styles, tossHeight } from '../src/motion.js'
import { emoteCamera } from '../src/emote-pose.js'
import { emotes } from '../src/emotes.js'
import { makeAthlete } from '../src/athlete.js'
import { bladeCenter, wristOffset } from '../src/details.js'
import { athletes, handedness } from '../src/characters.js'
import { normalizeEquipment } from '../src/equipment.js'
import { trainingBall } from '../src/feedback.js'
import { blank, drive, dt, predict, visualRadius } from '../src/physics.js'
import { hookOffset, recordServeView } from '../src/serve-visibility.js'
import { receiveEye } from '../src/receive-view.js'
import { drawReview } from '../src/review-view.js'

const v = (...args) => new T.Vector3(...args)
// Measure the centre of a 40 mm ball tangent to the rubber, not a
// ball embedded halfway through the racket. Use world-space transforms.
const contactPoint = (bat, hand, blade) =>
  bat.localToWorld(v(0, bladeCenter, -hand * (0.02 + (blade === 'jpen' ? 0.0088 : 0.007))))
const scene = new T.Scene()
const player = makeAthlete(scene, false)
const cpu = makeAthlete(scene, true)

// Replay a 60 Hz receive with a fresh network player object every frame.
// A legal impact alone cannot detect a racket teleport on the preceding frame.
window.verifySixEyesContact = () => {
  const bat = scene.getObjectByName('Racket')
  const results = []
  for (const hand of [1, -1]) for (const mode of ['release', 'tap', 'hold']) {
    const g = new Game()
    g.online = true
    g.athleteId = 'gojo'
    g.reset()
    const ball = drive(blank(-0.15, 1.1, -1.6), 0.4, 1.08, 0.41, 70)
    Object.assign(g, { phase: 'play', receiver: 1, rally: 2, remaining: 1,
      elapsed: 0, ball, samples: predict(ball, 1, 1).samples })
    g.human.x = hand === 1 ? 0 : 0.62
    const depth = () => g.human.z - g.ball.z
    while (depth() > 1.96 && g.time < 1) g.tick(dt)
    if (mode !== 'tap') g.press(hand)
    let previous, acc = 0, peak = 0
    for (let frame = 0; frame < 150; frame++) {
      acc += g.rate / 60
      while (acc >= dt && !g.human.swing) {
        acc -= dt
        g.tick(dt)
      }
      if (mode !== 'hold' && depth() <= 0.7) {
        if (mode === 'tap') g.press(hand)
        g.release(hand)
      }
      const hit = g.human.swing
      player({ ...g.human }, ball, g.time, false, false, 0, g.kind, 0, null,
        hit ? null : prepareStroke(g), { x: 0, y: 0 }, 1, 'gojo', null, g.equipment)
      scene.updateMatrixWorld(true)
      const centre = bat.localToWorld(v(0, bladeCenter, 0))
      const travel = previous ? centre.distanceTo(previous) : 0
      if (hit) {
        const error = contactPoint(bat, hand).distanceTo(v(hit.x, hit.y, hit.z))
        results.push({ hand, mode, travel, error, peak })
        break
      }
      peak = Math.max(peak, travel)
      previous = centre
    }
  }
  return results
}

// Cast rays across the ball disc against the actual posed face and accessories.
// This detects a mismatch between the lightweight judge and rendered contact.
window.verifyHookView = () => {
  const report = []
  const root = scene.children.filter(node => node.isGroup)[1]
  const head = root.getObjectByName('HeadCentre')
  const ray = new T.Raycaster()
  for (const { id, track } of Object.values(athletes)) {
    const samples = id === 'captain'
      ? [[false, 0.5], ...[-1, -0.3, 0, 0.18, 0.5].map(x => [true, 0.5, x])]
      : [[true, 0.1], [true, 0.65], [false, 0]]
    for (const [conceal, u, x = 0] of samples) {
      const receiver = { x, z: 2.04 }
      const liveEye = receiveEye(receiver, 1, 1, v())
      const dir = handedness(id)
      const b = { x: 0.305 * dir, y: 1.135, z: -1.58, vy: 0, vz: 0 }
      const hook = hookOffset(b, -1, id, conceal, () => u)
      const launch = { hook, kind: 2 }
      recordServeView({ launch, ball: b, server: -1, human: receiver, time: 1 }, id)
      const hit = { ...b, kind: 2, hook, hand: 1, top: -116, side: 65, time: 1, power: 0.8 }
      const p = { x: 0.56 * dir, z: -2.04, vx: 0, vz: 0, phase: 0, grip: 1, swing: hit }
      let eye = liveEye
      if (id === 'captain') {
        const ring = document.createElement('div')
        ring.id = 'reviewBall'
        document.body.append(ring)
        const camera = new T.PerspectiveCamera()
        Object.assign(hit, { originX: p.x, originZ: p.z })
        Object.assign(launch, { contactTime: 0.6, velocity: 3, height: 0.46, charge: 0.5 })
        const game = { launch, server: -1, ai: p, review: {} }
        for (const age of [0, 1.1, 2.5]) {
          game.review.age = age
          drawReview(game, camera, new T.Object3D(), cpu, athletes[id], false)
          if (camera.position.distanceTo(liveEye) > 1e-6) throw Error('Review camera left the receiver eye')
        }
        eye = camera.position
        ring.remove()
      } else cpu(p, b, 1, false, false, 0, 2, 0, null, null, null, track, id)
      scene.updateMatrixWorld(true)
      const meshes = []
      head.traverseVisible(node => { if (node.isMesh) meshes.push(node) })
      const centre = v(b.x, b.y, b.z)
      const forward = centre.clone().sub(eye).normalize()
      const right = forward.clone().cross(v(0, 1, 0)).normalize()
      const up = right.clone().cross(forward)
      let blocked = 0, count = 0
      ray.far = eye.distanceTo(centre) - visualRadius
      for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) {
        if (i * i + j * j > 16) continue
        const target = centre.clone().addScaledVector(right, i * visualRadius / 4).addScaledVector(up, j * visualRadius / 4)
        ray.set(eye, target.sub(eye).normalize())
        if (ray.intersectObjects(meshes, false).length) blocked++
        count++
      }
      report.push({ id, u, x, conceal, visibleCover: blocked / count, judged: launch.coverage })
    }
  }
  return report
}

// Validate the visible swing and crouch, not only the game-state flags.
window.verifyMobility = () => {
  const reports = []
  for (const side of [1, -1]) for (const id of ['ma', 'dazuo']) for (const hand of [1, -1]) {
    const update = side === 1 ? player : cpu
    const root = scene.children.filter(o => o.isGroup)[side === 1 ? 0 : 1]
    const joint = name => root.getObjectByName('Bip01_' + name).getWorldPosition(v())
    const p = { x: 0, z: 2.5 * side, vx: 0, vz: 0, phase: 0, grip: hand, wind: 0 }
    const hit = { x: (hand > 0 ? 0.4 : -0.15) * side * handedness(id), y: 0.18, z: 2.11 * side,
      label: '放高球', power: 0.27, hand, time: 3 }
    function draw(t) {
      update({ ...p }, { ...hit, vz: -4 * side, vy: 1 }, t, false, false, 0, 0, 0,
        null, null, null, athletes[id].track, id)
      scene.updateMatrixWorld(true)
      return contactPoint(root.getObjectByName('Racket'), hand)
    }
    draw(2)
    const height = joint('Pelvis').y
    p.crouch = 1
    for (let i = 1; i <= 30; ++i) draw(2 + i / 60)
    const drop = height - joint('Pelvis').y
    const feet = Math.max(...['L_Foot', 'R_Foot'].map(name => Math.abs(joint(name).y - 0.108)))
    p.swing = hit
    const contact = draw(3).distanceTo(v(hit.x, hit.y, hit.z))
    p.swing = null
    p.crouch = 0
    p.jumpAt = 4
    const idle = draw(4.21)
    p.airSwing = { hand, time: 4.105 }
    const air = draw(4.21)
    const follow = draw(4.34)
    reports.push({ side, id, hand, drop, feet, contact, travel: air.distanceTo(follow), change: air.distanceTo(idle) })
  }
  return reports
}

// Check the solved elbow and bat in the player's frame. A correct target
// alone would miss a later generic backhand override or a flipped grip.
window.verifyFlick = () => {
  const rows = []
  for (const side of [1, -1]) {
    const update = side === 1 ? player : cpu
    const root = scene.children.filter((o) => o.isGroup)[side === 1 ? 0 : 1]
    const bat = root.getObjectByName('Racket')
    const joint = (name) => root.worldToLocal(root.getObjectByName('Bip01_R_' + name).getWorldPosition(v()))
    for (const label of ['反手拧拉', '上步拧拉']) {
      for (const [depth, y] of [
        [0.375, 1.07],
        [0.68, 0.94],
      ]) {
        const hit = {
          label,
          hand: -1,
          x: -0.16 * side,
          y,
          z: (1.525 - depth) * side,
          short: true,
          time: 1,
          power: 0.76,
        }
        const row = { side, label, depth, jump: 0, turn: 0, wristError: 0 }
        let prev
        for (let i = -31; i <= 36; i++) {
          const age = i / 100
          const p = {
            x: 0,
            z: 1.525 * side,
            vx: 0,
            vz: 0,
            phase: 0,
            grip: -1,
            wind: i < 0 ? 0.65 : 0,
            swing: i < 0 ? null : hit,
          }
          update(
            p,
            { ...hit, vz: side * (i < 0 ? 3 : -5) },
            1 + age,
            false,
            false,
            0,
            0,
            0,
            null,
            i < 0 ? { ...hit, age } : null,
          )
          scene.updateMatrixWorld(true)
          const shoulder = joint('UpperArm'),
            elbow = joint('Forearm'),
            wrist = joint('Hand')
          const q = bat.quaternion.clone()
          const tip = v(0, 1, 0).applyQuaternion(q)
          const center = bat.position.clone().addScaledVector(tip, bladeCenter)
          row.wristError = Math.max(
            row.wristError,
            wrist.distanceTo(wristOffset.clone().applyQuaternion(q).add(bat.position)),
          )
          if (prev) {
            row.jump = Math.max(row.jump, elbow.distanceTo(prev.elbow), wrist.distanceTo(prev.wrist))
            row.turn = Math.max(row.turn, q.angleTo(prev.q))
          }
          if (i === -15) {
            row.lift = elbow.y - wrist.y
            row.lead = shoulder.z - elbow.z
            row.inward = tip.z
            row.tuck = center.z - wrist.z
          }
          if (i === 0) {
            row.impact = contactPoint(bat, -1).distanceTo(v(hit.x, y, hit.z))
            row.face = -v(0, 0, 1).applyQuaternion(q).z
            row.brush = center.y - prev.center.y
          }
          if (i === 12) row.outward = center.x
          prev = { elbow, wrist, q, center }
        }
        rows.push(row)
      }
    }
  }
  return rows
}

// Use the visible open hand, since the skeleton wrist sits 4 cm behind it
// and the first-person view draws its own arm. Check both real seat snapshots.
window.verifyServePalm = () => {
  const roots = scene.children.filter(node => node.isGroup)
  const palms = roots.slice(0, 2).map(root => {
    // The free hand contains the open, relaxed and closed meshes in that order.
    const hand = root.children.find(node => node.isGroup && node.children.length >= 3 &&
      node.children.slice(0, 3).every(pose => pose.isGroup && pose.children[0]?.isMesh))
    return hand.children[0]
  })
  const rows = []
  for (const id of ['ma', 'fan', 'dazuo']) for (const kind of styles.keys()) {
    for (const stance of ['standing', 'crouched', 'rising']) {
      const match = new Match([id, 'ma'])
      for (let i = 0; i < kind; i++) match.input(0, { op: 'cycle', v: 1 })
      match.input(0, { op: 'charge' })
      if (stance !== 'standing') match.input(0, { op: 'down', v: 'ShiftLeft' })
      match.update(0.1)
      match.update(0.1)
      if (stance === 'rising') match.input(0, { op: 'up', v: 'ShiftLeft' })
      match.update(0.1)
      match.update(0.1)
      const { crouch } = match.current.human
      const heldY = match.current.ball.y
      for (const phase of ['ready', 'toss']) {
        if (phase === 'toss') match.input(0, { op: 'toss' })
        for (const [seat, first] of [[0, false], [0, true], [1, false]]) {
          const state = match.state(seat)
          const { ball, launch, time } = state
          const draw = seat ? cpu : player
          const plan = { phase: state.phase, hook: launch?.hook }
          draw(seat ? state.ai : state.human, ball, time, first, true, 0, kind,
            launch?.charge ?? match.current.tossPower, plan, null, null, athletes[id].track, id)
          const palm = palms[seat]
          const center = palm.localToWorld(v(0, 0.041, 0))
          rows.push({ id, kind, stance, crouch, phase, seat, first, heldY,
            continuous: state.phase === phase && ball.y === heldY && (phase === 'ready' || launch.originY === heldY),
            open: palm.visible && palm.parent.visible,
            error: center.distanceTo(v(ball.x, ball.y, ball.z)) })
        }
      }
    }
  }
  return rows
}

// Exercise Space independently of the mouse. Sample an unfiltered pose so
// a seek, a low frame rate or a camera change can't hide a discontinuity.
window.verifyDraw = () => {
  const root = scene.children.find((o) => o.isGroup)
  const bat = root.getObjectByName('Racket')
  const joint = (name) => root.getObjectByName('Bip01_' + name).getWorldPosition(v())
  const results = []
  for (const track of [1, -1])
    for (const kind of [0, 2]) {
      for (const charge of [0, 0.5, 1])
        for (const top of [-116, 0, 116]) {
          const report = { track, kind, charge, top, turn: 0, jump: 0, drift: 0, wristError: 0 }
          const height = tossHeight(charge)
          const rise = Math.sqrt((2 * height) / 9.81)
          const hit = {
            x: styles[kind].offset,
            z: 1.54,
            y: 1.135,
            hand: 1,
            time: 2,
            kind,
            power: 0.6,
            top,
            side: 0,
          }
          let prev, palm, start
          const sample = (t, load, ready) => {
            const age = t - 2 * rise
            const y = Math.max(0, t * (2 * rise - t) * 4.905)
            const ball = { ...hit, y: 1.13 + y, vy: ready ? 0 : (rise - t) * 9.81, vz: 0 }
            const p = { x: 0, z: 2, vx: 0, vz: 0, phase: 0, grip: 1, swing: age >= 0 ? hit : null }
            const plan = { ...hit, phase: ready ? 'ready' : 'toss' }
            player(p, ball, 2 + age, false, age < 0, y / height, kind, load, plan, null, null, track)
            scene.updateMatrixWorld(true)
            const wrist = joint('R_Hand')
            const elbow = joint('R_Forearm')
            const q = bat.quaternion.clone()
            report.wristError = Math.max(
              report.wristError,
              wrist.distanceTo(bat.localToWorld(wristOffset.clone())),
            )
            if (prev) {
              report.turn = Math.max(report.turn, q.angleTo(prev.q))
              report.jump = Math.max(report.jump, elbow.distanceTo(prev.elbow))
            }
            if (ready) {
              start ??= wrist
              palm ??= joint('L_Hand')
              report.drift = Math.max(report.drift, palm.distanceTo(joint('L_Hand')))
              report.displacement = wrist.distanceTo(start)
              report.tip = v(0, 1, 0).applyQuaternion(q).y
              report.red = v(0, 0, 1).applyQuaternion(q).z
              // The fitted hand replaces the stock grip when a new player enters.
              report.pinch = bat.getObjectByName('Grip').morphTargetInfluences[0]
              if (kind === 2) {
                const span = (name) =>
                  joint('R_' + name)
                    .sub(joint('L_' + name))
                    .normalize()
                report.sideOn = Math.min(span('Clavicle').z, span('Thigh').z)
                report.stagger = span('Foot').z
                report.palmReach = joint('L_Hand').x - joint('L_UpperArm').x
              }
            } else if (t === 0) report.release = wrist.distanceTo(prev.wrist)
            const face = contactPoint(bat, 1)
            if (age === 0) {
              report.contact = face.distanceTo(v(hit.x, hit.y, hit.z))
              if (kind === 2 && top === 0) {
                // The black face must be leading as it meets the ball.
                const normal = v(0, 0, -1).applyQuaternion(q)
                report.facing = -normal.z
                report.leading = normal.dot(face.clone().sub(prev.face).normalize())
              }
            }
            prev = { wrist, elbow, q, face }
          }
          for (let i = 0; i <= charge * 60; i++) sample(0, i / 60, true)
          for (let i = 0; i < 2 * rise; i += 0.01) sample(i, charge, false)
          sample(2 * rise, charge, false)
          results.push(report)
        }
    }
  return results
}

function layout(serves = false) {
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.setSize(1280, serves ? 1568 : 784)
  renderer.domElement.style.display = 'block'
  const headers = document.createElement('div')
  headers.style.cssText =
    'height:72px;display:flex;align-items:center;color:white;font:600 21px Microsoft Yahei,sans-serif;text-align:center'
  for (const [i, text] of (serves
    ? ['准备', '蓄力引拍', '触球', '回正']
    : ['引拍', '触球', '随挥', '还原']
  ).entries()) {
    const h = document.createElement('div')
    h.style.width = '25%'
    h.innerHTML = '<span style="font:italic 700 18px Arial;color:#d5fc58">0' + (i + 1) + '</span>　' + text
    headers.append(h)
  }
  document.body.append(headers, renderer.domElement)
  scene.add(new T.HemisphereLight(0xffffff, 0xbdb5ba, 1.52))
  const light = new T.DirectionalLight(0xffffff, 2.05)
  light.position.set(2, 4, -2)
  scene.add(light)
  const camera = new T.OrthographicCamera(-0.785, 0.785, 0.96, -0.96, 0.02, 20)
  const ball = trainingBall()
  scene.add(ball)
  renderer.setScissorTest(true)
  return (index, hit, side, kind) => {
    const x = (index % 4) * 320,
      y = serves ? (3 - kind) * 392 : side === 1 ? 392 : 0
    scene.background = new T.Color(index % 2 ? 0x233549 : 0x203144)
    for (const child of scene.children) if (child.isGroup) child.visible = child.position.z * side > 0
    camera.position.set(1.92 * side, 1.36, (2 - 2.67) * side)
    camera.lookAt(0, 0.83, side * 2)
    ball.visible = serves ? index !== 3 : index === 1
    ball.position.set(hit.x, hit.y, hit.z)
    renderer.setScissor(x, y, 319, 391)
    renderer.setViewport(x, y, 319, 391)
    renderer.render(scene, camera)
  }
}
window.verifyNewPlayers = () => {
  const results = []
  for (const side of [1, -1]) {
    const update = side === 1 ? player : cpu
    const root = scene.children.filter(o => o.isGroup)[side === 1 ? 0 : 1]
    const bat = root.getObjectByName('Racket')
    const joint = name => root.getObjectByName('Right' + name).getWorldPosition(v())
    // Switch back to a righty in the same render instance to catch stale reflections.
    for (const id of ['dazuo', 'captain', 'gibbon', 'manong', 'gojo', 'striker', 'sukuna', 'ma']) {
      const dir = handedness(id)
      for (const hand of [1, -1]) {
        const width = id === 'gibbon' ? (hand === 1 ? 0.91 : -0.69) : (hand === 1 ? 0.42 : -0.18)
        const p = { x: 0.19, z: side * 2, vx: 0, vz: 0, phase: 0, grip: hand, wind: 0 }
        const hit = { time: 1, hand, x: p.x + side * dir * width, y: 1.1, z: side * 1.66,
          originX: p.x, originZ: p.z, label: hand > 0 ? '正手弧圈' : '反手快拨', power: 0.8 }
        let guard
        if (id === 'gojo') {
          const ball = { x: 0, y: 1.16, z: 0, vz: 3 * side, vy: 0 }
          update(p, ball, 0.1, false, false, 0, 0, 0, null, null, null, 1, id)
          scene.updateMatrixWorld(true)
          const head = root.getObjectByName('HeadCentre').getWorldPosition(v())
          const shoulder = joint('Shoulder').lerp(root.getObjectByName('LeftShoulder').getWorldPosition(v()), 0.5)
          guard = { neck: Math.abs(head.z - shoulder.z), height: head.y, shoulder: shoulder.y }
        }
        p.swing = hit
        const spell = id === 'gojo' ? { kind: hand > 0 ? 'blue' : 'red', age: 0.26, duration: 0.68 } : null
        update(p, { ...hit, vz: -5 * side, vy: 0 }, 1, false, false, 0, 0, 0, null, null, null, 1, id, null, null, null, spell)
        scene.updateMatrixWorld(true)
        results.push({
          side, id, hand, guard, uniform: !!root.getObjectByName('GojoUniform')?.visible,
          boots: !!root.getObjectByName('GojoBoot')?.visible,
          windUniform: !!root.getObjectByName('WindUniform')?.visible,
          windHead: !!root.getObjectByName('WindHead')?.visible,
          windShoes: !!root.getObjectByName('WindShoe')?.visible,
          sukunaParts: ['SukunaHead','SukunaUniform','SukunaShoe'].map(name=>!!root.getObjectByName(name)?.visible),
          impact: contactPoint(bat, hand).distanceTo(v(hit.x, hit.y, hit.z)),
          grip: bat.localToWorld(wristOffset.clone()).distanceTo(joint('Wrist')),
          shoulder: (joint('Shoulder').x - root.getObjectByName('LeftShoulder').getWorldPosition(v()).x) * side * dir,
          shoulderRadius: root.getObjectByName('RightShoulder').scale.x,
          kneeRadius: root.getObjectByName('RightKnee').scale.x,
          arm: joint('Shoulder').distanceTo(joint('Elbow')) + joint('Elbow').distanceTo(joint('Wrist')),
        })
      }
    }
  }
  return results
}

window.verifyAthletes = async () => {
  const draw = layout()
  const report = { strikes: 0, contactError: 0, wristError: 0, footError: 0, maxArmLength: 0, readyError: 0 }
  const measure = (field, d) => (report[field] = Math.max(report[field], d))
  for (const side of [1, -1]) {
    const update = side === 1 ? player : cpu
    let guard
    const root = scene.children.filter((o) => o.isGroup)[side === 1 ? 0 : 1]
    const bat = root.getObjectByName('Racket')
    const bone = (name) => root.getObjectByName('Bip01_' + name)
    if (side === 1) {
      const ball = { x: 0.4, y: 1.05, z: 1.56, vy: 0, vz: 1 }
      const sample = (direction, age) => {
        const pointer = { x: direction, y: direction }
        const swing =
          age == null ? null : { ...ball, time: 1, hand: 1, label: '正手攻球', power: 0.6, brush: pointer }
        const p = { x: 0, z: 2, vx: 0, vz: 0, phase: 0, grip: 1, swing }
        update(p, ball, 1 + (age ?? 0), false, false, 0, 0, 0, null, null, pointer)
        scene.updateMatrixWorld(true)
        const wrist = bone('R_Hand').getWorldPosition(v())
        measure('wristError', bat.localToWorld(wristOffset.clone()).distanceTo(wrist))
        const center = contactPoint(bat, 1)
        if (age === 0) measure('contactError', center.distanceTo(v(ball.x, ball.y, ball.z)))
        return center
      }
      for (const [age, travel] of [
        [null, 0.1],
        [0, 0],
        [0.115, 0.025],
      ]) {
        const delta = sample(1, age).sub(sample(-1, age))
        if (travel && (delta.x < travel || delta.y < travel))
          throw new Error('Insufficient racket travel ' + delta.toArray())
      }
    }
    for (const hand of [1, -1])
      for (const label of ['弧圈', hand === 1 ? '正手攻球' : '反手快拨', '削球']) {
        for (const [width, y, depth] of [
          [0.45, 1.05, 0.435],
          [0.6, 1, 0.52],
          [0.53, 0.83, 0.64],
          [0.74, 1, 0.39],
          [0.39, 0.68, 0.45],
        ]) {
          const hit = {
            time: 1,
            x: side * (hand === 1 ? width : 0.28 - width),
            y,
            z: side * (2 - depth),
            power: label === '正手攻球' ? 0.48 : 0.8,
            hand,
            label,
          }
          const p = { x: 0, z: side * 2, vx: 0, vz: 0, phase: 0, grip: hand }
          let foot
          for (let j = -32; j <= 55; j++) {
            const age = j * 0.01
            p.wind = age < 0 ? 0.56 : 0
            p.swing = age < 0 ? null : hit
            update(
              p,
              { ...hit, vz: side * (age < 0 ? 4 : -5), vy: 0 },
              1 + age,
              false,
              false,
              0,
              0,
              0,
              null,
              age < 0 ? { ...hit, age } : null,
            )
            scene.updateMatrixWorld(true)
            const wrist = bone('R_Hand').getWorldPosition(v())
            measure('wristError', bat.localToWorld(wristOffset.clone()).distanceTo(wrist))
            const ankle = bone('R_Foot').getWorldPosition(v())
            foot ??= ankle
            measure('footError', ankle.distanceTo(foot))
            measure('maxArmLength', bone('R_Hand').position.length() + bone('R_Forearm').position.length())
            const center = j === 0 ? contactPoint(bat, hand) : bat.localToWorld(v(0, bladeCenter, 0))
            if (j === 0) {
              measure('contactError', center.distanceTo(v(hit.x, y, hit.z)))
              report.strikes++
            }
            if (j === 55) {
              guard ??= center
              measure('readyError', center.distanceTo(guard))
            }
            if (width === 0.45 && hand === side && label === (side === 1 ? '正手攻球' : '弧圈')) {
              const index = [-18, 0, 16, 51].indexOf(j)
              if (index !== -1) draw(index, hit, side)
            }
          }
        }
      }
  }
  return report
}
window.verifyServes = () => {
  document.body.replaceChildren()
  const draw = layout(true)
  const root = scene.children.find((o) => o.isGroup)
  const bat = root.getObjectByName('Racket')
  const bone = (n) => root.getObjectByName('Bip01_R_' + n)
  const results = []
  for (const track of [1, -1])
    for (const [kind, style] of styles.entries())
      for (const gap of kind === 2 ? [0.15, 0.25, 0.28, null] : [0.25])
        for (const hand of [1, -1])
          for (const top of [-116, 116]) {
            const hidden = gap === null
            const hit = {
              x: style.offset,
              y: 1.135,
              z: 1.54,
              kind,
              hook: kind === 2 ? { x: -(gap ?? 0.015), y: 0.029, z: -0.16 } : undefined,
              hand,
              top,
              side: kind === 2 ? 65 : -44,
              time: 1,
              power: 0.8,
            }
            const p = { x: 0, z: 2, vx: 0, vz: 0, phase: 0, grip: hand }
            const r = { track, kind, hand, top, hidden, gap, length: 0, bend: 0, contact: 0 }
            let prev
            const last = {}
            r.freeElbow = r.freeWrist = r.knee = r.hipJump = 0
            let high = -Infinity,
              low = Infinity
            for (let j = -53; j <= 43; j++) {
              const age = j / 100
              const time = Math.min(0, Math.max(-0.52, age))
              const y = 1.135 - 2.55 * time - 4.905 * time * time
              const ball = { ...hit, y, vy: j === -53 ? 0 : -2.55 - 9.81 * time, vz: 0 }
              p.wind = j < 0 ? Math.min(1, (j + 53) / 29) : 0
              p.swing = j < 0 ? null : hit
              player(
                p,
                ball,
                1 + age,
                false,
                j < 0,
                Math.max(0, (y - 1.135) / 0.332),
                kind,
                0,
                hit,
                null,
                null,
                track,
              )
              scene.updateMatrixWorld(true)
              if (kind === 0) {
                for (const joint of ['Clavicle', 'Thigh', 'Foot']) {
                  const left = root.getObjectByName('Bip01_L_' + joint).getWorldPosition(v())
                  const across = bone(joint).getWorldPosition(v()).sub(left).normalize()
                  // Full profile during preparation. Rotation starts before contact.
                  if (j <= -14) r.sideways = Math.min(r.sideways ?? 1, across.z)
                  if (j === 32) r.returned = Math.min(r.returned ?? 1, across.x)
                }
              }
              if (kind === 0 || kind === 2) {
                const across = bone('Foot')
                  .getWorldPosition(v())
                  .sub(root.getObjectByName('Bip01_L_Foot').getWorldPosition(v()))
                const knees = bone('Calf')
                  .getWorldPosition(v())
                  .sub(root.getObjectByName('Bip01_L_Calf').getWorldPosition(v()))
                // In a coiled hook the back shoe is closer to the sideline.
                // Check left/right order in the stance, not just court X.
                const hips = bone('Thigh')
                  .getWorldPosition(v())
                  .sub(root.getObjectByName('Bip01_L_Thigh').getWorldPosition(v()))
                  .normalize()
                const backwards = kind === 2 ? across.dot(hips) <= 0.03 : across.x < 0
                if (across.length() < 0.35 || backwards || knees.dot(across.normalize()) < 0.09)
                  throw new Error('Crossed stance ' + [track, kind, hand, top, j])
              }
              for (const [joint, metric] of [
                ['L_Forearm', 'freeElbow'],
                ['L_Hand', 'freeWrist'],
                ['L_Calf', 'knee'],
                ['R_Calf', 'knee'],
                ['Pelvis', 'hipJump'],
              ]) {
                const pos = root.getObjectByName('Bip01_' + joint).getWorldPosition(v())
                if (last[joint]) r[metric] = Math.max(r[metric], 1000 * last[joint].distanceTo(pos))
                if (joint === 'Pelvis' && j <= 0) {
                  low = Math.min(low, pos.y)
                  high = Math.max(high, pos.y)
                }
                last[joint] = pos
              }
              const wrist = bone('Hand').getWorldPosition(v())
              const elbow = bone('Forearm').getWorldPosition(v())
              if (kind === 2 && hand === 1) {
                const shoulder = bone('UpperArm').getWorldPosition(v())
                if (j === -43) r.drop = shoulder.y - elbow.y
                // The end-line clip shows the grip folding in behind the
                // shoulder at the apex. It circles OUT before the inward
                // sweep, so measure the latter from the actual turn.
                if (j >= -26 && j < 0) r.outside = Math.max(r.outside ?? -Infinity, wrist.x)
                if (j === -26) {
                  r.trail = elbow.z - shoulder.z
                  r.elbowHeight = elbow.y - shoulder.y
                  r.coil = shoulder.x - root.getObjectByName('Bip01_L_UpperArm').getWorldPosition(v()).x
                  r.apexWrist = wrist
                }
                if (j === 0) {
                  const chest = shoulder.lerp(
                    root.getObjectByName('Bip01_L_UpperArm').getWorldPosition(v()),
                    0.5,
                  )
                  const spine = chest.sub(root.getObjectByName('Bip01_Pelvis').getWorldPosition(v()))
                  r.lean = (Math.atan2(-spine.z, spine.y) * 180) / Math.PI
                  r.inward = r.outside - wrist.x
                  r.arc = r.outside - r.apexWrist.x
                  r.forward = r.apexWrist.z - wrist.z
                  r.headToWrist = root.getObjectByName('HeadCentre').getWorldPosition(v()).distanceTo(wrist)
                }
              }
              if (prev) {
                const jump = Math.round(elbow.distanceTo(prev) * 1000)
                if (jump > (r.jump ?? 0)) {
                  r.jump = jump
                  r.frame = j
                }
              }
              prev = elbow
              const center = j === 0 ? contactPoint(bat, hand) : bat.localToWorld(v(0, bladeCenter, 0))
              const bend = (wrist.clone().sub(elbow).angleTo(center.clone().sub(wrist)) * 180) / Math.PI
              if (bend > r.bend) r.bj = j
              r.bend = Math.max(r.bend, Math.round(bend))
              r.length = Math.max(
                r.length,
                Math.round((bone('Hand').position.length() + bone('Forearm').position.length()) * 1000),
              )
              if (!j) {
                r.contact = center.distanceTo(v(hit.x, hit.y, hit.z))
                if (kind === 2) {
                  const head = root.getObjectByName('HeadCentre').getWorldPosition(v())
                  const delta = head.sub(center)
                  r.headGap = Math.hypot(delta.x, delta.y)
                  r.front = -delta.z
                }
                r.normalY = v(0, 0, -hand).applyQuaternion(bat.quaternion).y
              }
              if (gap === 0.25 && track === 1 && style.hand === hand && top === (kind % 2 ? 116 : -116)) {
                const index = [-53, -20, 0, 32].indexOf(j)
                if (index >= 0) draw(index, ball, 1, kind)
              }
            }
            results.push({ ...r, transfer: high - low })
          }
  return results
}

// Measure the solved bones rather than the step targets. A sliding character
// would translate both ankles every frame without lifting either shoe.
window.verifyFootwork = () => {
  const root = scene.children.find((o) => o.isGroup)
  const joint = (name) => root.getObjectByName('Bip01_' + name).getWorldPosition(v())
  const runs = []
  for (const track of [1, -1]) {
    for (const [kind, style] of styles.entries()) {
      const p = { x: style.start, z: 2, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0 }
      const run = { track, kind, lifted: [0, 0], planted: [0, 0], minSpan: 1, jump: 0 }
      let last
      for (let i = 0; i <= 55; i++) {
        p.vx = i > 0 && i <= 20 ? 1.5 : 0
        p.x += p.vx / 60
        p.phase += p.vx * 0.1
        const ball = { x: p.x + style.offset, y: 1.13, z: p.z - 0.46, vz: 0, vy: 0 }
        player(p, ball, 2 + i / 60, false, true, 0, kind, 0.4, { phase: 'ready' }, null, null, track)
        scene.updateMatrixWorld(true)
        const feet = [joint('L_Foot'), joint('R_Foot')]
        run.minSpan = Math.min(run.minSpan, feet[0].distanceTo(feet[1]))
        for (let j = 0; j <= 1; j++) {
          const foot = feet[j]
          if (last) run.jump = Math.max(run.jump, foot.distanceTo(last[j]))
          if (i <= 20 && last) {
            if (foot.y > 0.126) run.lifted[j]++
            if (foot.distanceTo(last[j]) < 0.001) run.planted[j]++
          }
        }
        last = feet
      }
      run.settled = Math.max(...last.map((foot) => Math.abs(foot.y - 0.108)))
      runs.push(run)
    }
  }
  function checkDive(side, { id, track }, blade) {
    const update = side === 1 ? player : cpu
    const root = scene.children.filter((o) => o.isGroup)[side === 1 ? 0 : 1]
    const joint = (name) => root.getObjectByName('Bip01_' + name).getWorldPosition(v())
    const dir = handedness(id)
    const equipment = normalizeEquipment({ blade })
    const hit = { label: '倒地爆冲', time: 5, x: 0.41 * side * dir, y: 1.26, z: 1.64 * side, hand: 1, power: 1, top: 174 }
    const p = { x: 0, z: 2 * side, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0, swing: hit }
    const run = { side, id, blade, track, brace: 0, maxJump: 0, armReach: 0, minGap: 1, turn: 0, slip: 0, low: 0 }
    let angle = 0, planted, palm
    let last
    for (let i = 0; i <= 155; i++) {
      // A point celebration must never steal the end of the stand-up.
      const reaction = i / 100 < diveTiming.ready && i >= 90
        ? { kind: 'match', age: (i - 90) / 100, duration: 1.8, side } : null
      const pointer = side === 1 && i / 100 < diveTiming.ready ? { x: 0.8, y: -0.75 } : null
      update(p, { ...hit, vz: -8 * side, vy: 0, z: hit.z - 8 * side * i / 100 }, 5 + i / 100, false, false,
        0, 0, 0, null, null, pointer, track, id, reaction, equipment)
      scene.updateMatrixWorld(true)
      const points = ['L_Hand', 'L_Forearm', 'L_Foot', 'L_Calf', 'R_Foot', 'R_Calf', 'Pelvis', 'R_Hand'].map(joint)
      if (last) for (const [j, point] of points.entries()) {
        const delta = point.distanceTo(last[j])
        if (delta > run.maxJump) {
          run.maxJump = delta
          run.jointIndex = j
          run.ms = i * 10
        }
      }
      if (points[0].y < 0.035 && points[6].y < 0.26) run.brace++
      const axis = v(1, 0, 0).applyQuaternion(root.quaternion)
      run.minGap = Math.min(run.minGap, points[4].clone().sub(points[2]).dot(axis) * dir)
      const yaw = Math.atan2(-axis.z * side * dir, axis.x * side)
      run.turn += Math.atan2(Math.sin(yaw - angle), Math.cos(yaw - angle))
      angle = yaw
      if (i === 30) run.landingAngle = run.turn
      if (i === 45) run.exitAngle = run.turn
      if (i >= 30 && i <= 40) {
        palm ??= points[0]
        run.palmSlip = Math.max(run.palmSlip ?? 0, points[0].distanceTo(palm))
      }
      if (i >= 56 && i / 100 <= diveTiming.rise) {
        planted ??= points[2]
        run.slip = Math.max(run.slip, points[2].distanceTo(planted))
        run.low = Math.max(run.low, points[6].y)
      }
      run.armReach = Math.max(run.armReach, points[0].distanceTo(joint('L_UpperArm')), points[7].distanceTo(joint('R_UpperArm')))
      if (i === 0) run.contact = contactPoint(root.getObjectByName('Racket'), 1, blade).distanceTo(v(hit.x, hit.y, hit.z))
      last = points
    }
    run.height = last[6].y
    return run
  }
  const dives = []
  for (const profile of Object.values(athletes))
    for (const blade of ['shake', 'jpen'])
      for (const side of [1, -1]) dives.push(checkDive(side, profile, blade))
  return { runs, dives }
}

// Track the solved eyes, including the left-handed reflection and the
// actual pivot. A quaternion comparison of just the endpoints misses a turn.
window.verifyEmoteCamera = () => {
  const camera = new T.PerspectiveCamera(67, 1.6, 0.03, 42)
  const ball = { x: 0, y: 1.1, z: 1, vz: 0, vy: 0 }
  const root = scene.children.find(node => node.isGroup)
  const head = root.getObjectByName('HeadCentre')
  const results = []
  for (const id of ['ma', 'dazuo']) {
    const p = { x: 0.3, z: 2, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0 }
    const sample = (t, first) => player(p, ball, t, first, false, 0, 0, 0, null, null, null, 1, id)
    for (const action of Object.values(emotes)) {
      let turn = 0, previous = 0, error = 0, rotationError = 0, depth = 0
      for (let i = 0; i < 60; i++) {
        const t = action.duration * i / 60
        p.emote = { id: action.id, age: t }
        camera.position.set(p.x, 1.55, p.z)
        camera.rotation.set(0, 0, 0)
        const view = sample(t, true)
        emoteCamera(camera, view)
        const direction = camera.getWorldDirection(v())
        const yaw = Math.atan2(-direction.x, -direction.z)
        turn += Math.atan2(Math.sin(yaw - previous), Math.cos(yaw - previous))
        previous = yaw
        depth = Math.min(depth, direction.y)
        if (view.weight === 1) {
          sample(t, false)
          error = Math.max(error, camera.position.distanceTo(head.localToWorld(v(0, 0.012, -0.066))))
          rotationError = Math.max(rotationError, camera.quaternion.angleTo(head.getWorldQuaternion(new T.Quaternion())))
        }
      }
      p.emote = null
      const cancelled = !sample(2.5, true)
      results.push({ id, action: action.id, turn, depth, error, rotationError, cancelled })
    }
  }
  return results
}
