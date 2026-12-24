import * as T from 'three'
import { mesh } from './arena.js'
import { combine, form, sweep } from './details.js'

const skin = 0xf3c3a3, ink = 0x201b27
let faceMap
// The centre meridian is the bridge of the nose. Keep the ink in skull UVs
// so that both the eye slits and the jaw markings wrap around the temples.
function markings() {
  if (faceMap) return faceMap
  const canvas = document.createElement('canvas')
  canvas.width = 1536
  canvas.height = 640
  const c = canvas.getContext('2d')
  c.scale(1536 / 540, 640 / 240)
  c.translate(270, 120)
  c.fillStyle = '#f6c9aa'
  c.fillRect(-270,-120,540,240)
  const path = (d, color='#1a1521') => {
    c.fillStyle = color
    c.fill(new Path2D(d))
  }
  for (const s of [-1,1]) {
    c.save()
    c.scale(s,1)
    path('M0 -120 H270 V120 H114 L87 69 96 42 103 -12 84 -48 41 -61 0 -56Z','#ca8a79')
    path('M0 -120 H270 V120 H171 L123 22 103 -3 85 -36 62 -60 0 -60Z','#29202c')
    path('M2 -54 L8 -35 4 -19 0 -28Z')
    path('M14 -51 L25 -27 17 -29 10 -14 13 -34 19 -33Z')
    path('M10 0 Q36 -19 79 -10 L46 -9 18 0Z','#ad6e65')
    path('M7 -4 Q36 -18 84 -24 L61 -17 22 -7Z')
    path('M13 11 Q34 4 72 -2 L59 16 Q35 24 13 11Z','#e7a593')
    path('M16 8 Q39 3 68 2 Q51 21 16 8Z','#fffbec')
    path('M30 6 Q37 22 48 4Z','#a42030')
    path('M35 6 L39 13 42 5Z')
    path('M11 10 Q24 3 72 0 L66 5 Q33 5 11 10Z')
    path('M21 13 Q44 24 68 7 Q47 21 21 13Z')
    path('M45 23 L76 11 70 18 86 17 64 24 69 19Z')
    path('M73 32 L99 14 89 29 108 22 104 64 30 103 80 69 98 60 100 32 80 38 86 29Z')
    path('M0 21 L16 28 5 29 5 48 0 52Z')
    path('M8 88 L15 91 12 114 8 110Z')
    c.restore()
  }
  path('M-21 71 Q-3 65 23 69 L28 67 23 72 Q0 69 -21 73Z')
  path('M-10 79 L9 78 3 82Z','#a76254')
  path('M-7 50 L0 54 10 49 1 56Z','#8f4a44')
  faceMap = new T.CanvasTexture(canvas)
  faceMap.colorSpace = T.SRGBColorSpace
  faceMap.anisotropy = 4
  return faceMap
}

function face(head) {
  // Sculpt in horizontal sections (millimetres), narrowing at the chin.
  const rows = [
    [-117,9,63,-50,0],[-111,26,73,-28,0],[-93,49,82,13,0],[-77,64,87,41,0],
    [-66,71,88,53,1],[-54,77,88,66,4],[-47,81,89,71,18],[-35,84,90,79,11],
    [-21,86,90,90,7],[-8,87,89,98,5],[3,87,93,103,2],[23,88,92,106,0],
    [55,84,86,99,0],[78,76,71,80,0],[103,45,42,51,0],[113,1,1,1,0],
  ]
  const xyz=[], uv=[], idx=[], n=96
  rows.forEach(([y,w,f,b,nose],j)=>{
    for(let i=0;i<=n;i++) {
      const a=(i/n-.5)*Math.PI*2, k=j*(n+1)+i
      const x=w*Math.sin(a), cos=Math.cos(a)
      const z=(b-f-(b+f)*Math.sign(cos)*Math.abs(cos)**.74)/2-nose*Math.exp(-72*a*a)
      xyz.push(x/1000,y/1000,z/1000)
      uv.push(i/n, (y+120)/240)
      if(i&&j)idx.push(k-n-2,k-1,k,k-n-2,k,k-n-1)
    }
  })
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.computeVertexNormals()
  const mat=new T.MeshStandardMaterial({map:markings(),roughness:.88})
  mesh(g,mat,head).name='SukunaFace'
}

