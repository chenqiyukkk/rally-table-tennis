// Exercise the built client on two touch screens. Step the real room clock
// by hand so a slow local WebGL renderer can't skip the serve window.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright-core'
import { WebSocketServer } from 'ws'
import { createLobby } from '../server/lobby.js'
import { encodeSnapshot } from '../server/snapshots.js'

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'],
})
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg',
}
const web = createServer(async (req, res) => {
  const path = new URL(req.url, origin).pathname.slice(1)
  if (!/^(index\.html|rally\.js|[\w-]+\.css|assets\/[\w-]+\.(webp|jpg|mp3))$/.test(path))
    return res.writeHead(404).end()
  res.setHeader('Content-Type', types[extname(path)])
  res.end(await readFile(path))
})
const server = new WebSocketServer({ server: web, path: '/pvp' })
web.listen(0, '127.0.0.1')
await once(web, 'listening')
const origin = 'http://127.0.0.1:' + web.address().port
const errors = [], seats = [], shots = []
const lobby = createLobby(
  { get: () => null, create: name => ({ name, likes: 0 }) },
  (ws, data) => ws.send(JSON.stringify(data)),
  (ws, game, seat, start) => ws.send(encodeSnapshot(ws, game, seat, start)),
)
server.on('connection', ws => {
  ws.on('message', raw => {
    const msg = JSON.parse(raw)
    if (msg.op === 'ping') return ws.send('{"pong":true}')
    if (msg.op === 'register') seats.push(ws)
    if (msg.op === 'press' || msg.op === 'release') shots.push(msg)
    lobby.input(ws, msg)
    if (msg.op !== 'motion' && ws.room?.game) lobby.tick(0, 0)
  })
})

