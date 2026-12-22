import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']})
try{
 for(const [width,height] of [[1440,860],[390,700]]){
  const p=await browser.newPage({viewport:{width,height}}), errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(pathToFileURL(process.cwd()+'/index.html').href)
  await p.locator('#homeMenu[open]').waitFor()
  const box=await p.locator('#homeMenu').boundingBox()
  assert.ok(box.width<=width-10&&box.x>=0)
  assert.equal(await p.locator('#homeMenu .mode-tile').count(),3)
  assert.ok(await p.locator('#homeTutorial').evaluate(e=>{const [r,g,b]=getComputedStyle(e).backgroundColor.match(/[0-9]+/g).map(Number);return r>190 && g>220 && b<195}))
  if(width>700){
   await p.locator('#homeTutorial').click()
   await p.locator('#lessonPanel').waitFor()
   assert.equal(await p.locator('#lessonTitle').innerText(),'准备与站位')
   await p.keyboard.press('a')
   await p.keyboard.press('d')
   await p.waitForFunction(()=>document.querySelector('#lessonStatus').textContent.includes('2 / 2'))
   await p.locator('#lessonNext').click()
   assert.equal(await p.locator('#lessonTitle').innerText(),'正手攻球')
   await p.locator('#homeButton').click()
   await p.locator('#homeSolo').click()
   assert.ok(await p.locator('#rankBoard').isVisible())
   await p.locator('#soloPractice').click()
   await p.locator('#homeButton').click()
   assert.ok(await p.locator('#homeMenu').isVisible())
  }
  assert.deepEqual(errors,[])
  await p.close()
 }
 console.log('Menu desktop + narrow responsive; tutorial input, mode buttons, solo transition: PASS')
} finally {await browser.close()}