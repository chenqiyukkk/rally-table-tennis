import { WebSocketServer } from 'ws'
import { randomInt } from 'node:crypto'
import { Match } from './match.js'
import { athlete } from '../src/characters.js'
import { RankedGame } from './ranked.js'
import { boardStore, cleanName } from './scores.js'
import { join } from 'node:path'

const rooms = new Map()
const activeRanks = new Map()
const board = boardStore(join(process.env.STATE_DIRECTORY || process.cwd(),'rankings.json'))
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const server = new WebSocketServer({
  host: '127.0.0.1',
  port: 18763,
  path: '/pvp',
  maxPayload: 1024,
  verifyClient: ({ origin }) => origin === process.env.RALLY_ORIGIN && !!origin,
})
function send(ws, packet) {
  if (ws.readyState === 1 && ws.bufferedAmount < 64000) ws.send(JSON.stringify(packet))
}
function fail(ws, error) {
  send(ws, { error })
  ws.close()
}
server.on('connection', (ws) => {
  ws.on('error', () => ws.terminate())
  if (server.clients.size > 100) return fail(ws, '服务器忙，请稍后再试')
  let room,
    seat,
    allowance = 160,
    last = Date.now()
  const deadline = setTimeout(() => ws.close(), 10000)
  ws.alive = true
  ws.on('pong', () => (ws.alive = true))
  ws.on('close', () => {
    clearTimeout(deadline)
    activeRanks.delete(ws)
    if (!room || rooms.get(room.code) !== room) return
    rooms.delete(room.code)
    for (const other of room.players) if (other !== ws) fail(other, '对手已离开，房间已关闭')
  })
  ws.on('message', (data) => {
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
    if (!room) {
      clearTimeout(deadline)
      if(msg.op==='rank-list') {
        if(![1,2].includes(msg.v))return fail(ws,'无效的排行榜')
        send(ws,{ranks:board.list(msg.v)})
        return ws.close()
      }
      if(msg.op==='rank-submit') {
        const {level,name,mine,cpu}=msg.v||{}
        try {
          if(!board.record(level,name,mine,cpu))return fail(ws,'成绩格式无效')
          send(ws,{saved:true,diff:mine-cpu})
          return ws.close()
        } catch {
          return fail(ws,'成绩暂时无法保存')
        }
      }
      if(msg.op==='rank-join') {
        const {level,name}=msg.v||{}
        const nick=cleanName(name)
        if(![1,2].includes(level)||!nick)return fail(ws,'昵称只用文字、数字、空格或 . _ -，最多 16 字')
        if(activeRanks.size>=8)return fail(ws,'排位球台已满，请稍后再试')
        activeRanks.set(ws,{game:new RankedGame(level,nick,board,athlete(msg.athleteId).id),since:now})
        return send(ws,{ranked:level})
      }
      if (msg.op === 'create') {
        let code
        do {
          code = Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
        } while (rooms.has(code))
        room = { code, players: [], last: now }
        rooms.set(code, room)
      } else if (msg.op === 'join') {
        const target = rooms.get(msg.v)
        if (!target) return fail(ws, '房间不存在或已关闭')
        if (target.players.length !== 1) return fail(ws, '房间已满，换个房间试试')
        room = target
      } else return ws.close()
      ws.athleteId = athlete(msg.athleteId).id
      seat = room.players.push(ws) - 1
      send(ws, { room: room.code })
      if (seat === 1) {
        room.game = new Match(room.players.map(client => client.athleteId))
        room.last = now
        for (const client of room.players) send(client, { start: true })
      }
      return
    }
    if (!room.game) return
    if (msg.op !== 'motion') room.last = now
    room.game.input(seat, msg)
  })
})
let last = performance.now(),
  frame = 0
setInterval(() => {
  const now = performance.now()
  frame++
  for (const room of rooms.values()) {
    const game = room.game
    if (!game) continue
    game.update((now - last) / 1000)
    if (!game.events.length && frame % (game.current.phase === 'ready' || game.timeout ? 6 : 3))
      continue
    room.players.forEach((ws, i) => send(ws, { state: game.state(i) }))
    game.events.length = 0
  }
  for (const [ws, rank] of activeRanks) {
    rank.game.update((now-last)/1000)
    if(rank.game.events.length || frame%3===0){
      send(ws,{state:rank.game.state()})
      rank.game.events.length=0
    }
  }
  last = now
}, 12)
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
  for (const room of rooms.values())
    if (Date.now() - room.last > 900000) {
      for (const ws of room.players) fail(ws, '房间闲置超时，请重新建房')
      rooms.delete(room.code)
    }
}, 15000)
