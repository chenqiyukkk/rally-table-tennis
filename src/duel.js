import { athlete, jpenSkill, playableId, skillsOf } from './characters.js'
import { showChoice } from './roster.js'
import { skillColor, skillIcon } from './skill-icons.js'
import { bladeNames, normalizeEquipment, rubberNames } from './equipment.js'
import { lastRankedPick } from './rank-loadout.js'
import { setupRankedDraft } from './ranked-draft.js'
const $ = id=>document.getElementById(id)
const lobby=$('lobby')
const text=(id,value)=>{ $(id).textContent=value }
const fromDisk = location.protocol === 'file:'
const storageKey=fromDisk?'rally.offline.name':'rally.onlineName'
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const likes=n=>'获赞 '+n
const points=player=>(player.rating??1500)+' 分'
const mode=pair=>pair.bp?'全局 BP · BO'+pair.bp.bestOf+' · 第 '+(pair.bp.scores.length+1)+' 局'
  :pair.rated?'排位赛':pair.random?'随机匹配':'好友约战'

// The server publishes both locked loadouts in table order. Do not mirror
// the seats on player two's screen or use a local, unconfirmed racket draft.
function lineup(player,seat,mine,serving) {
  const kit=normalizeEquipment(player.equipment)
  const profile=athlete(player.athleteId,kit)
  const card=$('lineupTemplate').content.firstElementChild.cloneNode(true)
  const part=name=>card.querySelector('.lineup-'+name)
  card.dataset.seat=seat
  card.dataset.mine=mine
  card.querySelector('img').src='assets/'+profile.id+'.webp'
  part('character').textContent=profile.name
  part('seat').textContent='P'+(seat+1)+(mine?' · 你':' · 对手')
  part('name').textContent=player.name
  part('rating').textContent=points(player)
  part('serve').hidden=!serving
  const skills=skillsOf(profile)
  for(const skill of skills) {
    const item=document.createElement('span')
    const type=document.createElement('b')
    type.textContent=skill.passive?'被动':'主动'
    const inactive=skill===jpenSkill && kit.blade!=='jpen'
    item.style.setProperty('--skill',skillColor(skill))
    item.title=skill.name
    item.append(skillIcon(skill),type,(skill.label ?? skill.name)+(inactive?'（未生效）':''))
    part('skills').append(item)
  }
  if(!skills.length) part('skills').textContent='无专属技能'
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
  stage.replaceChildren(...players.map((player,i)=>lineup(player,i,i===seat,(i===seat)===pair.serve)),mark)
  $('showdown').style.setProperty('--intro-duration',duration+'ms')
  text('showdownMode',mode(pair))
  $('showdown').focus({preventScroll:true})
}

