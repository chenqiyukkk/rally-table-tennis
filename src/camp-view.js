import * as T from 'three'
import { box, material, mesh, shadow } from './arena.js'
import { H } from './physics.js'
import { outlet, zones } from './camp.js'
import { bullseye, coreRadius } from './precision.js'

// The nozzle pivots around the exit point used by the ball solver.
function makeMachine(parent) {
  const dark = material(0x14253c),
    steel = material(0x7a9db7),
    white = material(0xecf5ff)
  const lime = material(0xc9fa37, true)
  const machine = new T.Group(),
    head = new T.Group()
  parent.add(machine)
  machine.position.copy(outlet)
  machine.add(head)
  shadow(machine, 1.1, 0.85).position.set(0, 0.004 - outlet.y, -0.23)
  const stand = (top, bottom, h, mat, y) =>
    mesh(new T.CylinderGeometry(top, bottom, h, 32), mat, machine, 0, y, -0.24)
  stand(0.21, 0.27, 0.07, dark, 0.035 - outlet.y)
  stand(0.044, 0.055, 1.1, steel, 0.6 - outlet.y)
  stand(0.115, 0.073, 0.16, dark, -0.2)
  stand(0.081, 0.075, 0.21, steel, 0.15)
  stand(0.243, 0.077, 0.18, white, 0.29)
  stand(0.248, 0.248, 0.038, dark, 0.38)
  stand(0.25, 0.25, 0.014, lime, 0.4)
  const balls = new T.InstancedMesh(new T.SphereGeometry(0.022, 12, 9), white, 55)
  const matrix = new T.Matrix4()
  for (let i = 0; i < balls.count; i++) {
    const r = Math.sqrt(i) * 0.029
    balls.setMatrixAt(
      i,
      matrix.makeTranslation(r * Math.sin(i * 2.4), 0.46 - r * 0.25, r * Math.cos(i * 2.4) - 0.24),
    )
    if (i % 4 === 1) balls.setColorAt(i, new T.Color(0xffb52e))
    else balls.setColorAt(i, new T.Color(0xffffff))
  }
  machine.add(balls)
  box(machine, dark, 0, 0, -0.24, 0.34, 0.29, 0.23)
  for (const s of [-1, 1]) {
    box(machine, white, 0.17 * s, 0, -0.235, 0.075, 0.27, 0.25)
    box(machine, lime, 0.17 * s, 0.064, -0.105, 0.053, 0.026, 0.012)
    for (let i = 0; i < 3; i++) box(machine, dark, 0.17 * s, -0.012 - i * 0.028, -0.105, 0.041, 0.012, 0.012)
  }
  const nozzle = (r, depth, mat, z) => {
    const tube = mesh(new T.CylinderGeometry(r, r, depth, 32), mat, head, 0, 0, z)
    tube.rotation.x = Math.PI / 2
  }
  nozzle(0.103, 0.195, steel, -0.125)
  nozzle(0.108, 0.037, dark, -0.037)
  nozzle(0.09, 0.016, lime, -0.014)
  nozzle(0.067, 0.009, material(0x030913, true), -0.005)
  return (g) => {
    machine.visible = g.machine && !g.drill
    if (!machine.visible) return
    const { vx, vy, vz } = g.loaded
    head.rotation.set(-Math.atan2(vy, Math.hypot(vx, vz)), Math.atan2(vx, vz), 0, 'YXZ')
    lime.color.setHex(g.phase === 'play' && g.clock < 0.1 ? 0xffab25 : 0xc9fa37)
  }
}

export function makeCampView(scene) {
  const root = new T.Group()
  scene.add(root)
  const machine = makeMachine(root)
  const trail = new T.Group()
  trail.name = 'drillTrail'
  root.add(trail)
  const path = new T.Line(new T.BufferGeometry(), new T.LineDashedMaterial({
    color:0xb4faff, dashSize:.07, gapSize:.045, transparent:true, opacity:.93,
    depthTest:false, depthWrite:false,
  }))
  trail.add(path)
  const mark = (inner,outer,color,order) => {
    const marker = mesh(new T.RingGeometry(inner,outer,48),new T.MeshBasicMaterial({
      color, transparent:true, depthTest:false, depthWrite:false,
    }),trail)
    marker.rotation.x = -Math.PI / 2
    marker.renderOrder = order
    return marker
  }
  const rim=mark(.055,.12,0x092a4a,10)
  const ring=mark(.074,.106,0x89faff,11)
  let plotted
  const area = new T.Group()
  root.add(area)
  const ink = material(0xd2fc47, true)
  const fill = new T.MeshBasicMaterial({
    color: 0xd2fc47,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  })
  box(area, fill, 0, 0, 0, 1, 0.001, 1)
  for (const sign of [-1, 1]) {
    box(area, ink, sign * 0.485, 0, 0, 0.03, 0.002, 1)
    box(area, ink, 0, 0, sign * 0.475, 1, 0.002, 0.05)
  }
  const spot = mesh(new T.RingGeometry(0.035, 0.055, 32), material(0xffffff, true), root)
  spot.rotation.x = -Math.PI / 2
  const core = mesh(new T.RingGeometry(coreRadius - 0.018, coreRadius, 48), ink, root)
  core.rotation.x = -Math.PI / 2
  return (g) => {
    root.visible = !!g
    if (!g) return
    machine(g)
    trail.visible = !!g.drill && g.assist && g.phase === 'ready'
    if (trail.visible && plotted !== g.drill) {
      plotted = g.drill
      path.geometry.dispose()
      path.geometry = new T.BufferGeometry().setFromPoints(plotted.trail)
      path.computeLineDistances()
      ring.position.set(plotted.landing.x,H+.006,plotted.landing.z)
      rim.position.copy(ring.position)
    }
    area.visible = g.targeted
    if (area.visible) {
      const zone = zones[g.targetZone]
      area.position.set(zone.x, H + 0.003, -zone.z)
      area.scale.set(zone.width, 1, zone.depth)
    }
    core.visible = g.precision
    if (g.precision) {
      const { x, z } = bullseye(g.targetZone)
      core.position.set(x, H + 0.005, z)
    }
    spot.visible = !!g.spot
    if (g.spot) {
      spot.position.set(g.spot.x, H + 0.006, g.spot.z)
      spot.material.color.setHex(g.shots.at(-1)?.hit ? 0xffffff : 0xff9556)
    }
  }
}
