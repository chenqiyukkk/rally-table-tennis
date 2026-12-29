// Shared by the WebSocket service and the offline, multi-tab host. Only
// subscribers receive public messages. Watching never occupies a player slot.
const seatCount = 8
const live = room => room.game && room.game.current.phase !== 'over'
const summary = room => ({
  id: room.id,
  players: room.players.map(p => p.profile.name),
  score: room.game.score.slice(),
  rated: room.rated,
  ...(room.bp && { bestOf: room.bp.series.bestOf, wins: room.bp.series.wins.slice() }),
  random: room.random,
  paused: !!room.game.timeout,
  viewers: room.viewers?.size ?? 0,
})

export function createHall({ users, rooms, queue, send, sendState }) {
  const subscribers = new Map()
  const history = []
  const lastChat = new WeakMap()
  const error = (ws, hallError) => send(ws, { hallError })
  let elapsed = 0

  function list() {
    return { online: users.size, matches: [...rooms.values()].filter(live).map(summary) }
  }
  function subscribe(ws) {
    const hall = list()
    subscribers.set(ws, JSON.stringify(hall))
    send(ws, { hall: { ...hall, history: history.slice() } })
  }
  function tick(seconds) {
    if (!subscribers.size || (elapsed += seconds) < 0.25) return
    elapsed = 0
    const hall = list()
    const digest = JSON.stringify(hall)
    for (const [ws, lastList] of subscribers) {
      if (digest === lastList) continue
      subscribers.set(ws, digest)
      send(ws, { hall })
    }
  }
  function chat(ws, value) {
    if (!subscribers.has(ws)) return error(ws, '请先进入大厅。')
    const text = typeof value === 'string' ? value.trim().replace(/\s+/gu, ' ') : ''
    if (!/[^\p{C}\p{Z}]/u.test(text) || /[\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(text) || [...text].length > 100)
      return error(ws, '请输入 1–100 个字的聊天内容。')
    const at = Date.now()
    if (at - lastChat.get(ws.profile) < 1000) return error(ws, '发送太快，请稍等一秒。')
    lastChat.set(ws.profile, at)
    const message = { name: ws.profile.name, text, at }
    history.push(message)
    if (history.length > 40) history.shift()
    for (const peer of subscribers.keys()) send(peer, { chat: message })
  }
  function audience(room) {
    const seats = Array(seatCount).fill(null)
    for (const [peer, seat] of room.viewers) if (seat !== null) seats[seat] = peer.profile.name
    const data = { id: room.id, seats, viewers: room.viewers.size, mirrored: false }
    room.players.forEach((player, i) => send(player, { audience: { ...data, mirrored: i === 1 } }))
    for (const peer of room.viewers.keys()) send(peer, { audience: data })
  }
  function watch(ws, id) {
    if (!subscribers.has(ws)) return error(ws, '请先进入大厅。')
    const room = [...rooms.values()].find(r => r.id === id && live(r))
    if (!room) return error(ws, '这场比赛已结束，请选择其他球台。')
    subscribers.delete(ws)
    room.viewers ??= new Map()
    room.viewers.set(ws, null)
    ws.watching = room
    send(ws, { watching: { ...summary(room), seat: null } })
    sendState(ws, room.game, 0, true)
    audience(room)
  }
  function chooseSeat(ws, seat) {
    const room = ws.watching
    if (!room) return error(ws, '请先进入观战。')
    if (seat === room.viewers.get(ws)) return
    if (seat !== null) {
      if (!Number.isInteger(seat) || seat < 0 || seat >= seatCount) return error(ws, '请选择有效座位。')
      if ([...room.viewers.values()].includes(seat)) return error(ws, '座位已有人，请选择其他座位。')
    }
    room.viewers.set(ws, seat)
    audience(room)
  }
  function detach(ws, reason) {
    subscribers.delete(ws)
    const room = ws.watching
    if (!room) return
    room.viewers.delete(ws)
    ws.watching = null
    ws.baseline = null
    if (reason) {
      send(ws, { watchEnded: reason })
      subscribe(ws)
    }
    return room
  }
  function leave(ws, reason) {
    const room = detach(ws, reason)
    if (room) audience(room)
  }
  function end(room, reason) {
    if (!room.viewers?.size) return
    for (const ws of room.viewers.keys()) detach(ws, reason)
    audience(room)
  }
  // Keep seats across games. The public stream stays on the previous
  // scoreboard until the next game starts, without draft or racket data.
  function interval(room) {
    if (!room.viewers?.size) return
    for (const peer of room.viewers.keys()) send(peer, { watchBreak: room.bp.series.wins.slice() })
  }
  function resume(room) {
    if (!room.viewers?.size) return
    for (const [peer, seat] of room.viewers) {
      send(peer, { watching: { ...summary(room), seat } })
      sendState(peer, room.game, 0, true)
    }
    audience(room)
  }
  function broadcast(room) {
    // The first player and viewers share one court orientation. Serialize it
    // once per tick, while retaining independent baselines for slow clients.
    const frame = room.viewers?.size ? {} : undefined
    sendState(room.players[0], room.game, 0, false, frame)
    sendState(room.players[1], room.game, 1, false)
    if (frame) for (const ws of room.viewers.keys()) sendState(ws, room.game, 0, false, frame)
  }
  function input(ws, { op, v }) {
    // A full exit to the menu must unsubscribe even if it immediately
    // follows a watch request whose reply has not reached the client yet.
    if (op === 'leave') return false
    if (ws.watching && op === 'unwatch') {
      leave(ws, '已退出观战。')
      return true
    }
    if (op === 'hall' && v === false) {
      subscribers.delete(ws)
      return true
    }
    if (op === 'chat') {
      chat(ws, v)
      return true
    }
    if (op !== 'hall' && op !== 'watch' && op !== 'seat') return !!ws.watching
    if (ws.room || queue.has(ws)) {
      error(ws, '请先退出球台或取消匹配。')
      return true
    }
    // Seat changes fan out to all viewers. Bound bursts without slowing
    // normal transitions between a seat, the panoramic view and the hall.
    const now = Date.now()
    if (!ws.hallBurst || now - ws.hallBurst.at >= 1000) ws.hallBurst = { at: now, count: 0 }
    if (++ws.hallBurst.count > 8) error(ws, '操作太快，请稍后重试。')
    else if (op === 'seat') chooseSeat(ws, v)
    else if (ws.watching) error(ws, '请先退出当前观战。')
    else if (op === 'watch') watch(ws, v)
    else subscribe(ws)
    return true
  }
  return { input, leave, end, interval, resume, tick, broadcast, active: ws => subscribers.has(ws) || !!ws.watching }
}
