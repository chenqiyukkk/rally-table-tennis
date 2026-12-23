// Drive the local browser client against Match, with a scripted second
// seat. No Internet connection, matchmaking, or persistent scores.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { Match } from '../server/match.js'
import { lockPicks } from './pvp-picks.mjs'
import { dismissUpdate } from './dismiss-update.mjs'

const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 720 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.route('http://localhost/**', async route => {
    const name = new URL(route.request().url()).pathname.slice(1)
    if (/^(index\.html|rally\.js|style\.css|assets\/[a-z-]+\.webp)$/.test(name)) await route.fulfill({ path: name })
    else await route.fulfill({ status: 404 })
  })
  const match = new Match()
  let socket
  const publish = (start = false) => {
    socket.send(JSON.stringify({ start, state: match.state(0) }))
    match.events.length = 0
  }
  const finish = () => {
    match.score = [10, 7]
    match.current.rally = 8
    match.current.point(match.active ? -1 : 1, '二跳未接')
    match.settle()
    publish()
  }
  await page.routeWebSocket(/[/]pvp$/, ws => {
    socket = ws
    ws.onMessage(raw => {
      const msg = JSON.parse(raw)
      const me={name:'测试一',likes:0},rival={name:'测试二',likes:0}
      if (msg.op === 'login')return ws.send(JSON.stringify({profile:me}))
      if (msg.op === 'create')return ws.send(JSON.stringify({paired:{me,rival,id:'fixture',code:'ABCDEF',serve:true}}))
      if (msg.op === 'lockCharacter')
        return ws.send(JSON.stringify({ locked: [msg.v, 'fan'], equipmentLocked: [false, true] }))
      if (msg.op === 'lockEquipment') return publish(true)
      if (msg.op === 'ping') return ws.send('{"pong":true}')
      if (msg.op === 'rematch')msg.op='charge'
      match.input(0, msg)
      if (msg.op !== 'motion') publish()
    })
  })
  await page.goto('http://localhost/index.html')
  await dismissUpdate(page)
  await page.click('#homePvp')
  await page.fill('#playerName','测试一')
  await page.click('#login')
  await page.click('#createRoom')
  await lockPicks(page)
  await page.waitForSelector('#lobby', { state: 'hidden' })
  await page.keyboard.press('v')
  await page.waitForSelector('#court canvas[data-view=first]', { state: 'attached' })
  await page.keyboard.down('Shift')
  await page.keyboard.down('a')
  await page.waitForTimeout(150)
  match.update(0.1)
  assert.equal(match.games[0].step, '快速并步')
  assert.ok(Math.abs(match.games[0].human.vx) < 0.001 && match.games[0].human.vz < -1)
  await page.keyboard.up('a')
  await page.keyboard.up('Shift')
  finish()
  await page.waitForSelector('#matchResult[open]')
  assert.equal(await page.innerText('#resultMine'), '11')
  assert.equal(await page.innerText('#resultTheirs'), '7')
  if (process.env.PREVIEW) await page.screenshot({ path: '.deploy/result.jpg', quality: 90 })
  await page.click('#rematch')
  await page.waitForSelector('#rematch:disabled')
  assert.deepEqual(match.votes, [true, false])
  match.input(1, { op: 'charge' })
  publish()
  await page.waitForSelector('#matchResult', { state: 'hidden' })
  assert.deepEqual(match.score, [0, 0])
  finish()
  match.input(1, { op: 'charge' })
  publish()
  await page.waitForFunction(() => document.getElementById('rematch').textContent === '接受再战')
  await page.click('#rematch')
  await page.waitForSelector('#matchResult', { state: 'hidden' })
  assert.deepEqual(match.score, [0, 0])
  finish()
  await page.click('#resultHome')
  await page.waitForSelector('#homeMenu[open]')
  assert.deepEqual(errors, [])
  console.log('Local two-seat browser test passed for first person movement, both rematch orders and exit.')
} finally {
  await browser.close()
}
