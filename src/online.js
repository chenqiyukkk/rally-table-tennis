import { Game } from './game.js'
import { predict, advance, dt } from './physics.js'

const $ = (id) => document.getElementById(id)
const lobby = $('lobby')
export function multiplayer({ event, freeze, switchGame, look, rankStatus, selectedAthlete, showPlayers }) {
  let socket,
    match,
    code,
    lastUpdate = 0,
    lastMotion = 0,
    motionKey = ''
  function send(op, v, m) {
    if (socket?.readyState === 1) socket.send(JSON.stringify({ op, v, m, yaw: match?.moveYaw }))
  }
  function input(op, v) {
    if (!match) return
    send(op, v, look.read(performance.now() / 1000))
  }
  function frame(now, elapsed) {
    const g = match
    if (!g || g.waiting || g.timeout) return
    if (now - lastMotion > 32) {
      const key = JSON.stringify(g.motion) + ':' + g.moveYaw.toFixed(3)
      if (key !== motionKey) {
        send('motion', null, g.motion)
        motionKey = key
      }
      lastMotion = now
    }
    // Extrapolate only until the next snapshot. Only the server can award a point.
    if (now - lastUpdate > 100 || !['play', 'toss', 'point'].includes(g.phase)) return
    let t = elapsed * g.rate
    g.clock += t
    g.time += t
    if (g.phase === 'point') return
    if (g.phase === 'play') {
      g.elapsed += t
      while (t > 0) {
        advance(g.ball, Math.min(t, dt))
        t -= dt
      }
    } else {
      g.ball.y += t * (g.ball.vy - 4.905 * t)
      g.ball.vy -= 9.81 * t
    }
  }
  function apply(s) {
    const g = match
    if (!g) return
    if (s.phase === 'play' && (g.phase !== 'play' || g.rally !== s.rally)) {
      g.samples = predict(s.ball, s.receiver, s.remaining).samples.map((p) => ({ ...p, t: p.t + s.elapsed }))
    }
    const changed = (s.athleteId && s.athleteId !== g.athleteId) || s.rivalId !== g.rivalId
    if (s.timeout && !g.timeout) g.stopInput()
    Object.assign(g, s)
    if (changed) showPlayers(g)
    lastUpdate = performance.now()
    $('waiting').hidden = !s.waiting
    for (const [name, value] of s.events) event(name, value)
  }
  function close() {
    const old = socket
    socket = null
    old?.close()
    if (match) {
      match = null
      switchGame(null)
    }
    $('waiting').hidden = true
    $('roomName').textContent = '好友对战'
    $('invite').hidden = true
    $('roomOptions').hidden = false
    $('roomCharacters').disabled = false
  }
  function leave() {
    close()
    lobby.close()
    freeze(false)
  }
  function open(message) {
    freeze(true)
    $('roomStatus').textContent = message || '邀请一位好友，进行 11 分制单打。'
    if (!lobby.open) lobby.showModal()
  }
  function connect(op, v) {
    if (socket) return
    const ranked = op === 'rank-join'
    if (!ranked) {
      $('roomOptions').hidden = true
      $('roomCharacters').disabled = true
      $('roomStatus').textContent = '正在连接球台…'
    }
    const ws = (socket = new WebSocket(endpoint()))
    const fail = (message) => {
      if (ws !== socket) return
      if (match?.phase === 'over' && !ranked) {
        socket = null
        ws.close()
        match.disconnected = true
        return
      }
      close()
      if (ranked) {
        freeze(true)
        rankStatus(message, false)
      } else open(message)
    }
    ws.onclose = () => fail(ranked ? '排位连接中断，请重试。' : '连接中断，请重新创建或加入房间。')
    ws.onopen = () => {
      if (socket === ws) ws.send(JSON.stringify({ op, v, athleteId: selectedAthlete() }))
    }
    ws.onmessage = (e) => {
      if (socket !== ws) return
      const data = JSON.parse(e.data)
      if (data.error) return fail(data.error)
      if (data.room) {
        code = data.room
        $('roomStatus').textContent = '等待好友加入'
        $('invite').hidden = false
        $('shareCode').textContent = code
        $('copyRoom').textContent = '复制邀请链接'
      }
      if (data.start || data.ranked) {
        if (data.ranked) rankStatus('', false)
        lobby.close()
        $('roomName').textContent = data.ranked ? '人机排位' : '房间 ' + code
        match = new Game()
        match.online = true
        match.ranked = !!data.ranked
        match.level = data.ranked || 0
        motionKey = ''
        switchGame(match)
        freeze(false)
      }
      if (data.state) apply(data.state)
    }
  }
  $('leaveRoom').onclick = $('backSolo').onclick = leave
  lobby.oncancel = (e) => {
    e.preventDefault()
    leave()
  }
  $('createRoom').onclick = () => connect('create')
  $('joinRoom').onsubmit = (e) => {
    e.preventDefault()
    const v = $('roomCode').value.trim().toUpperCase()
    if (!/^[A-Z2-9]{6}$/.test(v)) return open('请输入 6 位房间码。')
    connect('join', v)
  }
  $('copyRoom').onclick = async () => {
    try {
      const link = new URL('./', location.href)
      link.hash = 'room=' + code
      await navigator.clipboard.writeText(link.href)
      $('copyRoom').textContent = '已复制邀请链接'
    } catch {
      $('copyRoom').textContent = '请直接分享上方房间码'
    }
  }
  if (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname)) {
    $('online').hidden = false
    const invite = location.hash.match(/^#room=([A-Z2-9]{6})$/)
    if (invite) {
      $('roomCode').value = invite[1]
      open('好友邀请你打球，点击「加入房间」开始。')
      history.replaceState(null, '', location.pathname)
    }
  }
  function rank(level, name) {
    freeze(true)
    rankStatus('正在连接人机排位…', true)
    connect('rank-join',{level,name})
  }
  function endpoint(){
    const url=new URL('pvp',location.href)
    url.protocol=location.protocol==='https:'?'wss:':'ws:'
    if (location.protocol === 'http:' && location.port === '5173' &&
        ['localhost', '127.0.0.1'].includes(location.hostname)) url.port = '18763'
    return url
  }
  function rankRequest(op, v, parse) {
    return new Promise((resolve,reject)=>{
      const ws=new WebSocket(endpoint())
      const timeout=setTimeout(()=>{ws.close();reject(Error('timeout'))},10000)
      ws.onopen=()=>ws.send(JSON.stringify({op,v}))
      ws.onmessage=(e)=>{
        try {
          const data=JSON.parse(e.data)
          if(data.error)throw Error(data.error)
          resolve(parse(data))
        }catch(err){reject(err)}finally{clearTimeout(timeout);ws.close()}
      }
      ws.onerror=()=>{clearTimeout(timeout);reject(Error('network'))}
      ws.onclose=()=>{clearTimeout(timeout);reject(Error('closed'))}
    })
  }
  function board(level) {
    return rankRequest('rank-list',level,data=>{
      if(!Array.isArray(data.ranks))throw Error('invalid ranking')
      return data.ranks
    })
  }
  function submitRank(result) {
    return rankRequest('rank-submit',result,data=>{
      if(data.saved!==true)throw Error('invalid reply')
      return data
    })
  }
  return { open, input, frame, leave, rank, board, submitRank, cancel: close }
}
