import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { WebSocket } from 'ws'

const preview = spawn(process.execPath, ['tools/preview-mobile.mjs', '--loopback'], {
  stdio: ['ignore', 'pipe', 'inherit'], windowsHide: true,
})
const lines = createInterface({input: preview.stdout})
const timer = setTimeout(() => preview.kill(), 15000)
try {
  let url
  for await (const line of lines) {
    if (!line.startsWith('http://')) continue
    url = new URL(line)
    break
  }
  assert.equal(url?.hostname, '127.0.0.1')
  const html = await (await fetch(url)).text()
  assert.match(html, /name="rally-phone-preview"/)
  for (const id of ['touchStick', 'touchForehand', 'useStick', 'useButtons', 'enableTilt']) {
    assert.ok(html.includes('id="' + id + '"'), 'Missing mobile control: ' + id)
  }
  for (const name of ['rally.js?v=touch', 'assets/ma.webp', 'style.css', 'assets/yoshi.mp3', 'assets/night-match.js']) {
    const response = await fetch(new URL(name, url), { method: 'HEAD' })
    assert.equal(response.status, 200, name)
  }
  for (const name of ['admin', 'server/index.js', '.deploy/mobile-preview/players.json', 'README.md'])
    assert.equal((await fetch(new URL(name, url))).status, 404, name)
  const socket = new WebSocket(new URL('/pvp', url), { origin: url.origin })
  await once(socket, 'open')
  socket.send(JSON.stringify({op:'rank-list', v:2}))
  const [result] = await once(socket, 'message')
  assert.ok(Array.isArray(JSON.parse(result).ranks))
  socket.close()
  console.log('Phone preview passed: browser files, isolated room service and local leaderboard.')
} finally {
  clearTimeout(timer)
  lines.close()
  if (preview.exitCode === null) {
    const done = once(preview, 'exit')
    preview.kill()
    await done
  }
}
