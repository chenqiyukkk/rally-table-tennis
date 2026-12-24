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
  const logins=[]
  // Exercise the shared session without logging into anyone's real account.
  await page.routeWebSocket(/\/pvp$/,ws=>{
   ws.onMessage(data=>{
    const m=JSON.parse(data)
    if(m.op==='login'){
     logins.push(m.v)
     ws.send(JSON.stringify({profile:{name:m.v,likes:0,rating:1500}}))
     return
    }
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
   await page.click('#rankCharacter')
   await page.click('[data-profile=liuge]')
   await page.click('#useCharacter')
   await page.click('#rankEquipment')
   await page.click('[data-blade=jpen]')
   await page.click('[data-face=forehand]')
   await page.click('[data-rubber=medium]')
   await page.fill('#customRubberColor','#223344')
   await page.click('#saveEquipment')
   assert.equal(await page.innerText('#rankPlayer'),'柳哥')
   assert.match(await page.innerText('#rankKit'),/日直.*生胶/)
   assert.ok(await page.locator('#soloMenu').evaluate(dialog =>
    dialog.scrollWidth<=dialog.clientWidth+1 && [...dialog.querySelectorAll('.rank-picks button')].every(
      button=>button.scrollWidth<=button.clientWidth+1 && button.scrollHeight<=button.clientHeight+1)))
  }
  if(process.env.RALLY_CAPTURE)await page.screenshot({path:'.deploy/rank-'+width+'.png'})
  const account=page.locator('#rankAccount')
  const input=page.locator('#playerName')
  const box=await account.boundingBox()
  assert.ok(box.width>(width<500?220:420),'Account button is too narrow: '+box.width)
  assert.ok(box.height>=40)
  assert.equal(await page.locator('#rankForm input').count(),0)
  assert.match(await page.innerText('#rankName'),/登录/)
  async function login(name) {
   await input.fill(name)
   await input.press('Enter')
   await page.locator('#lobby').waitFor({state:'hidden'})
   assert.equal(await page.textContent('#rankName'),name)
  }
  await page.click('#rankPlay')
  await input.waitFor()
  assert.equal(await page.locator('#soloMenu').isVisible(),true)
  assert.equal(await page.locator('#roomOptions').isVisible(),false)
  await login('测试昵称')
  assert.deepEqual(logins,['测试昵称'])
  assert.equal(await page.locator('#lobby').isVisible(),false)
  assert.equal(await page.locator('#soloMenu').isVisible(),false)
  assert.equal(await page.locator('#opponent').innerText(),'电脑')
  if (!live) {
   assert.equal(await page.innerText('#myAthlete'),'柳哥')
   await page.waitForSelector('#skillButton.passive')
   assert.match(await page.innerText('#skillStatus'),/六维 \+3/)
  }
  await page.keyboard.press('Escape')
  await page.locator('#backHomeFromPause').click()
  await page.locator('#homeMenu[open]').waitFor()
  assert.equal(await page.innerText('#accountName'),'测试昵称')
  if (!live) {
   await page.reload()
   await dismissUpdate(page)
   assert.equal(await page.innerText('#homeBlade'),'横板')
   assert.equal(await page.innerText('#homeCharacterName'),'小蓝')
  }
  await page.locator('#homeSolo').click()
  await page.locator('#soloLevels [data-level="3"]').click()
  if (!live) {
   // Reload remembers the last name but does not start a second session.
   assert.match(await page.innerText('#rankName'),/登录/)
   await account.click()
   assert.equal(await input.inputValue(),'测试昵称')
   await login('测试昵称')
   assert.equal(await page.innerText('#rankPlayer'),'柳哥')
   assert.match(await page.innerText('#rankKit'),/日直.*生胶/)
   assert.equal(await page.locator('#rankFront').evaluate(el=>el.style.backgroundColor),'rgb(34, 51, 68)')
   await account.click()
   await page.click('#signOut')
   await login('另一个昵称')
   assert.equal(await page.innerText('#rankPlayer'),'小蓝')
   assert.match(await page.innerText('#rankKit'),/横板/)
   await account.click()
   await page.click('#signOut')
   await login('测试昵称')
   assert.deepEqual(logins,['测试昵称','测试昵称','另一个昵称','测试昵称'])
   assert.equal(await page.innerText('#rankPlayer'),'柳哥')
   await page.click('#rankCharacter')
   await page.click('[data-profile=fan]')
   await page.click('#useCharacter')
   await page.click('#soloBack')
   await page.click('#homeSolo')
   assert.equal(await page.innerText('#rankPlayer'),'柳哥')
  }
  await page.locator('#soloPractice').click()
  if (!live) assert.equal(await page.innerText('#myAthlete'),'小蓝')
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
  assert.equal(attempts,0)
  await page.close()
 }
 console.log('Shared account login, ranked loadouts, local gameplay and both home paths passed with mock WebSockets.')
}finally{await browser.close();if(web)await new Promise(ok=>web.close(ok))}
