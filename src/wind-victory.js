import { clamp } from './physics.js'
import { drawShrine } from './sukuna-domain.js'

const tau = Math.PI*2
function ease(age,start,end) {
  const x = clamp((age-start)/(end-start),0,1)
  return x*x*(3-2*x)
}

// This camera is only used on a confirmed match win, never on a live ball.
export function windCamera(camera, winner, {side, age}) {
  const portrait = Math.max(0,1-camera.aspect)
  const move = ease(age,0,1.67), bank = ease(age,.68,2.12)
  const range = 2.06 - move*.95 + .48*portrait
  camera.position.set(winner.x + side*(.56 - .93*bank),1.14+.32*move,winner.z - side*range)
  camera.lookAt(winner.x - .095*side*move,1.17+.26*move,winner.z - .06*side)
  camera.fov = 43 + portrait*31
}

// The same two wing segments carry each bird through the upstroke, downstroke
// and glide. They are independent of the court, racket and camera clocks.
function swift(c,x,y,size,phase,angle,color) {
  c.save()
  c.translate(x,y)
  c.rotate(angle)
  c.scale(size,size)
  c.fillStyle=color
  const wing=.58+.36*Math.sin(phase)
  c.beginPath()
  c.moveTo(-.31,.12)
  c.quadraticCurveTo(-.55,-wing*.39,-1,-wing*.67)
  c.quadraticCurveTo(-.37,-wing*.63,-.07,-.11)
  c.lineTo(.06,-.17)
  c.lineTo(.31,-.15)
  c.lineTo(.15,-.08)
  c.quadraticCurveTo(.43,-wing*.84,1,-wing)
  c.quadraticCurveTo(.52,-wing*.38,.4,.035)
  c.lineTo(.05,.135); c.lineTo(-.17,.65); c.lineTo(-.16,.23)
  c.lineTo(-.57,.52); c.lineTo(-.31,.12)
  c.fill()
  c.restore()
}

function landscape(c,w,h,t) {
  const narrow = w/h<1, u = Math.min(w,h)
  const sunX = w*(narrow?.51:.32), sunY=h*(narrow?.34:.42)+u*.25*(1-ease(t,1.6,2.78))
  const r = u*(narrow?.32:.26)
  const sky = c.createLinearGradient(0,0,0,h)
  for(const [at,col] of [[0,'#06142c'],[.39,'#086472'],[.57,'#ffa868'],[.63,'#2c8992'],[1,'#03132c']])
    sky.addColorStop(at,col)
  c.fillStyle=sky; c.fillRect(0,0,w,h)
  const light = c.createRadialGradient(sunX,sunY,r*.36,sunX,sunY,r*1.9)
  light.addColorStop(0,'#fff9c9')
  light.addColorStop(.39,'#ffc267')
  light.addColorStop(.4,'#ff893994')
  light.addColorStop(1,'#ff762200')
  c.fillStyle=light; c.fillRect(0,0,w,h)
  c.strokeStyle='#ffe2a187'; c.lineWidth=1.5
  for (const k of [1.17,1.21,1.61]) {
    c.beginPath(); c.arc(sunX,sunY,r*k,0,tau); c.stroke()
  }
  const water=h*.62
  for (let layer=0;layer<4;layer++) {
    c.fillStyle=['#873f46a8','#353655','#142d43','#082038'][layer]
    c.beginPath(); c.moveTo(0,water)
    for (let i=0;i<=180;i++) {
      const x=w*i/180, p=i*.086+layer*4+t*.16*(layer+1)
      const ridge = .41*Math.sin(p)+.24*Math.cos(2.54*p)+.12*Math.sin(6*p)+.06*Math.sin(17.2*p)
      const valley=.4+.86*ease(Math.abs(sunX-x),0,u*.63)
      c.lineTo(x,water - u*(.21-layer*.046)*valley*(1+ridge))
    }
    c.lineTo(w,water); c.closePath(); c.fill()
  }
  const waterFade = c.createLinearGradient(0,water,0,h)
  waterFade.addColorStop(0,'#145566'); waterFade.addColorStop(1,'#041127')
  c.fillStyle=waterFade;c.fillRect(0,water,w,h-water)
  for(let i=0;i<82;i++) {
    const f=i/82, y=water+f*f*(h-water)
    const a=t*3+i*13.2, x=sunX+Math.sin(a)*r*(.17+.55*f), half=r*(.16+.12*Math.sin(i*5+t))
    c.fillStyle=i%4?'#ffc05b86':'#fff7b7'
    c.fillRect(x-half,y,2*half,1+f*2)
    c.fillStyle='#59f4e036'
    c.fillRect((Math.cos(i*11)*.5+.5)*w+12*Math.sin(a),y,w*.14,1+f*2)
  }
  const flight = ease(t,1.75,3.44)
  for (let i=1;i<=12;i++) {
    const x=sunX+r*(Math.cos(i*4)*1.38+.56*flight)
    const y=sunY+r*(Math.sin(i*4)*.84-.33*flight)
    swift(c,x,y,u*(.009+i%4*.004),t*7+i,-.24,'#13223c')
  }
  swift(c,sunX+r*(.58-.72*flight),sunY+r*(1.1-flight),r*(1.32-.6*flight),t*3.45,-.24,'#0c1a32')
  // Wide layouts reserve space to the right. Narrow screens keep the title
  // below the flight path, with a darkened section of water behind the text.
  const title=ease(t,2.53,2.98)
  if (!title) return
  c.save()
  if (narrow) {
    c.fillStyle='#061128bf';c.fillRect(0,water,w,h-water)
  } else {
    const fade=c.createLinearGradient(w*.44,0,w*.87,0)
    fade.addColorStop(0,'#07102900');fade.addColorStop(1,'#071029f0')
    c.fillStyle=fade;c.fillRect(0,0,w,h)
  }
  c.globalAlpha*=title
  c.translate(w*(narrow?.5:.738),h*(narrow?.77:.51)+u*.1*(1-title))
  c.textAlign='center';c.textBaseline='middle'
  const font=Math.min(u*.15,w*(narrow?.18:.097))
  c.font='900 '+font+'px "STKaiti","KaiTi","Microsoft YaHei",serif'
  c.transform(1,-.045,-.11,1,0,0)
  c.fillStyle='#070e1e'
  c.fillText('流风逐日',3,6)
  c.fillStyle='#fff4d8'
  c.fillText('流风逐日',0,0)
  c.font='700 '+font*.195+'px "Microsoft YaHei",sans-serif'
  c.fillStyle='#ffc774';c.fillText('凌   风    /    全   场   获   胜',0,font*.88)
  c.fillRect(-font*1.9,font*.61,font*3.8,2)
  c.restore()
}

