// Started manually on a trusted LAN. Serve only the public game assets, with
// a separate local leaderboard and the same WebSocket protocol as the site.
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { BlockList } from 'node:net'
import { readFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname } from 'node:path'
import { once } from 'node:events'
import { createInterface } from 'node:readline/promises'

const local = process.argv.includes('--loopback')
const choices = Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
  addresses.filter(a => a.family === 'IPv4' && !a.internal && a.cidr &&
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)).map(a => ({ ...a, name })))
if (!local && !choices.length) {
  console.error('未找到局域网 IPv4 地址，请先连接与手机相同的 Wi-Fi。')
  process.exit(1)
}
let index = 0
if (!local && choices.length > 1) {
  choices.forEach(({ name, address }, i) => console.log(i + 1, name, address))
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  index = Number(await prompt.question('请选择与手机同网的网卡编号：')) - 1
  prompt.close()
  if (!choices[index]) process.exit(1)
}
const { address, cidr } = local ? { address: '127.0.0.1', cidr: '127.0.0.1/32' } : choices[index]
const peers = new BlockList()
peers.addSubnet(address, Number(cidr.split('/')[1]))
const root = new URL('../', import.meta.url)
const state = new URL('.deploy/mobile-preview/', root)
await mkdir(state, { recursive: true })
const html = (await readFile(new URL('index.html', root), 'utf8'))
  .replace('<head>', '<head>\n    <meta name="rally-phone-preview" content="1" />')
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg' }
const allowed = /^(index\.html|compare\.html|rally\.js|style\.css|assets\/(?:[a-z0-9-]+\.(?:webp|mp3|png)))$/
const valid = req => req.headers.host === host && peers.check(req.socket.remoteAddress)
const web = createServer(async (req, res) => {
  const path = req.url.split('?')[0].slice(1) || 'index.html'
  if (!valid(req) || !['GET', 'HEAD'].includes(req.method) || !allowed.test(path))
    return res.writeHead(404).end()
  try {
    const body = path === 'index.html' ? html : await readFile(new URL(path, root))
    res.writeHead(200, { 'Content-Type': types[extname(path)], 'Cache-Control': 'no-cache' })
    res.end(body)
  } catch { res.writeHead(404).end() }
})
web.listen(local ? 0 : 18765, address)
await once(web, 'listening')
const host = address + ':' + web.address().port
process.env.RALLY_ORIGIN = 'http://' + host
process.env.STATE_DIRECTORY = (local && process.env.RALLY_TEST_STATE) || fileURLToPath(state)
process.env.RALLY_PHONE_PREVIEW = '1'
const { server } = await import('../server/index.js')
web.on('upgrade', (req, socket, head) => {
  if (!valid(req)) return socket.destroy()
  server.handleUpgrade(req, socket, head, ws => server.emit('connection', ws, req))
})
console.log('同一局域网的手机浏览器打开下方地址，推荐横屏。')
console.log(process.env.RALLY_ORIGIN + '/')
console.log('仅供局域网试玩，昵称和成绩保存在这台电脑上。按 Ctrl+C 停止。')
