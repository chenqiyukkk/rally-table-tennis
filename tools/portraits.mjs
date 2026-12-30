import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { writeFile } from 'node:fs/promises'
import { athletes } from '../src/characters.js'
import { paintedPlayers } from '../src/card-art.js'
const anime = process.argv.includes('--anime')
const cel = process.argv.includes('--cel')
const requested = process.argv.slice(2).filter(name => name !== '--cel' && name !== '--anime')
if (requested.some(id => /^striker(-shot)?$/.test(id))) await import('../tests/trial-profile.js')

// Render menu portraits from the same mesh and pose solver as the game.
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import * as T from 'three'
    import { makeAthlete } from './src/athlete.js'
    import { handedness } from './src/characters.js'
    import { normalizeEquipment } from './src/equipment.js'
    const scene = new T.Scene()
    const update = makeAthlete(scene,false,()=>${anime ? "'anime'" : cel ? "'cel'" : "'classic'"})
    const key = new T.DirectionalLight(0xfff1e8,2.65)
    key.position.set(-2,4,-4)
    const rim = new T.DirectionalLight(0xa5d4ff,3.25)
    rim.position.set(1,2,3)
    scene.add(key,rim,new T.HemisphereLight(0xffffff,0xe1c1af,1.48))
    const cam=new T.OrthographicCamera(-.505,.505,.444,-.444,.1,10)
    const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
    renderer.setSize(1080,1080)
    window.card=(ma,poster,id)=>{
      const pen=id==='liuge'
      // Show both the square blade and the extended follow-through of the one-sided attack.
      const age=id==='manong' ? .092 : pen ? (poster ? .118 : .074) : poster ? (ma?.076:.038) : ma?.116:-.054
      const hand=ma&&!pen?1:-1
      const dir=handedness(id)
      const hit={x:dir*(hand>0?.43:-.16),y:1.04,z:1.55,label:pen?'直板反手攻':ma?'正手弧圈':'反手快拨',hand,power:.8,time:1}
      const p={x:0,z:2,vx:0,vz:0,phase:0,grip:hand,wind:ma?0:.72,swing:ma?hit:null}
      const kit=pen?normalizeEquipment({blade:'jpen'}):undefined
      const limited=id==='gojo'||id==='striker'||id==='sukuna'
      if (limited) { p.swing=null; p.wind=.22 }
      update(p,{...hit,x:dir*.32,y:1.14,z:.64,vz:-5,vy:0},1+age,false,false,0,0,0,null,ma?null:{...hit,age},null,ma?1:-1,id,null,kit,null,limited?{kind:'portrait',age:1}:null)
      cam.position.set(dir*(ma?1.06:1.18),1.55,-1)
      cam.lookAt(0,id==='gibbon'?1.31:ma?1.205:1.068,1.8)
      const span=limited?(poster?1.05:.378):poster?(id==='gibbon'?1.015:.93):.526
      cam.left=cam.bottom=-span;cam.right=cam.top=span
      cam.updateProjectionMatrix()
      if(limited){
        cam.position.set(.65,1.55,-1.56)
        cam.lookAt(0,poster?.952:1.571,1.88)
      }else if(id==='manong'){
        cam.position.set(-.25,1.50,-1)
        cam.lookAt(-.14,1.22,1.8)
      }else if(pen){
        cam.position.set(...(poster ? [-1.8,.78,-1.32] : [1.95,1.3,-1]))
        cam.lookAt(...(poster ? [.185,.795,1.89] : [.29,1.18,1.8]))
      }else if(poster){
        cam.position.set(dir*(ma?-1.65:1.94),ma?.78:1.07,-1.32)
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
  if (cel || anime) await page.waitForSelector('html[data-xiaolan=ready]', { state: 'attached' })
  // The full-height Sukuna poster comes from the art pack. Only the roster
  // close-up is rendered here. Trial portraits require an explicit request.
  for (const name of [...Object.keys(athletes), 'ma-shot', 'fan-shot', 'captain-shot', 'heart-shot', 'xiaozhan-shot', 'gibbon-shot', 'dazuo-shot', 'liuge-shot', 'gojo-shot', ...(athletes.striker ? ['striker-shot'] : [])]) {
    if (requested.length && !requested.includes(name)) continue
    const id = name.split('-')[0]
    if ((cel || anime) && !paintedPlayers.includes(id)) continue
    const url = await page.evaluate((args) => window.card(...args), [athletes[id].track === 1, name.endsWith('-shot'), id])
    await writeFile('assets/' + (anime ? 'anime-' : cel ? 'cel-' : '') + name + '.webp', Buffer.from(url.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
