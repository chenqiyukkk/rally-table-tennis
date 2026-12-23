import { Game } from './game.js'
import { predict } from './physics.js'
import { duelUI } from './duel.js'
import { Playback } from './playback.js'
import { browserId } from './presence.js'

const $ = id=>document.getElementById(id)
const lobby = $('lobby')
export function multiplayer({ event, freeze, switchGame, look, rankStatus, roster, equipmentEditor, selectedAthlete, selectedEquipment, showPlayers, home, hud }) {
  let socket, match, playback, timer, pingAt, fromHome=false
  let lastMotion=0, motionKey=''
  const ping=$('pingMs')
  function measurePing(){
    if(!match?.isPvp || pingAt!=null || socket?.readyState!==1)return
    pingAt=performance.now()
    send('ping')
  }
  function showPing(ms){
    ping.textContent=ms==null?'同步中':ms+' ms'
    ping.dataset.quality=ms==null||ms>=180?'poor':ms>=90?'fair':'good'
  }
  function send(op,v,m){
    if(socket?.readyState!==1)return
    const equipment=op==='lockEquipment'?ui.equipment:undefined
    socket.send(JSON.stringify({op,v,m,yaw:match?.moveYaw,id:ui.pair?.id,equipment}))
  }
  const ui=duelUI({send,roster,equipmentEditor,selectedAthlete,selectedEquipment,login:connect,logout(){close();open()}})
  function input(op,v){
    if(!match || match.phase==='over')return
    send(op,v,look.read(performance.now()/1000))
    // A quick swipe can begin and end between motion packets. Send the
    // next sample even when it matches the previous idle position.
    motionKey=''
  }
  function frame(now,elapsed){
    const g=match
    if(!g||g.waiting||g.timeout||g.phase==='over')return
    if(g.isPvp && now-playback.received>450 && !g.syncDelayed){
      g.syncDelayed=true
      showPing(null)
    }
    if(now-lastMotion>=32 && socket?.bufferedAmount<4096){
      const key=Object.values(g.motion).map(x=>Math.round(x*500)).join(',')+':'+g.moveYaw.toFixed(3)
      if(key!==motionKey){
        send('motion',null,g.motion)
        motionKey=key
      }
      lastMotion=now
    }
    playback.render(g,now,elapsed)
  }
  function apply(data){
    const g=match
    if(!g)return
    const s=playback.accept(data,performance.now())
    if(g.syncDelayed){
      g.syncDelayed=false
      if(g.pingMs!=null)showPing(g.pingMs)
      measurePing()
    }
    if(s.phase==='play' && (g.phase!=='play'||g.rally!==s.rally)){
      g.samples=predict(s.ball,s.receiver,s.remaining).samples.map(p=>({...p,t:p.t+s.elapsed}))
    }
    const changed=(s.athleteId && s.athleteId!==g.athleteId)||s.rivalId!==g.rivalId
    if(s.timeout&&!g.timeout)g.stopInput()
    Object.assign(g,s)
    if(changed)showPlayers(g)
    $('waiting').hidden=!s.waiting
    for(const [name,value] of s.events)event(name,value)
  }
  function endMatch(){
    if(match){
      match=null
      switchGame(null)
      freeze(true)
    }
    $('waiting').hidden=true
    $('roomName').textContent='联机对战'
  }
  function close(){
    clearInterval(timer)
    const old=socket
    socket=null
    pingAt=null
    old?.close()
    endMatch()
    ui.close()
  }
  function leave(){
    close()
    freeze(false)
  }
  function back(){
    const toMenu=fromHome||!!match||!!ui.pair
    leave()
    if(toMenu)home()
  }
  function open(message,menu=false){
    fromHome=menu
    freeze(true)
    $('backSolo').textContent=menu?'返回主菜单':'返回人机比赛'
    ui.open(message)
  }
  function connect(op,v){
    if(socket?.readyState===1)return send(op,v)
    if(socket)return
    const ranked=op==='rank-join'
    const ws=socket=new WebSocket(endpoint())
    timer=setTimeout(()=>fail('连接超时，请重试。'),10000)
    function fail(message){
      if(socket!==ws)return
      clearInterval(timer)
      if(match?.phase==='over'&&!ranked){
        socket=null
        ws.close()
        match.disconnected=match.offline=true
        return
      }
      const menu=fromHome||!!match
      close()
      if(ranked){
        freeze(true)
        rankStatus(message,false)
      }else open(message,menu)
    }
    ws.onclose=()=>fail(ranked?'排位连接中断，请重试。':'连接中断，请重新登录。')
    ws.onopen=()=>{
      if(socket!==ws)return
      clearTimeout(timer)
      const equipment=ranked?selectedEquipment?.():undefined
      ws.send(JSON.stringify({op,v,athleteId:selectedAthlete(),browserId,equipment}))
      if (!ranked) timer=setInterval(measurePing,3500)
    }
    ws.onmessage=e=>{
      if(socket!==ws)return
      const data=JSON.parse(e.data)
      if(data.error)return fail(data.error)
      if(data.pong) {
        if(match && pingAt!=null){
          match.pingMs=Math.round(performance.now()-pingAt)
          if(!match.syncDelayed)showPing(match.pingMs)
        }
        pingAt=null
        return
      }
      if(data.paired || data.idle || (data.left&&match?.phase!=='over'))endMatch()
      if(!data.state && !data.patch && !data.ranked)ui.update(data,match)
      if(data.start||data.ranked){
        if(data.ranked)rankStatus('',false)
        roster.closePick()
        equipmentEditor.closePick()
        lobby.close()
        const pair=ui.pair
        $('roomName').textContent=data.ranked?'人机排位':pair.random?'随机匹配':'房间 '+pair.code
        $('pingMs').textContent=''
        match=new Game()
        match.online=true
        match.ranked=!!data.ranked
        match.level=data.ranked||0
        if(pair) Object.assign(match,{rivalName:pair.rival.name,randomPair:pair.random,myLikes:pair.me.likes,rivalLikes:pair.rival.likes})
        playback=new Playback()
        motionKey=''
        switchGame(match)
        freeze(false)
        measurePing()
      }
      if(data.state||data.patch)apply(data)
      if(data.start && data.state) hud()
    }
  }
  $('likeRival').onclick=()=>{
    if(!match||match.phase!=='over'||match.liked||match.likePending||match.offline)return
    match.likePending=true
    match.likeError=''
    send('like')
  }
  $('nextRival').onclick=()=>{
    if(!match?.randomPair||match.offline)return
    endMatch()
    send('leave')
    send('queue')
  }
  $('leaveRoom').onclick=$('backSolo').onclick=back
  lobby.oncancel=e=>{e.preventDefault();back()}
  if(location.protocol==='https:'||['localhost','127.0.0.1'].includes(location.hostname)){
    $('online').hidden=false
    const invite=location.hash.match(/^#room=([A-Z2-9]{6})$/)
    if(invite){
      $('roomCode').value=invite[1]
      open('好友邀请你打球，登录后即可加入。',true)
      history.replaceState(null,'',location.pathname)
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
  return { open, input, frame, leave, rematch:()=>send("rematch"), rank, board, submitRank, cancel: close }
}
