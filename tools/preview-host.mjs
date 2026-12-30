// Share one origin for the public game files and the current room engine.
// Caller chooses loopback, or a specific interface for the phone preview.
import { createServer } from 'node:http'
import { BlockList } from 'node:net'
import { readFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extname } from 'node:path'
import { once } from 'node:events'

const root = new URL('../', import.meta.url)
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp3': 'audio/mpeg',
}
const allowed = /^(index\.html|compare\.html|rally\.js|style\.css|assets\/night-match\.js|assets\/[a-z0-9-]+\.(?:webp|mp3|png))$/

export async function previewHost({
  address = '127.0.0.1',
  cidr = '127.0.0.1/32',
  port = 0,
  phone = false,
  state,
} = {}) {
  const directory =
    state || fileURLToPath(new URL(phone ? '.deploy/mobile-preview/' : '.deploy/preview-rank/', root))
  await mkdir(directory, { recursive: true })
  const peers = new BlockList()
  peers.addSubnet(address, Number(cidr.split('/')[1]))
  const name = phone ? 'rally-phone-preview' : 'rally-desktop-preview'
  const valid = (req) => req.headers.host === host && peers.check(req.socket.remoteAddress)
  const web = createServer(async (req, res) => {
    const path = req.url.split('?')[0].slice(1) || 'index.html'
    if (!valid(req) || !['GET', 'HEAD'].includes(req.method) || !allowed.test(path))
      return res.writeHead(404).end()
    try {
      const bytes = await readFile(new URL(path, root))
      const body =
        path === 'index.html'
          ? bytes.toString('utf8').replace('<head>', '<head>\n    <meta name="' + name + '" content="1" />')
          : bytes
      res.writeHead(200, { 'Content-Type': types[extname(path)], 'Cache-Control': 'no-cache' })
      res.end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  web.listen(port, address)
  await once(web, 'listening')
  const host = address + ':' + web.address().port
  process.env.RALLY_ORIGIN = 'http://' + host
  process.env.STATE_DIRECTORY = directory
  process.env.RALLY_PHONE_PREVIEW = '1'
  try {
    const { server } = await import('../server/index.js')
    web.on('upgrade', (req, socket, head) => {
      if (!valid(req)) return socket.destroy()
      server.handleUpgrade(req, socket, head, (ws) => server.emit('connection', ws, req))
    })
    return process.env.RALLY_ORIGIN + '/'
  } catch (error) {
    web.close()
    throw error
  }
}
