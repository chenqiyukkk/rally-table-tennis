import { Match } from './match.js'
import { playableId } from '../src/characters.js'
import { normalizeEquipment } from '../src/equipment.js'
import { playerKey, ratingOf } from '../src/player-profiles.js'
import { createHall } from './hall.js'
import { inviteOffer, updateOffer, pickComputers, playComputers } from './coop.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const showdownSeconds = 4.6
const serveLimit = 45
// Opposing teams alternate in court order. The host's first guest is a teammate.
const invitationOrder = [0, 2, 1, 3]
export function createLobbyEngine(store, sendPeer, sendSnapshot, {randomInt, randomUUID}) {
  const send = (ws, data) => { if (!ws.bot) sendPeer(ws, data) }
  const sendState = (ws, ...args) => { if (!ws.bot) sendSnapshot(ws, ...args) }
  const users = new Map()
  const queue = new Set()
  const rooms = new Map()
  const hall = createHall({ users, rooms, queue, send, sendState })
  let paused = false
  const notice = (ws, message) => send(ws, {notice: message})
  const session = ws => users.get(playerKey(ws.profile?.name))
  function login(ws, op, value) {
    const key = playerKey(value)
    if (!key) return notice(ws,'用户名限 1–16 个字，可用文字、数字、空格和 . _ -')
    let profile = store.get(value)
    try {
      const legacy = !profile && store.legacyName?.(value)
      if (op === 'register' && (profile || legacy))
        return notice(ws,'这个用户名已注册，请换一个或直接登录。')
      if (op === 'register' || legacy) profile = store.create(legacy || value)
    } catch { return notice(ws,'创建账号失败，请稍后重试。') }
    if (!profile) return notice(ws,'找不到这个用户名，请先创建账号。')
    if (users.has(key)) return notice(ws,'该用户已在线，请先在另一处退出账号。')
    users.set(key,ws)
    ws.sessionId = randomUUID()
    ws.since = Date.now()
    ws.profile = profile
    send(ws,{profile:{...profile,rating:ratingOf(profile)}})
  }
  function leave(ws, adjudicate = true) {
    hall.leave(ws)
    if (queue.delete(ws) && ws.queueMode === 'doubles') updateDoublesQueue()
    const room = ws.room
    if (!room) return
    if (room.invites && ws !== room.players[0]) {
      room.invites[room.invites.indexOf(ws)] = null
      ws.room = null
      return updateInvites(room)
    }
    if (adjudicate && room.rated && room.game && !ws.result) {
      // A last-packet disconnect must not reverse a match already won.
      if (room.game.current.phase !== 'over') forfeit(room, room.players.indexOf(ws), '中途退出')
      finish(room)
      hall.broadcast(room)
    }
    rooms.delete(room.code)
    hall.end(room, '球员已离开，观战结束。')
    for (const p of room.players) {
      p.room = null
      if (p !== ws) send(p,{left:true})
    }
    room.game = null
  }
  function disconnect(ws, adjudicate = true) {
    leave(ws, adjudicate)
    if (ws.profile && session(ws) === ws) users.delete(playerKey(ws.profile.name))
  }
  function create(ws, {random = false, rated = false, doubles = false} = {}) {
    let code
    do { code = Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('') }
    while (rooms.has(code))
    const room = {code,random,rated,doubles,players:[ws],last:Date.now(),first:0,created:Date.now(),id:randomUUID()}
    rooms.set(code,room)
    ws.room = room
    return room
  }
  function updateInvites(room, rosterChanged = true) {
    if (rosterChanged) inviteOffer(room, randomUUID)
    room.players = room.invites.filter(Boolean)
    if (room.players.length === 4) {
      room.invites = null
      return select(room)
    }
    const players = room.invites.map(p => p?.profile.name ?? null)
    room.invites.forEach((p, seat) => {
      if (p) send(p,{room:room.code,doubles:true,players,seat,...(room.offer && {coop:room.offer})})
    })
  }
  function select(room, again = false) {
    room.game = null
    room.id = randomUUID()
    const size = room.players.length
    room.locked = Array(size).fill(null)
    room.equipment = Array(size).fill(null)
    room.wheels = Array(size).fill(null)
    room.showdown = 0
    room.vs = Array(size).fill(false)
    room.votes = Array(size).fill(false)
    if (room.coop != null) pickComputers(room, randomInt)
    const players = room.players.map(p => p.profile)
    room.players.forEach((p,i) => {
      p.result = null
      p.baseline = null
      send(p,{paired:{id:room.id, random:room.random, rated:room.rated, code:room.random?'':room.code,
        me:p.profile, rival:players[i ^ 1], serve:i===room.first, again,
        ...(room.coop != null && {coop:room.coop}),
        ...(room.doubles && {doubles:true,seat:i,players,first:room.first})}})
    })
  }
  function pair(room, ws) {
    room.last = Date.now()
    ws.room = room
    if (room.invites) {
      const seat = invitationOrder.find(i => !room.invites[i])
      room.invites[seat] = ws
      return updateInvites(room)
    }
    room.players.push(ws)
    select(room)
  }
  function updateDoublesQueue() {
    const waiting = [...queue].filter(p => p.queueMode === 'doubles' && p.readyState === 1)
    if (waiting.length < 4) {
      for (const p of waiting) send(p,{queued:true,doubles:true,count:waiting.length})
      return
    }
    // Draw seats without replacement, independently of the first server.
    const players = []
    while (players.length < 4) {
      const [p] = waiting.splice(randomInt(waiting.length), 1)
      queue.delete(p)
      players.push(p)
    }
    const room = create(players[0], {random:true,doubles:true})
    room.players = players
    room.first = randomInt(4)
    for (const p of players) p.room = room
    select(room)
  }
  function matchQueue(ws, now) {
    const eligible = p => p !== ws && p.readyState === 1 && p.queueMode === ws.queueMode
    const pool = [...queue].filter(eligible)
    let rival
    if (ws.queueMode === 'rated') {
      const gap = p => Math.abs(ratingOf(p.profile) - ratingOf(ws.profile))
      // Prioritize close opponents. Widen using the older player's wait
      // so that a small player pool never leaves a lone pair stranded.
      const available = pool.filter(p => {
        const wait = (now - Math.min(p.queuedAt, ws.queuedAt)) / 1000
        return wait >= 24 || gap(p) <= 150 + 50 * Math.floor(wait / 4)
      })
      rival = available.sort((a,b) => gap(a) - gap(b) || a.queuedAt - b.queuedAt)[0]
    } else if (pool.length) rival = pool[randomInt(pool.length)]
    if (!rival) return false
    queue.delete(ws)
    queue.delete(rival)
    const table = create(rival,{random:true,rated:ws.queueMode === 'rated'})
    table.first = randomInt(2)
    pair(table,ws)
    return true
  }
  function lock(room, i, { op, v, equipment, vs, wheel }) {
    if (op==='lockEquipment') {
      if (!room.locked[i] || room.equipment[i]) return
      const kit = normalizeEquipment(equipment)
      const validFace = (raw, clean) => raw?.type === clean.type &&
        typeof raw.color === 'string' && raw.color.toLowerCase() === clean.color
      if (kit.blade !== equipment?.blade || !validFace(equipment.forehand, kit.forehand) ||
          (kit.backhand && !validFace(equipment.backhand, kit.backhand)))
        return notice(room.players[i], '装备无效，请重新选择球拍。')
      room.equipment[i]=kit
      room.wheels[i]=wheel
      room.vs[i]=vs === true
    } else {
      if (room.locked[i]) return
      if (v !== playableId(v))
        return notice(room.players[i], '角色无效，请重新选择角色。')
      room.locked[i]=v
      // The old client confirmed the character and racket in one packet.
      // Never allow that packet to bypass the second step of a new lock.
      if (op==='lock') room.equipment[i]=normalizeEquipment(equipment)
    }
    // Reveal only aggregate progress and the player's own pick until showdown.
    const progress = room.doubles && {
      pickCount:room.locked.filter(Boolean).length, readyCount:room.equipment.filter(Boolean).length,
    }
    room.players.forEach((ws,j)=>send(ws,{
      locked:[room.locked[j],null],
      rivalLocked:!!room.locked[j ^ 1],
      equipmentLocked:[!!room.equipment[j],!!room.equipment[j ^ 1]],
      ...progress,
    }))
    if (!room.locked.every(Boolean) || !room.equipment.every(Boolean)) return
    if (room.vs.every(Boolean) || room.rated) {
      room.showdown = showdownSeconds
      const players = room.players.map(({profile}, seat) => ({
        name: profile.name, rating: ratingOf(profile), athleteId: room.locked[seat], equipment: room.equipment[seat],
      }))
      room.players.forEach((ws,seat) => send(ws,{showdown:{players,seat,duration:showdownSeconds*1000}}))
      return
    }
    start(room)
  }
  function start(room) {
    room.showdown = 0
    room.game = new Match(room.locked,room.first,room.equipment,room.wheels)
    if (room.rated) room.game.serveTime = serveLimit
    room.players.forEach((ws,j)=>sendState(ws, room.game, j, true))
  }
  function forfeit(room, seat, cause) {
    const game = room.game
    game.winner = 1 - seat
    game.timeout = null
    Object.assign(game.current, {phase:'over', review:null, diveCut:null, cause})
    game.events.push(['point',1,game.winner,{seq: ++game.audioSeq}])
  }
  function finish(room) {
    if (room.players[0].result) return
    room.players.forEach((ws,i)=>{
      ws.result = room.doubles ? {id:room.id} : {id:room.id, rival:room.players[1-i].profile, liked:false}
    })
    if (!room.rated) return
    const seats = [room.players[room.game.winner], room.players[1-room.game.winner]]
    let ratings
    try { ratings = store.rate(seats[0].profile,seats[1].profile) }
    catch { ratings = [{error:true},{error:true}] }
    seats.forEach((ws,i) => send(ws,{rating:ratings[i]}))
  }
  function like(ws, id) {
    const result=ws.result
    if (!result?.rival || result.id!==id || result.liked || result.rival===ws.profile) return
    try { store.like(result.rival) }
    catch { return notice(ws,'点赞未保存，请再试一次。') }
    result.liked = true
    send(ws,{liked:result.rival.likes})
    const rival=users.get(playerKey(result.rival.name))
    if (rival) send(rival,{likes:result.rival.likes})
  }
  function input(ws,msg) {
    const {op,v,id}=msg
    if (!ws.profile) {
      if (op==='register'||op==='login') return login(ws,op,v)
      return send(ws,{error:'联机大厅已更新，请刷新网页后登录。'})
    }
    if (session(ws) !== ws || hall.input(ws,msg)) return
    if (op==='leave') { leave(ws); ws.result=null; return send(ws,{idle:true}) }
    if (op==='like') return like(ws,id)
    if (queue.has(ws)) return
    const room=ws.room
    if (!room) {
      if (paused && ['queue','join','create'].includes(op))
        return notice(ws,'管理员已暂停新开球台，请稍后再试。')
      if (op==='queue') {
        hall.leave(ws)
        ws.result=null
        ws.queueMode = v === 'doubles' || v === 'rated' ? v : 'single'
        if (ws.queueMode === 'doubles') {
          queue.add(ws)
          return updateDoublesQueue()
        }
        ws.queuedAt = Date.now()
        if (matchQueue(ws, ws.queuedAt)) return
        queue.add(ws)
        return send(ws,{queued:true,rated:ws.queueMode === 'rated'})
      }
      if (op==='create') {
        hall.leave(ws)
        ws.result=null
        const table = create(ws,{doubles:v === 'doubles'})
        if (!table.doubles) return send(ws,{room:table.code})
        table.invites = [ws,null,null,null]
        return updateInvites(table)
      }
      if (op==='join') {
        const target=rooms.get(v)
        if (!target || target.random || target.players[0].readyState!==1) return notice(ws,'房间不存在或已关闭。')
        if (target.locked) return notice(ws,'这个球台已经满员。')
        hall.leave(ws)
        ws.result=null
        return pair(target,ws)
      }
      return
    }
    if (op==='coop') {
      if (!room.offer) return
      if (paused) return notice(ws,'管理员已暂停新开球台，请稍后再试。')
      if (updateOffer(room,ws,v,randomUUID)) updateInvites(room,false)
      return
    }
    if (!room.locked || id!==room.id) return
    const i=room.players.indexOf(ws)
    if (op!=='motion') room.last=Date.now()
    if (!room.game) {
      if (room.showdown) return
      if (op==='lockCharacter' || op==='lockEquipment' || op==='lock') lock(room,i,msg)
      return
    }
    if (room.game.current.phase==='over') {
      if (room.rated || op!=='rematch' || !ws.result || room.votes[i]) return
      room.votes[i]=true
      if (room.votes.every(Boolean)) {
        room.first=(room.first+1)%room.players.length
        return select(room,true)
      }
      room.players.forEach((p,j)=>{
        if (p.bot) return
        const votes = room.votes.slice(j).concat(room.votes.slice(0,j))
        send(p,{votes:room.coop == null ? votes : [votes[0],votes[2]]})
      })
      return
    }
    room.game.input(i,msg)
    if (op!=='motion') room.dirty=true
  }
  function tick(seconds,frame) {
    if (queue.size > 1 && frame % 40 === 0) {
      const now = Date.now()
      for (const ws of queue) if (ws.queueMode === 'rated' && ws.readyState === 1) matchQueue(ws,now)
    }
    for (const room of rooms.values()) {
      if (room.showdown) {
        room.showdown -= seconds
        if (room.showdown <= 0.000001) start(room)
        continue
      }
      const game=room.game
      if (!game || room.players[0].result) continue
      if (room.rated && !game.timeout) {
        if (game.current.phase === 'ready') {
          game.serveTime -= seconds
          if (game.serveTime <= 0) forfeit(room, game.active, '发球超时')
        } else game.serveTime = serveLimit
      }
      const gesturing = game.games.some(p=>p.shouting || p.human.emote)
      if (room.coop != null) playComputers(room, seconds)
      else game.update(seconds)
      const ended=game.current.phase==='over'
      if (ended) finish(room)
      const idle = !gesturing && (game.timeout || (game.current.phase==='ready' && !game.games.some(p=>
        p.charging!==null || p.human.vx || p.human.vz || (p.human.crouch > 0 && p.human.crouch < 1))))
      // A file-hosted court can be driven by the foreground tab at 30 Hz
      // or less. Counting ticks there would outrun the client buffer.
      const interval = idle ? 0.12 : 0.024
      room.syncAge = (room.syncAge ?? 0) + seconds
      const immediate = ended || room.dirty || !!game.events.length
      if (!immediate && seconds && room.syncAge + 1e-8 < interval) continue
      room.syncAge = immediate ? 0 : room.syncAge < 2 * interval ? Math.max(0, room.syncAge - interval) : 0
      hall.broadcast(room)
      if (ended) hall.end(room, '比赛结束，最终比分 '+game.score.join('∶')+'。')
      game.events.length=0
      room.dirty=false
    }
    hall.tick(seconds)
  }
  function expire(now) {
    for(const room of rooms.values()) if(now-room.last>900000) {
      const host=room.players[0]
      leave(host,false)
      send(host,{idle:true,notice:'房间闲置超时，请重新匹配。'})
    }
  }
  // Never hand sockets or mutable player profiles to the dashboard.
  function inspect() {
    return {
      paused, queued:queue.size,
      users:[...users.values()].map(ws=>({
        id:ws.sessionId, name:ws.profile.name, likes:ws.profile.likes, since:ws.since,
        status:stageId(ws), code:ws.room?.code, roomId:ws.room?.id ?? ws.watching?.id,
        browserId:ws.browserId
      })),
      rooms:[...rooms.values()].map(r=>({
        id:r.id, code:r.code, random:r.random, created:r.created, status:stage(r),
        players:r.players.map(p=>p.profile.name), score:r.game?.score.slice()
      }))
    }
  }
  function stage(r) {
    if (r.showdown) return '出场中'
    if (!r.game) {
      if (!r.locked) return '等候好友'
      return r.locked.every(Boolean)?'选装备中':'选角中'
    }
    return r.game.current.phase==='over'?'已结束':r.game.timeout?'暂停中':'对战中'
  }
  function manage({op,id,code,status,value,roomId}) {
    if (op==='pause' && typeof value==='boolean' && paused!==value) {
      paused=value
      if (paused) for (const ws of queue) {
        queue.delete(ws)
        send(ws,{idle:true,notice:'管理员暂停了新开球台，已退出排队。'})
      }
      return paused?'暂停新开球台':'恢复新开球台'
    }
    if (op==='close') {
      const room=rooms.get(code)
      if (!room || room.id!==id || stage(room)!==status) return
      rooms.delete(code)
      hall.end(room, '管理员已解散本房间。')
      for (const ws of room.players) {
        ws.room=null
        ws.result=null
        send(ws,{idle:true,notice:'管理员已解散本房间。'})
      }
      return '解散房间 '+code
    }
    if (op==='kick') {
      const ws=[...users.values()].find(p=>p.sessionId===id)
      if (!ws || (ws.room?.id ?? ws.watching?.id)!==roomId || ws.room?.code!==code || stageId(ws)!==status) return
      send(ws,{error:'管理员已断开本次联机，请重新登录。'})
      disconnect(ws,false)
      ws.close()
      return '断开联机 · '+ws.profile.name
    }
  }
  function stageId(ws) {
    return queue.has(ws)?'排队中':ws.room?stage(ws.room):ws.watching?'观战中':hall.active(ws)?'大厅':'在线'
  }
  function canRank(ws) {
    return !!ws.profile && session(ws) === ws && !queue.has(ws) && !ws.room && !hall.active(ws)
  }
  return {input, disconnect, tick, expire, inspect, manage, canRank}
}
