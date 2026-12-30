import { athlete, jpenSkill, playableId, skillsOf } from './characters.js'
import { cardArt, setCard } from './card-art.js'
import { showChoice } from './roster.js'
import { skillColor, skillIcon } from './skill-icons.js'
import { bladeNames, normalizeEquipment, rubberNames } from './equipment.js'
import { lastRankedPick } from './rank-loadout.js'
import { seatCode } from './doubles.js'
import { partnerLevels } from './partner-practice.js'
const $ = id=>document.getElementById(id)
const lobby=$('lobby')
const text=(id,value)=>{ $(id).textContent=value }
const fromDisk = location.protocol === 'file:'
const storageKey=fromDisk?'rally.offline.name':'rally.onlineName'
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const likes=n=>'获赞 '+n
const points=player=>(player.rating??1500)+' 分'
const mode=pair=>pair.coop!=null?'合作双打 · '+partnerLevels[pair.coop]:pair.doubles?(pair.random?'双打匹配':'双打约战'):pair.rated?'排位赛':pair.random?'随机匹配':'好友约战'

function showTeams(names,seat,first) {
  $('doublesTeams').replaceChildren(...names.map((name,i)=>{
    const slot=document.createElement('div')
    const number=document.createElement('b')
    const player=document.createElement('strong')
    number.textContent=seatCode(i)
    player.title=player.textContent=name || '等待加入'
    slot.classList.toggle('empty',!name)
    slot.append(number,player)
    if(i===seat || i===first) {
      const badge=document.createElement('span')
      badge.textContent=i===seat?(i===first?'你先发':'你'):'先发'
      slot.append(badge)
    }
    return slot
  }))
}

// Preserve server seat order and the confirmed equipment in every view.
function lineup(player,seat,viewer,pair) {
  const mine=seat===viewer
  const kit=normalizeEquipment(player.equipment)
  const profile=athlete(player.athleteId,kit)
  const card=$('lineupTemplate').content.firstElementChild.cloneNode(true)
  const part=name=>card.querySelector('.lineup-'+name)
  card.dataset.seat=seat
  card.dataset.team=seat%2
  card.dataset.mine=mine
  setCard(card.querySelector('img'), profile.id)
  part('character').textContent=profile.name
  part('seat').textContent=pair.doubles
    ? seatCode(seat)+(mine?' · 你':seat%2===viewer%2?' · 队友':' · 对手')
    : 'P'+(seat+1)+(mine?' · 你':' · 对手')
  part('name').textContent=player.name
  part('rating').textContent=points(player)
  part('serve').hidden=pair.doubles?seat!==pair.first:mine!==pair.serve
  const skills=skillsOf(profile)
  for(const skill of skills) {
    if(pair.doubles && skill.passive) continue
    const item=document.createElement('span')
    const type=document.createElement('b')
    type.textContent=skill.passive?'被动':'主动'
    const inactive=skill===jpenSkill && kit.blade!=='jpen'
    item.style.setProperty('--skill',skillColor(skill))
    item.title=skill.name
    item.append(skillIcon(skill),type,(skill.label ?? skill.name)+(inactive?'（未生效）':''))
    part('skills').append(item)
  }
  if(pair.doubles) {
    const abilities=part('skills')
    if(abilities.childElementCount) card.append(abilities)
    else abilities.remove()
    part('rating').replaceWith(part('serve'))
  } else if(!skills.length) part('skills').textContent='无专属技能'
  part('blade').textContent=bladeNames[kit.blade]
  for (const [side,label,face] of [['front','正手',kit.forehand],['back','反手',kit.backhand]]) {
    const rubber=part(side)
    rubber.textContent=label+' '+(face?rubberNames[face.type]:'同面')
    rubber.style.setProperty('--rubber',(face??kit.forehand).color)
  }
  return card
}

