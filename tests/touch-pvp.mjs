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
import { trialClient } from './trial-client.mjs'

const sukuna = process.argv.includes('--sukuna')
const checkShots = sukuna || process.argv.includes('--striker')
const tilt = process.argv.includes('--tilt')
if (checkShots && !sukuna) await import('./trial-profile.js')
const trial = checkShots && !sukuna && await trialClient()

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
  res.end(trial && path === 'rally.js' ? trial : await readFile(path))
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
    if (msg.op === 'register') {
      ws.compact = msg.compact === 1
      seats.push(ws)
    }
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
  if (tilt) {
    await page.evaluate(() => {
      // Use the same physical axes for both viewport sizes.
      Object.defineProperty(screen.orientation, 'angle', { value: 0 })
      window.testGamma = 0
      window.testBeta = 35
      setInterval(() => {
        window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', {
          alpha: 0, beta: window.testBeta, gamma: window.testGamma,
        }))
      }, 30)
    })
    await page.tap('#homeSettings')
    await page.tap('#editTilt')
    await page.tap('#enableTilt')
    await page.waitForSelector('html.tilt-play', { state: 'attached' })
    await page.tap('#closeControls')
  }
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

async function testTilt(host, guest, game) {
  const [serverPlayer, receiver] = game.games
  const lean = (gamma, beta = 35) => guest.page.evaluate(([g, b]) => {
    window.testGamma = g
    window.testBeta = b
  }, [gamma, beta])
  for (const { page } of [host, guest]) {
    for (const id of ['touchStick', 'touchBackhand', 'touchForehand']) assert.ok(await page.isHidden('#' + id))
  }
  await lean(12)
  await waitFor(() => receiver.keys.has('KeyD'))
  lobby.tick(.06, 0)
  assert.equal(receiver.step, '并步')
  await lean(0)
  await waitFor(() => !receiver.keys.size)
  await lean(-28)
  await waitFor(() => receiver.lastTap?.code === 'KeyA' && receiver.lastTap.repeat)
  lobby.tick(.08, 0)
  lobby.tick(.08, 0)
  assert.equal(receiver.dash?.touch, true)
  assert.equal(receiver.step, '交叉步')
  // Follow the outside arc without crossing neutral. The server must see
  // a diagonal, a retreat, then a forward step from actual sensor packets.
  await lean(-27, 52)
  await waitFor(() => receiver.dash?.x < 0 && receiver.dash.z > 0)
  assert.ok(Math.abs(Math.hypot(receiver.dash.x, receiver.dash.z) - 1) < 1e-6)
  await lean(0, 58)
  await waitFor(() => receiver.dash?.z === 1)
  lobby.tick(.02, 0)
  assert.equal(receiver.step, '快速退台')
  await lean(0)
  await waitFor(() => !receiver.keys.size)
  await lean(0, 12)
  await waitFor(() => receiver.lastTap?.repeat && receiver.keys.has('KeyW'))
  lobby.tick(.08, 0)
  lobby.tick(.08, 0)
  assert.equal(receiver.step, '上步抢攻')
  // A short tap on the PvP wheel must also recenter a tilted phone.
  await guest.page.tap('#touchCenter')
  await waitFor(() => !receiver.keys.size && !receiver.dash)
  await guest.page.waitForSelector('html.tilt-play', { state: 'attached' })
  await guest.touch('touchStart', await guest.point('#touchCrouch'))
  await waitFor(() => receiver.keys.has('ShiftLeft'))
  await guest.touch('touchEnd')
  await waitFor(() => !receiver.keys.size)

  assert.deepEqual(shots, [], 'Center and crouch must not send any strokes')
  // Hold the right half through both the toss and backswing, then lift
  // during the hitting window. No separate serve button or second finger.
  await host.touch('touchStart', { id: 1, x: 590, y: 207 })
  await waitFor(() => serverPlayer.charging != null)
  lobby.tick(.08, 0)
  await waitFor(() => serverPlayer.phase === 'toss' && serverPlayer.held?.hand === 1)
  await guest.page.waitForSelector('#court canvas[data-view=first]')
  for (let i = 0; i < 80 && !serverPlayer.canServe; i++) lobby.tick(.01, 0)
  assert.ok(serverPlayer.canServe)
  await Promise.all([host.touch('touchMove', { id: 1, x: 590, y: 127 }), host.touch('touchEnd')])
  await waitFor(() => game.active === 1)
  assert.ok(shots[1].m.up > 0 && serverPlayer.launch.stroke.top > 19)
  await guest.page.waitForSelector('#court canvas[data-view=third]')
  // Cross the midline on the portrait screen. The starting half owns the stroke.
  await guest.touch('touchStart', { id: 1, x: 160, y: 440 })
  await Promise.all([guest.touch('touchMove', { id: 1, x: 250, y: 440 }), guest.touch('touchEnd')])
  await waitFor(() => receiver.queue?.hand === -1)
  assert.deepEqual(shots.map(({ op, v }) => [op, v]), [
    ['press', 1], ['release', 1], ['press', -1], ['release', -1],
  ])
  assert.ok(shots[3].m.across > 0)
  assert.equal(receiver.keys.size, 0)
  console.log('Tilt PvP passed: movement, crossover, recenter, button isolation, topspin serve and cross-screen return.')
}

