import * as T from 'three'
import { styles } from '../src/motion.js'
import { makeAthlete } from '../src/athlete.js'
import { bladeCenter, wristOffset } from '../src/details.js'
import { trainingBall } from '../src/feedback.js'

const v = (...args) => new T.Vector3(...args)
// Measure the centre of a 40 mm ball tangent to the rubber, not a
// ball embedded halfway through the racket. Use world-space transforms.
const contactPoint = (bat,hand) => bat.localToWorld(v(0,bladeCenter,-hand*(.020+.007)))
const scene = new T.Scene()
const player = makeAthlete(scene, false)
const cpu = makeAthlete(scene, true)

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
        const center = contactPoint(bat,1)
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
            const center = j===0 ? contactPoint(bat,hand) : bat.localToWorld(v(0,bladeCenter,0))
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
      for (const hand of [1, -1])
        for (const top of [-116, 116]) {
          const hit = {
            x: style.offset,
            y: 1.135,
            z: 1.54,
            kind,
            hidden: kind===2 && track<0,
            headGap: .25,
            hand,
            top,
            side: kind === 2 ? 65 : -44,
            time: 1,
            power: 0.8,
          }
          const p = { x: 0, z: 2, vx: 0, vz: 0, phase: 0, grip: hand }
          const r = { track, kind, hand, top, length: 0, bend: 0, contact: 0 }
          let prev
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
            if (kind===0 || kind===2) {
              const across = bone('Foot').getWorldPosition(v()).sub(root.getObjectByName('Bip01_L_Foot').getWorldPosition(v()))
              const knees = bone('Calf').getWorldPosition(v()).sub(root.getObjectByName('Bip01_L_Calf').getWorldPosition(v()))
              if (across.length()<.35 || across.x<0 || knees.dot(across.normalize())<.09)
                throw new Error('Crossed stance '+[track,kind,hand,top,j])
            }
            const wrist = bone('Hand').getWorldPosition(v())
            const elbow = bone('Forearm').getWorldPosition(v())
            if (prev) {
              const jump = Math.round(elbow.distanceTo(prev) * 1000)
              if (jump > (r.jump ?? 0)) {
                r.jump = jump
                r.frame = j
              }
            }
            prev = elbow
            const center = j===0 ? contactPoint(bat,hand) : bat.localToWorld(v(0,bladeCenter,0))
            const bend = (wrist.clone().sub(elbow).angleTo(center.clone().sub(wrist)) * 180) / Math.PI
            if (bend > r.bend) r.bj = j
            r.bend = Math.max(r.bend, Math.round(bend))
            r.length = Math.max(
              r.length,
              Math.round((bone('Hand').position.length() + bone('Forearm').position.length()) * 1000),
            )
            if (!j) {
              r.contact = center.distanceTo(v(hit.x, hit.y, hit.z))
              r.normalY = v(0, 0, -hand).applyQuaternion(bat.quaternion).y
            }
            if (track === 1 && style.hand === hand && top === (kind % 2 ? 116 : -116)) {
              const index = [-53, -20, 0, 32].indexOf(j)
              if (index >= 0) draw(index, ball, 1, kind)
            }
          }
          results.push(r)
        }
  return results
}
