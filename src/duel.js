import { athlete } from './characters.js'
import { showChoice } from './roster.js'
import { bladeNames, normalizeEquipment, rubberNames } from './equipment.js'
const $ = id=>document.getElementById(id)
const lobby=$('lobby')
const text=(id,value)=>{ $(id).textContent=value }
const storageKey='rally.onlineName'
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const likes=n=>'获赞 '+n

export function duelUI({send,login,logout,roster,equipmentEditor,selectedAthlete,selectedEquipment}) {
  let me, pair, picked, equipment, timer, busy=false, lockPending
  const picks=$('picks')
  try { $('playerName').value=localStorage.getItem(storageKey)||'' } catch {}
  const status = message=>text('roomStatus',message)
  function screen(name,message) {
    clearInterval(timer)
    roster.closePick()
    equipmentEditor.closePick()
    lobby.dataset.screen=name
    const duel=name==='intro'||name==='pick'
    $('accountForm').hidden=name!=='account'
    $('identity').hidden=!me||duel
    $('roomOptions').hidden=name!=='idle'
    $('signOut').hidden=name!=='idle'
    $('searching').hidden=name!=='queue'
    $('invite').hidden=name!=='invite'
    $('duel').hidden=!duel
    $('picks').hidden=name!=='pick'
    $('cancelPair').hidden=!duel && name!=='invite' && name!=='queue'
    text('cancelPair',duel?'退出对战':name==='invite'?'关闭房间':'取消匹配')
    $('backSolo').hidden=!$('cancelPair').hidden
    text('lobbyTitle',({intro:'匹配成功',pick:'选择出场角色',queue:'正在匹配',invite:'等待好友'})[name] || '联机对战')
    status(message)
    if (!lobby.open) lobby.showModal()
  }
  function enable() {
    busy=false
    for(const el of lobby.querySelectorAll('#accountForm button,#roomOptions button')) el.disabled=false
  }
  function pending() {
    if (busy) return false
    busy=true
    for(const el of lobby.querySelectorAll('#accountForm button,#roomOptions button')) el.disabled=true
    status('正在连接球台…')
    return true
  }
  function open(message) {
    pair=null
    enable()
    if (me) {
      text('profileName',me.name)
      text('profileLikes',likes(me.likes))
      screen('idle',message||($('roomCode').value?'已填入邀请码，点击「加入房间」。':'11 分制单打　·　匹配后选择角色和装备'))
    } else {
      screen('account',message||'第一次来？用喜欢的名字创建账号。')
      $('playerName').focus()
    }
  }
  function close() {
    clearInterval(timer)
    roster.closePick()
    equipmentEditor.closePick()
    pair=me=null
    lobby.close()
  }
  function choose(id) {
    picked=athlete(id)
    $('duelMe').parentElement.style.setProperty('--portrait','url("assets/'+picked.id+'.webp")')
    showChoice($('pickCharacter'), picked)
    showEquipment()
  }
  $('pickCharacter').onclick = () => roster.open(picked, choose, equipment)
  function showEquipment() {
    const {blade,forehand,backhand}=equipment
    text('pickBlade',bladeNames[blade])
    text('pickRubber',backhand
      ? '正手 '+rubberNames[forehand.type]+' / 反手 '+rubberNames[backhand.type]
      : '正手 '+rubberNames[forehand.type]+(picked.jpenBackhandAttack?' · 同面攻挡':' · 反手同面'))
    $('pickFrontColor').style.backgroundColor=forehand.color
    $('pickBackColor').hidden=!backhand
    $('pickBackColor').style.backgroundColor=backhand?.color??''
  }
  function editEquipment() {
    if (!pair || picks.dataset.step!=='equipment' || lockPending) return
    const current=pair
    equipmentEditor.openPick(equipment, draft=>{
      if (pair!==current || picks.dataset.step!=='equipment' || lockPending) return
      equipment={...normalizeEquipment(draft),savedBackhand:draft.savedBackhand??draft.backhand}
      showEquipment()
      $('lockEquipment').focus({preventScroll:true})
    }, picked)
  }
  $('pickEquipment').onclick=editEquipment
  function updateButtons() {
    const step=picks.dataset.step
    const character=step==='character', ready=step==='ready'
    $('lockPlayer').hidden=!character
    $('lockPlayer').disabled=$('pickCharacter').disabled=!character || !!lockPending
    $('pickCharacter').querySelector('strong').textContent=character?'更换角色 ›':'已锁定'
    $('pickEquipment').hidden=$('lockEquipment').hidden=character
    $('lockEquipment').disabled=$('pickEquipment').disabled=ready || !!lockPending
    $('pickEquipment').querySelector('strong').textContent=ready?'已锁定':'更换装备 ›'
    text('lockPlayer',lockPending==='character'?'锁定中…':'锁定角色')
    text('lockEquipment',ready?'已锁定 ✓':lockPending==='equipment'?'锁定中…':'锁定装备')
  }
  const progress=(id,ready)=>id?athlete(id).name+(ready?' · 已锁定':' · 选装备'):'选择角色'
  function locks([mine,theirs],[ready,rivalReady]=[false,false]) {
    if (!pair) return
    const firstPick=mine && !ready && picks.dataset.step==='character'
    if ((mine && lockPending==='character') || ready) lockPending=null
    picks.dataset.step=ready?'ready':mine?'equipment':'character'
    const rival=$('duelRival').parentElement
    if(theirs) rival.style.setProperty('--portrait','url("assets/'+athlete(theirs).id+'.webp")')
    else rival.style.removeProperty('--portrait')
    text('leftLock',progress(mine,ready))
    text('rightLock',progress(theirs,rivalReady))
    updateButtons()
    if (!mine) return
    text('lobbyTitle',ready?'准备就绪':'选择本局装备')
    if (ready) status(rivalReady?'准备开球…':'已锁定，等待对手准备…')
    else status('本局装备不会更改主菜单的配置。')
    if (firstPick) {
      $('pickEquipment').focus({preventScroll:true})
      editEquipment()
    }
  }
  function paired(data) {
    pair=data
    lockPending=null
    if (!pair.again || !equipment) equipment=normalizeEquipment(selectedEquipment?.())
    me=data.me
    text('duelMe',me.name)
    text('duelRival',pair.rival.name)
    choose(pair.again && picked ? picked.id : selectedAthlete())
    locks([null,null])
    const title=(pair.random?'随机匹配':'好友约战')+'　·　'+(pair.serve?'我方先发':'对手先发')
    screen('intro',title)
    if (pair.again) text('lobbyTitle','再战一局')
    timer=setTimeout(()=>{
      screen('pick',title)
      $('pickCharacter').focus({preventScroll:true})
    },reduced.matches?150:1650)
  }
  function update(data,g) {
    if(data.profile) {
      me=data.profile
      $('playerName').value=me.name
      try{localStorage.setItem(storageKey,me.name)}catch{}
      open()
    }
    if(data.idle)open()
    if(data.notice){
      enable()
      if (lockPending) {
        lockPending=null
        updateButtons()
      }
      if(g?.phase==='over') { g.likePending=false;g.likeError=data.notice }
      else status(data.notice)
    }
    if(data.queued) {
      screen('queue','正在为你寻找在线球友…')
      const start=Date.now()
      text('queueTime','00:00')
      timer=setInterval(()=>{
        const t=Math.floor((Date.now()-start)/1000)
        text('queueTime',[Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':'))
      },1000)
    }
    if(data.room) {
      screen('invite','把下面的房间码发给好友')
      text('shareCode',data.room)
      text('copyRoom','复制邀请链接')
    }
    if(data.paired)paired(data.paired)
    if(data.locked)locks(data.locked,data.equipmentLocked)
    if(data.left) {
      if(g?.phase==='over')g.disconnected=true
      else open('对手已离开，可以重新匹配。')
    }
    if(data.votes && g) [g.voted,g.requested]=data.votes
    if(data.likes!==undefined && me) {
      me.likes=data.likes
      text('profileLikes',likes(me.likes))
      if(g)g.myLikes=me.likes
    }
    if(data.liked!==undefined && g) {
      g.liked=true
      g.likePending=false
      g.rivalLikes=data.liked
    }
  }
  $('accountForm').onsubmit=e=>{
    e.preventDefault()
    const value=$('playerName').value.trim()
    if(!value)return status('请输入用户名。')
    if(pending())login(e.submitter?.value||'login', value)
  }
  $('signOut').onclick=()=>{
    try{localStorage.removeItem(storageKey)}catch{}
    $('playerName').value=''
    logout()
  }
  $('findMatch').onclick=()=>{if(pending())send('queue')}
  $('createRoom').onclick=()=>{if(pending())send('create')}
  $('cancelPair').onclick=()=>send('leave')
  $('lockPlayer').onclick=()=>{
    if (!pair || lockPending || picks.dataset.step!=='character') return
    lockPending='character'
    updateButtons()
    send('lockCharacter',picked.id)
  }
  $('lockEquipment').onclick=()=>{
    if (!pair || lockPending || picks.dataset.step!=='equipment') return
    lockPending='equipment'
    updateButtons()
    send('lockEquipment')
  }
  $('joinRoom').onsubmit=e=>{
    e.preventDefault()
    const v=$('roomCode').value.trim().toUpperCase()
    if(!/^[A-Z2-9]{6}$/.test(v))return status('请输入 6 位房间码。')
    if(pending())send('join',v)
  }
  $('copyRoom').onclick=async ()=>{
    try{
      const link=new URL('./',location.href)
      link.hash='room='+$('shareCode').textContent
      await navigator.clipboard.writeText(link.href)
      text('copyRoom','已复制邀请链接')
    }catch{text('copyRoom','请直接分享上方房间码')}
  }
  return {open,close,update,get pair(){return pair},get profile(){return me},get equipment(){return normalizeEquipment(equipment)}}
}
