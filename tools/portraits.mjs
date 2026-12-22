import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'
import { athletes } from '../src/characters.js'

// Render menu portraits from the same mesh and pose solver as the game.
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import * as T from 'three'
    import { makeAthlete } from './src/athlete.js'
    const scene = new T.Scene()
    const update = makeAthlete(scene,false)
    const key = new T.DirectionalLight(0xfff1e8,2.65)
    key.position.set(-2,4,-4)
    const rim = new T.DirectionalLight(0xa5d4ff,3.25)
    rim.position.set(1,2,3)
    scene.add(key,rim,new T.HemisphereLight(0xffffff,0xe1c1af,1.48))
    const cam=new T.OrthographicCamera(-.505,.505,.444,-.444,.1,10)
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
    renderer.setSize(1080,1080)
    window.card=(ma,poster,id)=>{
      const age=poster ? (ma?.076:.038) : ma?.116:-.054
      const hand=ma?1:-1
      const hit={x:ma?.43:-.16,y:1.04,z:1.55,label:ma?'正手弧圈':'反手快拨',hand,power:.8,time:1}
      const p={x:0,z:2,vx:0,vz:0,phase:0,grip:hand,wind:ma?0:.72,swing:ma?hit:null}
      update(p,{...hit,x:.32,y:1.14,z:.64,vz:-5,vy:0},1+age,false,false,0,0,0,null,ma?null:{...hit,age},null,ma?1:-1,id)
      cam.position.set(ma?1.06:1.18,1.55,-1)
      cam.lookAt(0,ma?1.205:1.068,1.8)
      const span=poster?.93:.526
      cam.left=cam.bottom=-span;cam.right=cam.top=span
      cam.updateProjectionMatrix()
      if(poster){
        cam.position.set(ma?-1.65:1.94,ma?.78:1.07,-1.32)
        cam.lookAt(0,.795,1.89)
      }
      renderer.render(scene,cam)
      return renderer.domElement.toDataURL('image/webp',.95)
    }
  `,
  },
  bundle: true,
  loader: { '.glb': 'binary' },
  write: false,
})
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.waitForSelector('html[data-athlete]', { state: 'attached' })
  for (const name of [...Object.keys(athletes), 'ma-shot', 'fan-shot', 'captain-shot', 'heart-shot', 'xiaozhan-shot']) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) continue
    const id = name.split('-')[0]
    const url = await page.evaluate((args) => window.card(...args), [athletes[id].track === 1, name.endsWith('-shot'), id])
    await writeFile('assets/' + name + '.webp', Buffer.from(url.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
