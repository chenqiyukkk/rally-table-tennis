import { updateClothNormals } from './cloth-normals.js'
import * as T from 'three'
import { mesh, texture } from './arena.js'
import { form, combine, sweep } from './details.js'
import { panel } from './wind-kit.js'

const silk=0xf3e8e1, night=0x262437, cuff=0x191825, shade=0xa398a8
export const sukunaSkin=0xf3c3a3
const up=new T.Vector3(0,1,0), vec=()=>new T.Vector3(), smooth=T.MathUtils.smoothstep
let wrap, drape
function fabric() {
  wrap ??= texture(1024,512,c=>{
    c.fillStyle='#f5ebe4'
    c.fillRect(0,0,1024,512)
    const fill=(d,color)=>{ c.fillStyle=color; c.fill(new Path2D(d)) }
    for(const x of [0,1024]){
      c.save()
      c.translate(x,0)
      c.scale(x? -1:1,1)
      fill('M0 0L138 0L0 92Z M6 216L119 63L92 134Z M6 273L116 182L57 251Z M0 342L41 287L143 340L60 325Z M194 58L160 316L130 267Z M284 74L338 273L314 224Z M460 337L338 241L381 301Z','#b8aaba')
      fill('M148 364L183 145L172 299Z M288 42L332 153L302 94Z M492 292L371 353L421 344Z','#968da1')
      c.restore()
    }
    c.fillStyle='#a798a4';c.fillRect(0,0,1,345)
    fill('M430 0L612 0L518 195Z','#1e1b2b')
    fill('M443 0L587 0L511 98Z','#edbd9c')
    fill('M390 0L441 0L538 171L515 214Z','#282642')
    fill('M589 0L642 0L450 353L409 353Z','#19182b')
    fill('M591 0L637 0L447 353L414 353Z','#302f53')
    fill('M418 352L442 352L444 512L416 512Z','#26233f')
    c.fillStyle='#171624';c.fillRect(0,340,1024,87)
    c.fillStyle='#32314b';c.fillRect(0,345,1024,77)
    c.lineWidth=2.2;c.strokeStyle='#e9dcd3'
    c.beginPath()
    for(let x=0;x<1024;x+=64) {
      c.moveTo(x,383);c.lineTo(x+32,352);c.lineTo(x+64,383);c.lineTo(x+32,415);c.closePath()
    }
    c.moveTo(0,383);c.lineTo(1024,383);c.stroke()
    for(const x of [0,1024]){
      c.fillStyle='#252339';c.fillRect(x-38,340,76,87)
      c.stroke(new Path2D('M'+x+' 357 l22 26 -22 26 -22 -26Z'))
    }
  })
  drape ??= texture(1024,512,c=>{
    c.fillStyle='#f3e8e1'; c.fillRect(0,0,1024,512)
    for(let i=0;i<2;i++){
      c.save();c.translate(i*512,0)
      c.fillStyle='#b0a3b0'
      c.fill(new Path2D('M124 5L295 198L199 86Z M322 0L159 364L234 250Z M403 37L320 512L357 512Z M84 512L138 67L115 512Z M214 300L273 512L262 378Z'))
      c.fillStyle='#90869b';c.fillRect(0,505,512,7)
      if(!i){
        c.fillStyle='#2d2a49';c.fill(new Path2D('M158 0L181 0L213 512L184 512Z'))
      }else{
        c.fillStyle='#b5a5b1';c.fillRect(256,0,1,512)
      }
      c.restore()
    }
  })
  wrap.offset.x=1
  wrap.repeat.x=-1
  wrap.anisotropy=drape.anisotropy=4
}
const torso=[[-.166,162,124],[-.07,159,125],[.042,153,115],[.055,162,122],
  [.185,161,121],[.202,155,116],[.224,176,134],[.31,168,128],[.51,180,129],
  [.74,195,137],[.9,221,129],[.99,212,108],[1.055,153,85],[1.114,65,59]]
