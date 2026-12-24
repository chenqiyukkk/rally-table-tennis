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
 if(!/^(index\.html|rally\.js|style\.css|assets\/[a-z-]+\.webp)$/.test(rel)){res.writeHead(404).end();return}
 res.setHeader('Content-Type',types[extname(rel)])
 try{res.end(await readFile(resolve(rel)))}catch{res.writeHead(404).end()}
})
if(web)await new Promise(ok=>web.listen(0,'127.0.0.1',ok))
const url=live||'http://127.0.0.1:'+web.address().port+'/'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
 const page=await browser.newPage({viewport:{width:1100,height:720}}), messages=[], errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(()=>{
  let calls=[], now
  window.requestAnimationFrame=fn=>calls.push(fn)
  window.rallyTestStep=(n)=>{now??=performance.now()+100;while(n--){now+=80;calls.splice(0).forEach(fn=>fn(now))}}
 })
 let accountSocket
 await page.routeWebSocket(/\/pvp$/,ws=>{
  ws.onMessage(raw=>{
   const msg=JSON.parse(raw)
   messages.push(msg)
   if(msg.op==='register'){
    accountSocket=ws
    ws.send(JSON.stringify({profile:{name:msg.v,likes:0,rating:1500}}))
   }
   if(msg.op==='rank-list')ws.send(JSON.stringify({ranks:[]}))
   if(msg.op==='rank-submit'){
    assert.equal(ws,accountSocket)
    assert.ok(Number.isSafeInteger(msg.requestId))
    const submits=messages.filter(m=>m.op==='rank-submit').length
    // A stale success from another request must not mask this upload failure.
    if(submits===1)ws.send(JSON.stringify({saved:true,requestId:msg.requestId+1}))
    const reply=submits===1?{rankError:'test retry'}:{saved:true,diff:msg.v.mine-msg.v.cpu}
    ws.send(JSON.stringify({...reply,requestId:msg.requestId}))
   }
  })
 })
 await page.goto(url)
 await dismissUpdate(page)
 await page.locator('#homeSolo').click()
 assert.equal(await page.locator('#rankPlay').isDisabled(),true)
 await page.locator('#soloLevels [data-level="3"]').click()
 await page.waitForFunction(()=>document.querySelector('#rankBoardStatus').textContent.includes('还没人'))
 await page.locator('#rankAccount').click()
 await page.locator('#playerName').fill('本机排位测试')
 await page.locator('#register').click()
 await page.locator('#lobby').waitFor({state:'hidden'})
 assert.equal(await page.innerText('#rankName'),'本机排位测试')
 assert.equal(await page.locator('#soloMenu').isVisible(),true)
 await page.locator('#rankPlay').click()
 assert.equal(await page.locator('#theirAthlete').innerText(),'码农')
 assert.equal(await page.locator('#soloMenu').isVisible(),false)
 assert.equal(await page.locator('#lobby').isVisible(),false)
 await page.evaluate(()=>{Math.random=()=>0.46;window.rallyTestStep(1)})
 const getScore=()=>page.evaluate(()=>[Number(document.querySelector('#me').textContent),Number(document.querySelector('#them').textContent)])
 let over=false
 for(let i=0;i<35;i++){
  assert.equal(messages.filter(x=>x.op==='rank-submit').length,0)
  assert.equal(messages.filter(x=>x.op==='rank-join'||x.op==='charge'||x.op==='motion').length,0)
  await page.keyboard.press('Space')
  await page.evaluate(()=>window.rallyTestStep(74))
  const [mine,cpu]=await getScore()
  if(Math.max(mine,cpu)>=11&&Math.abs(mine-cpu)>=2){over=true;break}
 }
 assert.ok(over,JSON.stringify(await getScore()))
 const [mine,cpu]=await getScore()
 const reason=page.locator('#reason')
 assert.equal(messages.filter(x=>x.op==='rank-join').length,0)
 await page.evaluate(()=>window.rallyTestStep(2))
 await page.locator('#rankRetry').waitFor()
 assert.match(await reason.innerText(),/上传失败/)
 await page.locator('#rankRetry').click()
 await page.waitForFunction(()=>document.querySelector('#reason').textContent.includes('已计入'),null,{polling:50})
 assert.match(await reason.innerText(),/已计入/)
 const submits=messages.filter(x=>x.op==='rank-submit')
 assert.equal(submits.length,2)
 assert.deepEqual(messages.filter(x=>x.op==='register').map(x=>x.v),['本机排位测试'])
 assert.deepEqual(submits[0].v,{level:3,mine,cpu})
 assert.notEqual(submits[0].requestId,submits[1].requestId)
 assert.deepEqual(submits[1].v,submits[0].v)
 assert.equal(await page.evaluate(()=>!!document.pointerLockElement),false)
 assert.equal(await page.locator('#resultMine').innerText(),String(mine))
 assert.equal(await page.locator('#resultTheirs').innerText(),String(cpu))
 assert.equal(await page.locator('#resultHome').isVisible(),true)
 await page.locator('#rematch').click()
 await page.evaluate(()=>window.rallyTestStep(2))
 assert.deepEqual(await getScore(),[0,0])
 assert.equal(await page.locator('#matchResult').isVisible(),false)
 assert.equal(await page.locator('#servePanel').isVisible(),true)
 assert.equal(messages.filter(m=>m.op==='rank-submit').length,2)
 assert.deepEqual(errors,[])
 console.log('Browser completed a real 11-point rules match on local engine without WebSocket gameplay; checked finish payload and retry; no production ranks modified.')
}finally{await browser.close();if(web)await new Promise(ok=>web.close(ok))}