async function waitFor(predicate) {
  for (let i = 0; i < 250 && !predicate(); i++) await delay(30)
  assert.ok(predicate(), String(predicate))
}
async function phone(name, width, height) {
  const page = await browser.newPage({ viewport: { width, height }, hasTouch: true, isMobile: true })
  page.setDefaultTimeout(20000)
  page.on('pageerror', error => errors.push(error.message))
  await page.goto(origin + '/index.html')
  await page.waitForSelector('html.touch-play #homeMenu[open]')
  if (await page.isVisible('#updateDialog[open]')) await page.tap('#acceptUpdate')
  await page.tap('#homePvp')
  await page.fill('#playerName', name)
  await page.tap('#register')
  await page.waitForSelector('#roomOptions')
  const session = await page.context().newCDPSession(page)
  const touch = (type, ...touchPoints) => session.send('Input.dispatchTouchEvent', { type, touchPoints })
  const point = async (selector, id = 1) => {
    const box = await page.locator(selector).boundingBox()
    assert.ok(box, selector + ' must be visible')
    return { id, x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  return { page, point, touch }
}

try {
  const host = await phone('横屏', 844, 390)
  const guest = await phone('竖屏', 390, 844)
  await host.page.tap('#createRoom')
  await host.page.waitForSelector('#shareCode')
  await guest.page.fill('#roomCode', await host.page.innerText('#shareCode'))
  await guest.page.tap('#joinRoom button')
  await Promise.all([host, guest].map(async ({ page }) => {
    await page.tap('#picks[data-step=character] #lockPlayer')
    await page.tap('#equipmentMenu[open] #saveEquipment')
    await page.tap('#picks[data-step=equipment] #lockEquipment')
    await page.waitForSelector('#showdown')
  }))
  lobby.tick(4.7, 0)
  const game = seats[0].room.game
  const [serverPlayer, receiver] = game.games
  await Promise.all([host, guest].map(({ page }) => page.waitForSelector('body.pvp #touchCenter')))

  // The first finger moves even while the second one owns the wheel.
  const stick = await host.point('#touchStick')
  const center = await host.point('#touchCenter', 2)
  await host.touch('touchStart', stick, center)
  await host.page.waitForSelector('#emoteWheel')
  assert.match(await host.page.innerText('#emoteWheel'), /松手释放/)
  await host.touch('touchMove', { ...stick, x: stick.x + 38 }, { ...center, y: center.y - 30 })
  await host.page.waitForSelector('#emoteDial[data-direction="0"]')
  await waitFor(() => serverPlayer.keys.has('KeyD'))
  await host.touch('touchEnd')
  await waitFor(() => serverPlayer.human.emote?.id === 'beckon' && !serverPlayer.keys.size)
  await guest.page.waitForSelector('#theirEmote')
  assert.match(await guest.page.innerText('#theirEmote'), /放马过来/)

  // Interrupt the emote, then simulate the browser cancelling the gesture.
  // Neither the interrupted hold nor a joystick release may toss the ball.
  await host.touch('touchStart', await host.point('#start'))
  await waitFor(() => serverPlayer.charging != null)
  assert.equal(serverPlayer.human.emote, null)
  await host.touch('touchCancel')
  await waitFor(() => serverPlayer.charging == null)
  assert.equal(serverPlayer.phase, 'ready')
  await host.page.waitForSelector('#start')

  // A finger sliding off the button still owns the shot, and the receiver
  // can press early with the other hand.
  await host.touch('touchStart', await host.point('#start'))
  await waitFor(() => serverPlayer.charging != null)
  await host.touch('touchEnd')
  await waitFor(() => serverPlayer.phase === 'toss')
  await guest.page.waitForSelector('#court canvas[data-view=first]')
  const back = await guest.point('#touchBackhand')
  await guest.touch('touchStart', back)
  await waitFor(() => game.receiveHand === -1)
  const fore = await host.point('#touchForehand')
  await host.touch('touchStart', fore)
  await waitFor(() => serverPlayer.held?.hand === 1)
  for (let i = 0; i < 30 && !serverPlayer.canServe; i++) lobby.tick(.02, 0)
  assert.ok(serverPlayer.canServe)
  // Queue the flick and lift together, with no CDP round trip between them.
  await Promise.all([host.touch('touchMove', { ...fore, y: fore.y - 72 }), host.touch('touchEnd')])
  await waitFor(() => game.active === 1)
  assert.equal(receiver.held.hand, -1)
  assert.ok(serverPlayer.launch.stroke.top > 19, 'An upward swipe serves topspin')
  await guest.page.waitForSelector('#court canvas[data-view=third]')
  await Promise.all([guest.touch('touchMove', { ...back, x: back.x - 65 }), guest.touch('touchEnd')])
  await waitFor(() => receiver.queue?.hand === -1)
  assert.deepEqual(shots.map(({ op, v }) => [op, v]), [
    ['press', -1], ['press', 1], ['release', 1], ['release', -1],
  ])
  assert.ok(shots.at(-1).m.across < 0, 'The backhand release includes the lateral brush')
  assert.ok(shots.at(-1).m.aim < 0)
  await guest.page.tap('#touchCenter')
  await waitFor(() => receiver.motion.aim === 0)
  // Verify the bundled joystick reports its source to the authoritative
  // simulation. Merely hovering near the edge must not start a crossover.
  const left = await guest.point('#touchStick')
  const radius = (await guest.page.locator('#touchStick').boundingBox()).width / 2
  await guest.touch('touchStart', { ...left, x: left.x - radius * .5 })
  await waitFor(() => receiver.keys.has('KeyA'))
  lobby.tick(.06, 0)
  assert.equal(receiver.step, '并步')
  await guest.touch('touchMove', { ...left, x: left.x - radius })
  await waitFor(() => receiver.lastTap?.repeat)
  lobby.tick(.08, 0)
  assert.equal(receiver.step, '并步')
  lobby.tick(.08, 0)
  assert.equal(receiver.dash?.touch, true)
  assert.equal(receiver.step, '交叉步')
  await guest.page.waitForFunction(() => document.querySelector('#touchStep').textContent === '交叉步')
  await guest.touch('touchMove', { ...left, x: left.x - radius * .5 })
  await waitFor(() => !receiver.dash)
  lobby.tick(.03, 0)
  assert.equal(receiver.step, '并步')
  await guest.touch('touchEnd')
  await waitFor(() => !receiver.keys.size)
  assert.deepEqual(errors, [])
  console.log('Touch PvP passed: phone pairing, simultaneous movement and emote, serve, early receive and spin.')
} finally {
  await browser.close()
  server.close()
  web.close()
}
