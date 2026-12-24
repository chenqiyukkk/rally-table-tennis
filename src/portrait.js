import * as T from 'three'
import { form, combine, sweep } from './details.js'
import { mesh } from './arena.js'
import { gojoPortrait } from './gojo-model.js'
import { windFace } from './wind-face.js'
import { sukunaHead } from './sukuna-head.js'

// The same head, kit and cuffs are used by the roster, portraits and both seats.
export const looks = {
  sukuna: { head: sukunaHead, kit: 0xf4ede7, trim: 0x242233, leftBand: true, rightBand: true },
  striker: { head: windFace, kit: 0x0b5860, trim: 0xffad43, leftBand: true, rightBand: true },
  gojo: { head: gojoPortrait, kit: 0x25233e, trim: 0x74d7ff },
  ma: { head: () => portrait(true), kit: 0x099df8, trim: 0x97fbff },
  fan: { head: () => portrait(false), kit: 0xff6238, trim: 0xffca63 },
  captain: { head: captainPortrait, kit: 0xe5143e, trim: 0xffc948, leftBand: true },
  waixie: { head: waixiePortrait, kit: 0x8245f8, trim: 0x43ffd2, leftBand: true, rightBand: true },
  heart: { head: heartPortrait, kit: 0xfa2820, trim: 0xffdfb5, leftBand: true, rightBand: true },
  gibbon: { head: gibbonPortrait, kit: 0x009f86, trim: 0xbaff60, rightBand: true },
  dazuo: { head: dazuoPortrait, kit: 0xffb61e, trim: 0x192d58, leftBand: true, rightBand: true },
  xiaozhan: { head: xiaozhanPortrait, kit: 0x6023bb, trim: 0xe085ff, leftBand: true, rightBand: true },
  liuge: { head: liugePortrait, kit: 0xc6ef54, trim: 0x075058, leftBand: true },
  manong: { head: manongPortrait, kit: 0xbd1736, trim: 0xffac36, leftBand: true, rightBand: true },
}

function manongPortrait() {
  const head = new T.Group()
  const steel = 0x272538, coal = 0x0c0c19, scarlet = 0xe12629, fire = 0xffa324
  form(head, 0xffebd9, [0, 0, 0], [0.108, 0.111, 0.102])
  form(head, coal, [0, 0.055, 0.025], [0.12, 0.091, 0.117])
  form(head, steel, [0, -0.009, 0.078], [0.101, 0.074, 0.065])
  // A central flame and two swept ridges give the hair a sharp silhouette.
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.031, h = 0.2 - Math.abs(i) * 0.018
    sweep(head, i % 2 ? coal : steel, [
      [x, 0.062, -0.058 + i * i * 0.004], [x, 0.104, -0.028],
      [x * 1.22, h - 0.05, 0.057], [x * 1.56, h - 0.03, 0.145],
    ], [0.025, 0.037, 0.032, 0.0005])
    if (Math.abs(i) < 2) sweep(head, i ? scarlet : fire, [
      [x, 0.051, -0.088], [x, 0.114, -0.07],
      [x * 1.21, h - 0.017, -0.002], [x * 1.47, h, 0.073],
    ], [0.018, 0.028, 0.017, 0.0005])
  }
  mesh(new T.CylinderGeometry(0.115, 0.118, 0.048, 48), coal, head, 0, 0.046, 0.001)
  for (const s of [-1, 1]) {
    // Gold brackets frame the centre of the black headband.
    sweep(head, fire, [[s * 0.011, 0.06, -0.117], [s * 0.029, 0.046, -0.115],
      [s * 0.011, 0.032, -0.118]], [0.003, 0.005, 0.003])
    sweep(head, scarlet, [[s * 0.05, 0.046, -0.106], [s * 0.103, 0.047, -0.058],
      [s * 0.117, 0.047, 0.011]], [0.001, 0.006, 0.007])
    // Lowered brows and a split, armoured jaw remain readable at match scale.
    form(head, coal, [s * 0.037, -0.009, -0.096], [0.035, 0.015, 0.006], [0, s * 0.34, s * 0.29])
    form(head, scarlet, [s * 0.036, -0.012, -0.102], [0.023, 0.008, 0.005], [0, s * 0.34, s * 0.29])
    form(head, fire, [s * 0.032, -0.013, -0.106], [0.005, 0.007, 0.002])
    sweep(head, coal, [[s * 0.009, -0.008, -0.106], [s * 0.039, 0.005, -0.097],
      [s * 0.082, 0.022, -0.069]], [0.007, 0.012, 0.002])
    sweep(head, steel, [[s * 0.096, 0.019, -0.039], [s * 0.081, -0.047, -0.047],
      [s * 0.044, -0.084, -0.057], [0, -0.102, -0.05]], [0.012, 0.024, 0.026, 0.016])
    sweep(head, scarlet, [[s * 0.087, -0.019, -0.066], [s * 0.065, -0.042, -0.075],
      [s * 0.039, -0.057, -0.083]], [0.007, 0.006, 0.001])
  }
  sweep(head, coal, [[-0.027, -0.063, -0.082], [0, -0.05, -0.094],
    [0.027, -0.063, -0.082]], [0.002, 0.005, 0.002])
  combine(head)
  return head
}

