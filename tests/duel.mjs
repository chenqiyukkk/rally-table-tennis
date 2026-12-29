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
import { lockPicks } from './pvp-picks.mjs'
import { MatchTape } from '../src/replay.js'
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
    const p=await browser.newPage({viewport:{width:1120,height:720},reducedMotion:'no-preference'})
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
  async function checkBlindPick(page, status) {
    await page.waitForFunction(expected=>document.getElementById('rightLock').textContent===expected,status)
    const rival=page.locator('.duelist:has(#duelRival)')
    assert.equal(await rival.evaluate(el=>el.style.getPropertyValue('--portrait')),'')
    assert.equal(await rival.evaluate(el=>getComputedStyle(el,'::after').backgroundImage),'none')
    assert.equal(await page.locator('#showdown .lineup').count(),0)
  }
  async function lock(){
    for(const [page, id] of [[a, 'heart'], [b, 'waixie']]) {
      await page.click('#pickCharacter')
      await page.click('[data-profile='+id+']')
      await page.click('#useCharacter')
    }
    await a.click('#lockPlayer')
    await a.waitForSelector('#equipmentMenu[open]')
    await checkBlindPick(b,'选装备')
    await a.click('#saveEquipment')
    await a.click('#lockEquipment')
    await checkBlindPick(b,'已锁定')
    await a.waitForSelector('#picks[data-step="ready"]')
    assert.ok(await a.isDisabled('#pickEquipment'))
    assert.ok(await b.isVisible('#picks'))
    await shot(b,'picks')
    await b.click('#lockPlayer')
    await b.click('#equipmentMenu[open] #saveEquipment')
    await checkBlindPick(a,'选装备')
    assert.ok(await a.isVisible('#lobby'))
    await shot(b,'equipment')
    await b.click('#lockEquipment')
    await Promise.all(pages.map(p=>p.waitForSelector('#showdown')))
    for (const p of pages)
      assert.deepEqual(await p.locator('.lineup-character').allTextContents(), ['大心脏','外协'])
    assert.ok(await a.locator('#showdown').evaluate(el=>
      el.getAnimations({subtree:true}).some(animation=>animation.animationName==='lineupTime')))
    if(process.env.PREVIEW) {
      await a.waitForTimeout(1000)
      await shot(a,'showdown')
    }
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
  // Each client can save the result in its own orientation without
  // leaving the post-match room or changing the next server.
  for (const page of pages) {
    await page.click('#saveReplay')
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#replaySave')])
    const tape = await MatchTape.open(new Blob([await readFile(await file.path())]))
    assert.deepEqual(tape.sample(tape.duration).score, page === opener ? [10,12] : [12,10])
    assert.deepEqual(tape.players.map(p=>p.id), page===a ? ['heart','waixie'] : ['waixie','heart'])
    await page.click('#replayClose')
  }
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
  await b.waitForSelector('#login')
  assert.equal(await b.inputValue('#playerName'),'一拍即合')
  await b.click('#login')
  await b.waitForSelector('#roomOptions')
  assert.equal(await b.innerText('#profileLikes'),'获赞 2')
  assert.equal(await b.inputValue('#roomCode'),code)
  await b.click('#joinRoom button')
  await lock()
  await finish()
  assert.ok(await b.isHidden('#nextRival'))
  for (const p of pages)await p.click('#resultHome')
  // Returning home preserves the signed-in session. Ordinary games and
  // likes above must leave the ladder empty.
  for (const p of pages) {
    await p.click('#homePvp')
    await p.waitForSelector('#findRated')
    assert.ok(await p.isHidden('#login'))
    assert.equal(await p.innerText('#profileName'),p===a?'星河':'一拍即合')
    assert.equal(await p.innerText('#profileRating'),'1500 分')
  }
  await a.click('#pvpBoard')
  await a.waitForFunction(()=>document.getElementById('standingsStatus').textContent.includes('暂无排名'))
  await a.click('#closeStandings')
  await a.click('#findRated')
  await a.waitForSelector('#queueTime')
  assert.match(await a.innerText('#roomStatus'),/排位/)
  await b.click('#findRated')
  for (const p of pages) {
    await p.waitForSelector('#pickCharacter')
    assert.match(await p.innerText('#pickName'),/小蓝/, 'unrated matches must not seed ranked picks')
  }
  await a.click('#pickCharacter')
  await a.click('[data-profile=liuge]')
  await a.click('#useCharacter')
  await a.click('#lockPlayer')
  await a.click('#equipmentMenu[open] [data-blade=jpen]')
  await a.click('[data-face=forehand]')
  await a.click('[data-rubber=long]')
  await a.fill('#customRubberColor','#21a4fe')
  await a.click('#saveEquipment')
  await a.click('#lockEquipment')
  await checkBlindPick(b,'已锁定')
  await lockPicks(b)
  await a.waitForSelector('#lobby[data-screen="showdown"]')
  await a.waitForTimeout(900)
  await shot(a,'ladder-vs')
  for (const p of pages) {
    await p.waitForSelector('#lobby',{state:'hidden'})
    assert.equal(await p.innerText('#roomName'),'联机排位')
  }
  await shot(a,'rated-table')
  const loser=await finish()
  const winner=loser===a?b:a
  assert.match(await loser.innerText('#ratingChange'),/1500.*1484.*-16/)
  assert.match(await winner.innerText('#ratingChange'),/1500.*1516.*\+16/)
  assert.ok(await winner.isHidden('#ratingMargin'))
  assert.ok(await loser.isHidden('#rematch'))
  await shot(winner,'ladder-won')
  await winner.click('#resultBoard')
  await winner.waitForSelector('#standingsRows tr')
  assert.equal(await winner.innerText('#myRank'),'#1')
  assert.equal(await winner.innerText('#myRating'),'1516')
  assert.deepEqual(await winner.locator('#standingsRows td:last-child').allTextContents(),['1516','1484'])
  await shot(winner,'ladder')
  for (const [width, height] of [[360,640], [640,360], [1120,720]]) {
    await winner.setViewportSize({width,height})
    assert.ok(await winner.locator('#standings').evaluate(dialog => {
      const box = dialog.getBoundingClientRect()
      return dialog.scrollWidth <= dialog.clientWidth + 1 &&
        ['#closeStandings','#locateRank','#refreshStandings','#standingsRows'].every(selector => {
          const r = dialog.querySelector(selector).getBoundingClientRect()
          return r.left >= box.left && r.top >= box.top && r.right <= box.right && r.bottom <= box.bottom
        })
    }), 'Standings controls stay within the dialog at '+width)
    await shot(winner,'ladder-'+width)
  }
  await winner.click('#closeStandings')
  await winner.setViewportSize({width:1120,height:720})
  await winner.click('#nextRival')
  await winner.waitForSelector('#queueTime')
  assert.match(await winner.innerText('#roomStatus'),/排位/)
  await winner.click('#cancelPair')
  await winner.waitForSelector('#findRated')
  assert.equal(await winner.innerText('#profileRating'),'1516 分')
  await loser.click('#resultHome')
  const profiles=JSON.parse(readFileSync(join(folder,'players.json'),'utf8'))
  assert.deepEqual(profiles.map(p=>p.likes),[1,2])
  assert.deepEqual(profiles.map(p=>p.rating).sort(),[1484,1516])
  // Verify an active departure settles exactly once on both profiles, even
  // when the remaining client is looking at in-match settings.
  await loser.click('#homePvp')
  await loser.waitForSelector('#findRated')
  assert.ok(await loser.isHidden('#login'))
  assert.equal(await loser.innerText('#profileRating'),'1484 分')
  for (const page of [winner,loser]) await page.click('#findRated')
  await a.waitForSelector('#pickCharacter')
  assert.match(await a.innerText('#pickName'),/柳哥/)
  assert.match(await a.textContent('#pickBlade'),/日式直板/)
  assert.match(await a.textContent('#pickRubber'),/长胶/)
  assert.equal(await a.locator('#pickFrontColor').evaluate(el=>el.style.backgroundColor),'rgb(33, 164, 254)')
  assert.match(await b.textContent('#pickName'),/小蓝/)
  // A locked choice is still a draft until the game actually starts.
  await a.click('#pickCharacter')
  await a.click('[data-profile=fan]')
  await a.click('#useCharacter')
  await a.click('#lockPlayer')
  await a.click('#equipmentMenu[open] [data-blade=shake]')
  await a.click('#saveEquipment')
  await a.click('#lockEquipment')
  await a.waitForSelector('#picks[data-step=ready]')
  await b.click('#cancelPair')
  for (const page of pages) await page.click('#findRated')
  await a.waitForSelector('#pickCharacter')
  assert.match(await a.innerText('#pickName'),/柳哥/)
  assert.match(await a.textContent('#pickBlade'),/日式直板/)
  for (const page of pages) await lockPicks(page)
  for (const page of pages) await page.waitForSelector('#lobby',{state:'hidden'})
  await winner.keyboard.press('Escape')
  await winner.waitForSelector('#menu[open]')
  await loser.reload()
  await winner.waitForSelector('#matchResult[open]')
  assert.match(await winner.innerText('#reason'),/对手中途退出/)
  assert.match(await winner.innerText('#ratingChange'),/1516.*1531/)
  await winner.click('#resultBoard')
  await winner.waitForSelector('#standingsRows tr')
  assert.deepEqual(await winner.locator('#standingsRows td:last-child').allTextContents(),['1531','1469'])
  await shot(winner,'ladder-forfeit')
  // A reload remembers the username only and requires a fresh login.
  await dismissUpdate(loser)
  await loser.click('#homePvp')
  await loser.waitForSelector('#login')
  assert.equal(await loser.inputValue('#playerName'),loser===a?'星河':'一拍即合')
  await loser.click('#login')
  await loser.waitForSelector('#findRated')
  assert.equal(await loser.innerText('#profileRating'),'1469 分')
  assert.deepEqual(errors,[])
  console.log('Two clients: register, queue/cancel, intro, lock, toss, likes, rematch, switch, invitation, Elo, standings, rated requeue and forfeit OK')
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
