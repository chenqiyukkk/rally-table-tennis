import { Vector3, MathUtils } from 'three'

// Show the axes used to skin each player, including the unmodified
// reference model. These coordinates are the GLB's bind landmarks.
const links = [
  [0, 0, 0.936, 0],
  [1, 0, 1.414267, -0.014012],
  [3, 0, 1.646, -0.056],
  [4, -0.195594, 1.398267, -0.014012],
  [5, -0.364229, 1.206721, -0.012844],
  [5, -0.496787, 1.080719, -0.19982],
  [9, 0.195594, 1.398267, -0.014012],
  [10, 0.364229, 1.206721, -0.012844],
  [10, 0.496787, 1.080719, -0.19982],
  [6, -0.111536, 0.93417, 0.010514],
  [6, -0.152982, 0.504444, -0.031632],
  [7, -0.199521, 0.071054, -0.012009],
  [11, 0.111536, 0.93417, 0.010514],
  [11, 0.152982, 0.504444, -0.031632],
  [12, 0.199521, 0.071054, -0.012009],
]
const vector = () => new Vector3()
const points = Array.from({ length: links.length + 1 }, vector)
const line = (group, parts) =>
  group.setAttribute(
    'd',
    parts
      .map((chain) =>
        chain
          .map((j, index) => (index ? 'L' : 'M') + points[j].x.toFixed(1) + ' ' + points[j].y.toFixed(1))
          .join(''),
      )
      .join(''),
  )

export function freeHand(bat) {
  return bat.parent.children.find(
    (o) =>
      o.isGroup &&
      o.children.length >= 3 &&
      o.children.slice(0, 3).every((c) => c.isGroup && c.children[0]?.isMesh),
  )
}

export function createGuide(isNew) {
  const guide = document.getElementById(isNew ? 'currentRig' : 'referenceRig')
  const label = document.getElementById(isNew ? 'now' : 'old')
  const layers = guide.querySelectorAll('path')
  const readout = document.createElement('small')
  label.append(readout)
  const tip = vector(),
    forearm = vector()
  return (mesh, bat, lens, focus, x, y, w, h) => {
    guide.style.display = mesh ? 'block' : 'none'
    readout.hidden = !mesh
    if (!mesh) return
    guide.style.left = x + 'px'
    guide.style.top = y + 'px'
    guide.setAttribute('width', w)
    guide.setAttribute('height', h)
    for (const [i, [index, a, b, c]] of links.entries())
      points[i].set(a, b, c).applyMatrix4(mesh.skeleton.bones[index].matrixWorld)
    tip.set(0, 0, -1).transformDirection(freeHand(bat).matrixWorld)
    points[15].copy(points[5]).addScaledVector(tip, 0.128)
    const shoulder = (100 * points[3].distanceTo(points[6])).toFixed(1)
    const bend = Math.round(MathUtils.radToDeg(forearm.subVectors(points[5], points[4]).angleTo(tip)))
    readout.textContent = '肩距 ' + shoulder + ' cm　左腕偏角 ' + bend + '°'
    for (const p of points) {
      p.project(lens)
      p.x = ((p.x + 1) * w) / 2
      p.y = ((1 - p.y) * h) / 2
    }
    const main =
      focus === 'arm'
        ? [[3, 4, 5, 15]]
        : focus === 'legs'
          ? [
              [9, 0, 12],
              [9, 10, 11],
              [12, 13, 14],
            ]
          : [
              [0, 1, 2],
              [3, 1, 6],
              [9, 0, 12],
              [3, 4, 5, 15],
              [6, 7, 8],
              [9, 10, 11],
              [12, 13, 14],
            ]
    line(layers[0], main)
    line(layers[1], main)
    const dots = Array.from(new Set(main.flat()), (i) => [i, i])
    line(layers[2], dots)
    line(layers[3], dots)
  }
}