export function windVictory(viewport) {
  const root=document.createElement('div'), canvas=document.createElement('canvas')
  const skip=document.createElement('button')
  root.id='shotVictory';root.hidden=true
  canvas.setAttribute('aria-hidden','true')
  skip.type='button';skip.textContent='跳过 ›';skip.id='skipWind'
  root.append(canvas,skip);document.body.append(root)
  let current, ctx
  skip.onclick = e => {
    e.stopPropagation()
    if(current) current.age=current.duration
    clear()
  }
  const clear=()=>{
    if (current) {
      current=null
      root.hidden=true
      document.body.classList.remove('wind-win')
    }
  }
  function draw(reaction) {
    if (!reaction?.wind || reaction.age>=reaction.duration) return clear()
    if(current!==reaction) {
      current=reaction
      root.hidden=false
      document.body.classList.add('wind-win')
      ctx??=canvas.getContext('2d')
    }
    const {width,height,dpr}=viewport
    const ratio=Math.min(1.5,dpr,1600/Math.max(width,height))
    const w=Math.floor(width*ratio),h=Math.floor(height*ratio)
    if (canvas.width!==w || canvas.height!==h) {canvas.width=w;canvas.height=h}
    const c=ctx,t=reaction.age,u=Math.min(w,h)
    c.clearRect(0,0,w,h)
    if (reaction.sukuna) return drawShrine(c,w,h,t)
    const stage=ease(t,1.68,2.23)
    if(stage<1) {
      const edge=c.createRadialGradient(w*.5,h*.47,u*.22,w*.5,h*.47,Math.hypot(w,h)*.55)
      edge.addColorStop(0,'#04162700');edge.addColorStop(1,'#02172bfa')
      c.fillStyle=edge;c.fillRect(0,0,w,h)
      c.lineWidth=.005*u
      for(let i=0;i<13;i++) {
        const progress=(t*.72+i/13)%1, a=progress*6.28
        c.save()
        c.translate(w*.5,h*.55); c.rotate(-.17)
        c.scale(1,.24+.11*Math.sin(i))
        c.beginPath();c.arc(0,0,u*(.39+progress*.9),a,a+1.34)
        c.strokeStyle=i%2?'#ffce6cda':'#77f4dcba';c.stroke()
        c.restore()
      }
      // Keep the athlete's face legible as the action cuts to the winning pose.
      c.save()
      c.globalCompositeOperation='destination-out'
      const clear=c.createRadialGradient(w*.5,h*.32,0,w*.5,h*.32,u*.34)
      clear.addColorStop(0,'#000');clear.addColorStop(.62,'#000');clear.addColorStop(1,'#0000')
      c.fillStyle=clear;c.fillRect(0,0,w,h)
      c.restore()
    }
    if(stage>0) {
      c.save();c.globalAlpha=stage;landscape(c,w,h,t);c.restore()
    }
    for(let i=0;i<44;i++) {
      const progress=(i*.172+t*(.14+.016*(i%8)))%1
      const x=progress*w,y=h*(.22+.54*Math.sin(3.4*i)+.33*progress)+u*.11*Math.sin(i+4*t)
      c.save();c.translate(x,y);c.rotate(t*2+i)
      c.fillStyle=i%3?'#ffcd737f':'#8affefbb'
      c.fillRect(-.007*u,-.0015*u,.014*u,.003*u);c.restore()
    }
  }
  return {draw,clear}
}
