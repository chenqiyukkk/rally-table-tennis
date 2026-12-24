// Two real Chrome clients, the built game and an isolated local WebSocket lobby.
// Step the match explicitly so even a slow software renderer sees each phase.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { WebSocketServer } from 'ws'
import { createLobby } from '../server/lobby.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { dismissUpdate } from './dismiss-update.mjs'
import { lockPicks } from './pvp-picks.mjs'

const types = {'.html':'text/html; charset=utf-8', '.css':'text/css', '.js':'text/javascript', '.webp':'image/webp', '.mp3':'audio/mpeg'}
const web = createServer(async (req, res) => {
  const path = new URL(req.url, origin).pathname.slice(1)
  if (!/^(index\.html|rally\.js|style\.css|assets\/[\w-]+\.(webp|mp3))$/.test(path))
    return res.writeHead(404).end()
  res.setHeader('Content-Type', types[extname(path)])
  res.end(await readFile(path))
})
const server = new WebSocketServer({server: web, path: '/pvp'})
web.listen(0, '127.0.0.1')
await once(web, 'listening')
const origin = 'http://127.0.0.1:' + web.address().port
const seats = [], errors = []
const lobby = createLobby(
  { get: () => null, create: name => ({name, likes: 0}) },
  (ws, data) => ws.send(JSON.stringify(data)),
  (ws, game, seat, start) => ws.send(encodeSnapshot(ws, game, seat, start)),
)
server.on('connection', ws => {
  ws.on('message', raw => {
    const msg = JSON.parse(raw)
    if (msg.op === 'ping') return ws.send('{"pong":true}')
    if (msg.op === 'register') seats.push(ws)
    lobby.input(ws, msg)
    if (msg.op !== 'motion' && ws.room?.game) lobby.tick(0, 0)
  })
})
const browser = await chromium.launch({ channel: 'chrome', args: [
  '--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling',
] })
const pages = []
const both = task => Promise.all(pages.map(task))
const capture = (page, name) => process.env.CAPTURE && page.screenshot({ path: '.deploy/emote-live-' + name + '.jpg' })
const waitFor = async predicate => {
  for (let i = 0; i < 200 && !predicate(); i++) await delay(25)
  assert.ok(predicate(), String(predicate))
}
const advance = seconds => {
  while (seconds > 0.00001) {
    const t = Math.min(0.05, seconds)
    lobby.tick(t, 0)
    seconds -= t
  }
}
async function choose(page, key) {
  await page.keyboard.down('r')
  await page.waitForSelector('#emoteWheel:not([hidden])')
  await page.keyboard.press(key)
  await capture(page, 'wheel')
  await page.keyboard.up('r')
}
try {
  for (let i = 0; i < 2; i++) {
    const p = await browser.newPage({viewport: {width: 1180, height: 735}})
    p.on('console', m => { if (m.type()==='error') console.log(m.text()) })
    p.setDefaultTimeout(16000)
    pages.push(p)
    p.on('pageerror', e => { errors.push(e.message); console.error(e.message) })
    await p.addInitScript(() => {
      window.voices = []
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args) {
        if (this.cue?.startsWith('voice-') || this.cue==='yoshi') {
          const id=this.cue+'.mp3',begin=this.context.currentTime
          window.voices.push(['playing',id,0])
          this.addEventListener('ended',()=>window.voices.push(['ended',id,this.context.currentTime-begin]))
        }
        return start.apply(this,args)
      }
    })
    await p.goto(origin + '/index.html')
    await dismissUpdate(p)
    await p.click('#homePvp')
    await p.fill('#playerName', 'emote-' + i)
    await p.click('#register')
    await p.waitForSelector('#roomOptions', {timeout: 7000}).catch(async e => {
      console.error(await p.innerText('#roomStatus'), seats.length, 'seats')
      throw e
    })
    if (!i) {
      await p.click('#roomEmotes')
      await p.click('[data-emote=heart]')
      await p.click('[data-preview=bow]')
      await p.waitForFunction(() => voices.some(([t, id]) => t === 'playing' && id === 'voice-bow.mp3'))
      await p.waitForSelector('#emoteCanvas')
      await p.waitForFunction(() => document.getElementById('emoteCanvas').width !== 300)
      if (process.env.CAPTURE) {
        await p.waitForTimeout(510)
        await capture(p, 'preview')
      }
      await p.click('#finishEmotes')
    }
  }
  const [host, guest] = pages
  await host.click('#createRoom')
  await host.waitForSelector('#shareCode')
  await guest.fill('#roomCode', await host.innerText('#shareCode'))
  await guest.click('#joinRoom button')
  await guest.click('#pickCharacter')
  await guest.click('[data-profile=dazuo]')
  await guest.click('#useCharacter')
  await both(lockPicks)
  await waitFor(() => seats[0].room?.showdown > 0)
  lobby.tick(4.7, 0)
  const match = seats[0].room.game
  assert.equal(match.active, 0)
  assert.deepEqual(match.wheels, [['heart','groove','crown','spin'], ['beckon','groove','crown','spin']])
  await both(p => p.waitForSelector('#lobby', {state: 'hidden'}))
  await host.keyboard.press('v')
  await host.waitForSelector('#court canvas[data-view=first]')
  const initialBall = { ...match.current.ball }
  await choose(host, 'ArrowLeft')
  await waitFor(() => match.current.human.emote?.id === 'spin')
  advance(.78)
  await both((p, i) => p.waitForSelector(i ? '#theirEmote' : '#myEmote'))
  // Advancing the simulated clock can stop the clip before the guest has
  // decoded it. Wait for real playback just as for the next two emotes.
  await both(p => p.waitForFunction(() => voices.some(([t, id]) => t === 'playing' && id === 'voice-spin.mp3')))
  await capture(host, 'spin-first')
  await capture(guest, 'spin-rival')
  assert.deepEqual(match.current.ball, initialBall)
  advance(.94)
  await both((p, i) => p.waitForSelector(i ? '#theirEmote' : '#myEmote', { state: 'hidden' }))
  await capture(host, 'spin-recovered')
  await choose(host, 'ArrowUp')
  await waitFor(() => match.games[0].human.emote?.id === 'heart')
  advance(.8)
  await both(async (p, i) => {
    await p.waitForSelector(i ? '#theirEmote' : '#myEmote')
    await p.waitForFunction(() => voices.some(([t, id]) => t === 'playing' && id === 'voice-heart.mp3'))
    await capture(p, 'heart-'+i)
  })
  await host.keyboard.down('Space')
  await waitFor(() => match.current.charging != null)
  await both((p, i) => p.waitForSelector(i ? '#theirEmote' : '#myEmote', { state: 'hidden' }))
  assert.equal(match.current.human.emote, null)
  await host.keyboard.up('Space')
  await waitFor(() => match.current.phase === 'toss')
  // The keyboard backhand uses the same server-side pre-receive and
  // cancellation as the right mouse button.
  await guest.keyboard.down('f')
  await waitFor(() => match.receiveHand === -1)
  await guest.keyboard.up('f')
  await waitFor(() => match.receiveHand == null)
  await host.mouse.click(600, 430)
  await waitFor(() => match.current.pendingServe != null)
  for (let i = 0; i < 18 && match.current.phase === 'toss'; i++) advance(.05)
  assert.equal(match.current.phase, 'play')
  // Opening the wheel is blocked during pre-receive. The server may have
  // advanced several snapshots before the receiving client draws the shot.
  await guest.waitForFunction(() => /^1 拍/.test(document.getElementById('shot').textContent))
  await choose(guest, 'ArrowRight')
  await waitFor(() => match.games[1].human.emote?.id === 'groove')
  advance(.15)
  await both((p, i) => p.waitForSelector(i ? '#myEmote' : '#theirEmote'))
  await both(p => p.waitForFunction(() => voices.some(([t,id]) => t === 'playing' && id === 'voice-groove.mp3')))
  await guest.mouse.move(555, 435)
  await guest.mouse.down({button:'right'})
  await waitFor(() => match.current.held?.hand === -1)
  assert.equal(match.current.human.emote, null)
  await both((p, i) => p.waitForSelector(i ? '#myEmote' : '#theirEmote', { state: 'hidden' }))
  await guest.keyboard.press('c')
  await guest.mouse.up({button:'right'})
  await waitFor(() => match.current.shouting)
  advance(.32)
  await both(async (p, i) => {
    await p.waitForSelector('#shout')
    assert.equal(await p.innerText('#shout b'), '哟西！哟西！哟西！')
    await capture(p, 'chant-'+i)
    await p.waitForFunction(() => voices.some(([t,id,pos]) => t === 'ended' && id === 'yoshi.mp3' && pos > 1.85))
    const log = await p.evaluate(() => voices)
    assert.deepEqual(log.filter(([t]) => t === 'error'), [])
    for (const file of ['yoshi', 'voice-heart', 'voice-groove', 'voice-spin'])
      assert.equal(log.filter(([t,id]) => t === 'playing' && id === file+'.mp3').length, 1)
  })
  await guest.mouse.click(580, 450)
  advance(.1)
  assert.equal(match.current.queue, null)
  assert.equal(match.current.held, null)
  advance(1.7)
  assert.equal(match.games[1].shouting, false)
  assert.deepEqual(errors, [])
  console.log('Two Chrome clients heard the full chant and both emotes once. Charge, rally and interruption passed.')
} finally {
  await browser.close()
  server.close()
  web.close()
}