function liugePortrait() {
  const head = new T.Group()
  const ink = 0x092632, teal = 0x075058, lime = 0xc6ef54
  form(head, 0xf8fff4, [0, 0, 0], [0.095, 0.11, 0.097])
  form(head, ink, [0, 0.06, 0.019], [0.103, 0.079, 0.102])
  form(head, ink, [0, 0.003, 0.063], [0.089, 0.073, 0.055])
  // Sweep the crest past the nape so the two bright locks read from behind.
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.027, h = 0.161 - 0.006 * i * i
    sweep(head, i % 2 ? teal : 0x127479, [
      [x, 0.063, -0.066 + 0.005 * i * i], [x, h - 0.041, -0.034],
      [x * 1.06, h - 0.019, 0.045], [x * 1.3 + 0.026, h, 0.174 - 0.005 * i * i],
    ], [0.019, 0.027, 0.024, 0.0005])
    if (Math.abs(i) === 1) sweep(head, lime, [
      [x, 0.07, -0.082], [x, h - 0.024, -0.044],
      [x * 1.05, h + 0.001, 0.04], [x * 1.3 + 0.024, h, 0.165],
    ], [0.004, 0.01, 0.011, 0.0005])
  }
  // A low, open-crown visor with a contrasting underbill.
  const band = mesh(new T.CylinderGeometry(0.107, 0.109, 0.041, 48), teal, head, 0, 0.044, 0.009)
  band.scale.z = 1.12
  form(head, ink, [0, 0.023, -0.093], [0.105, 0.009, 0.072], [-0.04, 0, 0])
  form(head, lime, [0, 0.028, -0.094], [0.106, 0.009, 0.073], [-0.04, 0, 0])
  for (let i = -1; i <= 1; i++) {
    form(head, lime, [i * 0.013, 0.049, -0.112], [0.004, 0.011, 0.003], [0, 0, 0.49])
  }
  for (const s of [-1, 1]) {
    form(head, ink, [s * 0.033, -0.01, -0.09], [0.007, 0.015, 0.006], [0, 0, -s * 0.29])
    form(head, teal, [s * 0.052, -0.03, -0.076], [0.014, 0.003, 0.004], [0, s * 0.59, s * 0.29])
  }
  combine(head)
  return head
}

function gibbonPortrait() {
  const head = new T.Group()
  const ink = 0x133336, mint = 0x46e3b6
  form(head, 0xf4fffa, [0, 0, 0], [0.094, 0.115, 0.096])
  form(head, ink, [0, 0.062, 0.023], [0.104, 0.082, 0.106])
  form(head, ink, [0, 0.008, 0.066], [0.09, 0.081, 0.057])
  // High knot and a lime tie, visible from both ends of the court.
  form(head, 0xbaff60, [0, 0.129, 0.065], [0.048, 0.021, 0.044])
  form(head, ink, [0, 0.166, 0.078], [0.062, 0.052, 0.062])
  for (const s of [-1, 1]) {
    form(head, ink, [s * 0.033, -0.01, -0.089], [0.007, 0.014, 0.006], [0, 0, -s * 0.12])
    form(head, mint, [s * 0.05, -0.028, -0.079], [0.013, 0.004, 0.004], [0, s * 0.53, s * 0.25])
    for (let i = 0; i < 3; i++) {
      const x = s * (0.018 + i * 0.03)
      sweep(head, i === 1 ? 0x177669 : 0x20534b, [
        [x, 0.042, -0.09 + i * 0.015], [x, 0.097, -0.067 + i * 0.02],
        [x * 0.65, 0.134, 0.01], [x * 0.35, 0.14, 0.062],
      ], [0.017, 0.027, 0.017, 0.002])
    }
  }
  const band = mesh(new T.CylinderGeometry(0.104, 0.108, 0.034, 48), mint, head, 0, 0.035, 0)
  band.scale.z = 1.08
  form(head, ink, [0, 0.035, -0.115], [0.015, 0.01, 0.003])
  combine(head)
  return head
}