// Each lock has a broad ridged root, a curved spine and a pointed tip.
// Multiple staggered rings sweep from the forehead up and away from the face.
function crown(head) {
  const xyz=[], colors=[], idx=[]
  const rose = new T.Color()
  function lock(start,mid,end,width,color) {
    const curve=new T.QuadraticBezierCurve3(start,mid,end)
    const side=new T.Vector3().crossVectors(curve.getTangent(.4),new T.Vector3(0,0,1))
    if(side.lengthSq()<.04)side.set(1,0,0)
    side.normalize()
    const normal = new T.Vector3()
    for(let j=0;j<=6;j++){
      const t=j/6, p=curve.getPoint(t), r=width*[.64,1,.97,.78,.52,.23,.009][j]
      normal.crossVectors(side,curve.getTangent(t)).normalize()
      for(let i=0;i<7;i++){
        const a=i*Math.PI*2/7,k=xyz.length/3
        const v=p.clone().addScaledVector(side,r*Math.cos(a)).addScaledVector(normal,r*.73*Math.sin(a))
        xyz.push(v.x/1000,v.y/1000,v.z/1000)
        rose.setHex(color).multiplyScalar([.52,.74,1.01,1.09,1.03,.89,.78][j]*(i===4?.66:1))
        colors.push(rose.r,rose.g,rose.b)
        if(j) {
          const l=i===6?k-6:k+1
          idx.push(k-7,l-7,k,k,l-7,l)
        }
      }
    }
  }
  const vec=(...p)=>new T.Vector3(...p)
  for(let j=0;j<3;j++){
    const count=[17,14,10][j]
    for(let i=0;i<count;i++) {
      const a=(i+.42*j)*2*Math.PI/count, x=Math.sin(a), z=-Math.cos(a)
      const front=Math.max(0,-z), lift=10*Math.sin(37*i+11*j)
      const r=[67,54,35][j], h=[35,58,79][j]-z*11
      const spread=[140,131,101][j]+7*Math.cos(3.3*i+j)
      lock(vec(x*r,h,z*r+9),vec(x*(r+30)+5,h+12+j*13,z*(r+29)+9),
        vec(x*spread+6+11*Math.cos(i*4),h+12+j*17+front*31+lift,z*spread+14+j*18+front*96),
        [27,30,30][j],[0xb65e68,0xdb8484,0xed9b94,0xcc7178][(i+j)%4])
    }
  }
  for(let i=-4;i<=4;i++){
    const x=i*15, edge=Math.abs(i)/4
    lock(vec(x*.83,48-edge*10,-81+edge*13),vec(x*1.42+7,102-edge*21,-104+edge*21),
      vec(x*1.94+18,145-edge*57+9*Math.sin(i*8),-2+edge*17),15,i%2?0xdc8585:0xf19d94)
  }
  // Fan the lower locks down over the undercut, including the centre nape.
  for(let i=-5;i<=5;i++){
    const x=i*15, d=Math.abs(i)/5, s=i<0?-1:1
    lock(vec(x*.69,72,72-d*20),vec(x*1.09+5,43,127-d*46),
      vec(x*1.37+12*s,6+15*d+7*Math.sin(i*5),126-53*d),19,i%2?0xbd6770:0xd37a7b)
    lock(vec(x*.63,98,41),vec(x,91,114-d*22),
      vec(x*1.31-16*s,45+7*Math.cos(i*4),145-d*45),21,i%2?0xd37a7b:0xe9918e)
  }
  const g=new T.BufferGeometry()
  g.setIndex(idx)
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.computeVertexNormals()
  mesh(g,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.85}),head).name='SukunaLocks'
}

export function sukunaHead() {
  const head=new T.Group()
  head.name='SukunaHead'
  for(const s of [-1,1]) {
    form(head,skin,[s*.085,-.022,0],[.015,.027,.014],[.18,0,-s*.21])
    form(head,0xb86c5a,[s*.095,-.022,-.007],[.005,.017,.007])
    sweep(head,ink,[[s*.068,.055,-.044],[s*.082,.016,-.036],[s*.084,-.027,-.028]],[.019,.01,.0002])
  }
  form(head,ink,[0,.022,.04],[.095,.094,.082])
  form(head,ink,[0,-.003,.066],[.081,.079,.051])
  form(head,0xb3646c,[0,.064,.022],[.099,.054,.101])
  combine(head)
  face(head)
  crown(head)
  return head
}
