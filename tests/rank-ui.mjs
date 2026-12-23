import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname,resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { dismissUpdate } from './dismiss-update.mjs'
const live=process.env.RALLY_TEST_URL
const types={'.webp':'image/webp','.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'}
const web=live?null:createServer(async(req,res)=>{
 const p=new URL(req.url,'http://localhost').pathname
 const rel=p==='/'?'index.html':p.slice(1)
 if(!['index.html','rally.js','style.css'].includes(rel)&&!/^assets\/[a-z-]+\.webp$/.test(rel)){res.writeHead(404).end();return}
 res.setHeader('Content-Type',types[extname(rel)])
 try {res.end(await readFile(resolve(rel)))} catch{res.writeHead(404).end()}
})
if(web)await new Promise((ok)=>web.listen(0,'127.0.0.1',ok))
const url=live||'http://127.0.0.1:'+web.address().port+'/'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try {
 for(const [width,height] of live?[[1200,750]]:[[1200,750],[390,680]]){
  const page=await browser.newPage({viewport:{width,height}})
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  let attempts=0
  if(!live)await page.routeWebSocket(/\/pvp$/,ws=>{
   ws.onMessage(data=>{
    const m=JSON.parse(data)
    if(m.op==='rank-list'){
     assert.ok([2,3].includes(m.v))
     const ranks=m.v===2?[{name:'正手练习A',mine:11,cpu:3,diff:8},{name:'训练昵称很长也要完整显示',mine:8,cpu:11,diff:-3}]:[]
     ws.send(JSON.stringify({ranks})); return
    }
    if(m.op!=='rank-join')return
    attempts++
   })
  })
  await page.goto(url)
  await dismissUpdate(page)
  await page.locator('#homeSolo').click()
  await page.locator('#rankTable').waitFor()
  assert.equal(await page.locator('[data-board="1"]').count(),0)
  assert.equal(await page.locator('#rankPlay').isDisabled(),true)
  await page.locator('#soloLevels [data-level="0"]').click()
  assert.equal(await page.locator('#rankPlay').isDisabled(),true)
  await page.locator('#soloLevels [data-level="3"]').click()
  assert.equal(await page.locator('#rankPlay').isEnabled(),true)
  assert.match(await page.locator('#levelHint').innerText(),/码农/)
  assert.equal(await page.locator('[data-board="3"]').getAttribute('aria-pressed'),'true')
  await page.locator('#soloLevels [data-level="2"]').click()
  assert.equal(await page.locator('[data-board="2"]').getAttribute('aria-pressed'),'true')
  if(!live){
   await page.waitForFunction(()=>document.querySelector('#rankRows').rows.length===2)
   assert.match(await page.locator('#rankRows').innerText(),/正手练习A/)
   assert.equal(await page.locator('#rankRows tr').first().locator('td').last().innerText(),'+8')
   assert.equal(await page.locator('#rankRows tr').last().locator('td').last().innerText(),'-3')
   const bounds=await page.locator('#rankTable').boundingBox()
   assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width)
   await page.locator('[data-board="3"]').click()
   await page.waitForFunction(()=>document.querySelector('#rankBoardStatus').textContent.includes('还没人'))
   assert.equal(await page.locator('#rankRows tr').count(),0)
   await page.locator('[data-board="2"]').click()
   await page.waitForFunction(()=>document.querySelector('#rankRows').rows.length===2)
  }
  if(process.env.RALLY_CAPTURE)await page.screenshot({path:'.deploy/rank-'+width+'.png'})
  const input=page.locator('#rankName')
  const box=await input.boundingBox()
  assert.ok(box.width>(width<500?220:420),'Nickname input is too narrow: '+box.width)
  assert.ok(box.height>=40)
  await input.fill('测试昵称')
  await input.press('Enter')
  assert.equal(await page.locator('#lobby').isVisible(),false)
  assert.equal(await page.locator('#soloMenu').isVisible(),false)
  assert.equal(await page.locator('#opponent').innerText(),'电脑')
  await page.keyboard.press('Escape')
  await page.locator('#backHomeFromPause').click()
  await page.locator('#homeMenu[open]').waitFor()
  await page.locator('#homeSolo').click()
  await page.locator('#soloLevels [data-level="3"]').click()
  await page.locator('#soloPractice').click()
  assert.equal(await page.locator('#theirAthlete').innerText(),'码农')
  await page.keyboard.press('Escape')
  await page.locator('#difficulty button').first().click()
  assert.notEqual(await page.locator('#theirAthlete').innerText(),'码农')
  await page.locator('#difficulty button').last().click()
  assert.equal(await page.locator('#theirAthlete').innerText(),'码农')
  await page.keyboard.press('Escape')
  await page.keyboard.down('Alt')
  await page.locator('#homeButton').click()
  await page.keyboard.up('Alt')
  await page.locator('#homeMenu[open]').waitFor()
  assert.deepEqual(errors,[])
  if(!live)assert.equal(attempts,0)
  await page.close()
 }
 console.log(live?'LIVE: rank actually started, nickname width, pause and direct menu return passed':'LOCAL: narrow and wide nickname width, ranked starts locally, both home paths passed')
}finally{await browser.close();if(web)await new Promise(ok=>web.close(ok))}
