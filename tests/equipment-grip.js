import * as T from 'three'
import { makeAthlete } from '../src/athlete.js'
import { athletes, handedness } from '../src/characters.js'
import { normalizeEquipment } from '../src/equipment.js'
import { createGrip } from '../src/details.js'
import { styles } from '../src/motion.js'
import { R } from '../src/physics.js'

const v = (...xyz) => new T.Vector3(...xyz)
const scene = new T.Scene()
const renderers = [makeAthlete(scene, false), makeAthlete(scene, true)]
const players = scene.children.filter((o) => o.isGroup)
const pen = normalizeEquipment({ blade: 'jpen', forehand: { color: '#ed3447' } })
const grip = createGrip(new T.Group(), null).equip(pen)
const profiles = Object.values(athletes)
const strokes = [
  ['正手攻球', 1, 0.5],
  ['正手弧圈', 1, 0.83],
  ['反手推挡', -1, 0.5],
  // Check Liu's attack path on every rig, independently of the gameplay unlock.
  ['直板反手攻', -1, 0.81],
  ['搓球', -1, 0.4],
  ['摆短', -1, 0.2],
  ['削球', -1, 0.7],
  ['正手挑打', 1, 0.6],
  ['扣杀', 1, 0.7],
  ['摆短', 1, 0.23],
  ['正手挡球', 1, 0.2],
  ['放高球', 1, 0.38],
]

function reviewSheets() {
  const renderer = new T.WebGLRenderer({ antialias: true })
  const width = 384, height = 320
  renderer.setSize(width, height)
  const camera = new T.OrthographicCamera(-0.78, 0.78, 0.65, -0.65, 0.01, 10)
  const sun = new T.DirectionalLight(0xffffff, 1.81)
  sun.position.set(2, 4, -2)
  const rim = new T.DirectionalLight(0xd9ecff, 1.66)
  rim.position.set(-1, 3, 2)
  const ball = new T.Mesh(new T.SphereGeometry(R, 24, 12), new T.MeshStandardMaterial({ color: 0xffcc46 }))
  scene.add(new T.HemisphereLight(0xfffaff, 0xb2cadc, 1.47), sun, rim, ball)
  const make = rows => {
    const canvas = document.createElement('canvas')
    canvas.width = width * 4
    canvas.height = height * rows
    return canvas.getContext('2d')
  }
  const poses = make(4), contacts = make(Math.ceil(profiles.length / 4) * 2)
  const draw = (target, row, col, title, hit, impact, angle) => {
    if (row < 0 || col < 0) return
    players[1].visible = false
    ball.visible = impact
    ball.position.set(hit.x, hit.y, hit.z)
    camera.position.set(angle, 1.49, -1.1)
    camera.lookAt(0, 1.19, 1.84)
    renderer.setClearColor((row + col) % 2 === 0 ? 0x203147 : 0x192b40)
    renderer.render(scene, camera)
    players[1].visible = true
    target.drawImage(renderer.domElement, width * col, height * row)
    target.fillStyle = '#ccf776'
    target.font = 'bold 15px "Microsoft YaHei", sans-serif'
    target.fillText(title, width * col + 12, height * row + 24)
  }
  return {
    frame(profile, stroke, frame, hit) {
      if (profiles[profile].id === 'liuge' && stroke < 4) {
        const col = [-15, 0, 12, 41].indexOf(frame)
        const title = hit.label + '   ·   ' + ['引拍', '触球', '随挥', '还原'][col]
        draw(poses, stroke, col, title, hit, frame === 0, 1.53)
      }
      if (!frame && (stroke === 0 || stroke === 2)) {
        const row = 2 * Math.floor(profile / 4) + stroke / 2
        draw(contacts, row, profile % 4, profiles[profile].name + '   ·   ' + hit.label, hit, true, 0.28)
      }
    },
    save() {
      return { poses: poses.canvas.toDataURL(), contacts: contacts.canvas.toDataURL() }
    },
  }
}