const scarf=[[-.46,91,100,night],[-.30,143,144,cuff],[-.16,162,143,0x343144],
  [-.04,155,128,0x201e2c],[.09,147,123,cuff],[.15,152,127,0x444052],
  [.32,137,108,0x302d3f],[.39,115,107,cuff],[.47,126,112,0x3b3849],
  [.61,109,104,night],[.64,72,75,cuff],[.39,56,54,cuff]]
const sleeve=[[-.28,0,0,silk],[-.22,64,65,silk],[-.06,88,89,silk],[.11,91,87,silk],
  [.39,91,89,silk],[.72,102,102,silk],[.92,110,107,silk],[.956,111,108,shade],
  [.965,112,109,silk],[1.045,114,111,silk],[1.052,112,109,night],[1.055,48,47,shade]]
const forearm=[[-.18,32,34],[-.07,50,49],[.19,52,52],[.53,42,41],[.682,35,36],
  [.689,36,37,cuff],[.741,35,36,cuff],[.749,35,36],[.773,34,35],[.78,35,36,cuff],
  [.831,33,34,cuff],[.84,32,33],[.97,29,29],[1.06,24,25]].map(([h,x,z,c])=>[h,x,z,c??sukunaSkin])
const calf=[[-.08,22,21,cuff],[.05,53,54,night],[.29,64,63,0x312d43],[.58,59,62,night],
  [.76,56,57,night],[.80,61,62,0x373247],[.88,52,54,cuff],[.95,57,56,night],[1.08,45,49,cuff]]

function sneaker(parent) {
  const shoe=new T.Group()
  shoe.name='SukunaShoe'
  parent.add(shoe)
  form(shoe,0x171623,[0,-.084,-.066],[.071,.024,.153])
  form(shoe,0xefdacb,[0,-.076,-.066],[.072,.029,.154])
  form(shoe,0x33303e,[0,-.046,-.064],[.069,.057,.15],[.11,0,0])
  form(shoe,0x262532,[0,-.02,.005],[.064,.057,.078])
  form(shoe,0x272531,[0,-.052,-.145],[.064,.034,.065])
  for(let i=0;i<5;i++) {
    const z=-.052-.017*i,y=-.005-.004*i
    sweep(shoe,0x635768,[[-.035,y,z],[0,y+.009,z-.009],[.035,y,z]],[.002,.003,.002],6)
  }
  combine(shoe)
  return shoe
}

// Two continuous pieces span the stance. Each lateral edge follows its own
// knee and shin below the slits. The waist stays rigidly under the sash.
function hem(parent,limbs) {
  const n=32, rows=12, indices=[], uv=[]
  const geo=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(2*(n+1)*(rows+1)*3),3)
  pos.setUsage(T.DynamicDrawUsage)
  for(let side=0;side<2;side++)for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
    const k=uv.length/2
    uv.push((side?1+i/n:1-i/n)*.5,1-j/rows)
    if(i&&j)indices.push(k-n-2,k-1,k,k-n-2,k,k-n-1)
  }
  geo.setIndex(indices)
  geo.setAttribute('position',pos)
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  const skirt=mesh(geo,new T.MeshStandardMaterial({map:drape,side:T.DoubleSide,roughness:.95}),parent)
  skirt.name='SukunaHem'
  skirt.frustumCulled=false
  const legs=[vec(),vec()],p=vec(),base=vec(),local=vec()
  return (origin,waist,t,speed,fall,turn)=>{
    let k=0
    for(let side=0;side<2;side++) for(let j=0;j<=rows;j++){
      const h=j/rows, weight=smooth(h,0,.32), slit=smooth(h,.43,1)
      for(let l=0;l<2;l++){
        const {hip,knee,ankle}=limbs[l].joints
        const joint=h*(1.36-.25*fall)
        if(joint<=1)legs[l].lerpVectors(hip,knee,joint)
        else legs[l].lerpVectors(knee,ankle,joint-1)
      }
      for(let i=0;i<=n;i++){
        const a=(i/n-.5+side)*Math.PI, x=Math.sin(a), z=-Math.cos(a)
        const fold=.007*Math.cos(a*11+h*3)+.004*Math.sin(a*6-h*4)
        const end=Math.abs(x)**5
        base.set(x*(.157+.22*h),.05-.61*h,z*(.119+.20*h)).applyQuaternion(waist).add(origin)
        p.lerpVectors(legs[0],legs[1],.5+.5*x)
        local.set(x*(.105+.014*h+fold),slit*(.043*end+.008*Math.sin(a*7+t*3)),
          z*(.165+fold)+slit*end*(side?1:-1)*.078)
        local.applyQuaternion(waist)
        p.add(local)
        p.x+=slit*(.014*speed*Math.sin(8*t+a)-.026*turn)
        p.z+=slit*(.019+.014*Math.sin(t*3+a*4))
        p.lerp(base,1-weight)
        pos.setXYZ(k++,p.x,p.y,p.z)
      }
    }
    pos.needsUpdate=true
    updateClothNormals(geo)
  }
}