function dazuoPortrait() {
  const head = new T.Group()
  const ink = 0x101931, gold = 0xffb61e
  form(head, 0xfff9ef, [0, 0, 0], [0.098, 0.108, 0.097])
  form(head, ink, [0, 0.045, 0.028], [0.105, 0.084, 0.1])
  for (const s of [-1, 1]) {
    form(head, ink, [s * 0.034, -0.009, -0.09], [0.008, 0.015, 0.006], [0, 0, -s * 0.29])
    form(head, ink, [s * 0.089, 0.019, 0.002], [0.016, 0.04, 0.051])
  }
  // Backwards cap with a stitched centre seam and a split fringe.
  for (let i = -2; i <= 2; i++) {
    const x = 0.032 * i
    sweep(head, i % 2 ? ink : 0x25355b, [
      [x, 0.064, -0.054], [x - 0.004, 0.043, -0.083 + i * i * 0.006],
      [x + 0.025, i === 0 ? 0.004 : 0.017, -0.104 + i * i * 0.008],
    ], [0.025, 0.023, 0.001])
  }
  form(head, gold, [0, 0.072, 0.012], [0.118, 0.082, 0.122])
  form(head, ink, [0, 0.057, 0.117], [0.112, 0.012, 0.095], [-0.17, 0, 0])
  form(head, gold, [0, 0.064, 0.117], [0.113, 0.011, 0.096], [-0.17, 0, 0])
  form(head, ink, [0, 0.067, -0.108], [0.047, 0.032, 0.009])
  form(head, gold, [0, 0.046, -0.116], [0.055, 0.009, 0.004])
  form(head, ink, [0, 0.155, 0.012], [0.014, 0.007, 0.014])
  sweep(head, 0xffe083, [[0, 0.095, -0.105], [0, 0.142, -0.055], [0, 0.154, 0.012],
    [0, 0.142, 0.078], [0, 0.083, 0.133]], [0.003, 0.003, 0.003, 0.003, 0.003])
  combine(head)
  return head
}

function heartPortrait() {
  const head = new T.Group()
  const red = 0xe81021, shadow = 0xa80821, ember = 0xff5716, ink = 0x32102a
  form(head, 0xfff6ea, [0, 0, 0], [0.096, 0.111, 0.097])
  form(head, shadow, [0, 0.057, 0.021], [0.105, 0.077, 0.107])
  form(head, red, [0, 0.066, -0.038], [0.091, 0.05, 0.058])
  form(head, shadow, [0, 0.006, 0.071], [0.085, 0.07, 0.06])
  // Stagger the flame tips at the temples and nape so the crest reads from behind.
  for (let i = -3; i <= 3; i++) {
    const x = 0.026 * i, h = 0.19 - 0.0075 * i * i - 0.017 * Math.abs(i % 2)
    sweep(head, i % 2 ? shadow : red, [
      [x, 0.034, 0.057], [x * 1.12, 0.072, 0.091],
      [x * 1.27, h * 0.67, 0.123], [x * 1.54, h * 0.82, 0.151],
    ], [0.032, 0.035, 0.021, 0.0004])
    sweep(head, i % 2 ? red : 0xff3112, [
      [x, 0.049, -0.054 + 0.004 * i * i], [x * 1.05, 0.089, -0.02],
      [x * 1.34 - 0.012, h - 0.036, 0.012], [x * 1.46 + 0.015, h, 0.048],
    ], [0.021, 0.034, 0.021, 0.0004])
    if (i % 2 === 0) sweep(head, ember, [
      [x, 0.055, -0.091 + 0.003 * i * i], [x * 1.13, 0.092, -0.074],
      [x * 1.45 - 0.012, h - 0.022, -0.011],
    ], [0.016, 0.018, 0.0004])
  }
  const band = mesh(new T.CylinderGeometry(0.103, 0.109, 0.042, 48), 0xfff4da, head, 0, 0.036, 0)
  band.scale.z = 1.045
  for (const s of [-1, 1]) {
    form(head, red, [s * 0.006, 0.036, -0.112], [0.008, 0.014, 0.003], [-0.14, 0, -s * 0.64])
    form(head, ink, [s * 0.033, -0.009, -0.09], [0.0075, 0.014, 0.006], [0, 0, -s * 0.23])
    form(head, ember, [s * 0.05, -0.028, -0.078], [0.013, 0.004, 0.003], [0, s * 0.6, s * 0.27])
  }
  sweep(head, ink, [
    [-0.023, -0.033, -0.09], [-0.009, -0.043, -0.09],
    [0.008, -0.043, -0.09], [0.023, -0.03, -0.091],
  ], [0.001, 0.003, 0.003, 0.001])
  combine(head)
  return head
}

