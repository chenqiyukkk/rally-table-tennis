import { updateClothNormals } from './cloth-normals.js'
import * as T from 'three'
import { mesh } from './arena.js'
import { form, sweep, combine } from './details.js'

const v = () => new T.Vector3(), up = new T.Vector3(0, 1, 0)
const tau = Math.PI * 2, smooth = T.MathUtils.smoothstep
const navy = 0x121d34, jade = 0x087377, gold = 0xffb74a, silk = 0xd4f4e7
export const windSkin = 0xf5b789
let woven

// Pattern in unwrapped jacket space. The front lapels meet under the belt.
// The two halves of the sun and the swift meet at the rear seam.
function jacketPrint() {
  if (woven) return woven
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const c = canvas.getContext('2d')
  const field = c.createLinearGradient(0, 0, 0, 512)
  field.addColorStop(0, '#16253d')
  field.addColorStop(.42, '#07535e')
  field.addColorStop(1, '#12a399')
  c.fillStyle = field
  c.fillRect(0, 0, 1024, 512)
  const paint = (fill, path) => { c.fillStyle = fill; c.fill(new Path2D(path)) }
  c.lineWidth = 2
  c.strokeStyle = '#e7fff425'
  for (let y=100; y<510; y+=25) for (let x=-40; x<1090; x+=68) {
    c.beginPath()
    c.arc(x + (y%50 || 0), y, 33, Math.PI, Math.PI*2)
    c.stroke()
  }
  for (const x of [0,1024]) {
    c.save()
    c.translate(x, 174)
    c.fillStyle = '#ff9642'
    c.beginPath(); c.arc(0,0,87,0,tau); c.fill()
    c.lineWidth = 3
    c.strokeStyle = '#f8d98c'
    c.beginPath(); c.arc(0,0,94,0,tau); c.stroke()
    paint('#14253c','M-170 34 Q-85 31 -22 -1 L-8 -15 L36 -27 L28 -17 Q86 -87 165 -102 Q82 -45 54 12 L18 23 L-21 101 L-10 38 L-74 82 L-31 27 Z')
    paint('#ecfff3','M-168 26 Q-60 18 -29 -13 L-11 -26 L29 -31 L19 -23 Q82 -94 166 -114 Q81 -64 44 -1 L7 11 L-22 73 L-10 21 L-61 67 L-29 17 Z')
    paint('#ffd983','M-2 -19 L13 -22 L0 -14 Z')
    c.restore()
  }
  for(const x of [0,1024]) {
    c.save(); c.translate(x, 0); c.scale(x ? -1 : 1, 1)
    paint('#13243b','M126 0 L349 0 L437 247 L339 146 L288 341 L224 139 Z')
    paint('#0c8487','M165 0 L317 0 L282 200 L256 113 Z')
    paint('#a9f6db','M200 0 L280 0 L257 82 Z')
    paint('#ffb048','M145 0 L156 0 L280 138 Z')
    c.restore()
  }
  paint('#102035','M336 0 L677 0 L531 208 Z')
  paint('#e7f3dc','M399 0 L627 0 L520 148 Z')
  paint('#122134','M429 0 L596 0 L519 112 Z')
  paint('#edaa7e','M451 0 L569 0 L517 55 Z')
  paint('#ffd276','M501 79 L516 67 L530 79 L516 94 Z')
  paint('#11243f','M310 0 L403 0 Q451 88 601 223 L556 250 Z')
  paint('#ffd276','M391 0 L402 0 Q451 88 601 223 L587 227 Z')
  paint('#122039','M615 0 L693 0 Q539 179 409 389 L370 332 Q557 115 615 0')
  paint('#ffb64e','M615 0 L628 0 Q571 100 379 339 L370 332 Q557 115 615 0')
  for (const [y,h,col] of [[343,100,'#0e1629'],[347,5,'#f8d376'],[359,65,'#ab3822'],
    [362,49,'#ef602d'],[377,5,'#ffb84b'],[430,4,'#ffc74d'],[479,6,'#efc174']]) {
    c.fillStyle = col
    c.fillRect(0,y,1024,h)
  }
  paint('#ffce69','M474 389 L512 354 L550 389 L512 424 Z')
  paint('#122841','M486 389 L512 367 L538 389 L512 411 Z')
  paint('#73e8c7','M499 389 L512 377 L525 389 L512 401 Z')
  woven = new T.CanvasTexture(canvas)
  woven.colorSpace = T.SRGBColorSpace
  woven.anisotropy = 4
  return woven
}

