import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const out='art-review/sukuna-play/'
await mkdir(out,{recursive:true})
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`
import * as T from 'three'
import { makeAthlete } from './src/athlete.js'
const scene=new T.Scene(), draw=makeAthlete(scene,false)
const sun=new T.DirectionalLight(0xfff2e6,2.2), rim=new T.DirectionalLight(0xb6d5ff,2.5)
sun.position.set(-2,4,-4);rim.position.set(1,3,3)
scene.add(sun,rim,new T.HemisphereLight(0xffffff,0xe9c8c4,1.54))
scene.background=new T.Color(0xe3e0dd)
const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
renderer.setSize(680,1120)
const cam=new T.OrthographicCamera(-.595,.595,.98,-.98,.05,12)
window.pose=(angle,hand,age=0)=>{
  const hit={x:hand>0?.43:-.16,y:1.08,z:1.55,label:hand>0?'正手弧圈':'反手快拨',hand,power:.81,time:1}
  const p={x:0,z:2,vx:0,vz:0,phase:0,grip:hand||1,wind:hand?0:.22,swing:hand?hit:null}
  const ball={...hit,x:hand?hit.x:.32,z:hand?hit.z:.24,vz:-5,vy:0}
  draw(p,ball,1+age,false,false,0,0,0,null,null,null,1,'sukuna',null,null,null,hand?null:{kind:'portrait',age:1})
  cam.position.set(4*Math.sin(angle),1.1,1.86-4*Math.cos(angle));cam.lookAt(0,.92,1.86)
  renderer.render(scene,cam)
  for(const id of ['SukunaUniform','SukunaHead','SukunaShoe','SukunaHem']) {
    const obj=scene.getObjectByName(id)
    if(!obj?.visible)throw Error(id)
    if(obj.geometry&&!obj.geometry.attributes.position.array.every(Number.isFinite))throw Error('nonfinite '+id)
  }
  return renderer.domElement.toDataURL()
}`},bundle:true,loader:{'.glb':'binary'},write:false})
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  await page.waitForSelector('html[data-athlete]',{state:'attached'})
  for(const [name,angle,hand,age] of [['front',0,0],['side',Math.PI/2,0],['back',Math.PI,0],
    ['forehand',-.45,1],['backhand',.42,-1],['finish',-.2,1,.16]]){
    const data=await page.evaluate(args=>window.pose(...args),[angle,hand,age??0])
    await writeFile(out+name+'.png',Buffer.from(data.split(',')[1],'base64'))
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
