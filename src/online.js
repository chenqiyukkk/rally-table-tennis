import { Game } from './game.js'
import { predict } from './physics.js'
import { duelUI } from './duel.js'
import { setupStandings } from './standings.js'
import { Playback, applySnapshot } from './playback.js'
import { NetworkStats } from './network-stats.js'
import { browserId } from './presence.js'
import { fileProfiles, openFileDuel } from './file-duel.js'
import { rememberRankedPick } from './rank-loadout.js'
import { createHallUI } from './hall-ui.js'
import { playerKey } from './player-profiles.js'
import { actorKey } from './doubles.js'

const $ = id=>document.getElementById(id)
const lobby = $('lobby')
const fromDisk = location.protocol === 'file:'
export const phonePreview = !!document.querySelector('meta[name="rally-phone-preview"]')
export const web = phonePreview || location.protocol === 'https:' || ['localhost','127.0.0.1'].includes(location.hostname)
export function multiplayer({ event, signal, freeze, switchGame, look, accountChanged, roster, equipmentEditor, selectedAthlete, selectedEquipment, selectedWheel, voices, showPlayers, home, hud, unlock }) {
  let socket, match, playback, timer, pingAt, stats, pingSeq=0, fromHome=false
  let section=null, afterLogin, expectedName, submission, requestId=0
  let lastMotion=0, motionKey=''
  const heard = new Set()
  let pairId, readySound=false
  const ping=$('pingMs'), lag=$('syncNotice')
  let foregroundAt=0
  document.addEventListener('visibilitychange', () => {
    stats?.interrupt()
    pingAt = null
    if (!document.hidden) {
      foregroundAt=performance.now()
      measurePing()
    }
  })
  function measurePing(){
    if(!match?.isPvp || document.hidden || socket?.readyState!==1)return
    if(pingAt!=null && performance.now()-pingAt<3000)return
    pingAt=performance.now()
    socket.send(JSON.stringify({op:'ping', seq:++pingSeq}))
  }
  function showPing(ms){
    ping.textContent=ms==null?'同步中':ms+' ms'
    ping.dataset.quality=ms==null||ms>=180?'poor':ms>=90?'fair':'good'
  }
  function compactMotion(m) {
    if (!m || typeof m !== 'object') return m
    const out = {}
    for (const k of Object.keys(m)) {
      const val = m[k]
      out[k] = typeof val === 'number' ? Math.round(val * 10000) / 10000 : val
    }
    return out
  }
  function send(op,v,m){
    if(socket?.readyState!==1)return
    const equipment=op==='lockEquipment'?ui.equipment:undefined
    const vs=op==='lockEquipment'?true:undefined
    const wheel=op==='lockEquipment'?selectedWheel():undefined
    const yaw=match?.moveYaw!=null?Math.round(match.moveYaw*10000)/10000:undefined
    socket.send(JSON.stringify({op,v,m:compactMotion(m),yaw,id:ui.pair?.id,equipment,vs,wheel}))
    // Use the equipment confirmation gesture to warm the existing contact
    // cache during the intro, before either player has to serve or receive.
    if (op === 'lockEquipment') unlock()
  }
  const ui=duelUI({send,roster,equipmentEditor,selectedAthlete,selectedEquipment,login:connect,logout})
  const hall=createHallUI({
    send(op,v) {
      if(op==='watch')unlock()
      send(op,v)
    },
    close:back,
    play:()=>open('',true),
    logout:()=>$('signOut').click(),
  })
  $('profileHall').onclick=()=>open('',true,'hall')
  $('profilePlay').onclick=()=>open('',true)
  function input(op,v,motion){
    if(!match || match.spectating || match.phase==='over')return
    if (op === 'pause') stats.interrupt()
    if (match.human.emote && (op==='press' || (op==='charge' && match.server===1 && match.phase==='ready'))) {
      playback.interruptEmote(match)
      voices.sync(0,null)
    }
    const now = performance.now()
    const sample = motion ?? look.read(now / 1000)
    send(op, v, sample)
    playback.previewInput(match, op, v, sample, now)
    // A quick swipe can begin and end between motion packets. Send the
    // next sample even when it matches the previous idle position.
    motionKey=''
  }
  function frame(now,elapsed){
    const g=match
    if(!g||g.waiting)return
    if (!document.hidden && g.phase !== 'over') stats.frame(now)
    if (g.phase !== 'over') socket?.pulse?.()
    if(g.isPvp && g.phase!=='over' && !document.hidden){
      // The transport can still reply to pings while the table is stalled.
      // Only a fresh court snapshot can clear this warning.
      const gap=now-Math.max(playback.received,foregroundAt)
      if(gap>450 && !g.syncDelayed){
        g.syncDelayed=true
        showPing(null)
      }
      if(gap>1350 && lag.hidden){
        lag.textContent=fromDisk ? '等待球台数据 · 请保持房主窗口打开' : '等待球台数据 · 比赛可能仍在继续'
        lag.hidden=false
      }
    }
    if(g.timeout||g.phase==='over')return playback.render(g,now,elapsed)
    if(!g.spectating && now-lastMotion>=32 && socket?.bufferedAmount<4096){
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
    const now = performance.now()
    const s=playback.accept(data,now)
    if (!document.hidden) stats.snapshot(s, data.sent, now)
    if(g.syncDelayed){
      g.syncDelayed=false
      lag.hidden=true
      // Do not show the old pre-gap RTT as a fresh measurement.
      pingAt=null
      ping.textContent='测速中'
      measurePing()
    }
    if(s.phase==='play' && (g.phase!=='play'||g.rally!==s.rally)){
      const samples=predict(s.ball,s.receiver,s.remaining).samples
      for(let i=0;i<samples.length;i++)samples[i].t+=s.elapsed
      g.samples=samples
    }
    const changed=(s.athleteId && s.athleteId!==g.athleteId)||s.rivalId!==g.rivalId||
      s.doubles?.rival!==g.doubles?.rival
    if(s.timeout&&!g.timeout)g.stopInput()
    applySnapshot(g, data, s)
    if (g.spectating) hall.score(g)
    if (g.isPvp) {
      const silent = data.start && g.spectating
      if (g.doubles) {
        // The lead opponent changes on alternate strokes. Keep each voice
        // on the same channel even when both players chose the same model.
        for (let i=0; i<4; i++) {
          const key=actorKey(g.doubles, (g.doubles.seat+i)%4)
          voices.sync(i, g[key].emote, silent)
        }
      } else {
        voices.sync(0, g.human.emote, silent)
        voices.sync(1, g.ai.emote, silent)
      }
    }
    if(changed)showPlayers(g)
    const waiting=!s.waiting
    if($('waiting').hidden!==waiting)$('waiting').hidden=waiting
    for(const [i,[name,value,contact]] of s.events.entries()) {
      const seq=contact?.seq??s.eventIds?.[i]
      if (seq != null) {
        if (heard.has(seq)) continue
        heard.add(seq)
        if (heard.size > 256) heard.delete(heard.values().next().value)
      }
      event(name,value,contact)
    }
  }
  function endMatch(){
    lag.hidden=true
    if(match){
      stats=pingAt=null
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
    submission?.finish(false)
    endMatch()
    hall.hide()
    ui.close()
    accountChanged(null)
  }
  function logout(){
    close()
    afterLogin=null
    present('已退出登录，可以切换账号。')
  }
  function leave(){
    // Returning to the menu releases the table, not the signed-in account.
    if (!ui.profile || !socket) close()
    else {
      if (section==='pvp' || section==='hall') send('leave')
      hall.hide()
      endMatch()
      ui.hide()
    }
    section=afterLogin=expectedName=null
    freeze(false)
  }
  function back(){
    if(section==='rank'){
      if(!ui.profile)close()
      else ui.hide()
      section=afterLogin=expectedName=null
      return
    }
    const toMenu=fromHome||!!match||!!ui.pair
    leave()
    if(toMenu)home()
  }
  function present(message){
    if (section==='hall' && ui.profile) {
      ui.hide()
      hall.open(ui.profile)
      signal('hall.enter')
      send('hall',true)
      return
    }
    $('backSolo').textContent=section==='rank'?'返回人机排位':fromHome?'返回主菜单':'返回人机比赛'
    ui.open(message,section)
  }
  function open(message,menu=false,target='pvp'){
    if(hall.active) {
      send('leave')
      hall.hide()
    }
    section=target
    fromHome=menu
    freeze(true)
    present(message)
  }
  function rankAccount(callback, name){
    section='rank'
    afterLogin=callback
    expectedName=name
    if(name)$('playerName').value=name
    present(name?'请用原账号「'+name+'」重新登录。':'')
  }
  function connect(op,v){
    if(expectedName && playerKey(v)!==playerKey(expectedName))
      return ui.update({notice:'本场成绩仅可使用「'+expectedName+'」提交。'})
    if(socket && socket.readyState!==1)return
    const reuse=!!socket
    const ws=socket=socket || (fromDisk ? openFileDuel() : new WebSocket(endpoint()))
    // A completed handshake does not mean the login was accepted. Keep
    // guarding the request until the server returns a profile or notice.
    clearInterval(timer)
    timer=setTimeout(()=>fail('连接超时，请重试。'),10000)
    function fail(message){
      if(socket!==ws)return
      clearInterval(timer)
      if(match?.phase==='over'&&!match.spectating){
        socket=null
        ws.close()
        match.disconnected=match.offline=true
        return
      }
      if(match)fromHome=true
      close()
      // A dropped idle connection must never interrupt local play.
      if(section)present(message)
    }
    if(reuse)return send(op,v)
    ws.onclose=()=>fail(fromDisk ? '本机球台已关闭，请重新登录。'
      : match?.rated ? '排位连接中断，断线按弃权处理。重新登录可查看积分。'
      : '连接中断，请重新登录。')
    ws.onopen=()=>{
      if(socket!==ws)return
      ws.send(JSON.stringify({op,v,browserId,compact:1}))
    }
    ws.onmessage=e=>{
      if(socket!==ws)return
      const data=JSON.parse(e.data)
      if(!ui.profile && (data.profile || data.notice)){
        clearTimeout(timer)
        timer=data.profile ? setInterval(measurePing,1000) : null
      }
      if(data.error||data.hallError)signal('ui.error')
      if(data.error)return fail(data.error)
      if(data.chat && !match && data.chat.name !== ui.profile?.name)signal('hall.notify')
      if(data.paired && pairId!==data.paired.id){
        pairId=data.paired.id
        readySound=false
        signal('hall.pair')
      }
      if(data.equipmentLocked?.[0]&&!readySound){
        readySound=true
        signal('hall.ready')
      }
      if(data.saved || data.rankError){
        if (submission && data.requestId===submission.id) submission.finish(data.saved)
        return
      }
      if(data.profile) {
        ui.update(data)
        accountChanged(ui.profile)
        if(section==='rank') {
          const run=afterLogin
          back()
          run?.(ui.profile.name)
        } else present()
        return
      }
      if(data.rating || data.likes!==undefined) {
        ui.update(data,match)
        return
      }
      if(!ui.profile) return ui.update(data)
      if(data.pong) {
        if (data.seq != null && data.seq !== pingSeq) return
        if(match && pingAt!=null){
          const now = performance.now()
          match.pingMs=Math.round(now-pingAt)
          stats.record('rtt',match.pingMs,now)
          if(!match.syncDelayed)showPing(match.pingMs)
        }
        pingAt=null
        return
      }
      if(data.audience) {
        if(match?.tableId===data.audience.id){
          if(match.spectating)hall.update(data)
          match.seats=data.audience.seats
          match.mirrored=data.audience.mirrored
          match.ownSeat=match.spectating?hall.seat:null
        }
        return
      }
      if(section==='hall') {
        if(data.watchEnded)endMatch()
        if(!data.state && !data.patch)return hall.update(data)
        if(!hall.watching)return
      } else if(section==='pvp') {
        if(data.paired || data.idle || (data.left&&match?.phase!=='over'))endMatch()
        if(!data.state && !data.patch)ui.update(data,match)
      } else return
      if(data.start){
        roster.closePick()
        equipmentEditor.closePick()
        lobby.close()
        const pair=ui.pair, watch=hall.watching
        if(!pair&&!watch)return
        $('roomName').textContent=watch?'观战':pair.coop!=null?'合作双打':pair.doubles?'四人双打':
          pair.rated?(fromDisk?'本机排位':'联机排位'):pair.random?'随机匹配':'房间 '+pair.code
        $('pingMs').textContent=''
        heard.clear()
        match=new Game()
        match.online=true
        match.spectating=!!watch
        match.tableId=(watch||pair).id
        if ((watch||pair).doubles) {
          match.playerNames = watch ? watch.players : pair.players.map(p => p.name)
          match.doubles = data.state.doubles
          match.coopLevel = (watch||pair).coop
        }
        if(pair) Object.assign(match,{
          rivalName:pair.doubles?'对方':pair.rival.name,randomPair:pair.random,rated:!!pair.rated,
          myLikes:pair.me.likes,rivalLikes:pair.rival.likes,
        })
        playback=new Playback()
        stats=new NetworkStats()
        pingAt=null
        motionKey=''
        switchGame(match)
        freeze(false)
        if(watch)signal('hall.watch')
        measurePing()
      }
      if(data.state||data.patch)apply(data)
      if(data.start && data.state) {
        if(match.rated)rememberRankedPick('pvp',ui.profile.name,data.state)
        hud()
      }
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
    const mode=match.doubles?'doubles':match.rated?'rated':undefined
    endMatch()
    send('leave')
    send('queue',mode)
  }
  $('leaveRoom').onclick=$('backSolo').onclick=back
  lobby.oncancel=e=>{e.preventDefault();back()}
  if(fromDisk || web){
    $('online').hidden=false
    const invite=location.hash.match(/^#room=([A-Z2-9]{6})$/)
    if(fromDisk && (invite || location.hash==='#local')){
      $('playerName').value=''
      $('roomCode').value=invite?.[1] || ''
      open('请用不同的球员昵称登录。',true)
    }else if(invite){
      $('roomCode').value=invite[1]
      open('好友邀请你打球，登录后即可加入。',true)
      history.replaceState(null,'',location.pathname)
    }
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
  setupStandings(() => ui.profile, (page,name) => fromDisk
    ? fileProfiles().standings(page,name)
    : rankRequest('pvp-board',{page,name},data => {
    if(!Array.isArray(data.standings?.rows))throw Error('invalid standings')
    return data.standings
  }))
  function board(level) {
    return rankRequest('rank-list',level,data=>{
      if(!Array.isArray(data.ranks))throw Error('invalid ranking')
      return data.ranks
    })
  }
  function submitRank({name,level,mine,cpu}) {
    return new Promise((resolve,reject)=>{
      if (!ui.profile || ui.profile.name!==name || socket?.readyState!==1 || submission)
        return reject(Error('invalid session'))
      const id=++requestId
      const timeout=setTimeout(()=>finish(false),10000)
      function finish(saved) {
        clearTimeout(timeout)
        submission=null
        if(saved) resolve()
        else reject(Error('score upload failed'))
      }
      submission={id,finish}
      socket.send(JSON.stringify({op:'rank-submit',requestId:id,v:{level,mine,cpu}}))
    })
  }
  return { open, input, frame, leave, rematch:()=>send("rematch"), rankAccount, board, submitRank,
    peaks:()=>stats?.peaks(performance.now()),
    get profile(){return ui.profile}, get inHall(){return hall.active} }
}