// One dynamic buffer per piece. Each ring follows a bone or a blend of
// adjacent bones, so elbows and knees stay covered even at full flexion.
export function panel(root, name, material, rows, n, section) {
  const geo = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(rows.length * (n+1) * 3), 3)
  position.setUsage(T.DynamicDrawUsage)
  const index = [], uv = [], colors = [], dye = new T.Color()
  const grid = rows.map(([h,w,d,col], j) => {
    const points = []
    for (let i=0; i<=n; i++) {
      const angle = (i/n-.5)*tau, k = j*(n+1)+i
      const x = Math.sin(angle), z = -Math.cos(angle)
      const fold = .6*Math.cos(angle*6+h*4) + .38*Math.sin(angle*9-3*h)
      const ripple = .001*(w>100 ? 3.6 : 1.4)*fold
      const point = new T.Vector3(x*(w*.001+ripple),0,z*(d*.001+ripple))
      dye.setHex(col ?? 0xffffff)
      section?.(point, dye, h, x, z, angle)
      points.push(point)
      uv.push(i/n, (h+.166)/1.28)
      dye.multiplyScalar(1+.11*fold)
      colors.push(dye.r,dye.g,dye.b)
      if (i && j) index.push(k-n-2,k-1,k,k-n-2,k,k-n-1)
    }
    return points
  })
  geo.setIndex(index)
  geo.setAttribute('position',position)
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  const item = mesh(geo, material, root)
  item.name = name
  item.frustumCulled = false
  const at = v(), temp = v(), turn = new T.Quaternion()
  return (a,b,start,end,flare=0,phase=0) => {
    let k=0
    for (let j=0;j<rows.length;j++) {
      const h = rows[j][0]
      at.lerpVectors(a,b,h)
      turn.slerpQuaternions(start,end,smooth(h,0,1))
      for (let i=0;i<=n;i++) {
        temp.copy(grid[j][i])
        if (flare) {
          const edge = Math.max(0,h) ** 2
          temp.z += edge*(.022 + .018*Math.sin(phase+temp.x*15))
          temp.x += edge*flare
        }
        temp.applyQuaternion(turn).add(at)
        position.setXYZ(k++,temp.x,temp.y,temp.z)
      }
    }
    position.needsUpdate = true
    updateClothNormals(geo)
  }
}

const torso = [[-.166,156,121],[-.132,163,126],[-.062,168,128],[.035,159,117],
  [.077,158,114],[.089,161,116],[.155,151,109],[.24,151,109],[.275,159,115],
  [.37,165,119],[.52,180,123],[.68,194,127],[.79,203,132],[.925,218,123],
  [.995,203,104],[1.044,157,91],[1.10,84,76],[1.114,50,53]]
const neckline = [[-.24,68,64,windSkin],[.08,63,62,windSkin],[.42,53,53,windSkin],[.83,56,53,windSkin]]
const sleeve = [[-.226,12,13,navy],[-.18,58,60,jade],[-.055,81,82,jade],
  [.072,83,79,jade],[.19,83,82,jade],[.28,82,82,navy],[.31,82,82,gold],[.34,84,83,navy],
  [.46,83,82,navy],[.65,87,85,navy],[.78,92,88,jade],[.82,92,88,jade],
  [.831,92,88,gold],[.86,93,89,gold],[.87,93,89,navy],[.94,93,89,navy],[.943,52,51,navy]]
const upper = [[.22,59,57,navy],[.73,59,56,navy],[.94,54,51,navy],[1.1,39,38,navy]]
const forearm = [[-.13,28,28,navy],[-.065,48,46,navy],[.12,53,53,navy],[.16,54,54,gold],
  [.177,53,53,windSkin],[.3,51,50,windSkin],[.59,39,40,windSkin],[.691,35,36,windSkin],
  [.70,38,38,navy],[.74,39,39,navy],[.76,39,39,gold],[.79,39,39,jade],
  [.86,37,38,jade],[.88,37,38,gold],[.9,37,37,navy],[.96,34,34,navy],[.968,30,31,windSkin],[1.06,23,26,windSkin]]
const thigh = [[-.138,45,46,navy],[-.06,69,72,navy],[.19,82,83,navy],[.55,76,78,navy],
  [.8,73,74,navy],[.91,70,70,navy],[1.02,65,67,navy],[1.13,42,40,navy]]
const calf = [[-.105,36,40,navy],[.014,63,62,navy],[.2,65,64,navy],[.4,59,62,navy],
  [.57,45,47,navy],[.59,47,49,jade],[.7,46,46,jade],[.71,46,46,gold],
  [.737,44,45,gold],[.75,43,43,navy],[.96,40,40,navy],[1.04,41,41,navy]]
const skirt = [[-.095,86,91,navy],[.06,101,110,jade],[.25,109,114,jade],[.44,113,120,0x0d626a],
  [.58,116,123,0x0b5260],[.73,118,127,0x0c4757],[.89,123,131,0x12334a],
  [.93,125,131,gold],[.952,125,131,gold],[.964,125,131,navy],[1,126,132,navy],[1.004,92,96,navy]]

