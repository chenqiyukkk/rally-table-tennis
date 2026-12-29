import { WebSocketServer } from 'ws'
import { playerStore } from './players.js'
import { createLobby } from './lobby.js'
import { sendSnapshot } from './snapshots.js'
import { RankedGame } from './ranked.js'
import { boardStore } from './scores.js'
import { isRankedLevel } from '../src/difficulty.js'
import { join } from 'node:path'

const players = playerStore(join(process.env.STATE_DIRECTORY || process.cwd(),'players.json'))
const board = boardStore(join(process.env.STATE_DIRECTORY || process.cwd(),'rankings.json'))
players.legacyName = board.legacyName
export const lobby = createLobby(players, send, sendSnapshot)
const activeRanks = new Map()
// An opt-in phone preview shares its HTTP port with the regular room server.
export const server = new WebSocketServer({
  ...(process.env.RALLY_PHONE_PREVIEW === '1' ? { noServer: true } : {
    host: '127.0.0.1',
    port: 18763,
  }),
  path: '/pvp',
  maxPayload: 1024,
  perMessageDeflate: false,
  verifyClient: ({ origin }) => origin === process.env.RALLY_ORIGIN && !!origin,
})
function send(ws, packet) {
  if (ws.readyState !== 1) return
  if (ws.bufferedAmount > 256000) return ws.terminate()
  ws.send(JSON.stringify(packet))
}
function fail(ws, error) {
  send(ws, { error })
  ws.close()
}
server.on('connection', (ws, req) => {
  req?.socket?.setNoDelay?.(true)
  ws._socket?.setNoDelay?.(true)
  ws.on('error', () => ws.terminate())
  if (server.clients.size > 100) return fail(ws, '服务器忙，请稍后再试')
  let allowance = 160,
    last = Date.now()
  const deadline = setTimeout(() => ws.close(), 10000)
  ws.alive = true
  ws.on('pong', () => (ws.alive = true))
  ws.on('close', () => {
    clearTimeout(deadline)
    activeRanks.delete(ws)
    lobby.disconnect(ws)
  })
  ws.on('message', (data) => {
    if (ws.readyState !== 1) return
    const now = Date.now()
    allowance = Math.min(160, allowance + (now - last) * 0.1) - 1
    last = now
    if (allowance < 0) return ws.close()
    let msg
    try {
      msg = JSON.parse(data.toString())
    } catch {
      return ws.close()
    }
    if (!msg || typeof msg.op !== 'string') return
    const rank = activeRanks.get(ws)
    if (rank) return rank.game.input(msg)
    if (!ws.profile) {
      if (msg.compact === 1) ws.compact = true
      if (typeof msg.browserId==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(msg.browserId))
        ws.browserId=msg.browserId
      clearTimeout(deadline)
      if(msg.op==='pvp-board') {
        send(ws,{standings:players.standings(msg.v?.page,msg.v?.name)})
        return ws.close()
      }
      if(msg.op==='rank-list') {
        if(!isRankedLevel(msg.v))return fail(ws,'无效的排行榜')
        send(ws,{ranks:board.list(msg.v)})
        return ws.close()
      }
    }
    if(msg.op==='rank-submit' || msg.op==='rank-join') {
      if(!ws.profile) return fail(ws,'请先登录球员账号。')
      const {level,mine,cpu}=msg.v||{}
      const requestId = Number.isSafeInteger(msg.requestId) ? msg.requestId : undefined
      const error = rankError => send(ws,{rankError,requestId})
      if(!lobby.canRank(ws)) return error('请先离开联机球台。')
      if(!isRankedLevel(level)) return error('仅高级和地狱可参加排位')
      const name = ws.profile.name
      if(msg.op==='rank-join') {
        if(activeRanks.size>=8)return error('排位球台已满，请稍后再试')
        activeRanks.set(ws,{game:new RankedGame(level,name,board,msg.athleteId,msg.equipment),since:now})
        return send(ws,{ranked:level})
      }
      // The score belongs to this session even if a stale client sent another name.
      try {
        if(!board.record(level,name,mine,cpu))return error('成绩格式无效')
        return send(ws,{saved:true,diff:mine-cpu,requestId})
      } catch {
        return error('成绩暂时无法保存')
      }
    }
    if (msg.op==='ping') return send(ws,{pong:true, seq:Number.isSafeInteger(msg.seq) ? msg.seq : undefined})
    lobby.input(ws,msg)
  })
})
const tickMs = 8
let last = performance.now(),
  nextTick = last + tickMs,
  frame = 0
function step() {
  const now = performance.now()
  const seconds = (now - last) / 1000
  last = now
  frame++
  lobby.tick(seconds, frame)
  for (const [ws, rank] of activeRanks) {
    rank.game.update(seconds)
    rank.syncAge = (rank.syncAge ?? 0) + seconds
    if (rank.game.events.length || rank.syncAge + 1e-8 >= 0.036) {
      rank.syncAge = rank.game.events.length ? 0 : rank.syncAge < 0.072 ? Math.max(0, rank.syncAge - 0.036) : 0
      send(ws, { state: rank.game.state() })
      rank.game.events.length = 0
    }
  }
  nextTick += tickMs
  if (nextTick < now - tickMs * 4) nextTick = now + tickMs
  setTimeout(step, Math.max(1, Math.round(nextTick - performance.now())))
}
setTimeout(step, tickMs)
setInterval(() => {
  for (const ws of server.clients) {
    if (!ws.alive) {
      ws.terminate()
      continue
    }
    ws.alive = false
    ws.ping()
  }
  for(const [ws,rank] of activeRanks) if(Date.now()-rank.since>900000) fail(ws,'排位挑战已超时')
  lobby.expire(Date.now())
}, 15000)