window.verifyEquipmentGrip = capture => {
  const sheets = capture ? reviewSheets() : null
  const runs = []
  for (const [i, update] of renderers.entries()) {
    const side = i ? -1 : 1
    const root = players[i]
    const bat = root.getObjectByName('Racket')
    const wrist = root.getObjectByName('Bip01_R_Hand')
    const elbow = root.getObjectByName('Bip01_R_Forearm')
    for (const [index, { id, track }] of profiles.entries()) {
      const dir = handedness(id)
      const draw = (p, ball, age, incoming, first = false) => {
        update(p, ball, 1 + age, first, false, 0, p.swing?.kind ?? 0, 0, null, incoming, null, track, id, null, pen)
        root.updateMatrixWorld(true)
      }
      function contact(hit, row) {
        const center = v(hit.x, hit.y, hit.z)
        const expected = bat.localToWorld(v(0, grip.bladeCenter, -grip.contactRadius))
        const normal = v(0, 0, -1).transformDirection(bat.matrixWorld)
        const ray = new T.Raycaster(center, normal.clone().negate())
        const surface = ray.intersectObject(bat)[0]
        row.impact = Math.max(row.impact, center.distanceTo(expected), Math.abs((surface?.distance ?? 0) - R))
        row.front = row.front && surface?.object.name === 'ForehandRubber' && !bat.getObjectByName('BackhandRubber')
        row.forward = Math.min(row.forward, -normal.z * side)
        row.tip = v(0, 1, 0).transformDirection(bat.matrixWorld).x * side * dir * hit.hand
      }
      const report = label => ({
        id, side, label, impact: 0, wristError: 0, jump: 0, turn: 0, forward: 1, front: true,
      })
      for (const [n, [label, hand, power]] of strokes.entries()) {
        const row = report(label)
        const hit = {
          label, hand, power, time: 1, x: (hand === 1 ? 0.44 : -0.16) * side * dir,
          y: 1.10, z: 1.59 * side, originX: 0, originZ: 2 * side,
        }
        const p = { x: 0, z: 2 * side, vx: 0, vz: 0, phase: 0, grip: hand }
        const ball = { ...hit, vy: 0, vz: -5 * side }
        let last
        for (let frame = -32; frame <= 46; frame++) {
          const age = frame / 100
          p.swing = frame < 0 ? null : hit
          p.wind = frame < 0 ? power * (frame + 32) / 32 : 0
          ball.vz = side * (frame < 0 ? 4 : -5)
          ball.z = hit.z + ball.vz * age
          draw(p, ball, age, frame < 0 ? { ...hit, age } : null)
          const w = wrist.getWorldPosition(v()), e = elbow.getWorldPosition(v()), q = bat.quaternion.clone()
          row.wristError = Math.max(row.wristError, w.distanceTo(bat.localToWorld(grip.wristOffset.clone())))
          if (last) {
            const step = Math.max(w.distanceTo(last.w), e.distanceTo(last.e))
            if (step > row.jump) Object.assign(row, { jump: step, jumpAt: frame })
            const angle = q.angleTo(last.q)
            if (angle > row.turn) Object.assign(row, { turn: angle, turnAt: frame })
          }
          if (!frame) contact(hit, row)
          if (frame === 12) row.finishRise = bat.localToWorld(v(0, grip.bladeCenter, 0)).y - hit.y
          if (side === 1) sheets?.frame(index, n, frame, hit)
          last = { w, e, q }
        }
        if (side === 1) {
          p.swing = hit
          draw(p, hit, 0, null, true)
          contact(hit, row)
          const pivot = root.getObjectByName('RightWrist').getWorldPosition(v())
          row.wristError = Math.max(row.wristError, pivot.distanceTo(bat.localToWorld(grip.wristOffset.clone())))
        }
        runs.push(row)
      }
      for (const [kind, style] of styles.entries()) for (const hand of [1, -1]) {
        const row = report(style.name + '/' + hand)
        const hit = {
          kind, hand, x: style.offset * dir * side, y: 1.135, z: 1.54 * side,
          time: 1, power: 0.6, top: 0, side: 0, vy: 0, vz: 0,
        }
        const p = { x: 0, z: 2 * side, vx: 0, vz: 0, phase: 0, grip: hand, swing: hit }
        for (const top of [0, -135, 135]) {
          hit.top = top
          hit.side = top * 0.5
          draw(p, hit, 0, null)
          row.wristError = Math.max(row.wristError, wrist.getWorldPosition(v()).distanceTo(bat.localToWorld(grip.wristOffset.clone())))
          contact(hit, row)
        }
        runs.push(row)
      }
    }
  }
  return { runs, screens: sheets?.save() }
}
