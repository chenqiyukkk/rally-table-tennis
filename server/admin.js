import { randomBytes, timingSafeEqual } from 'node:crypto'
import { createMonitor } from './monitor.js'

const maxAge = 8 * 60 * 60
const minute = 60000
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
}
function readJson(req) {
  return new Promise((resolve) => {
    let size = 0,
      body = ''
    req.on('data', (chunk) => {
      size += chunk.length
      if (size <= 1024) body += chunk.toString('latin1')
      else resolve(null)
    })
    req.on('error', () => resolve(null))
    req.on('end', () => {
      try {
        const data = JSON.parse(Buffer.from(body, 'latin1').toString('utf8'))
        resolve(data && typeof data === 'object' && !Array.isArray(data) ? data : null)
      } catch {
        resolve(null)
      }
    })
  })
}
export function createAdmin({ origin, key, assets, ...game }) {
  const secure = origin.startsWith('https://')
  // A missing key disables every route. Plain HTTP is reserved for the loopback test site.
  if (
    !key ||
    !/^[a-zA-Z0-9_-]{32,128}$/.test(key) ||
    (!secure && !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
  )
    return { handle: (_req, res) => res.writeHead(404).end(), stop() {} }
  const secret = Buffer.from(key)
  const cookie = secure ? '__Host-rally-admin' : 'rally-dev-admin'
  const monitor = createMonitor(game)
  const attempts = new Map(),
    sessions = new Map(),
    beats = new Map()
  const sweep = setInterval(() => {
    const now = Date.now()
    for (const pool of [attempts, sessions, beats])
      for (const [id, row] of pool) if (row.until <= now) pool.delete(id)
  }, minute).unref()
  function allowed(pool, address, limit, period) {
    const now = Date.now()
    let row = pool.get(address)
    if (!row || row.until <= now) {
      if (pool.size >= 4096 && !row) return false
      row = { until: now + period, count: 0 }
      pool.set(address, row)
    }
    return ++row.count <= limit
  }
  async function handle(req, res) {
    const path = req.url.split('?')[0]
    const reply = (status, body) =>
      res
        .writeHead(status, { ...headers, 'Content-Type': 'application/json; charset=utf-8' })
        .end(JSON.stringify(body))
    const page = Object.hasOwn(assets, path) ? assets[path] : null
    if (page) {
      if (!['GET', 'HEAD'].includes(req.method)) return reply(405)
      res.writeHead(200, { ...headers, 'Content-Type': page.type + '; charset=utf-8' })
      return res.end(req.method === 'HEAD' ? undefined : page.body)
    }
    if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site']))
      return reply(403)
    const post = req.method === 'POST'
    if (
      post &&
      (req.headers.origin !== origin || req.headers['content-type']?.split(';')[0] !== 'application/json')
    )
      return reply(403)
    if (req.headers.origin && req.headers.origin !== origin) return reply(403)
    if (Number(req.headers['content-length']) > 1024) return reply(413)
    // Only the local Caddy proxy can reach the listener. Use its final hop, never a supplied prefix.
    const address = req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress
    if (path === '/presence' && post) {
      if (!allowed(beats, address, 1200, minute)) return reply(429)
      const input = await readJson(req)
      return reply(input && monitor.presence.touch(input, Date.now()) ? 204 : 400)
    }
    const token = (req.headers.cookie || '')
      .split(/;\s*/)
      .find((s) => s.startsWith(cookie + '='))
      ?.slice(cookie.length + 1)
    const setCookie = (value, age) =>
      res.setHeader(
        'Set-Cookie',
        cookie +
          '=' +
          value +
          '; Path=/; Max-Age=' +
          age +
          '; HttpOnly; SameSite=Strict' +
          (secure ? '; Secure' : ''),
      )
    if (path === '/admin/api/login' && post) {
      if (!allowed(attempts, address, 6, 5 * minute)) return reply(429)
      const input = await readJson(req)
      const candidate = Buffer.from(typeof input?.key === 'string' ? input.key : '')
      if (candidate.length !== secret.length || !timingSafeEqual(secret, candidate)) return reply(401)
      attempts.delete(address)
      sessions.delete(token)
      if (sessions.size >= 16) sessions.delete(sessions.keys().next().value)
      const id = randomBytes(32).toString('base64url')
      sessions.set(id, { until: Date.now() + maxAge * 1000 })
      setCookie(id, maxAge)
      monitor.audit('管理员登录')
      return reply(204)
    }
    const valid = () => sessions.get(token)?.until > Date.now()
    if (!valid()) return reply(401)
    if (path === '/admin/api/logout' && post) {
      sessions.delete(token)
      setCookie('', 0)
      monitor.audit('管理员退出')
      return reply(204)
    }
    if (path === '/admin/api/state' && req.method === 'GET') return reply(200, monitor.snapshot())
    if (path === '/admin/api/action' && post) {
      const input = await readJson(req)
      if (!valid()) return reply(401)
      if (!input) return reply(400)
      const result = input.op === 'remove' ? game.board.remove(input) : game.lobby.manage(input)
      if (!result) return reply(409)
      monitor.audit(result)
      return reply(200, { result })
    }
    return reply(404)
  }
  return {
    handle(req, res) {
      handle(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500, headers)
        res.end()
      })
    },
    stop() {
      clearInterval(sweep)
      monitor.stop()
    },
  }
}
