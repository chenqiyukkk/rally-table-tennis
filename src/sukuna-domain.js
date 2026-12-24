// Victory only. The image is an end card, never sampled during a live rally.
let shrine, title
export function prepareShrine() {
  if (shrine) return
  shrine = new Image()
  title = new Image()
  shrine.src = 'assets/sukuna-shrine.webp'
  title.src = 'assets/sukuna-title.png'
}
const ramp=(t,a,b)=>Math.max(0,Math.min(1,(t-a)/(b-a)))

function shadow(c,x,y,size,amount) {
  c.save()
  c.translate(x,y)
  c.scale(size,size)
  c.fillStyle='#0a0509'
  c.fill(new Path2D('M-32 -105L-45 -129L-32 -124L-40 -150L-25 -145L-21 -165L-8 -154L3 -172L9 -156L29 -168L27 -146L47 -149L35 -131L45 -126L30 -103L27 -83L67 -67L48 47L80 152H-80L-48 47L-67 -67L-26 -83Z'))
  for(const s of [-1,1]) for(const sign of [-1,1]){
    c.save()
    c.scale(s,sign)
    c.translate(53,sign<0?-50:18)
    c.rotate(.35-.49*amount)
    c.fill(new Path2D('M-23 -34L71 -10L63 49L-14 21Z M54 0L99 -7L146 -54L157 -42L115 13L60 32Z'))
    c.beginPath();c.ellipse(152,-51,14,21,.41,0,Math.PI*2);c.fill()
    c.strokeStyle=c.fillStyle;c.lineCap='round';c.lineWidth=4
    for(let j=0;j<5;j++){
      const u=j-2
      c.beginPath();c.moveTo(152+u*5,-54);c.quadraticCurveTo(151+u*12,-70,148+u*12,-90+u*u*4);c.stroke()
    }
    c.restore()
  }
  c.restore()
}

export function drawShrine(c,w,h,t) {
  prepareShrine()
  c.save()
  const u=Math.min(w,h), wide=w/h>1.12
  const fade=ramp(t,.91,1.46)
  const grad=c.createRadialGradient(w/2,h*.45,.17*u,w/2,h*.46,.65*Math.hypot(w,h))
  grad.addColorStop(0,'#24001400');grad.addColorStop(.68,'#590012b0');grad.addColorStop(1,'#08020afa')
  c.fillStyle=grad;c.fillRect(0,0,w,h)
  if(fade<1){
    c.save()
    c.translate(w/2,h*.82);c.scale(1,.19)
    for(let i=0;i<7;i++) {
      const phase=(t*.78+i/7)%1
      c.strokeStyle='rgba(255,45,65,'+(1-phase)*.7+')';c.lineWidth=.004*u
      c.beginPath();c.arc(0,0,phase*w*.82,0,2*Math.PI);c.stroke()
    }
    c.restore()
  }
  if(fade>0) {
    c.globalAlpha=fade
    c.fillStyle='#11020a';c.fillRect(0,0,w,h)
    if(shrine.naturalWidth){
      const width=Math.max(w,h*shrine.width/shrine.height),height=width*shrine.height/shrine.width
      c.drawImage(shrine,(wide?w*.333:w*.5)-width*.333,(h-height)*.5-(wide?0:h*.073),width,height)
      if(!wide) {
        const shade=c.createLinearGradient(0,h*.65,0,h*.94)
        shade.addColorStop(0,'#10020700');shade.addColorStop(1,'#100207')
        c.fillStyle=shade;c.fillRect(0,h*.65,w,h*.35)
      }
    }
    if(t>=2.15&&t<2.9){
      const p=ramp(t,2.15,2.9)
      c.globalAlpha=Math.min(1,p*7,(1-p)*5)
      const red=c.createRadialGradient(w*.5,h*.48,0,w*.5,h*.48,u*.64)
      red.addColorStop(0,'#ff4930');red.addColorStop(.55,'#98051c');red.addColorStop(1,'#0d0107')
      c.fillStyle=red;c.fillRect(0,0,w,h)
      shadow(c,w*.5,h*.52,u/410,p)
      for(let i=0;i<4;i++){
        const a=ramp(p,i*.14,i*.14+.25)
        c.save()
        c.translate(w*.5,h*(.36+.09*i));c.rotate(i%2?.34:-.34)
        c.fillStyle='#fff1df';c.shadowColor='#ff252e';c.shadowBlur=10
        c.beginPath();c.moveTo(-w,0);c.lineTo(w*(2*a-1),-3);c.lineTo(w*(2*a-1),2);c.fill()
        c.restore()
      }
    }
    if(t>=2.9) {
      c.globalAlpha=ramp(t,2.9,3.03)
      const x=w*(wide?.785:.5),y=h*(wide?.485:.83),width=wide?Math.min(.39*w,.95*h):Math.min(.78*w,.43*h)
      c.shadowBlur=12;c.shadowColor='#000'
      if(title.naturalWidth)c.drawImage(title,x-width/2,y-width*.1875,width,width*.375)
      else {
        c.fillStyle='#fff5e7';c.textAlign='center'
        c.font='bold '+width*.125+'px serif';c.fillText('領域展開',x,y-width*.04)
        c.font='bold '+width*.17+'px serif';c.fillText('伏魔御厨子',x,y+width*.15)
      }
    }
  }
  c.restore()
}
