// Drive the actual lobby and compact WebSocket protocol with a stepped
// clock so that five local WebGL renderers never miss a contact window.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { mock } from 'node:test'
import { chromium } from 'playwright-core'
import { WebSocketServer } from 'ws'
import { createLobby } from '../server/lobby.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { createProfiles } from '../src/player-profiles.js'
import { dismissUpdate } from './dismiss-update.mjs'
import { lockPicks } from './pvp-picks.mjs'

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg',
}
export async function runDoubles(ids, scenario, prefix = '', coop) {
  const web = createServer(async (req, res) => {
    const path = new URL(req.url, origin).pathname.slice(1) || 'index.html'
    if (!/^(index\.html|rally\.js|style\.css|assets\/[\w-]+\.(webp|jpg|mp3))$/.test(path))
      return res.writeHead(404).end()
    res.setHeader('Content-Type', types[extname(path)])
    try { res.end(await readFile(path)) } catch { res.writeHead(404).end() }
  })
  const server = new WebSocketServer({ server: web, path: '/pvp' })
  const send = (ws, value) => { if (ws.readyState === 1) ws.send(JSON.stringify(value)) }
  const lobby = createLobby(createProfiles([], () => {}), send, (ws, game, seat, start, frame) => {
    if (ws.readyState === 1 && !ws.delayUpdates) ws.send(encodeSnapshot(ws, game, seat, start, frame))
  })
  const names = ['青梅', '橘子', '星河', '白露']
  let room, tick = 0
  const step = seconds => lobby.tick(seconds, ++tick)
  server.on('connection', ws => {
    ws.on('close', () => lobby.disconnect(ws))
    ws.on('message', raw => {
      const msg = JSON.parse(raw)
      if (msg.op === 'ping') {
        ws.pings = (ws.pings || 0) + 1
        if (ws.delayPings) return
        return send(ws, { pong:true, seq:msg.seq })
      }
      if (msg.op === 'register') ws.compact = msg.compact === 1
      lobby.input(ws, msg)
      if (msg.op === 'create') room = ws.room
      if (ws.room?.game && msg.op !== 'motion') step(0)
    })
  })
  const browser = await chromium.launch({ channel:'chrome', args:[
    '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
  ] })
  web.listen(0, '127.0.0.1')
  await once(web, 'listening')
  const origin = 'http://127.0.0.1:' + web.address().port
  const errors = [], players = []
  let phone
  async function pageFor(name, entry = '#homePvp', code = '') {
    const touch = name === names[2]
    const page = await browser.newPage({
      viewport:touch ? {width:390,height:844} : {width:1100,height:700},
      isMobile:touch, hasTouch:touch, reducedMotion:'reduce',
    })
    if (touch) phone = await page.context().newCDPSession(page)
    page.setDefaultTimeout(30000)
    page.on('pageerror', error => { console.error(error); errors.push(error.message) })
    await page.goto(origin + (code ? '/#room=' + code : ''))
    if (!code) {
      await dismissUpdate(page)
      await page.click(entry)
    }
    await page.fill('#playerName', name)
    await page.click('#register')
    await page.waitForSelector(entry === '#homeHall' ? '#hallDialog[open]' : '#roomOptions')
    return page
  }
  async function wait(predicate) {
    for (let i = 0; i < 400 && !predicate() && !errors.length; i++) await delay(25)
    assert.deepEqual(errors, [])
    assert.ok(predicate(), String(predicate))
  }
  function until(done) {
    for (let i = 0; i < 120 && !done(); i++) step(0.045)
    assert.ok(done(), JSON.stringify([room.game.current.phase, room.game.current.cause, room.game.score]))
  }
  const snap = (p, name) => process.env.PREVIEW && p.screenshot({ path: '.deploy/doubles-web-' + prefix + name + '.jpg' })
  async function forehand(seat) {
    const page = players[seat]
    if (seat === 2) {
      // Touch on the right half uses the normal long-press serve and hold to hit.
      await phone.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:284,y:320}]})
    } else {
      await page.mouse.down()
    }
    await wait(() => room.game.games[seat].held?.hand === 1)
  }
  async function release(seat) {
    if (seat === 2) return phone.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]})
    await players[seat].mouse.up()
  }
  async function openPoint(play) {
    const game = room.game
    const seat = game.active
    const page = players[seat]
    await page.waitForSelector('#spin')
    if (seat !== 2 || !play) {
      await page.keyboard.press('Space')
      await wait(() => game.current.phase === 'toss')
    }
    if (!play) return
    await forehand(seat)
    until(() => game.current.phase === 'play')
    await release(seat)
  }
  try {
    const host = players[0] = await pageFor(names[0])
    await host.click('#createDoubles')
    await host.waitForSelector('#shareCode')
    const code = await host.innerText('#shareCode')
    assert.match(code, /^[A-Z2-9]{6}$/)
    for (const seat of [2, 1, 3]) {
      const page = players[seat] = await pageFor(names[seat], '#homePvp', seat === 2 ? code : '')
      if (seat === 2) assert.equal(await page.inputValue('#roomCode'), code)
      else await page.fill('#roomCode', code)
      await page.click('#joinRoom button')
      if (seat === 3) break
      await wait(() => room.players.some(p => p.profile.name === names[seat]))
      await page.waitForSelector('#invite')
      assert.equal(await page.innerText('#shareCode'), code)
      assert.ok(!room.game && !room.locked)
      if (coop && seat === 2) {
        await coop(host, page)
        await wait(() => !!room.locked)
        names[1] = '电脑 B1'
        names[3] = '电脑 B2'
        break
      }
      if (seat === 1) await snap(host, 'invite')
    }
    await Promise.all(players.map(p => p.waitForSelector('#lockPlayer')))
    assert.deepEqual(await host.locator('#doublesTeams strong').allTextContents(), names)
    await Promise.all(players.map(async (p, i) => {
      await p.click('#pickCharacter')
      await p.click('[data-profile=' + ids[i] + ']')
      await p.click('#useCharacter')
      await lockPicks(p)
    }))
    await Promise.all(players.map(p => p.waitForSelector('#showdown')))
    // Centre the mouse before the court captures it. Moving it immediately
    // after a toss would brush the serve on clients granting pointer lock.
    await Promise.all(players.map(p => p.mouse.move(550, 350)))
    await snap(host, 'vs')
    // Remove shot dispersion on the test server only. Every hit in the
    // opening rally uses a stationary forehand, even for a wide return.
    mock.method(Math, 'random', () => .5)
    step(4.61)
    const game = room.game
    assert.equal(game.active, 0)
    await Promise.all(players.map(async (p, i) => {
      await p.waitForSelector('#doublesTurn')
      assert.equal(await p.isVisible('#spin'), i === 0)
      assert.equal(await p.isEnabled('#start'), i === 0)
      await p.waitForSelector('#court canvas[data-view=' + (i === 1 ? 'first' : 'third') + ']')
    }))
    await scenario({ host, players, game, room, pageFor, wait, step, until, snap, forehand, release, openPoint, browser, origin })
    assert.deepEqual(errors, [])
  } catch (error) {
    for (const page of players) if (page) {
      console.error(await page.locator('#lobbyTitle, #roomStatus, #turnNow, #action, #hint').allTextContents())
    }
    console.error(room?.game?.current.phase, room?.game?.current.cause, room?.game?.score)
    throw error
  } finally {
    mock.restoreAll()
    await browser.close()
    server.close()
    web.close()
  }
}
