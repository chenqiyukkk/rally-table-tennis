import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { H, L, W, NET } from './physics.js'

export const PI = Math.PI
export const material = (color, basic = false) =>
  basic ? new T.MeshBasicMaterial({ color }) : new T.MeshStandardMaterial({ color, roughness: 0.8 })
export function mesh(g, m, parent, x = 0, y = 0, z = 0) {
  const o = new T.Mesh(g, m.isMaterial ? m : material(m))
  parent.add(o)
  o.position.set(x, y, z)
  return o
}
const cube = new T.BoxGeometry()
export function box(p, m, x, y, z, w, h, d) {
  const o = mesh(cube, m, p, x, y, z)
  o.scale.set(w, h, d)
  return o
}
export function texture(w, h, draw, repeat = false) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping
  return tex
}
export function decal(parent, map, x, y, z, w, h, floor = false, opacity = 1) {
  const o = mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false }),
    parent,
    x,
    y,
    z,
  )
  if (floor) o.rotation.x = -PI / 2
  return o
}
export function word(ctx, x, y, size, color = '#fff', name = 'RALLY') {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 100, size / 100)
  ctx.transform(1, 0, -0.26, 1, 0, 0)
  ctx.fillStyle = color
  ctx.font = '1000 102px "Arial Black",Arial'
  ctx.textBaseline = 'middle'
  const w = ctx.measureText(name).width
  ctx.translate(-(w + 141) / 2, 0)
  for (let i = 0; i < 3; i++) {
    ctx.fillRect(33 * i, 36 - i * 19 - 36, 24, 36 + i * 19)
  }
  ctx.fillText(name, 119, 5)
  ctx.restore()
}
let radial
export function shadow(parent, w, h, opacity = 0.7) {
  radial ??= texture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#000')
    g.addColorStop(0.46, '#0008')
    g.addColorStop(1, '#0000')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  return decal(parent, radial, 0, 0.003, 0, w, h, true, opacity)
}
function batch(group) {
  const set = []
  group.updateMatrixWorld(true)
  for (const o of group.children) {
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    g.applyMatrix4(o.matrixWorld)
    const c = o.material.color,
      cols = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < cols.length; i += 3) c.toArray(cols, i)
    g.setAttribute('color', new T.BufferAttribute(cols, 3))
    set.push(g)
  }
  group.clear()
  mesh(mergeGeometries(set), new T.MeshStandardMaterial({ vertexColors: true }), group)
}
export function makeArena(scene) {
  scene.background = new T.Color(0x091523)
  scene.fog = new T.FogExp2(0x0a192b, 0.067)
  const solid = new T.Group()
  scene.add(solid)
  scene.add(new T.HemisphereLight(0xfffaff, 0xb2cadc, 1.52))
  const main = new T.DirectionalLight(0xfff5e9, 2.17)
  main.position.set(-3, 8, 4)
  scene.add(main)
  const rim = new T.DirectionalLight(0xc6e9ff, 2.45)
  rim.position.set(2, 4, -6)
  scene.add(rim)
  const floor = texture(2048, 2048, (c, w, h) => {
    const g = c.createRadialGradient(1024, 1010, 40, 1024, 1010, 1220)
    g.addColorStop(0, '#377786')
    g.addColorStop(0.44, '#275865')
    g.addColorStop(1, '#102734')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
    c.lineWidth = 2
    c.strokeStyle = '#c7fbff55'
    c.strokeRect(504, 260, 1040, 1528)
    c.strokeStyle = '#bdd9e711'
    c.lineWidth = 1
    for (let i = 0; i < 16; i++) {
      c.beginPath()
      c.moveTo(i * 128, 0)
      c.lineTo(i * 128, h)
      c.stroke()
    }
    for (let s of [-1, 1]) {
      c.save()
      c.translate(1024 + s * 347, 1024)
      c.rotate((s * PI) / 2)
      word(c, 0, 0, 62, '#c1e4e68c')
      c.restore()
      for (let i = 0; i < 5; i++) {
        c.save()
        c.translate(1024 + 498 * s, 1410 + i * 30)
        c.transform(1, 0, -0.45 * s, 1, 0, 0)
        c.fillStyle = '#c1e4e65a'
        c.fillRect(-35, 0, 70, 16)
        c.restore()
      }
    }
    const a = c.getImageData(0, 0, w, h)
    for (let i = 0; i < a.data.length; i += 4) {
      let b = (Math.random() - 0.5) * 9
      for (let k = 0; k < 3; k++) a.data[i + k] += b
    }
    c.putImageData(a, 0, 0)
  })
  const ground = mesh(new T.PlaneGeometry(14, 14), new T.MeshBasicMaterial({ map: floor }), scene)
  ground.rotation.x = -PI / 2
  shadow(scene, 3.7, 5.6, 0.68)
  const white = 0xe8fbff,
    steel = 0x132030,
    blue = 0x0a4d8b
  // Table with separate aprons, cross braces, locking casters and net clamps.
  box(solid, 0x0759ad, 0, H - 0.026, 0, 2 * W, 0.052, 2 * L)
  const logo = texture(768, 152, (c, w, h) => word(c, w / 2, h / 2, 140))
  for (const s of [-1, 1]) {
    box(solid, white, s * (W - 0.01), H + 0.0005, 0, 0.02, 0.001, L * 2)
    box(solid, white, 0, H + 0.0006, s * (L - 0.01), W * 2, 0.001, 0.02)
    box(solid, steel, 0, H - 0.078, s * (L - 0.03), W * 2 - 0.02, 0.07, 0.043)
    box(solid, steel, s * (W - 0.029), H - 0.077, 0, 0.044, 0.071, L * 2 - 0.025)
    box(solid, 0x2bb2f2, 0, H - 0.106, s * (L - 0.007), W * 2 - 0.02, 0.006, 0.002)
    box(solid, steel, 0, 0.195, s * 0.91, 1.27, 0.075, 0.065)
    for (const u of [-1, 1]) {
      const x = 0.58 * u,
        z = 0.91 * s
      box(solid, steel, x, 0.397, z, 0.077, 0.58, 0.078)
      box(solid, blue, x, 0.115, z, 0.085, 0.066, 0.084)
      box(solid, steel, x, 0.387, z - s * 0.181, 0.052, 0.628, 0.049).rotation.x = -0.61 * s
      mesh(new T.CylinderGeometry(0.055, 0.055, 0.047, 18), 0x0a1017, solid, x, 0.058, z).rotation.z = PI / 2
      shadow(scene, 0.48, 0.55, 0.92).position.set(x, 0.003, z)
    }
    box(solid, steel, s * (W + 0.05), 0.707, 0, 0.2, 0.036, 0.061)
    box(solid, steel, s * (W + 0.146), 0.813, 0, 0.024, 0.23, 0.031)
    box(solid, white, s * (W + 0.146), 0.925, 0, 0.025, 0.013, 0.032)
  }
  decal(scene, logo, 0, H - 0.076, L - 0.007, 0.217, 0.043)
  box(solid, white, 0, H + 0.0005, 0, 0.004, 0.001, 2 * L)
  const net = texture(
    512,
    64,
    (c, w, h) => {
      c.fillStyle = '#08192afb'
      for (let i = 0; i < w; i += 8) c.fillRect(i, 0, 2, h)
      for (let j = 0; j < h; j += 8) c.fillRect(0, j, w, 2)
    },
    true,
  )
  net.repeat.set(2.25, 1.5)
  const cloth = decal(scene, net, 0, H + 0.076, 0, 1.81, 0.151)
  cloth.material.side = T.DoubleSide
  box(solid, white, 0, NET - 0.007, 0, 1.816, 0.015, 0.008)
  box(solid, steel, 0, H + 0.004, 0, 1.81, 0.008, 0.005)
  // Court surrounds and advertising
  const ad = texture(1024, 256, (c, w, h) => {
    c.fillStyle = '#11273d'
    c.fillRect(0, 0, w, h)
    c.transform(1, 0, -0.45, 1, 0, 0)
    for (let i = 0; i < 6; i++) {
      c.fillStyle = ['#17334e', '#285071', '#286081', '#bbf544', '#193755', '#203e5e'][i]
      c.fillRect(50 + 49 * i, 0, 39, 260)
    }
    c.resetTransform()
    word(c, 676, 129, 110, '#e6eef7')
  })
  const ad2 = texture(1024, 256, (c, w, h) => {
    c.fillStyle = '#0b1c31'
    c.fillRect(0, 0, w, h)
    c.textAlign = 'center'
    c.font = 'italic 900 77px Arial'
    c.fillStyle = '#d7e7f5'
    c.fillText('TABLE TENNIS', 512, 152)
    c.fillStyle = '#c3fc44'
    c.fillRect(105, 99, 14, 55)
    c.fillRect(908, 99, 14, 55)
  })
  for (let i = -1; i <= 1; i++) {
    box(solid, 0x0a1623, i * 2.82, 0.345, -4.72, 2.815, 0.69, 0.07)
    decal(scene, i % 2 === 0 ? ad : ad2, i * 2.82, 0.345, -4.68, 2.78, 0.64)
  }
  for (let i = -2; i <= 1; i++) {
    for (let s of [-1, 1]) {
      box(solid, 0x0a1623, s * 4.24, 0.345, 1.82 + i * 2.6, 0.065, 0.69, 2.59)
      decal(scene, i % 2 === 0 ? ad : ad2, s * 4.2, 0.345, 1.82 + i * 2.6, 2.55, 0.64).rotation.y =
        (-s * PI) / 2
    }
  }
  // Tiered stands. Instancing keeps the spectators inexpensive.
  const crowd = new T.InstancedMesh(new T.IcosahedronGeometry(1, 0), new T.MeshLambertMaterial(), 4200)
  const dummy = new T.Object3D()
  let count = 0,
    seed = 19
  function rand() {
    seed = (seed * 16807) % 2147483647
    return seed / 2147483647
  }
  function instance(x, y, z, w, h, d, c) {
    dummy.position.set(x, y, z)
    dummy.scale.set(w, h, d)
    dummy.rotation.y = rand() * 3
    dummy.updateMatrix()
    crowd.setMatrixAt(count, dummy.matrix)
    crowd.setColorAt(count++, new T.Color(c))
  }
  const colors = [0x172438, 0x102339, 0x20314a, 0x263648, 0x142c4c, 0x42303c, 0x29435c, 0x162334]
  for (let j = 0; j < 9; j++) {
    const z = -6.5 - j * 0.82,
      y = 0.34 + j * 0.49
    box(solid, 0x071221, 0, y - 0.33, z, 30, 0.6, 0.86)
    for (let i = -22; i <= 22; i++) {
      const x = i * 0.6 + (j % 2) * 0.15
      if (Math.abs(i) % 10 === 5) {
        box(solid, 0x748caf, x, y, z + 0.38, 0.45, 0.024, 0.03)
        continue
      }
      instance(x, y + 0.29, z, 0.278, 0.4, 0.19, 0x112138)
      if (rand() < 0.16) continue
      const h = y + 0.7 + rand() * 0.22
      instance(x, h - 0.32, z + 0.1, 0.28, 0.34, 0.17, colors[Math.floor(rand() * colors.length)])
      instance(x, h, z + 0.13, 0.115, 0.155, 0.117, rand() < 0.5 ? 0x654d48 : 0x3d383e)
      instance(x, h + 0.077, z + 0.12, 0.126, 0.105, 0.129, 0x131420)
    }
  }
  crowd.count = count
  scene.add(crowd)
  const strip = material(0xc0e9ff, true)
  const glow = texture(128, 128, (c) => {
    let g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#d9faffee')
    g.addColorStop(0.14, '#68bdff77')
    g.addColorStop(1, '#3b9bff00')
    c.fillStyle = g
    c.fillRect(0, 0, 128, 128)
  })
  box(solid, 0x091423, 0, 2.55, -8.84, 29, 0.64, 0.3)
  box(scene, material(0x38a7f7, true), 0, 2.31, -8.68, 29, 0.026, 0.04)
  for (let i = -5; i <= 5; i++) {
    box(scene, strip, i * 2.6, 2.77, -8.68, 2.24, 0.032, 0.04)
    decal(scene, glow, i * 2.6, 2.77, -8.65, 4, 0.48, false, 0.7)
    decal(scene, logo, i * 2.6, 2.54, -8.68, 1.02, 0.21, false, 0.74)
  }
  for (let s of [-1, 1]) {
    box(solid, 0x0a172a, s * 6.2, 1.4, 0, 0.3, 3, 12)
    box(scene, strip, s * 6, 2, 0, 0.05, 0.05, 12)
    for (let i = 0; i < 7; i++) box(solid, 0x163653, s * 6, 1, -6 + i, 0.065, 2, 0.12)
  }
  // Overhead trusses and floodlights come into view on a high toss.
  box(solid, 0x0b1726, 0, 9.4, -2, 32, 0.2, 31)
  for (let j = -4; j <= 3; j++) {
    box(solid, 0x1d334a, 0, 8.74, j * 3, 32, 0.19, 0.18)
    box(solid, 0x132638, 0, 8.08, j * 3, 32, 0.13, 0.12)
    for (let i = -10; i < 10; i++)
      box(solid, 0x1a2d3c, i * 1.6, 8.41, j * 3, 1.74, 0.061, 0.061).rotation.z = i % 2 ? 0.39 : -0.39
    if (j < 2 && j >= -3)
      for (const x of [-6.5, -3.25, 3.25, 6.5]) {
        box(solid, 0x182a38, x, 7.96, j * 3, 1.65, 0.18, 0.47)
        box(scene, strip, x, 7.855, j * 3, 1.55, 0.03, 0.38)
        decal(scene, glow, x, 7.8, j * 3, 3.7, 2.6, true, 0.51).rotation.x = PI / 2
      }
  }
  for (let i = -4; i <= 4; i++) box(solid, 0x203549, i * 3.25, 8.98, 0, 0.18, 0.28, 31)
  batch(solid)
}
