import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { chromium } from 'playwright-core'
import WebSocket from 'ws'
import { dismissUpdate } from './dismiss-update.mjs'
import { lockPicks } from './pvp-picks.mjs'

const offline = process.argv.includes('--file')
const folder = await mkdtemp(join(tmpdir(), 'rally-hall-'))
const saved = { 2: [{ name:'Ace', mine:11, cpu:7, diff:4, at:11 }] }
let browser, service, peer
const errors = [], pages = [], actions = []
const shot = async (p, name) => {
  if (process.env.PREVIEW) await p.screenshot({ path:'.deploy/hall-' + name + '.jpg', quality:90 })
}
try {
  let url = new URL('../index.html', import.meta.url).href
  if (!offline) {
    await writeFile(join(folder, 'rankings.json'), JSON.stringify(saved))
    service = spawn(process.execPath, ['tools/preview-mobile.mjs', '--loopback'], {
      windowsHide:true, stdio:['ignore','pipe','inherit'], env:{ ...process.env, RALLY_TEST_STATE:folder },
    })
    const lines = createInterface({ input:service.stdout })
    for await (const line of lines) if (line.startsWith('http://')) { url = line; break }
    assert.match(url, /^http:\/\/127\.0\.0\.1:/)
  }
  browser = await chromium.launch({ channel:'chrome', args:[
    '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  ] })
  const context = await browser.newContext({ offline, viewport:{width:900,height:620}, reducedMotion:'reduce' })
  context.setDefaultTimeout(20000)
  if (offline) await context.addInitScript(data => {
    localStorage.setItem('rally.offline.solo.v1', JSON.stringify(data))
  }, saved)
  for (const name of ['小满', '阿雨', 'ＡＣＥ']) {
    const p = await context.newPage()
    const viewer = pages.length === 2
    pages.push(p)
    p.on('pageerror', e => { console.error(e); errors.push(e.message) })
    p.on('websocket', ws => {
      if (offline) errors.push('Unexpected network in offline mode')
      if (viewer) ws.on('framesent', frame => actions.push(JSON.parse(frame.payload).op))
    })
    await p.goto(url + (viewer ? '?touch=1' : ''))
    await dismissUpdate(p)
    if (viewer) {
      await p.setViewportSize({width:390,height:780})
      await shot(p,'phone-home')
    }
    await p.click(viewer ? '#homeAccount' : '#homeHall')
    await p.fill('#playerName', name)
    await p.click(viewer ? '#login' : '#register')
    if (viewer) {
      await p.waitForSelector('#profileHall')
      assert.equal(await p.innerText('#profileName'), 'Ace')
      await p.click('#profileHall')
    }
    await p.waitForSelector('#hallDialog[open]')
  }
  const [a,b,w] = pages
  await w.waitForFunction(() => document.querySelector('#hallOnline').textContent.includes('3'))
  const message = '有人想约一场吗？ <b>11 分</b>'
  await a.fill('#hallText', message)
  await a.press('#hallText','Enter')
  await w.waitForSelector('#hallChat p')
  assert.equal(await w.innerText('#hallChat p'), message)
  assert.equal(await w.locator('#hallChat p b').count(),0)
  await w.fill('#hallText', '我来看球！')
  await w.click('#hallSend')
  await a.waitForSelector('#hallChat > div:nth-child(2)')
  assert.equal(await a.innerText('#hallChat > div:last-child b'), 'Ace')
  for (const p of [a,b]) await p.click('#hallPlay')
  await a.click('#createRoom')
  await a.waitForSelector('#shareCode')
  const code = await a.innerText('#shareCode')
  await b.fill('#roomCode', code)
  await b.click('#joinRoom button')
  await a.waitForSelector('#lockPlayer')
  assert.equal(await w.locator('[data-watch]').count(),0)
  await Promise.all([a,b].map(lockPicks))
  await w.waitForSelector('[data-watch]')
  assert.ok(!(await w.innerText('#hallMatches')).includes(code))
  await shot(w,'phone')
  await w.setViewportSize({width:1180,height:740})
  await shot(w,'desktop')
  // An independent spectator occupies an opposite-side seat.
  if (!offline) {
    peer = new WebSocket(new URL('/pvp',url),{origin:new URL(url).origin})
    await once(peer,'open')
    const send = (op,v) => peer.send(JSON.stringify({op,v}))
    peer.on('message', raw => {
      const packet=JSON.parse(raw)
      if (packet.profile) send('hall',true)
      if (packet.hall?.history) send('watch',packet.hall.matches[0].id)
      if (packet.watching) send('seat',5)
    })
    send('register','看台球迷')
    await w.waitForFunction(() => document.querySelector('.hall-viewers')?.textContent.includes('1'))
  }
  await w.click('[data-watch]')
  const view = name => w.waitForSelector('#court canvas[data-view="'+name+'"]')
  await view('overview')
  assert.deepEqual(await w.locator('#watchPlayers span').allTextContents(), ['小满','阿雨'])
  if (!offline) {
    await w.waitForSelector('#seatMap [data-seat="5"]:disabled', { state:'attached' })
    assert.match(await w.getAttribute('#seatMap [data-seat="5"]','title'), /看台球迷/)
  }
  await shot(w,'overview')
  await w.keyboard.press('Space')
  await w.keyboard.press('a')
  await w.keyboard.press('c')
  await w.mouse.click(500,300)
  assert.ok(await w.evaluate(() => !document.pointerLockElement))
  for (const seat of [0,7]) {
    if (await w.isHidden('#seatMap')) await w.click('#watchSeats')
    if (!seat) await shot(w,'choose')
    await w.click('#seatMap [data-seat="'+seat+'"]')
    await view('seat-'+seat)
    await shot(w,'seat-'+seat)
  }
  if (peer) {
    peer.close()
    await w.waitForSelector('#seatMap [data-seat="5"]:enabled', { state:'attached' })
  }
  for (const id of ['touchStick', 'tiltLeft', 'tiltRight', 'touchForehand']) {
    assert.ok(await w.isHidden('#' + id), 'Spectator cannot use ' + id)
  }
  assert.equal(await w.isVisible('#homeButton'),false)
  await a.keyboard.press('Space')
  await w.waitForFunction(() => document.querySelector('#watchScore').textContent.includes('1'))
  await w.setViewportSize({width:390,height:780})
  await shot(w,'phone-seat')
  await w.click('#leaveSeat')
  await view('overview')
  await shot(w,'phone-overview')
  await w.click('#exitWatch')
  await w.waitForSelector('#hallDialog[open] [data-watch]')
  assert.equal(await w.locator('#hallChat p').count(),2)
  assert.ok(await a.isHidden('#lobby'))
  assert.ok(await b.isHidden('#lobby'))
  await w.click('[data-watch]')
  await view('overview')
  await b.keyboard.press('Escape')
  await b.click('#backHomeFromPause')
  await w.waitForSelector('#hallDialog[open] #hallIdle')
  assert.ok(!actions.some(op => ['down','up','motion','charge','press','release','skill','toss','pause','cancel'].includes(op)))
  await w.click('#hallBack')
  await w.click('#homeSolo')
  assert.equal(await w.innerText('#rankName'),'Ace')
  await w.click('#soloLevels [data-level="2"]')
  await w.waitForSelector('#rankRows td')
  assert.match(await w.innerText('#rankRows'), /Ace/)
  await w.click('#soloBack')
  await w.click('#homePvp')
  await w.waitForSelector('#roomOptions')
  assert.equal(await w.innerText('#profileName'),'Ace')
  await w.click('#signOut')
  await w.waitForSelector('#accountForm')
  assert.equal(await w.inputValue('#playerName'),'')
  await w.click('#backSolo')
  await w.click('#homeHall')
  assert.ok(await w.isVisible('#accountForm'))
  assert.deepEqual(errors,[])
  console.log(offline?'File':'WebSocket', 'hall passed: three tabs, shared account, chat, picks, watch, camera, score, exit and logout.')
} catch (e) {
  for (const p of pages) {
    console.log((await p.locator('dialog[open],#watchPanel:not([hidden])').allInnerTexts()).join(' ').slice(0,350))
    await shot(p,'failure-'+pages.indexOf(p))
  }
  throw e
} finally {
  peer?.terminate()
  await browser?.close()
  if (service && service.exitCode === null) {
    const done = once(service,'exit')
    service.kill()
    await done
  }
  await rm(folder,{ recursive:true, force:true })
}