async function testSwipe(host, guest, game) {
  const [serverPlayer, receiver] = game.games
  // Both seats keep moving with the left thumb. Cross the center line
  // with the second finger before lifting it on either device.
  async function cross(phone, direction) {
    const { width, height } = phone.page.viewportSize()
    const origin = await phone.point('#touchStick')
    const walking = { ...origin, x: origin.x + direction * 22 }
    const stroke = { id: 2, x: width * (.5 + direction * .1), y: height * .44 }
    await phone.touch('touchStart', walking, stroke)
    await phone.touch('touchMove', walking, { ...stroke, x: width - stroke.x })
  }
  await host.page.waitForFunction(() => document.querySelector('#shot').textContent === '我方发球')
  await cross(host, 1)
  await waitFor(() => serverPlayer.keys.has('KeyD') && serverPlayer.held?.hand === 1)
  await cross(guest, -1)
  await waitFor(() => receiver.keys.has('KeyA') && game.receiveHand === -1)
  await host.touch('touchCancel')
  await guest.touch('touchCancel')
  await waitFor(() => !serverPlayer.held && !game.receiveHand && !serverPlayer.keys.size && !receiver.keys.size)
  assert.deepEqual(shots.splice(0).map(({ op, v }) => [op, v]), [['press', 1], ['press', -1]])
  assert.equal(serverPlayer.phase, 'toss')
  // No simulated time passes while changing schemes. Finish this same
  // serve with the original button workflow and verify no stale strokes.
  await Promise.all([host, guest].map(async ({ page }) => {
    await page.tap('#pause')
    await page.tap('#pauseSettings')
    await page.tap('#useButtons')
    await page.tap('#closeControls')
    await page.tap('#resume')
    await page.waitForSelector('#touchForehand')
  }))
}

