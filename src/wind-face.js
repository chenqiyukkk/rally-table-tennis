import * as T from 'three'
import { form, sweep, combine } from './details.js'
import { mesh } from './arena.js'

const ink = 0x11172a, black = 0x0a1120, indigo = 0x222d48
const skin = 0xf5b489, amber = 0xffb540, brass = 0xff8038

// A sculpted jaw and cheeks. The eye and hair meshes are rigidly attached to
// the skull, while the tied hair behind the crown has a separate hinge.
function skull(head) {
  // Height, half width, depth to the brow, depth to the back of the skull.
  const rows = [
    [-108, 3, 56, -48], [-103, 22, 72, -30], [-89, 48, 81, 12],
    [-65, 71, 87, 48], [-35, 85, 91, 76], [-15, 88, 91, 96],
    [12, 89, 93, 104], [54, 86, 83, 101], [87, 70, 58, 78], [106, 22, 20, 36],
  ]
  const pos = [], uv = [], triangles = [], n = 36
  rows.forEach(([y, w, front, back], j) => {
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * i / n
      const cosine = Math.cos(a)
      const z = .5 * (back - front - (front + back) * Math.sign(cosine) * Math.abs(cosine) ** .75)
      pos.push(.001 * w * Math.sin(a), y * .001, z * .001)
      uv.push(i / n, j / rows.length)
      if (j) {
        const k = n * j + i, next = n * j + (i + 1) % n
        triangles.push(k - n, k, next, k - n, next, next - n)
      }
    }
  })
  const g = new T.BufferGeometry()
  g.setIndex(triangles)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  mesh(g, skin, head)
}

// All dimensions below are in millimetres. The same mesh is used in the
// gallery, at the far end of the table and in the post-match close-up.
export function windFace() {
  const head = new T.Group(), hair = new T.Group()
  const mm = x => x / 1000
  const shape = (col, center, dims, rot) => form(head, col, center.map(mm), dims.map(mm), rot)
  const strand = (color, path, size, object = head) =>
    sweep(object, color, path.map(p => p.map(mm)), size.map(mm), 7)
  skull(head)
  for (const s of [-1, 1]) {
    shape(skin, [s*85,-27,0], [15,26,13], [.16,0,-s*.18])
    shape(0xcb7756, [s*95,-27,-4], [6,16,8], [.3,0,0])
    shape(amber, [s*89,-47,-1], [5,6,5])
    const eye = [0, -.35*s, .14*s]
    shape(0xfff3dc, [s*35,-12,-86], [21,8.2,4.5], eye)
    shape(ink, [s*32,-12,-91], [8.7,9.7,3.8], eye)
    shape(0xd36312, [s*32,-13,-93.6], [6.4,6.6,2.3], eye)
    shape(black, [s*32,-11,-95.1], [3.8,5,1.8], eye)
    shape(0xfffcea, [s*32-2.2,-8.6,-97], [1.75,1.6,1.2])
    strand(black, [[s*13,-13,-92],[s*30,-6,-93],[s*46,-5,-85],[s*62,0,-71]], [.6,2.5,2.6,.15])
    strand(0xba613e, [[s*18,-17,-91],[s*34,-20,-87],[s*54,-14,-78]], [.4,1.25,.15])
    strand(ink, [[s*10,1,-94],[s*27,7,-94],[s*48,14,-84],[s*65,12,-69]], [2.1,4,3.7,.2])
    strand(indigo, [[s*61,75,-49],[s*79,40,-42],[s*84,1,-32],[s*81,-36,-36]], [22,19,11,.4])
    strand(ink, [[s*88,19,10],[s*88,7,36],[s*76,-22,62],[s*55,-70,77]], [14,16,13,.1])
  }
  // Bridge, light on the ridge, nose and lip line.
  strand(skin, [[0,5,-88],[0,-23,-92],[0,-39,-99],[0,-43,-90]], [5,5.3,7.8,5])
  strand(0xb8644d, [[-5,-41,-100],[0,-45,-101],[5,-40,-99]], [.2,1.9,.15])
  strand(0x622a2f, [[-20,-60,-86],[0,-62,-90],[13,-61,-89],[23,-58,-85]], [.2,1.5,1.25,.2])
  strand(0xdd805c, [[-8,-68,-87],[0,-69,-88],[9,-67,-86]], [.1,1.5,.15])
  shape(ink, [0,49,12], [98,80,104])
  shape(ink, [0,9,66], [84,83,53])
  // Swept cap, asymmetrical part and wind-combed strands tied high at the rear.
  for (let i = -5; i <= 5; i++) {
    const x = i * 16, edge = Math.abs(i) / 5
    const y = 132 - 51 * edge * edge
    const row = [[x,48 - edge*10,-80+edge*40], [x*.96-12,y-28,-56+edge*17],
      [x*.87-8,y,7], [x*.62,y-7,68],[x*.35,y-26,105]]
    strand(i%2 ? indigo : ink, row, [11,22,20,15,5])
    if (i%2) strand(0x445579, row.map(([a,b,c])=>[a,b+18,c-4]), [.1,1.8,3.4,1.7,.1])
  }
  for (const [x,dx,y,w] of [[-60,-17,-21,14],[-45,-12,8,16],[-19,-32,3,20],[1,-34,12,17],
    [19,-13,26,15],[34,27,5,17],[55,21,-12,17],[71,16,-24,13]]) {
    const z = .0055 * x * x
    const row = [[x*.78,107-z,0],[x,86-z,-71+z],[x+dx*.45,51-z*.4,-97+z],[x+dx,y,-106+z]]
    strand(x>0 ? indigo : ink, row, [6,w+3,w,.2])
    if (x === -19 || x === 34) strand(x < 0 ? brass : 0x435780,
      row.map(([a,b,c],i)=>[a-2,b+(i<2?9:0),c-[0,17,w,0][i]]), [.1,4.4,3.2,.15])
  }
  shape(amber, [0,108,95], [33,28,30])
  shape(0x127a7c, [0,110,110], [30,31,25])
  combine(head)
  hair.position.set(0,.111,.105)
  for(let i=-3;i<=3;i++) {
    const x = i*11
    strand(i%2 ? ink : indigo, [[0,0,0],[x*.65,30,38],[x,17,83],[x*1.4,-25,110],
      [x*1.3+14,-104+i*12,140-Math.abs(i)*7]], [13,19,20,14,.2], hair)
  }
  strand(brass, [[-17,5,0],[-37,36,43],[-45,14,96],[-53,-50,130],[-75,-91,169]], [5,6,6,4,.3],hair)
  combine(hair)
  hair.name = 'WindTail'
  head.add(hair)
  head.name = 'WindHead'
  head.animate = (time, speed, turn) => {
    hair.rotation.x = .065 * Math.sin(time*4.1) - .27*speed
    hair.rotation.y = .11 * Math.cos(time*3.8) + .38*turn
    hair.rotation.z = .07 * Math.sin(time*5.6) - .22*turn
  }
  return head
}
