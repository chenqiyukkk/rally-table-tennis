// Run two independent renderers against one manually stepped lobby. No network
// ports, saved accounts or production test hooks are needed.
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { createLobby } from '../server/lobby.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { athlete } from '../src/characters.js'
import { blank } from '../src/physics.js'
import { diveTiming } from '../src/motion.js'
import { lockPicks } from './pvp-picks.mjs'
import { dismissUpdate } from './dismiss-update.mjs'

const bundle = await build({
  entryPoints: ['src/entry.js'],
  loader: { '.glb': 'binary' },
  bundle: true,
  write: false,
})
const lobby = createLobby(
  { get: () => null, create: (name) => ({ name, likes: 0 }) },
  (ws, data) => ws.send(JSON.stringify(data)),
  (ws, game, seat, start) => ws.send(encodeSnapshot(ws, game, seat, start)),
)
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
})
const clients = [], pages = [], errors = []
const view = (page, mode) => page.waitForSelector(`#court canvas[data-view="${mode}"]`)
async function capture(id, stage) {
  if (!process.env.CAPTURE) return
  await Promise.all(pages.map(async (page, i) => {
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
    await page.screenshot({ path: `.deploy/dive-${id}-${stage}-${i}.jpg`, quality: 92 })
  }))
}

try {
  for (const i of [0, 1]) {
    const viewport = i ? { width: 390, height: 792 } : { width: 1280, height: 720 }
    const page = await browser.newPage({ viewport, reducedMotion: i ? 'reduce' : 'no-preference' })
    pages.push(page)
    page.setDefaultTimeout(12000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route('http://localhost/**', (route) => {
      const name = new URL(route.request().url()).pathname.slice(1)
      if (name === 'rally.js')
        return route.fulfill({ contentType: 'application/javascript', body: bundle.outputFiles[0].text })
      if (/^(index\.html|style\.css|assets\/[\w-]+\.(webp|mp3))$/.test(name)) return route.fulfill({ path: name })
      return route.fulfill({ status: 404 })
    })
    await page.routeWebSocket(/[/]pvp$/, (socket) => {
      const client = { readyState: 1, send: (raw) => socket.send(raw) }
      clients.push(client)
      socket.onMessage((raw) => {
        const msg = JSON.parse(raw)
        if (msg.op === 'ping') return socket.send('{"pong":true}')
        lobby.input(client, msg)
      })
    })
    await page.goto('http://localhost/index.html')
    await dismissUpdate(page)
    await page.click('#homePvp')
    await page.fill('#playerName', 'dive-' + i)
    await page.click('#register')
    await page.click('#findMatch')
  }
  for (const [i, page] of pages.entries()) {
    await page.click('#pickCharacter')
    await page.click(i ? '[data-profile=dazuo]' : '[data-profile=ma]')
    await page.click('#useCharacter')
    await lockPicks(page)
  }
  await pages[0].waitForSelector('#showdown')
  lobby.tick(4.7, 1)
  for (const page of pages) await page.waitForSelector('#lobby', { state: 'hidden' })
  const match = clients[0].room.game
  for (const seat of [0, 1]) {
    match.first = seat
    match.ready()
    lobby.tick(0, 0)
    await pages[seat].waitForSelector('#view:enabled')
    await pages[1 - seat].waitForSelector('#view:disabled')
    if (seat === 0) await pages[0].keyboard.press('v')
    await view(pages[seat], seat ? 'third' : 'first')
    await view(pages[1 - seat], 'first')
    await pages[1 - seat].keyboard.press('v')
    const g = match.current
    const id = g.athleteId
    assert.equal(id, seat ? 'dazuo' : 'ma')
    // Put the ball in reach and let the real match compute and relay the drive.
    const key = seat ? 'KeyD' : 'KeyA'
    match.input(seat, { op: 'down', v: key })
    match.input(seat, { op: 'up', v: key })
    match.input(seat, { op: 'down', v: key })
    match.update(0.08)
    match.update(0.06)
    g.human.x = 0
    const ball = { ...blank(g.direction * 0.39, 1.14, g.human.z - 0.36), vz: 4 }
    Object.assign(g, { phase: 'play', receiver: 1, remaining: 0, elapsed: 0, rally: 2, ball, samples: [ball] })
    match.input(seat, { op: 'press', v: 1 })
    g.held.start -= 0.35
    match.input(seat, { op: 'release', v: 1, m: seat ? { up: 0.51, speed: 0.52 } : { up: 0, speed: 0 } })
    assert.equal(match.current.last, '倒地爆冲')
    lobby.tick(0, 3)
    const { vx, vy, vz } = match.current.ball
    const speed = String(Math.round(3.6 * Math.hypot(vx, vy, vz)))
    for (const page of pages) {
      await view(page, 'dive')
      await page.waitForSelector('#diveCut')
      assert.ok((await page.textContent('#divePlayer')).includes(athlete(id).name))
      assert.equal(await page.textContent('#diveSpeed'), speed)
      await page.keyboard.press('v')
    }
    await capture(id, 'hit')
    for (let i = 0; i < 8; i++) lobby.tick(0.1, 3)
    for (const page of pages) {
      await page.waitForFunction(() => {
        const bar = document.getElementById('diveProgress')
        return new DOMMatrix(getComputedStyle(bar).transform).a > 0.7
      })
      await view(page, 'dive')
    }
    await capture(id, 'plant')
    for (let i = 8; i < Math.ceil(diveTiming.cut * 10); i++) lobby.tick(0.1, 3)
    assert.equal(match.current.diveCut, null)
    for (const [i, page] of pages.entries()) {
      await page.waitForSelector('#diveCut', { state: 'hidden' })
      await view(page, i ? 'third' : 'first')
    }
  }
  assert.deepEqual(errors, [])
  console.log('Both PvP clients watched both diving forehands, ignored V and restored their original views.')
} catch (e) {
  console.error(errors, await Promise.all(pages.map((page) => page.locator('#court canvas').getAttribute('data-view'))))
  throw e
} finally {
  await browser.close()
}
