import { Group, Vector3 } from 'three'
import { makeAthlete } from './athlete.js'
import { athlete } from './characters.js'
import { actorKey, seatCode } from './doubles.js'

const $ = id => document.getElementById(id)
const tags = $('doublesTags')
const turn = $('doublesTurn')
const order = $('turnOrder')
const point = new Vector3()

export function teamNames(g, side) {
  const first = (g.doubles.seat & 1) ^ side
  return g.playerNames[first] + ' / ' + g.playerNames[first + 2]
}

export function showTeams(g) {
  document.body.classList.toggle('shared-court',!!g.sharedCourt)
  const d = g.doubles
  $('myTeam').textContent = d ? (d.seat % 2 ? 'B 队' : 'A 队') : '玩家'
  $('opponent').textContent = d ? (d.seat % 2 ? 'A 队' : 'B 队') :
    g.isPvp && !g.practiceSingles ? g.rivalName || '对手' : '电脑'
  turn.hidden = tags.hidden = !d || g.spectating
  if (!d || g.spectating) return
  for (let i = 0; i < 4; i++) {
    const tag = tags.children[i]
    tag.className = i === d.seat ? 'self' : i === (d.seat ^ 2) ? 'ally' : 'rival'
    tag.textContent = g.sharedCourt && !(i%2) ? (i===0?'1P':'2P')+' · '+g.playerNames[i]
      : seatCode(i) + ' ' + (i === d.seat ? '你' : g.playerNames[i])
  }
}

export function doublesHud(g, set) {
  const { active, seat, rival } = g.doubles
  const next = (active + 1) % 4
  const mine = seat === active
  const serving = g.phase === 'ready' || g.phase === 'toss'
  const live = serving || g.phase === 'play'
  const who = i => g.sharedCourt && !(i%2) ? (i===0?'1P':'2P')
    : i === seat ? '你' : i === (seat ^ 2) ? '队友' : seatCode(i)
  turn.toggleAttribute('hidden', !live || !!g.review || !!g.timeout)
  if (!turn.hidden) {
    turn.classList.toggle('mine', mine)
    turn.classList.toggle('second', !!g.sharedCourt && active===2)
    set('turnNow', (mine && !g.sharedCourt ? '轮到你' : who(active)) + (serving ? '发球' : '接球'))
    set('turnNext', (serving ? '接发 ' : '下拍 ') + who(next))
    // The first chip is always the live racket. Update on a change of
    // seat or turn only, including a rematch where the starter rotates.
    const key = (g.sharedCourt?'2P-':'') + seat + ':' + active
    if (order.dataset.turn !== key) {
      order.dataset.turn = key
      for (let i = 0; i < 4; i++) {
        const n = (active + i) % 4, chip = order.children[i]
        chip.dataset.seat = seatCode(n)
        chip.className = n === seat ? 'self' : n === (seat ^ 2) ? 'ally' : 'rival'
        chip.textContent = who(n)
      }
    }
  }
  set('myAthlete', g.sharedCourt?'1P · '+g.playerNames[seat]:seatCode(seat) + ' · 你')
  set('theirAthlete', seatCode(rival) + ' · ' + g.playerNames[rival])
  if (serving && !mine) {
    if(!g.sharedCourt || active!==2)
      set('action', g.sharedCourt ? who(next)+' 准备接发' : seat === next ? '准备接发' : seat === (active ^ 2) ? '队友发球' : '队友接发')
    if (g.phase === 'toss') set('shot', who(active) + '发球')
  }
  if (g.phase === 'play' && !mine && !g.shouting) {
    if (g.sharedCourt) {
      if (active!==2)set('hint','下一拍 '+who(next)+' · 提前站位')
    } else set('hint', active === (seat ^ 2) ? '队友接球 · 让出位置' :
      next === seat ? '下一拍轮到你 · 提前站位' : '下一拍队友接球')
  }
}