function handSeal(suit) {
  const hands=new T.Group()
  hands.name='SukunaSeal'
  suit.add(hands)
  for(const s of [-1,1]){
    form(hands,sukunaSkin,[s*.036,.021,0],[.038,.048,.028],[.1,0,s*.48])
    sweep(hands,sukunaSkin,[[s*.038,.04,0],[s*.02,.079,0],[s*.006,.117,-.01]],[.012,.009,.007])
    form(hands,cuff,[s*.007,.111,-.016],[.005,.008,.003],[0,0,s*.26])
    for(let i=0;i<3;i++){
      const y=.053-.015*i-(s<0?.007:0)
      sweep(hands,sukunaSkin,[[s*.049,y,0],[s*.025,y+.008,-.024],[s*-.004,y+.008,-.03],[s*-.029,y,-.025]],[.01,.009,.008,.006])
      form(hands,cuff,[s*-.025,y+.002,-.031],[.008,.004,.002])
    }
    sweep(hands,sukunaSkin,[[s*.048,.015,.009],[s*.019,.041,.021],[s*.004,.067,.017]],[.016,.011,.009])
  }
  combine(hands)
  return hands
}

function manicure(limbs,bat) {
  const free=limbs[0].hand.children.slice(0,2).map((parent,i)=>{
    const group=new T.Group()
    for(let j=0;j<4;j++) {
      const curl=i*(.047+j*.006)
      const length=[.102,.114,.107,.088][j]
      form(group,cuff,[(.03-.019*j)*1.07,.002+curl*.93,-length+curl*.81],[.0058,.002,.007],[i*.6,0,0])
    }
    form(group,cuff,[.067,.014,-.028],[.002,.006,.007])
    combine(group)
    parent.add(group)
    return group
  })
  const right=new T.Group()
  right.name='SukunaNails'
  // All five details translate linearly with the grip. Keep both endpoints
  // in one morph target so the fill and contour each need only one draw.
  function nailPose(pinch) {
    const group=new T.Group()
    const nail=(x,y,z)=>form(group,cuff,[x,y,z],[.0068,.0057,.0022])
    nail(.036-.004*pinch,.077,.023)
    nail(.003,.045+pinch*.023,-.027)
    for(let i=0;i<3;i++){
      const f=pinch*(.43+i*.285)
      nail(-.003+f*.043,.023-i*.019-f*.008,-.025+f*.009)
    }
    combine(group)
    return group.children[0]
  }
  const detail=nailPose(0)
  detail.geometry.morphAttributes.position=[nailPose(1).geometry.attributes.position]
  detail.updateMorphTargets()
  right.add(detail)
  bat.add(right)
  let grip
  return {
    show(enabled) {
      for(const part of free)part.visible=enabled
      right.visible=enabled
    },
    update(pen){
      right.visible=!pen
      if(pen)return
      if(!grip || grip.parent?.parent!==bat)grip=bat.getObjectByName('Grip')
      detail.morphTargetInfluences[0]=grip?.morphTargetInfluences?.[0]??0
    }
  }
}

