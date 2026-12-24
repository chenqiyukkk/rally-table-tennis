import os from 'node:os'
import { statfs, writeFile, rename } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { rankedLevels } from '../src/difficulty.js'

const modes = ['menu', 'solo', 'rank', 'camp', 'tutorial', 'pvp']
const minute = 60000

export function createPresence() {
  const seen = new Map()
  return {
    touch({ id, mode }, now) {
      if (
        typeof id !== 'string' ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) ||
        !modes.includes(mode)
      )
        return false
      if (seen.size >= 5000 && !seen.has(id)) return false
      seen.set(id, { mode, now })
      return true
    },
    count(users, ranks, now) {
      const clients = new Map()
      for (const [id, item] of seen) {
        if (now - item.now >= minute) seen.delete(id)
        else clients.set(id, item.mode)
      }
      for (const ws of ranks.keys()) clients.set(ws.browserId || ws, 'rank')
      for (const user of users) {
        const id = user.browserId || user.id
        // A signed-in browser also keeps its socket during practice and solo play.
        if (user.status === '在线' && clients.has(id)) continue
        clients.set(id, user.status === '在线' ? 'menu' : 'pvp')
      }
      const breakdown = Object.fromEntries(modes.map((key) => [key, 0]))
      for (const key of clients.values()) breakdown[key]++
      return { online: clients.size, breakdown }
    },
  }
}

function cpuTime() {
  let total = 0,
    idle = 0
  const cpus = os.cpus()
  for (const { times } of cpus) {
    total += Object.values(times).reduce((a, b) => a + b, 0)
    idle += times.idle
  }
  return { total, idle, cores: cpus.length }
}

export function createMonitor({ dir, lobby, activeRanks, players, server, board }) {
  const presence = createPresence()
  const path = join(dir, 'traffic.json')
  let samples = [],
    writing = false,
    storageOk = true,
    cpu = null,
    previous = cpuTime(),
    disk = null
  const log = []
  function audit(message) {
    log.unshift({ time: Date.now(), message })
    log.length = Math.min(log.length, 100)
    console.info('[admin]', message)
  }
  try {
    const saved = JSON.parse(readFileSync(path, 'utf8'))
    if (Array.isArray(saved))
      samples = saved
        .slice(-1440)
        .filter((row) => Array.isArray(row) && row.length === 3 && row.every(Number.isSafeInteger))
  } catch (e) {
    if (e.code !== 'ENOENT') audit('在线历史读取失败')
  }
  async function persist() {
    if (writing) return
    writing = true
    try {
      await writeFile(path + '.tmp', JSON.stringify(samples), { mode: 0o600 })
      await rename(path + '.tmp', path)
      storageOk = true
    } catch {
      if (storageOk) audit('在线历史写入失败')
      storageOk = false
    } finally {
      writing = false
    }
  }
  function sample(now) {
    const { users } = lobby.inspect()
    const { online } = presence.count(users, activeRanks, now)
    const t = Math.floor(now / minute) * minute
    const last = samples.at(-1)
    if (last?.[0] === t) {
      last[1] = Math.max(last[1], online)
      last[2] = Math.max(last[2], users.length)
    } else {
      samples = samples.filter(([at]) => at > t - 1440 * minute && at < t)
      samples.push([t, online, users.length])
      if (last) void persist()
    }
  }
  async function space() {
    try {
      const fs = await statfs(dir)
      disk = { total: fs.blocks * fs.bsize, used: (fs.blocks - fs.bfree) * fs.bsize }
    } catch {
      disk = null
    }
  }
  const timer = setInterval(() => {
    const next = cpuTime()
    if (next.total > previous.total)
      cpu = Math.max(
        0,
        Math.min(100, 100 * (1 - (next.idle - previous.idle) / (next.total - previous.total))),
      )
    previous = next
    sample(Date.now())
  }, 5000).unref()
  const storageTimer = setInterval(space, 30000).unref()
  void space()
  sample(Date.now())
  audit('RALLY 服务已启动')
  return {
    audit,
    presence,
    stop() {
      clearInterval(timer)
      clearInterval(storageTimer)
    },
    snapshot() {
      const now = Date.now()
      sample(now)
      const state = lobby.inspect()
      const totals = presence.count(state.users, activeRanks, now)
      for (const user of state.users) delete user.browserId
      return {
        now,
        ...state,
        ...totals,
        history: samples,
        log,
        storageOk,
        ranked: activeRanks.size,
        registered: players.size,
        boards: Object.fromEntries(rankedLevels.map(level => [level, board.records(level)])),
        host: {
          cpu,
          cores: previous.cores,
          mem: os.totalmem(),
          used: os.totalmem() - os.freemem(),
          disk,
          uptime: os.uptime(),
          processUptime: process.uptime(),
          rss: process.memoryUsage().rss,
          node: process.version,
          platform: os.platform(),
          connections: server.clients.size,
        },
      }
    },
  }
}