function xiaozhanPortrait() {
  const head = new T.Group()
  const ink = 0x100c29, plum = 0x33135b, purple = 0x6428bc, lilac = 0xd591ff
  form(head, 0xf5f3ff, [0, 0, 0], [0.099, 0.107, 0.097])
  form(head, plum, [0, 0.052, 0.015], [0.106, 0.079, 0.107])
  form(head, plum, [0, 0.067, -0.029], [0.101, 0.048, 0.063])
  form(head, ink, [0, 0.005, 0.064], [0.094, 0.081, 0.068])
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.026, y = 0.145 - i * i * 0.007
    sweep(head, i % 2 ? 0x451581 : purple, [
      [x, 0.047, -0.054 + i * i * 0.004], [x - 0.013, y - 0.036, -0.055],
      [x + 0.012, y, 0.027], [x + 0.029, y - 0.045, 0.124], [x + 0.043, y - 0.078, 0.159],
    ], [0.005, 0.03, 0.031, 0.022, 0.001])
  }
  // Wrap the smoked lenses around the cheeks. The glints rotate with the frame.
  const lens = new T.Shape()
  lens.moveTo(-0.04, 0.021)
  lens.lineTo(0.045, 0.029)
  lens.quadraticCurveTo(0.041, -0.028, 0.014, -0.029)
  lens.lineTo(-0.017, -0.029)
  lens.quadraticCurveTo(-0.036, -0.029, -0.04, 0.021)
  const glass = new T.ExtrudeGeometry(lens, {
    depth: 0.006, bevelSize: 0.002, bevelThickness: 0.001, bevelSegments: 2, curveSegments: 8,
  })
  form(head, ink, [0, 0.012, -0.107], [0.012, 0.006, 0.006])
  for (const s of [-1, 1]) {
    // Rotate the left lens about Y to mirror its outline without inverting normals.
    const shade = mesh(glass, 0x070e21, head, s * 0.05, -0.004, -0.09)
    shade.rotation.y = (s < 0 ? Math.PI : 0) - s * 0.36
    if (s < 0) shade.position.z += 0.006
    sweep(head, ink, [[0, 0.012, -0.107], [s * 0.049, 0.019, -0.095],
      [s * 0.094, 0.024, -0.073], [s * 0.106, 0.018, 0.042]], [0.006, 0.006, 0.007, 0.005])
    sweep(head, lilac, [[s * 0.095, 0.025, -0.079], [s * 0.108, 0.02, -0.03],
      [s * 0.111, 0.017, 0.025]], [0.003, 0.0035, 0.001])
    for (const offset of [0, 0.015]) {
      const x = s * 0.049 + offset
      const z = -0.095 + s * offset * 0.377
      sweep(head, offset ? lilac : 0x79d6ff, [
        [x - 0.011, 0.01, z - s * 0.004], [x, -0.006, z], [x + 0.011, -0.022, z + s * 0.004],
      ], offset ? [0.001, 0.0014, 0.001] : [0.002, 0.0035, 0.002])
    }
  }
  combine(head)
  return head
}

// Minimal stick-figure mask. The band makes pitch and head turns legible
// from behind, even when a serve hides the face.
export function portrait(ma, team = ma ? 0x009aed : 0xff5328) {
  const head = new T.Group()
  const w = ma ? 0.094 : 0.101,
    h = ma ? 0.112 : 0.106
  form(head, 0xf4f9ff, [0, 0, 0], [w, h, 0.097])
  const band = mesh(new T.CylinderGeometry(w * 0.93, w * 1.008, 0.03, 48), team, head, 0, 0.035, 0)
  band.scale.z = 0.097 / w
  const stripe = mesh(new T.CylinderGeometry(w * 0.925, w * 0.94, 0.004, 48), 0xffffff, head, 0, 0.047, 0)
  stripe.scale.z = 0.097 / w
  const details = new T.Group()
  for (const s of [-1, 1])
    form(
      details,
      0x061127,
      [s * 0.032, -0.008, -0.09],
      [0.007, 0.016, 0.006],
      [0, 0, -s * (ma ? 0.08 : 0.22)],
    )
  combine(details)
  head.add(details)
  return head
}