// Measure only after the browser has laid out controls. Never read client
// rectangles between player transforms or poll the viewport in the hot loop.
function labelObstacles() {
  let bounds=[]
  if(typeof ResizeObserver!=='undefined'){
    const nodes=[...document.querySelectorAll(
      '#scoreboard,#teamMeter,body>header nav,#pointerHint,#rally,#timing,#spinMonitor,#servePanel,'+
      '#touchStick,#touchCenter,#touchForehand,#touchBackhand,#skillCasts,#readServe,#smashCue',
    )]
    const observer=new ResizeObserver(()=>{
      bounds=nodes.map(node=>node.getBoundingClientRect()).filter(r=>r.width&&r.height)
    })
    observer.observe(document.documentElement)
    for (const node of nodes)observer.observe(node)
  }
  return (x,y,half)=>{
    for(const box of bounds)
      if(x+half>box.left && x-half<box.right && y>box.top && y-27<box.bottom)return true
    return false
  }
}

// Each rig belongs to a physical player. "ai" follows the opponent involved
// in this stroke, so its rig alternates without resetting grip or footwork.
export function doublesView(scene, human, firstOpponent, playerGroup, opponentGroup) {
  const nearGroup = new Group(), farGroup = new Group()
  scene.add(nearGroup, farGroup)
  const near = makeAthlete(nearGroup, false)
  const far = makeAthlete(farGroup, true)
  const groups = [playerGroup, opponentGroup, nearGroup, farGroup]
  const rigs = [human, firstOpponent, near, far]
  const blocked=labelObstacles()
  return {
    // Keep only the actual server visible, even from the partner's seat.
    reviewServer(d) {
      const index = (d.server - d.seat + 4) % 4
      for (let i = 0; i < groups.length; i++) groups[i].visible = i === index
      return rigs[index]
    },
    draw(g, time, setup, toss, incoming, cheer, domain) {
      const d = g.doubles
      nearGroup.visible = farGroup.visible = !!d
      if (!d) return firstOpponent
      const swap = d.rival !== (d.seat + 1) % 4
      function drawOne(draw, seat, player) {
        const kit = d.equipment[seat]
        const profile = athlete(d.athleteIds[seat], kit)
        const serving = setup && d.server === seat
        draw(player, g.ball, time, false, serving, toss, player.kind,
          g.launch?.charge ?? player.tossPower ?? 0,
          serving ? { ...g.launch?.stroke, phase: g.phase, hook: g.launch?.hook } : null,
          d.active === seat ? incoming : null, null, profile.track, profile.id, domain ? null : cheer, kit, player.shoutAge,
          domain && cheer.actor === actorKey(d, seat) ? domain : g.purpleActive ? null :
            (seat === (d.seat ^ 2) ? g.partnerGojo : g.rivalPartnerGojo)?.field)
      }
      drawOne(near, d.seat ^ 2, g.partner)
      drawOne(swap ? firstOpponent : far, d.rival ^ 2, g.rivalPartner)
      return swap ? far : firstOpponent
    },
    labels(g, camera, first, {width,height}) {
      if (tags.hidden || !g.doubles) return
      const d = g.doubles
      // A near player's label can project onto the net. Clear the whole
      // flight path around the ball, including the next few frames at speed.
      point.set(g.ball.x, g.ball.y, g.ball.z).project(camera)
      const bx = point.x, by = point.y
      for (let i = 0; i < 4; i++) {
        const tag = tags.children[i]
        const p = g[actorKey(d, i)]
        point.set(p.x, 1.88, p.z).project(camera)
        const nearBall = Math.abs(point.x - bx) * width < 180 && Math.abs(point.y - by) * height < 110
        const x = Math.round((point.x + 1) * width / 2)
        const y = Math.round((1 - point.y) * height / 2)
        tag.toggleAttribute('hidden', !!g.review || (first && i === d.seat) || point.z > 1 || point.z < -1 ||
          (g.phase !== 'ready' && (g.phase !== 'play' || i !== d.active || nearBall)) ||
          blocked(x,y,Math.min(width*.11,68)+2))
        if (tag.hidden) continue
        tag.classList.toggle('active', i === d.active)
        tag.style.transform = 'translate(calc(' + x + 'px - 50%),calc(' + y + 'px - 100%))'
      }
    },
  }
}