export function duelUI({send,login,logout,roster,equipmentEditor,selectedAthlete,selectedEquipment}) {
  let me, pair, picked, equipment, timer, busy=false, lockPending
  const picks=$('picks')
  const draft=setupRankedDraft(send)
  let bestOf=1
  if (fromDisk) {
    lobby.querySelector('.arena-bar small').textContent = 'RALLY　 /　 LOCAL'
    $('accountForm').querySelector('small').textContent = '本机账号和成绩只保存在当前浏览器。多个窗口可用不同的用户名对战、聊天和观战。'
    $('invite').querySelector('small').textContent = '在第二个窗口用另一昵称登录，输入房间码即可加入。'
    text('standingsTitle', '本机排位积分榜')
    $('secondSeat').onclick = () => {
      const link = new URL(location.href)
      link.hash = lobby.dataset.screen === 'invite' ? 'room=' + $('shareCode').textContent : 'local'
      window.open(link.href, '_blank', 'noopener,popup,width=1080,height=720')
    }
  }
  try { $('playerName').value=localStorage.getItem(storageKey) || localStorage.getItem('rally.rankNickname') || '' } catch {}
  const status = message=>text('roomStatus',message)
  function screen(name,message) {
    clearInterval(timer)
    roster.closePick()
    equipmentEditor.closePick()
    lobby.dataset.screen=name
    const duel=name==='intro'||name==='pick', showdown=name==='showdown', bp=name==='bp'
    $('bpDraft').hidden=!bp
    $('accountForm').hidden=name!=='account'
    $('identity').hidden=!me||duel||showdown||bp
    $('roomOptions').hidden=name!=='idle'
    $('localDuel').hidden = !fromDisk || duel || showdown || bp || name==='profile'
    $('signOut').hidden=name!=='idle' && name!=='profile'
    $('profileActions').hidden=name!=='profile'
    $('searching').hidden=name!=='queue'
    $('invite').hidden=name!=='invite'
    $('duel').hidden=!duel
    $('showdown').hidden=!showdown
    $('ratedRules').hidden=!duel||!pair?.rated
    if (duel && pair?.rated) text('ratedRules',pair.bp?.scores.length
      ? '整场排位进行中，退出或断线按整场弃权处理。' : '开赛后退出、断线或 45 秒未发球将判负。')
    $('picks').hidden=name!=='pick'
    $('cancelPair').hidden=!duel && !bp && name!=='invite' && name!=='queue'
    text('cancelPair',duel||bp ? (pair?.bp?.scores.length ? '认输退出' : '退出对战') : name==='invite'?'关闭房间':'取消匹配')
    $('backSolo').hidden=showdown||!$('cancelPair').hidden
    text('lobbyTitle',({intro:'找到对手',pick:'盲选出场角色',queue:'正在匹配',invite:'等待好友',showdown:'匹配成功'})[name] || (fromDisk?'本机双窗对战':'联机对战'))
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
        screen('idle',message||($('roomCode').value?'已填入邀请码，点击「加入房间」。':'11 分制单打　·　开赛后可在大厅观战'))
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
    $('duelMe').parentElement.style.setProperty('--portrait','url("assets/'+picked.id+'.webp")')
    showChoice($('pickCharacter'), picked)
    showEquipment()
  }
  $('pickCharacter').onclick = () => { if (!pair?.bp) roster.open(picked, choose, equipment) }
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
  function locks([mine],[ready,rivalReady]=[false,false],rivalLocked=false) {
    if (!pair) return
    const firstPick=mine && !ready && picks.dataset.step==='character'
    if ((mine && lockPending==='character') || ready) lockPending=null
    picks.dataset.step=ready?'ready':mine?'equipment':'character'
    text('leftLock',progress(mine,ready))
    text('rightLock',rivalReady?'已锁定':rivalLocked?'选装备':'选择角色')
    updateButtons()
    if (!mine) return
    text('lobbyTitle',ready?'准备就绪':pair.bp && !pair.bp.scores.length?'选择阵容共用装备':'选择本局装备')
    if (ready) status(rivalReady?'双方即将亮相…':'已锁定，等待对手一起亮相…')
    else status('本局装备不会更改主菜单的配置。')
    if (firstPick) {
      $('pickEquipment').focus({preventScroll:true})
      editEquipment()
    }
  }
  function showDraft(bp) {
    pair.bp=bp
    if (bp.stage === 'equipment') {
      screen('pick',mode(pair))
      choose(bp.selected)
      picks.dataset.step='character'
      locks([bp.selected],[false,false],true)
      const until=performance.now()+bp.seconds*1000
      const remaining=()=>{
        const left=Math.max(0,Math.ceil((until-performance.now())/1000))
        if ($('equipmentMenu').open) text('kitScope',left+' 秒后用默认拍')
        if (picks.dataset.step==='equipment') status('请锁定装备，'+left+' 秒后自动使用默认球拍。')
      }
      remaining()
      timer=setInterval(remaining,500)
      return
    }
    if (lobby.dataset.screen==='bp' && $('bpDraft').dataset.stage===bp.stage) {
      draft.update(bp)
      return
    }
    const rules = {
      ban:'双方各暗禁 1 人 · 撞禁算 1 人 · 整场生效',
      pick:bp.bestOf===5?'前四轮双方不重复 · 第五轮可选对手已选角色 · 己方不重复':'轮流选人 · 每次确认 1 人 · 双方阵容不重复',
      order:'点击两张卡片交换出场顺序 · 对手和观众看不到你的排序',
    }
    screen('bp',rules[bp.stage])
    text('lobbyTitle','BO'+bp.bestOf+' · '+({ban:'赛前禁用',pick:'轮流选人',order:'保密排阵'})[bp.stage])
    timer=draft.open(pair)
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
    $('duelRival').parentElement.classList.add('unpicked')
    $('duelRival').parentElement.style.removeProperty('--portrait')
    text('duelMeBadge','我方　/　'+points(me))
    text('duelRivalBadge','对手　/　'+points(pair.rival))
    if (pair.bp) return showDraft(pair.bp)
    choose(pair.again && picked ? picked.id : last?.athleteId ?? selectedAthlete())
    locks([null,null])
    const title=mode(pair)+'　·　'+(pair.serve?'我方先发':'对手先发')
    screen('intro',title)
    if (pair.again) text('lobbyTitle','再战一局')
    timer=setTimeout(()=>{
      screen('pick',title+'　·　双方锁定装备后同时亮相')
      $('pickCharacter').focus({preventScroll:true})
    },reduced.matches?150:1200)
  }
  function update(data,g) {
    if(data.profile) {
      me=data.profile
      // Earlier hosts use an incompatible per-game draft or ignore bestOf.
      $('ratedFormats').hidden=data.rankedBP!==3
      if ($('ratedFormats').hidden) {
        bestOf=1
        text('rankedFormatHint','按实力匹配 · 计入积分')
        for (const item of formats) item.setAttribute('aria-pressed',String(item.dataset.bestOf==='1'))
      }
      $('playerName').value=me.name
      try{localStorage.setItem(storageKey,me.name)}catch{}
      enable()
    }
    if(data.idle)open()
    if(data.notice){
      enable()
      if (lobby.dataset.screen==='bp') draft.retry()
      if (lockPending) {
        lockPending=null
        updateButtons()
      }
      if(g?.phase==='over') { g.likePending=false;g.likeError=data.notice }
      else status(data.notice)
    }
    if(data.queued) {
      const label=data.bestOf?'全局 BP · BO'+data.bestOf:data.rated?'单局排位赛':'随机匹配'
      screen('queue', fromDisk ? '等待第二个窗口选择「'+label+'」…'
        : data.rated?label+' · 正在寻找实力接近的对手…':'随机匹配 · 正在寻找在线球友…')
      const start=Date.now()
      text('queueTime','00:00')
      timer=setInterval(()=>{
        const t=Math.floor((Date.now()-start)/1000)
        text('queueTime',[Math.floor(t/60),t%60].map(n=>String(n).padStart(2,'0')).join(':'))
      },1000)
    }
    if(data.room) {
      screen('invite',fromDisk?'打开第二个窗口可自动填入房间码。':'把下面的房间码发给好友')
      text('shareCode',data.room)
      text('copyRoom',fromDisk?'复制房间码':'复制邀请链接')
    }
    if(data.paired)paired(data.paired)
    if(data.bp && pair?.bp)showDraft(data.bp)
    if(data.series && g?.rated) {
      if (pair?.bp) pair.bp=data.series
      g.series=data.series
      g.bpDeadline=performance.now()+data.series.breakTime*1000
      if (data.rivalForfeit) {
        clearInterval(timer)
        equipmentEditor.closePick()
        lobby.close()
        Object.assign(g,{winner:1,cause:'中途退出',rivalForfeit:true,disconnected:true,voted:false,requested:false})
      }
    }
    if(data.locked)locks(data.locked,data.equipmentLocked,data.rivalLocked)
    if(data.showdown && pair) {
      if (pair.bp) pair.serve=data.showdown.serve
      screen('showdown','双方已锁定角色和装备。')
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
    try{localStorage.removeItem(storageKey);localStorage.removeItem('rally.rankNickname')}catch{}
    $('playerName').value=''
    logout()
  }
  $('findMatch').onclick=()=>{if(pending())send('queue')}
  const formats=[...$('ratedFormats').querySelectorAll('button')]
  for (const option of formats) option.onclick=()=>{
    bestOf=Number(option.dataset.bestOf)
    for (const item of formats) item.setAttribute('aria-pressed', String(item===option))
    text('rankedFormatHint', bestOf===1 ? '按实力匹配 · 计入积分' :
      (bestOf===3?'三局两胜':'五局三胜')+' · 各禁 1 人')
    status(bestOf===1?'单局盲选 · 11 分制':bestOf===3?'赛前各禁 1 人，轮流各选 3 人，再保密排阵。':
      '赛前各禁 1 人，轮流各选 5 人并保密排阵。第五轮可选对手已选角色。')
  }
  $('findRated').onclick=()=>{if(pending())send('queue','rated',null,bestOf)}
  $('createRoom').onclick=()=>{if(pending())send('create')}
  function confirmExit() {
    return !pair?.bp?.scores.length || window.confirm('排位赛还未结束，退出将判整场负并扣分。确认退出吗？')
  }
  $('cancelPair').onclick=()=>{if(confirmExit())send('leave')}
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
  return {open,hide,close,update,confirmExit,get pair(){return pair},get profile(){return me},get equipment(){return normalizeEquipment(equipment)}}
}