export function sukunaKit(root,limbs,bat) {
  fabric()
  const outfit=new T.Group(),suit=new T.Group()
  outfit.name='SukunaUniform'
  root.add(outfit);outfit.add(suit)
  const cloth=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.92})
  const print=cloth.clone()
  print.map=wrap
  const jacket=panel(suit,'SukunaRobe',print,torso,48,(p,d,h,x,z)=>{
    if(h<.04)p.y+=(.04-h)*.38
    p.y+=.018*x*x*smooth(h,.64,.94)
    if(h>.37)p.z-=.014*(1-x*x)*smooth(h,.4,.81)
  })
  const collar=panel(suit,'SukunaScarf',cloth,scarf,40,(p,d,h,x,z)=>{
    p.y+=.032*x*Math.sin(h*7)+.043*Math.min(0,z)*(1-h)
    p.z-=.012
  })
  const neck=panel(suit,'SukunaNeck',cloth,[[0,59,59,sukunaSkin],[.8,52,52,sukunaSkin]],20)
  const skirt=hem(suit,limbs)
  const seal=handSeal(suit)
  const nails=manicure(limbs,bat)
  const parts=limbs.map(limb=>{
    const arm=new T.Group()
    outfit.add(arm)
    return { limb,arm,trainer:limb.shoe.children[0],shoe:sneaker(limb.shoe),
      sleeve:panel(arm,'SukunaSleeve',cloth,sleeve,28,(p,d,h,x,z,a)=>{
        if(h>.1&&h<.96&&Math.sin(7*a+h*5)>.56)d.multiplyScalar(.68)
      }),
      forearm:panel(arm,'SukunaWrist',cloth,forearm,20),
      calf:panel(suit,'SukunaTrouser',cloth,calf,20) }
  })
  const axis=vec(),dir=vec(),headAt=vec()
  const waist=new T.Quaternion(),shoulders=new T.Quaternion(),neckQ=new T.Quaternion(),q=new T.Quaternion()
  const aim=(a,b)=>q.setFromUnitVectors(up,axis.subVectors(a,b).normalize())
  return {
    show(enabled){
      outfit.visible=enabled
      nails.show(enabled)
      for(const p of parts){p.trainer.visible=!enabled;p.shoe.visible=enabled}
    },
    update(body,hipYaw,head,chest,t,first,speed,fall,turn,casting,pen){
      nails.update(pen)
      suit.visible=!first
      seal.visible=!!casting
      if(casting)seal.position.lerpVectors(limbs[0].joints.wrist,limbs[1].joints.wrist,.5)
      if(!first){
        waist.setFromAxisAngle(up,hipYaw)
        axis.set(1,0,0).applyQuaternion(body.quaternion)
        dir.subVectors(limbs[1].shoulder.position,limbs[0].shoulder.position).normalize()
        shoulders.setFromUnitVectors(axis,dir).multiply(body.quaternion)
        neckQ.identity().slerp(head.quaternion,.54).premultiply(body.quaternion)
        jacket(body.position,chest,waist,shoulders)
        headAt.copy(head.position).applyQuaternion(body.quaternion).add(body.position)
        neck(chest,headAt,shoulders,neckQ)
        collar(chest,headAt,shoulders,neckQ)
        skirt(body.position,waist,t,speed,fall,turn)
      }
      for(const p of parts){
        const {shoulder,elbow,wrist,knee,ankle}=p.limb.joints
        p.arm.visible=!first||p.limb.s>0||p.limb.hand.visible
        if(p.arm.visible){
          aim(shoulder,elbow);p.sleeve(shoulder,elbow,q,q)
          aim(elbow,wrist);p.forearm(elbow,wrist,q,q)
        }
        if(!first){
          aim(knee,ankle);p.calf(knee,ankle,q,q)
        }
      }
    },
  }
}