async function play() {
  const host = await phone('横屏', 844, 390)
  const guest = await phone('竖屏', 390, 844)
  await host.page.tap('#createRoom')
  await host.page.waitForSelector('#shareCode')
  await guest.page.fill('#roomCode', await host.page.innerText('#shareCode'))
  await guest.page.tap('#joinRoom button')
  await Promise.all([host, guest].map(async ({ page }) => {
    if (checkShots) {
      await page.tap('#pickCharacter')
      await page.tap(sukuna ? '[data-profile=sukuna]' : '[data-profile=striker]')
      await page.tap('#useCharacter')
    }
    await page.tap('#picks[data-step=character] #lockPlayer')
    await page.tap('#equipmentMenu[open] #saveEquipment')
    await page.tap('#picks[data-step=equipment] #lockEquipment')
    await page.waitForSelector('#showdown')
  }))
  lobby.tick(4.7, 0)
  const game = seats[0].room.game
  const [serverPlayer, receiver] = game.games
  await Promise.all([host, guest].map(({ page }) => page.waitForSelector('body.pvp #touchCenter')))
  if (tilt) return testTilt(host, guest, game)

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
  await testSwipe(host, guest, game)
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
  if (checkShots) {
    assert.equal(receiver.striker.stacks, 0)
    const presses = shots.length
    await host.page.tap('#arm-slice')
    await guest.page.tap('#arm-drive')
    await guest.page.tap('#arm-fire')
    await waitFor(() => (sukuna ? serverPlayer.striker.veil > 0 : serverPlayer.striker.armed === 'slice') && receiver.striker.armed === 'fire')
    if (sukuna) {
      await guest.page.waitForSelector('#curseVeil:visible')
      assert.ok(await host.page.isHidden('#curseVeil'))
    }
    await host.page.waitForFunction(name => document.querySelector('#shotInfo').textContent.includes(name), sukuna ? '開' : '焰击')
    await guest.page.waitForFunction(name => document.querySelector('#shotInfo').textContent.includes(name), sukuna ? '解' : '侧切')
    assert.equal(shots.length, presses, 'skill touches must not issue extra swings')
    assert.equal(receiver.queue.hand, -1)
  }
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
  if (checkShots) {
    // The room is stepped by hand. Set a reproducible incoming ball and use
    // actual touch press/release packets for both contacts, never fabricated costs.
    function incoming(g) {
      assert.equal(game.current, g)
      Object.assign(g, { remaining: 0, elapsed: .4, receiver: 1, samples: [], queue: null, held: null })
      Object.assign(g.human, { x: 0, z: 2.04, vx: 0, vz: 0 })
      Object.assign(g.ball, { x: .404, y: 1.21, z: 1.7, vz: 4, vx: 0, vy: 0 })
      g.samples = [{ ...g.ball, z: 2 }]
      lobby.tick(0, 0)
    }
    incoming(receiver)
    await guest.page.tap('#touchForehand')
    await waitFor(() => game.active === 0)
    assert.equal(game.current.ball.attack, 'fire')
    if (sukuna) {
      assert.equal(receiver.conditions[0].morale,0)
      assert.ok(game.current.ball.critical)
      await Promise.all([[host,'rival'],[guest,'mine']].map(async ([phone,side])=>{
        await phone.page.waitForSelector('#gojoFx[data-technique=fire]:visible')
        const popup=phone.page.locator('#skillCasts .skill-cast[data-side='+side+']')
        assert.equal(await popup.locator('b').textContent(),'開')
        assert.equal(await popup.locator('strong').textContent(),(side==='mine'?'我方':'对手')+'两面宿傩')
      }))
    }
    await guest.page.waitForSelector('#arm-fire.cooling')
    await host.page.waitForSelector('[data-cue="c-trail"]:visible')
    assert.equal(await guest.page.innerText('#arm-fire small'), '5')
    assert.equal(await guest.page.innerText('#arm-drive small'), '')
    const before = serverPlayer.conditions[0].stamina
    incoming(serverPlayer)
    await host.page.tap('#touchForehand')
    await waitFor(() => game.active === 1)
    await host.page.waitForSelector('#arm-slice.cooling')
    if (!sukuna) await guest.page.waitForFunction(() => document.querySelector('#shotInfo').textContent.includes('←'))
    assert.equal(game.current.ball.slash, sukuna ? undefined : -1)
    assert.equal(game.current.ball.fireReply, sukuna ? undefined : true)
    Object.assign(game.current.ball, { x: 0, y: .781, z: .72, vy: -2, vz: 4 })
    lobby.tick(.02, 0)
    assert.equal(game.current.ball.slash, undefined)
    if (sukuna) {
      assert.equal(serverPlayer.conditions[0].fireMorale,undefined)
      assert.ok(receiver.striker.shockNext)
    } else {
      assert.equal(serverPlayer.conditions[0].fireMorale, -10)
      assert.ok(before - serverPlayer.conditions[0].stamina > 9.75)
    }
    await guest.page.waitForFunction(() => !document.querySelector('#shotInfo').textContent.includes('←'))
    // Each client's meter interpolates independently for up to 750 ms.
    // Both must converge on the server values, even at different frame rates.
    const { stamina, morale } = serverPlayer.conditions[0]
    const target = [Math.round(stamina), Math.round(morale)].join(',')
    for (const [phone, selector] of [[host, '#myResources b'], [guest, '#theirResources b']]) {
      await phone.page.waitForFunction(({ selector, target }) =>
        Array.from(document.querySelectorAll(selector), b => b.textContent).join(',') === target, { selector, target })
    }
    console.log('Touch PvP skill selection, fire, counter, synchronized cooldowns and mirrored deflection passed.')
  }
  assert.ok(seats.every(ws => ws.compact))
  for (const { page } of [host, guest]) {
    await page.tap('#pause')
    await page.waitForSelector('#networkStats')
    const metrics = await page.locator('#networkStats dd').allTextContents()
    assert.equal(metrics.length, 4)
    for (const metric of metrics) assert.match(metric, /^\d+ ms$/)
    assert.ok(await page.locator('#networkStats').evaluate(el => el.scrollWidth <= el.clientWidth + 1))
    await page.tap('#resume')
  }
  console.log('Touch PvP passed: pairing, moving during swipes, cancellation, emotes, classic serve, early receive and spin.')
}

try {
  await play()
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
  web.close()
}