function racingShoe(root,s) {
  const shoe = new T.Group()
  shoe.name = 'WindShoe'
  root.add(shoe)
  form(shoe,navy,[0,-.044,-.056],[.065,.056,.139],[.12,0,0])
  form(shoe,0x071124,[0,-.081,-.06],[.069,.026,.148])
  form(shoe,silk,[0,-.069,-.06],[.071,.029,.15])
  form(shoe,jade,[0,-.055,-.1],[.068,.04,.105])
  form(shoe,navy,[0,-.039,.012],[.061,.054,.074])
  for (const side of [-1,1]) {
    const x = side*.064
    sweep(shoe,side===s?gold:silk,[[x*.84,-.063,-.162],[x,-.044,-.083],[x*.85,-.024,.031]],[.003,.012,.004])
  }
  for(let i=0;i<4;i++) {
    const y = -.01-.003*i, z = -.039-.021*i
    sweep(shoe, silk,[[-.031,y-.006,z],[0,y+.004,z-.008],[.031,y-.006,z]],[.003,.004,.003],6)
  }
  combine(shoe)
  return shoe
}

export function windKit(root, limbs, face) {
  const outfit = new T.Group(), suit = new T.Group()
  outfit.name = 'WindUniform'
  root.add(outfit)
  outfit.add(suit)
  const cloth = new T.MeshStandardMaterial({vertexColors:true, roughness:.83, side:T.DoubleSide})
  const print = cloth.clone()
  print.map = jacketPrint()
  const jacket = panel(suit, 'WindJacket', print, torso, 48, (p,d,h,x,z) => {
    p.y += .018*x*x*smooth(h,.64,.93)
    if (h>.37) p.z -= .014*(1-x*x)*smooth(h,.4,.81)
  })
  const neck = panel(suit,'WindNeck',cloth,neckline,20)
  const parts = limbs.map(limb => {
    const arm = new T.Group()
    outfit.add(arm)
    const seam = (p,d,h,x,z,a) => {
      if (z > -.38) p.y -= .119*h*Math.max(.0,z+.17)
      if (x*limb.s>.80 && h>.24 && h<.9) d.setHex(0x142942)
      if (x*limb.s>.98 && h>.36 && h<.9) d.setHex(gold)
      if (h>.42 && h<.9 && Math.sin(9*a+9*h)>.4) d.multiplyScalar(1.42)
    }
    return {
      limb, arm, trainer:limb.shoe.children[0], shoe:racingShoe(limb.shoe,limb.s),
      sleeve:panel(arm,'WindSleeve',cloth,sleeve,20),
      upper:panel(arm,'WindUpper',cloth,upper,16),
      forearm:panel(arm,'WindBracer',cloth,forearm,20),
      thigh:panel(suit,'WindTrouser',cloth,thigh,16),
      calf:panel(suit,'WindGaiter',cloth,calf,16),
      skirt:panel(suit,'WindPanel',cloth,skirt,24,seam),
    }
  })
  const axis=v(), direction=v(), headAt=v(), line=v()
  const waist=new T.Quaternion(), shoulders=new T.Quaternion(), neckQ=new T.Quaternion()
  const limbQ=new T.Quaternion(), hemQ=new T.Quaternion()
  const aim=(a,b)=>limbQ.setFromUnitVectors(up,axis.subVectors(a,b).normalize())
  return {
    outfit,
    show(enabled) {
      outfit.visible=enabled
      for (const part of parts) {
        part.trainer.visible=!enabled
        part.shoe.visible=enabled
      }
    },
    update(body,hipYaw,head,chest,t,first,speed,fall,turn) {
      face.animate(t,speed,turn)
      suit.visible=!first
      if(!first) {
        waist.setFromAxisAngle(up,hipYaw)
        axis.set(1,0,0).applyQuaternion(body.quaternion)
        direction.subVectors(limbs[1].shoulder.position,limbs[0].shoulder.position).normalize()
        shoulders.setFromUnitVectors(axis,direction).multiply(body.quaternion)
        neckQ.identity().slerp(head.quaternion,.54).premultiply(body.quaternion)
        jacket(body.position,chest,waist,shoulders)
        headAt.copy(head.position).applyQuaternion(body.quaternion).add(body.position)
        neck(chest,headAt,shoulders,neckQ)
      }
      for(const part of parts) {
        const {joints,s}=part.limb
        const {shoulder,elbow,wrist,hip,knee,ankle}=joints
        part.arm.visible=!first||s>0||part.limb.hand.visible
        if (part.arm.visible) {
          aim(shoulder,elbow)
          part.sleeve(shoulder,elbow,limbQ,limbQ)
          part.upper(shoulder,elbow,limbQ,limbQ)
          aim(elbow,wrist)
          part.forearm(elbow,wrist,limbQ,limbQ)
        }
        if(!first) {
          aim(hip,knee)
          part.thigh(hip,knee,limbQ,limbQ)
          line.lerpVectors(hip,knee,.79-.25*fall)
          hemQ.slerpQuaternions(waist,limbQ,.86)
          const trail=(s*.008-.026*turn+.011*speed*Math.sin(10*t+s))*(1-fall)
          part.skirt(hip,line,hemQ,limbQ,trail,t*3+s)
          aim(knee,ankle)
          part.calf(knee,ankle,limbQ,limbQ)
        }
      }
    },
  }
}