// Staggered curls keep the silhouette round in front, side and rear views.
// Merge the entire head once, so the curls cost no extra draws in play.
export function waixiePortrait() {
  const head = new T.Group()
  const mint = 0x43ffd2, ink = 0x161129
  form(head, 0xf8f9ff, [0, 0, 0], [0.099, 0.105, 0.097])
  form(head, ink, [0, 0.081, 0.023], [0.144, 0.093, 0.134])
  form(head, ink, [0, 0.019, 0.071], [0.105, 0.079, 0.061])
  const colors = [0x231839, 0x302052, 0x1d1636, 0x281d46]
  for (const [count, radius, y, size, offset] of [
    [15, 0.128, 0.066, 0.042, 0],
    [12, 0.104, 0.112, 0.046, 0.3],
    [7, 0.062, 0.146, 0.041, 0.6],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = offset + (i * 2 * Math.PI) / count
      const front = Math.cos(a)
      const r = size * (1 + 0.12 * Math.sin(7.7 * i + count))
      const pos = [radius * Math.sin(a), y + 0.022 * front + 0.006 * Math.sin(i * 2.6), 0.018 - radius * front]
      form(head, colors[(i + count) % colors.length], pos, [r, r * 0.93, r])
    }
  }
  form(head, 0x322054, [0.004, 0.152, 0.017], [0.051, 0.046, 0.05])
  const band = mesh(new T.CylinderGeometry(0.106, 0.109, 0.033, 48), mint, head, 0, 0.033, 0)
  band.scale.z = 1.045
  for (const s of [-1, 1]) {
    form(head, ink, [s * 0.034, -0.012, -0.09], [0.0076, 0.015, 0.006], [0, 0, -s * 0.17])
    form(head, 0x45238c, [s * 0.009, 0.033, -0.113], [0.005, 0.014, 0.003], [-0.11, 0, -0.51])
  }
  combine(head)
  return head
}

// A knotted headband and a swept crest give the captain a distinct
// silhouette even when the camera is behind the player.
export function captainPortrait() {
  const head = new T.Group()
  const red = 0xe5143e, gold = 0xffc948, ink = 0x10172b
  form(head, 0xf8faff, [0, 0, 0], [0.094, 0.112, 0.097])
  form(head, ink, [0, 0.056, 0.009], [0.098, 0.074, 0.099])
  form(head, ink, [0, 0.006, 0.06], [0.083, 0.075, 0.048])
  for (const s of [-1, 1]) {
    form(head, 0x071226, [s * 0.033, -0.012, -0.09], [0.0075, 0.016, 0.006], [0, 0, -s * 0.24])
    form(head, ink, [s * 0.085, 0.018, 0.006], [0.013, 0.042, 0.05])
    // Two gold strokes form the team insignia.
    form(head, gold, [s * 0.01, 0.038, -0.107], [0.014, 0.0045, 0.003], [-0.23, -s * 0.15, s * 0.5])
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 0.023, h = 0.143 - i * i * 0.004
    sweep(head, i % 2 ? ink : 0x1a2540, [
      [x, 0.065, -0.048], [x - 0.009, h - 0.04, -0.029],
      [x + 0.006, h - 0.013, 0.002], [x + 0.03, h, 0.02],
    ], [0.017, 0.026, 0.018, 0.0005])
  }
  for (const [y, r, height, color] of [[0.036, 0.103, 0.045, red], [0.018, 0.109, 0.005, gold]]) {
    const band = mesh(new T.CylinderGeometry(r - height * 0.14, r + height * 0.14, height, 48), color, head, 0, y, 0)
    band.scale.z = 1.04
  }
  form(head, red, [-0.04, 0.032, 0.098], [0.03, 0.023, 0.021])
  form(head, red, [-0.059, -0.008, 0.122], [0.012, 0.068, 0.007], [-0.48, 0.1, -0.4])
  form(head, 0xbc1032, [-0.026, 0.004, 0.143], [0.013, 0.059, 0.008], [-0.92, 0.4, 0.62])
  combine(head)
  return head
}