function reveal({players,seat,duration},pair) {
  const stage=$('showdown').querySelector('.showdown-stage')
  const mark=stage.querySelector('.showdown-vs')
  stage.replaceChildren(...players.map((player,i)=>lineup(player,i,seat,pair)),mark)
  $('showdown').style.setProperty('--intro-duration',duration+'ms')
  text('showdownMode',mode(pair))
  text('showdownFormat',pair.doubles?'11 分制双打':'11 分制单打')
  $('showdown').focus({preventScroll:true})
}

export function duelUI({send,login,logout,roster,equipmentEditor,selectedAthlete,selectedEquipment}) {
  let me, pair, picked, equipment, timer, busy=false, lockPending
  const picks=$('picks')
  if (fromDisk) {
    lobby.querySelector('.arena-bar small').textContent = 'RALLY　 /　 LOCAL'
    $('accountForm').querySelector('small').textContent = '本机账号和成绩只保存在当前浏览器。多个窗口可用不同的用户名对战、聊天和观战。'
    text('standingsTitle', '本机排位积分榜')
    $('secondSeat').onclick = () => {
      const link = new URL(location.href)
      link.hash = lobby.dataset.screen === 'invite' ? 'room=' + $('shareCode').textContent : 'local'
      window.open(link.href, '_blank', 'noopener,popup,width=1080,height=720')
    }
  }
  try { $('playerName').value=localStorage.getItem(storageKey) || localStorage.getItem('rally.rankNickname') || '' } catch {}
  const status = message=>text('roomStatus',message)
  function screen(name,message,doubles=pair?.doubles) {
    clearInterval(timer)
    roster.closePick()
    equipmentEditor.closePick()
    lobby.dataset.screen=name
    lobby.classList.toggle('doubles',!!doubles)
    const duel=name==='intro'||name==='pick', showdown=name==='showdown'
    $('accountForm').hidden=name!=='account'
    $('identity').hidden=!me||duel||showdown
    $('roomOptions').hidden=name!=='idle'
    $('localDuel').hidden = !fromDisk || duel || showdown || name==='profile'
    $('signOut').hidden=name!=='idle' && name!=='profile'
    $('profileActions').hidden=name!=='profile'
    $('searching').hidden=name!=='queue'
    $('invite').hidden=name!=='invite'
    $('coopOffer').hidden=true
    $('coopChoice').onclick=null
    $('doublesTeams').hidden=!doubles || !(duel || name==='invite')
    $('doublesLocks').hidden=!doubles || name!=='pick'
    $('duel').querySelector('.versus').hidden=!!doubles
    $('duel').hidden=!duel
    $('showdown').hidden=!showdown
    $('ratedRules').hidden=!duel||!pair?.rated
    $('picks').hidden=name!=='pick'
    $('cancelPair').hidden=!duel && name!=='invite' && name!=='queue'
    text('cancelPair',duel?'退出对战':name==='invite'?'关闭房间':'取消匹配')
    $('backSolo').hidden=showdown||!$('cancelPair').hidden
    const titles={
      intro:pair?.coop!=null?'合作双打':doubles?'四人到齐':'找到对手',pick:'盲选出场角色',showdown:'匹配成功',
      queue:doubles?'四人双打匹配':'正在匹配',invite:doubles?'双打邀请房间':'等待好友',
    }
    text('lobbyTitle',titles[name] || (fromDisk?'本机多窗对战':'联机对战'))
    if(fromDisk) text('secondSeat',doubles?'打开新窗口 ↗':'打开第二个窗口 ↗')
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
  function open(message, destination='pvp') {
    pair=null
    enable()
    if (me) {
      text('profileName',me.name)
      text('profileRating',points(me))
      text('profileLikes',likes(me.likes))
      if(destination==='pvp') {
        screen('idle',message||($('roomCode').value?'已填入邀请码，点击「加入房间」。':'11 分制　·　普通匹配和好友约战不计积分'))
      } else {
        screen('profile',message||'大厅、联机对战与人机排位已共用此账号。')
        text('lobbyTitle',fromDisk?'本机球员账号':'球员账号')
        $('profileActions').hidden=destination!=='account'
      }
    } else {
      const title = {hall:'登录游戏大厅',rank:'登录参加排位',account:'球员登录',pvp:'登录联机对战'}
      screen('account',message||'首次使用请创建账号。已有联机账号或上榜昵称可直接登录。')
      text('lobbyTitle',title[destination] || '球员登录')
      $('playerName').focus()
    }
  }
  function hide() {
    clearInterval(timer)
    roster.closePick()
    equipmentEditor.closePick()
    pair=null
    lobby.close()
  }
  function close() {
    hide()
    me=null
  }
  function choose(id) {
    picked=athlete(playableId(id))
    $('duelMe').parentElement.style.setProperty('--portrait','url("' + cardArt(picked.id) + '")')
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
    }, picked, pair.rated)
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
  function locks([mine],[ready,rivalReady]=[false,false],rivalLocked=false,{pickCount=0,readyCount=0}={}) {
    if (!pair) return
    const firstPick=mine && !ready && picks.dataset.step==='character'
    if ((mine && lockPending==='character') || ready) lockPending=null
    picks.dataset.step=ready?'ready':mine?'equipment':'character'
    text('leftLock',progress(mine,ready))
    text('rightLock',rivalReady?'已锁定':rivalLocked?'选装备':'选择角色')
    if (pair.doubles) text('doublesLocks','已选角色 '+pickCount+'/4　·　装备就绪 '+readyCount+'/4')
    updateButtons()
    if (!mine) return
    text('lobbyTitle',ready?'准备就绪':'选择本局装备')
    if (ready && pair.doubles) status(readyCount===4?'全员即将亮相…':'已锁定，等待其他球员就绪…')
    else if (ready) status(rivalReady?'双方即将亮相…':'已锁定，等待对手一起亮相…')
    else status('本局装备不会更改主菜单的配置。')
    if (firstPick) {
      $('pickEquipment').focus({preventScroll:true})
      editEquipment()
    }
  }
  function paired(data) {
    pair=data
    for (const card of $('showdown').querySelectorAll('.lineup')) card.remove()
    lockPending=null
    me=data.me
    const last=pair.rated && lastRankedPick('pvp',me.name)
    if (!pair.again || !equipment) equipment=last?.equipment ?? normalizeEquipment(selectedEquipment?.())
    text('duelMe',me.name)
    text('duelRival',pair.rival.name)
    text('duelMeBadge','我方　/　'+points(me))
    text('duelRivalBadge','对手　/　'+points(pair.rival))
    if (pair.doubles) showTeams(pair.players.map(player=>player.name),pair.seat,pair.first)
    choose(pair.again && picked ? picked.id : last?.athleteId ?? selectedAthlete())
    locks([null,null],undefined,false,pair.coop!=null?{pickCount:2,readyCount:2}:undefined)
    const title=mode(pair)+'　·　'+(pair.doubles?seatCode(pair.first)+' 先发':pair.serve?'我方先发':'对手先发')
    screen('intro',title)
    if (pair.again) text('lobbyTitle','再战一局')
    timer=setTimeout(()=>{
      screen('pick',pair.doubles?'右半台斜线发球，队友轮流击球。技能独立冷却，接发人可质疑遮挡。':title+'　·　双方锁定装备后同时亮相')
      $('pickCharacter').focus({preventScroll:true})
    },reduced.matches?150:1200)
  }
  function cooperation({seat,coop}) {
    const host=seat===0, offered=coop.level!=null
    const select=$('coopLevel'), button=$('coopChoice')
    $('coopOffer').hidden=false
    select.hidden=!host || offered
    button.hidden=!host && !offered
    const level=offered ? partnerLevels[coop.level] : ''
    text('coopHint',offered ? level+' · '+(host?'等待队友确认':'房主邀你挑战电脑')
      :host?'组队挑战电脑':'房主可邀请你一起挑战电脑')
    text('coopChoice',host?(offered?'撤回邀请':'邀请队友'):'接受邀请')
    button.onclick=()=>send('coop',host?{id:coop.id,level:offered?null:Number(select.value)}
      :{id:coop.id,accept:true})
  }
  function update(data,g) {
    if(data.profile) {
      me=data.profile
      $('playerName').value=me.name
      try{localStorage.setItem(storageKey,me.name)}catch{}
      enable()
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
      const message=data.doubles
        ? '已匹配 '+data.count+'/4　·　'+(fromDisk?'请用不同昵称在其他窗口选择「四人双打」':'正在寻找队友和对手…')
        : fromDisk ? '等待第二个窗口选择「'+(data.rated?'排位赛':'随机匹配')+'」…'
          : data.rated?'排位赛 · 正在寻找实力接近的对手…':'随机匹配 · 正在寻找在线球友…'
      // Keep the original wait time when another doubles player joins or leaves.
      if(data.doubles && lobby.dataset.screen==='queue') return status(message)
      screen('queue',message,data.doubles)
      const start=Date.now()
      text('queueTime','00:00')
      timer=setInterval(()=>{
        const t=Math.floor((Date.now()-start)/1000)
        text('queueTime',[Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':'))
      },1000)
    }
    if(data.room) {
      const message=data.doubles?'已加入 '+data.players.filter(Boolean).length+'/4　·　首位好友与房主同队'
        :fromDisk?'打开第二个窗口可自动填入房间码。':'把下面的房间码发给好友'
      screen('invite',message,data.doubles)
      if(data.doubles) {
        showTeams(data.players,data.seat,0)
        if(data.coop) cooperation(data)
        if(data.seat!==0) text('cancelPair','退出房间')
      }
      text('shareCode',data.room)
      text('copyRoom',fromDisk?'复制房间码':'复制邀请链接')
      text('inviteHint',data.coop?'也可以继续邀请两位好友，打四人双打。':data.doubles && data.players.filter(Boolean).length===1
        ?'先邀请一位队友，即可一起挑战电脑。四人到齐可对战。':fromDisk?'在其他窗口用不同昵称登录，输入房间码即可加入。'
        :data.doubles?'分享链接或房间码。四人到齐后选角，房主先发球。':'分享链接或房间码。双方锁定角色和装备后，房主先发球。')
    }
    if(data.paired)paired(data.paired)
    if(data.locked)locks(data.locked,data.equipmentLocked,data.rivalLocked,data)
    if(data.showdown && pair) {
      screen('showdown','全员已锁定角色和装备。')
      reveal(data.showdown,pair)
    }
    if(data.rating) {
      if(me && !data.rating.error) {
        me.rating=data.rating.after
        text('profileRating',points(me))
      }
      if(g)g.ratingResult=data.rating
    }
    if(data.left) {
      if(g?.phase==='over')g.disconnected=true
      else open(lobby.classList.contains('doubles')?'有球员离开了房间，可以重新匹配。':'对手已离开，可以重新匹配。')
    }
    if(data.votes && g) {
      g.voted=data.votes[0]
      g.requested=data.votes.slice(1).some(Boolean)
      g.voteCount=data.votes.filter(Boolean).length
      g.voterCount=data.votes.length
    }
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
    try{localStorage.removeItem(storageKey);localStorage.removeItem('rally.rankNickname')}catch{}
    $('playerName').value=''
    logout()
  }
  $('findMatch').onclick=()=>{if(pending())send('queue')}
  $('findDoubles').onclick=()=>{if(pending())send('queue','doubles')}
  $('findRated').onclick=()=>{if(pending())send('queue','rated')}
  $('createRoom').onclick=()=>{if(pending())send('create')}
  $('createDoubles').onclick=()=>{if(pending())send('create','doubles')}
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
      await navigator.clipboard.writeText(fromDisk ? $('shareCode').textContent : link.href)
      text('copyRoom',fromDisk?'已复制房间码':'已复制邀请链接')
    }catch{text('copyRoom','请直接分享上方房间码')}
  }
  return {open,hide,close,update,get pair(){return pair},get profile(){return me},get equipment(){return normalizeEquipment(equipment)}}
}
