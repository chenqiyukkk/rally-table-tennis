// Start only the standalone loopback preview. Never use the installed
// service, real local profiles, or the public leaderboard in this check.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile, mkdtemp, rm, rmdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { WebSocket } from 'ws'
import { chromium } from 'playwright-core'

const launcher = await readFile('tools/preview-local.mjs', 'utf8')
assert.match(launcher, /preview-host/, 'use the current game instead of packaged server assets')
const state = await mkdtemp(join(tmpdir(), 'rally-desktop-test-'))
const app = spawn(process.execPath, ['tools/preview-local.mjs', '--isolated'], {
  env: { ...process.env, RALLY_TEST_STATE: state, RALLY_OPEN_BROWSER: '0' },
  windowsHide: true,
  stdio: ['ignore', 'pipe', 'inherit'],
})
const timer = setTimeout(() => app.kill(), 60000)
const lines = createInterface({ input: app.stdout })
const sockets = []
let browser
try {
  let url
  for await (const line of lines)
    if (line.startsWith('http://')) {
      url = new URL(line)
      break
    }
  assert.equal(url?.hostname, '127.0.0.1')
  assert.notEqual(url.port, '18764')
  const html = await (await fetch(url)).text()
  assert.match(html, /name="rally-desktop-preview"/)
  assert.match(html, /id="soloRival"/)
  for (const file of ['rally.js', 'style.css', 'assets/rally-night.webp', 'compare.html']) {
    const received = await fetch(new URL(file, url))
    assert.equal(received.status, 200)
    assert.ok(Buffer.from(await received.arrayBuffer()).equals(await readFile(file)), file)
  }
  async function player(name) {
    const ws = new WebSocket(new URL('/pvp', url), { origin: url.origin })
    sockets.push(ws)
    const queue = []
    ws.on('message', (data) => queue.push(JSON.parse(data)))
    await once(ws, 'open')
    const send = (op, v) => ws.send(JSON.stringify({ op, v }))
    const read = async (key, accept = () => true) => {
      for (let i = 0; i < 500; i++) {
        const at = queue.findIndex((m) => key in m && accept(m[key]))
        if (at >= 0) return queue.splice(at, 1)[0][key]
        await new Promise((r) => setTimeout(r, 10))
      }
      throw Error('Missing ' + key + ' ' + JSON.stringify(queue.slice(-2)))
    }
    send('register', name)
    assert.equal((await read('profile')).name, name)
    return { send, read }
  }
  const host = await player('预览一号'),
    ally = await player('预览二号')
  host.send('create', 'doubles')
  ally.send('join', await host.read('room'))
  const offer = await host.read('coop', (item) => item?.id)
  host.send('coop', { id: offer.id, level: 1 })
  const invitation = await ally.read('coop', (item) => item?.level === 1)
  ally.send('coop', { id: invitation.id, accept: true })
  assert.equal((await host.read('paired')).coop, 1)
  assert.equal((await ally.read('paired')).seat, 2)
  browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] })
  const p = await browser.newPage()
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  await p.goto(url.href)
  await p.waitForSelector('#homeMenu[open]')
  assert.match(await p.title(), /滨江夜场/)
  assert.match(await p.innerText('#roomCaption'), /本机/)
  assert.equal(await p.isVisible('#updateDialog'), false, 'local preview starts directly at the home menu')
  await p.click('#homeUpdates')
  await p.click('[data-try=rival]')
  assert.ok(await p.isVisible('#partnerSetup'))
  assert.deepEqual(errors, [])
  console.log(
    'Loopback desktop launcher served current files, two partners joined co-op, Chrome opened the guide.',
  )
} finally {
  clearTimeout(timer)
  lines.close()
  for (const ws of sockets) ws.terminate()
  if (browser) await browser.close()
  if (app.exitCode === null && !app.signalCode) {
    const done = once(app, 'exit')
    app.kill()
    await done
  }
  for (const file of ['players.json', 'rankings.json']) await rm(join(state, file), { force: true })
  await rmdir(state)
}
