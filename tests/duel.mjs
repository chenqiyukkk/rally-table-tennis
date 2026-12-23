import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { once } from 'node:events'
import { pathToFileURL } from 'node:url'
import { dismissUpdate } from './dismiss-update.mjs'

const origin='http://127.0.0.1:5173'
const folder=mkdtempSync(join(tmpdir(),'rally-duel-'))
const web=createServer(async (req,res)=>{
  const name=new URL(req.url,origin).pathname.slice(1)||'index.html'
  if(!/^(index\.html|rally\.js|style\.css|assets\/[a-z-]+\.webp)$/.test(name))return res.writeHead(404).end()
  res.setHeader('Content-Type',name.endsWith('.html')?'text/html; charset=utf-8':name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'image/webp')
  res.end(await readFile(name))
})
await new Promise(resolve=>web.listen(5173,'127.0.0.1',resolve))
// Only the child test server starts at deuce game point. Use real toss faults,
// two separate browser contexts and the production WebSocket handler.
const setup="import {Match} from '"+pathToFileURL('server/match.js')+"'; const ready=Match.prototype.ready; Match.prototype.ready=function(){this.score=[10,10];ready.call(this);this.score[this.active^1]=11};await import('./server/index.js')"
const server=spawn(process.execPath,['--input-type=module','-e',setup],{env:{...process.env,STATE_DIRECTORY:folder,RALLY_ORIGIN:origin},windowsHide:true,stdio:'inherit'})
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
const errors=[]
const shot=async (p,name)=>{if(process.env.PREVIEW)await p.screenshot({path:'.deploy/duel-'+name+'.png'})}
const pages=[]
try{
  for(const name of ['星河','一拍即合']){
    const p=await browser.newPage({viewport:{width:1120,height:720}})
    pages.push(p)
    p.setDefaultTimeout(12500)
    p.on('pageerror',e=>{console.error(e.message); errors.push(e.message)})
    await p.goto(origin)
    await dismissUpdate(p)
    await p.click('#homePvp')
    if(p===pages[0])await shot(p,'account')
    await p.fill('#playerName',name)
    await p.click('#register')
    await p.waitForSelector('#roomOptions')
  }
  assert.equal(server.exitCode,null)
  const [a,b]=pages
  await shot(a,'idle')
  await a.click('#findMatch')
  await a.waitForSelector('#queueTime')
  await a.click('#cancelPair')
  await a.waitForSelector('#roomOptions')
  await a.click('#findMatch')
  await b.click('#findMatch')
  await a.waitForSelector('#lobby[data-screen=intro]')
  await a.waitForTimeout(780)
  await shot(a,'intro')
  async function lock(){
    for(const [page, id] of [[a, 'heart'], [b, 'waixie']]) {
      await page.click('#pickCharacter')
      await page.click('[data-profile='+id+']')
      await page.click('#useCharacter')
    }
    await a.click('#lockPlayer')
    await a.waitForSelector('#equipmentMenu[open]')
    await b.waitForFunction(()=>document.getElementById('rightLock').textContent.includes('选装备'))
    await a.click('#saveEquipment')
    await a.click('#lockEquipment')
    await b.waitForFunction(()=>document.getElementById('rightLock').textContent.includes('已锁定'))
    await a.waitForSelector('#picks[data-step="ready"]')
    assert.ok(await a.isDisabled('#pickEquipment'))
    assert.ok(await b.isVisible('#picks'))
    await shot(b,'picks')
    await b.click('#lockPlayer')
    await b.click('#equipmentMenu[open] #saveEquipment')
    assert.ok(await a.isVisible('#lobby'))
    await shot(b,'equipment')
    await b.click('#lockEquipment')
    await Promise.all(pages.map(p=>p.waitForSelector('#lobby',{state:'hidden'})))
    assert.equal(await a.innerText('#theirAthlete'),'外协')
    assert.equal(await b.innerText('#theirAthlete'),'大心脏')
  }
  async function finish(){
    const issuer=await a.isVisible('#myServe')?a:b
    await issuer.keyboard.press('Space')
    await Promise.all(pages.map(p=>p.waitForSelector('#matchResult[open]')))
    return issuer
  }
  await lock()
  const opener=await finish()
  await a.click('#likeRival')
  await b.waitForFunction(()=>document.getElementById('resultLikes').textContent.includes('我方获赞 1'))
  await b.click('#likeRival')
  await b.click('#rematch')
  await a.waitForFunction(()=>document.getElementById('rematch').textContent==='接受再战')
  await shot(a,'result')
  await a.click('#rematch')
  await lock()
  assert.notEqual(await finish(),opener)
  await b.click('#resultHome')
  await b.waitForSelector('#homeMenu[open]')
  await a.click('#likeRival')
  await a.waitForFunction(()=>document.getElementById('likeLabel').textContent==='已点赞')
  await a.click('#nextRival')
  await a.waitForSelector('#queueTime')
  await a.click('#cancelPair')
  await a.click('#createRoom')
  await a.waitForSelector('#shareCode')
  const code=await a.innerText('#shareCode')
  await b.goto(origin+'/index.html#room='+code)
  await b.click('#login')
  await b.waitForSelector('#roomOptions')
  assert.equal(await b.innerText('#profileLikes'),'获赞 2')
  assert.equal(await b.inputValue('#roomCode'),code)
  await b.click('#joinRoom button')
  await lock()
  await finish()
  assert.ok(await b.isHidden('#nextRival'))
  for (const p of pages)await p.click('#resultHome')
  const profiles=JSON.parse(readFileSync(join(folder,'players.json'),'utf8'))
  assert.deepEqual(profiles.map(p=>p.likes),[1,2])
  assert.deepEqual(errors,[])
  console.log('Two clients: register, queue/cancel, intro, lock, toss, likes, rematch, switch, login via invitation and exit OK')
} catch(e) {
  for(const [i,p] of pages.entries()){
    console.log((await p.locator('dialog[open]').allInnerTexts()).join(' ').slice(0,350))
    await shot(p,'error'+i)
  }
  throw e
} finally {
  await browser.close()
  web.close()
  if(server.exitCode===null){const done=once(server,'exit');server.kill();await done}
  rmSync(join(folder,'players.json'),{force:true})
  rmdirSync(folder)
}
