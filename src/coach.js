import * as T from 'three'
import { inkMode, inkAthlete } from './cel.js'
import { makeAthlete } from './athlete.js'
import { handedness } from './characters.js'
import { styles, brushThreshold } from './motion.js'
import { demoServe } from './service-motion.js'
import { trainingBall } from './feedback.js'
import { lessons } from './tutorial.js'
import { bindingText, bindingVersion } from './keybindings.js'

// Render the same shot solver as the court. Keep the demo on its own clock
// and pause rendering it while the player is tracking a live ball.
export function makeCoach(canvas) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true })
  const scene = new T.Scene()
  const ball = trainingBall()
  const paintBall = inkAthlete(ball, true)
  ball.scale.setScalar(1.36)
  const grid = new T.GridHelper(12, 24, 0x38659b, 0x274564)
  const light = new T.DirectionalLight(0xfffcf2, 2.28)
  light.position.set(-2, 4, -2)
  scene.add(light, new T.HemisphereLight(0xffffff, 0xd2e1ff, 1.98), grid, ball)
  const cam = new T.OrthographicCamera(-1.83, 1.83, 0.887, -0.887, 0.01, 20)
  const update = makeAthlete(scene, false)
  let previous = -1,
    begin = 0,
    last = -1
  return (time, lesson, track, id, row = lessons[lesson]) => {
    if (time - last < 0.04 && previous === row) return
    if (previous !== row) {
      previous = row
      begin = time
    }
    last = time
    const banana = row.tags?.[0] === '反手拧拉'
    const block = row.tags?.[0] === '反手推挡'
    const service = row.serve != null
    const walk = lesson === 0
    const dir = handedness(id)
    const hand = row.hand ?? 1
    const kind = row.serve ?? 0
    const age =
      (((time - begin) * (service ? 0.51 : 0.29)) % (service ? 1.83 : 0.93)) - (service ? 1.3 : 0.37)
    const x = walk ? Math.sin((time - begin) * 2.12) * 0.53 : 0
    const hit = {
      x: dir * (service ? styles[kind].offset : hand > 0 ? 0.399 : -0.15),
      y: service ? 1.135 : row.short ? 0.94 : 1.04,
      z: service ? 1.54 : row.short ? 1.32 : 1.54,
      hand,
      kind: service ? kind : null,
      top: row.spin || 0,
      side: 0,
      time: 1,
      power: row.brush ? 0.79 : 0.49,
      label: service ? styles[kind].name : row.tags?.[0],
      short: row.short,
    }
    const demo = service && age < 0 ? demoServe(age) : null
    const p = {
      x,
      z: 2,
      vx: walk ? 1.124 * Math.cos((time - begin) * 2.12) : 0,
      vz: 0,
      wind: walk || age >= 0 || demo?.phase === 'ready' ? 0 : 0.6,
      phase: time * 2,
      grip: hand,
      swing: !walk && age >= 0 ? hit : null,
    }
    const toss = service && age < 0
    const b = {
      ...hit,
      y: demo?.y ?? hit.y,
      z: hit.z + (toss ? 0 : age * (age < 0 ? 3.5 : -5)),
      vy: demo?.vy ?? 0,
      vz: toss ? 0 : age < 0 ? 3.5 : -5,
    }
    if (!toss) b.y += 0.19 * age - 4.905 * age * age
    ball.visible = !walk && (toss || Math.abs(age) < 0.21)
    ball.position.set(b.x, b.y, b.z)
    const plan = { ...hit, phase: demo?.phase }
    update(
      p,
      b,
      walk ? time : 1 + age,
      false,
      toss,
      demo?.progress ?? 0,
      kind,
      demo?.charge ?? 0,
      plan,
      !walk && !service && age < 0 ? { ...hit, age } : null,
      null,
      track,
      id,
      null,
      row.equipment,
    )
    // The traditional push-block travels only a few centimetres. A closer
    // view from the incoming ball's side exposes the single rubber face.
    const zoom = block ? 1.65 : 1
    if (cam.zoom !== zoom) {
      cam.zoom = zoom
      cam.updateProjectionMatrix()
    }
    if (banana) cam.position.set(dir * 2.7, 2.1, 3.75)
    else cam.position.set(walk ? 0 : dir * (service ? 1.8 : -1.55), 1.4, -1.6)
    cam.lookAt(0, block ? 1.15 : 0.86, block ? 1.67 : 1.86)
    paintBall(inkMode())
    renderer.render(scene, cam)
    return walk
      ? p.vx < 0
        ? '左移'
        : '右移'
      : demo?.phase === 'ready'
        ? '蓄力引拍'
        : age < -0.37
          ? '抛球'
          : age < -0.085
            ? service
              ? '等球下落'
              : banana ? '架肘收腕' : '引拍'
            : age < -0.024
              ? banana ? '拧转' : block ? '向前推' : '蹬转'
              : age <= 0.035
                ? '触球'
                : age < 0.204
                  ? '随挥'
                  : '还原'
  }
}

const get = (id) => document.getElementById(id)
const saved = new Set()
const progressKey = 'rally.training.v2'
try {
  const progress = JSON.parse(localStorage.getItem(progressKey))
  if (Array.isArray(progress)) for (const i of progress) if (Number.isInteger(i) && lessons[i]) saved.add(i)
} catch {}
function summary() {
  get('homeProgress').textContent = saved.size
    ? '已完成 ' + saved.size + ' / ' + lessons.length + ' 课'
    : '从站位到发球　/　' + lessons.length + ' 课'
}
export function homeControls(home, toggleSound) {
  summary()
  const tiles = [...home.querySelectorAll('.mode-tile')]
  const choices = tiles.filter(btn => !btn.disabled)
  tiles.forEach((btn, i) => btn.setAttribute('aria-keyshortcuts', String(i + 1)))
  let current = 0
  const select = (i) => {
    current = i
    choices.forEach((btn, j) => btn.classList.toggle('featured', i === j))
  }
  choices.forEach((btn, i) => {
    btn.onpointerenter = () => select(i)
    btn.onfocus = () => select(i)
  })
  home.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
    const shortcut = e.code === 'KeyP' ? get('homeQuick') :
      e.code === 'KeyR' && !get('homeContinue').hidden ? get('homeContinue') :
      /^[1-9]$/.test(e.key) ? tiles[Number(e.key) - 1] : null
    if (shortcut && !shortcut.disabled) {
      // Starting a match closes the dialog synchronously. Its key must not
      // bubble to the court and trigger a remapped action on the same event.
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) {
        shortcut.focus()
        shortcut.click()
      }
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const i = (choices.length + current + (e.key === 'ArrowUp' ? -1 : 1)) % choices.length
      choices[i].focus()
    } else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && e.target.matches('.mode-tile')) {
      const row = choices.filter(btn => btn.offsetTop === e.target.offsetTop)
      if (row.length > 1) {
        e.preventDefault()
        row[e.key === 'ArrowLeft' ? 0 : row.length - 1].focus()
      }
    } else if (e.key === 'Enter' && (e.target === home || e.target.matches('.mode-tile'))) {
      e.preventDefault()
      e.stopPropagation()
      choices[current].click()
    }
  })
  get('homeAudio').onclick = toggleSound
  const support = get('supportDialog')
  get('homeSupport')?.addEventListener('click', () => {
    const code = get('supportImage')
    if (!code.src || (code.complete && !code.naturalWidth)) code.src = get('supportOriginal').href
    support.showModal()
  })
  support?.addEventListener('click', (event) => {
    if (event.target !== support) return
    const bounds = support.getBoundingClientRect()
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) support.close()
  })
  const fs = get('homeDisplay')
  fs.hidden = !document.fullscreenEnabled
  fs.onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      fs.querySelector('span').textContent = document.documentElement.classList.contains('touch-play') ? '无法全屏' : '请按 F11'
    }
  }
  document.addEventListener(
    'fullscreenchange',
    () => (fs.querySelector('span').textContent = document.fullscreenElement ? '退出全屏' : '全屏'),
  )
}

function lessonKeys(i, row, direction, touch, scheme) {
  const tilt = scheme === 'tilt', swipe = scheme === 'swipe'
  if (tilt && !i) return ['轻倾手机', '← 左移', '→ 右移']
  if (!i) return touch ? ['摇杆', '← 左移', '→ 右移'] : ['A', 'D', '左右移动']
  if (row.serve != null) {
    const sweep = direction < 0 ? '← 侧扫' : '→ 侧扫'
    if (touch) return [tilt ? '长按右半屏' : swipe ? '长按右上方' : '长按正手', row.serve ? sweep : '自动发球']
    return ['空格', '左键', row.serve ? sweep : '抛球后出手']
  }
  const hand = row.hand > 0 ? (touch ? '正手' : '鼠标左键') : (touch ? '反手' : '右键或 F')
  const flat = touch ? '按住不滑' : '平稳前送'
  const zone = tilt ? (row.hand > 0 ? '右屏正手' : '左屏反手') :
    swipe ? (row.hand > 0 ? '右上正手' : '左上反手') : hand
  return [zone, row.brush ? (row.brush > 0 ? '↑ 向上刷' : '↓ 向下切') : flat]
}

function lessonBeat(game,touch,scheme) {
  const row=game.currentLesson
  const tilt=scheme==='tilt', swipe=scheme==='swipe'
  const forehand=row.hand===1
  const key=touch?(forehand?'正手':'反手'):(forehand?'左键':'右键')
  const button=tilt?(forehand?'右半屏':'左半屏'):swipe?(forehand?'右上方':'左上方'):key
  if(game.playerCut)return ['hit',2,'已击球 · '+game.playerCut.label]
  if(row.serve!=null) {
    if(game.phase==='toss') {
      if(game.pendingServe)return ['queued',2,'已预击 · 等球下落']
      if(!game.held)return ['toss',1,'按住'+button+'，等球下落']
      if(game.ball.vy>0)return ['toss',1,'保持引拍 · 等球下落']
      return ['swing',2,row.serve===2 ? (game.direction<0?'← 向左短扫':'→ 向右短扫'):'保持到触球']
    }
    const manual=!touch || get('lessonFeed').classList.contains('is-pressed')
    return ['wind',0,manual?(touch?'松手抛球':'松开空格抛球'):'按住自动发球']
  }
  if(game.queue)return ['queued',2,'已预击 · 等球到拍']
  if(!game.held) {
    if(!game.remaining && game.ball.z>=game.human.z)return ['late',2,'球已过身 · 下次提前引拍']
    return ['wait',0,(game.elapsed<.24?'准备':'按住')+button+(game.elapsed<.24?'引拍':'')]
  }
  if(game.held.hand!==row.hand)return ['wind',1,'这球用'+(forehand?'正手':'反手')]
  if(!row.brush) {
    if(game.power<.32)return ['wind',1,'平稳蓄力到四成']
    return ['swing',2,'现在松开 · 保持平稳']
  }
  if(game.remaining && game.elapsed<.37)return ['wind',1,'保持引拍 · 等球落台']
  if(game.strokeMotion.up*row.brush>=brushThreshold)return ['swing',2,'已刷球 · 现在松开']
  return ['swing',2,row.brush>0?(touch?'↑ 上滑松手':'↑ 向上刷，再松开'):(touch?'↓ 下滑松手':'↓ 向下切，再松开')]
}

function controllerCue(row,direction) {
  if (!row.hand) return '左摇杆先向左推，再向右推。轻推走位，推到外圈快移。B 下蹲。'
  const key=row.hand>0?'RT':'LT'
  const loan=row.cue.includes('借用')?'本课借用教学横板。':''
  if(row.serve!=null)return loan+'按住空格，松开抛球，再按住 RT。'+
    (row.serve===2?'球下落时向'+(direction<0?'左':'右')+'快拨右摇杆。':'等球下落自动触球。')
  if(row.brush)return loan+'按住 '+key+'，球快落台时向'+(row.brush>0?'上':'下')+'快拨右摇杆，再松开。'
  return '球快落台时按住 '+key+' 约 0.3 秒，右摇杆保持不动，蓄力四成松开。'
}

export function createLessons(select) {
  let demo, displayed, keysVersion, lastScheme, unavailable=false
  const flow=get('lessonFlow')
  const map = [],
    road = []
  for (const [i, row] of lessons.entries()) {
    for (const [list, id] of [
      [map, 'courseList'],
      [road, 'lessonRoad'],
    ]) {
      const button = document.createElement('button')
      button.title = row.name
      button.setAttribute('aria-label', row.name)
      if (id === 'courseList') {
        button.innerHTML =
          '<i>' + String(i + 1).padStart(2, '0') + '</i><b>' + row.name + '</b><small></small>'
      }
      button.onclick = () => select(i)
      list.push(button)
      get(id).append(button)
    }
  }
  return (game, track, set) => {
    const i = game.lesson,
      row = game.currentLesson
    const completed = game.done && !saved.has(i)
    if (completed) {
      saved.add(i)
      try {
        localStorage.setItem(progressKey, JSON.stringify([...saved]))
      } catch {}
      summary()
    }
    const pad=document.documentElement.classList.contains('pad-mode')
    const touch = !pad && document.documentElement.classList.contains('touch-play')
    const scheme = touch && get('tiltPane').dataset.scheme
    const tilt = scheme === 'tilt', swipe = scheme === 'swipe'
    if (row !== displayed || completed || keysVersion !== bindingVersion || lastScheme !== scheme) {
      lastScheme = scheme
      displayed = row
      keysVersion = bindingVersion
      for (const [j, button] of map.entries()) {
        const name = game.lessons[j].name
        button.querySelector('b').textContent = name
        for (const item of [button, road[j]]) {
          item.title = name
          item.setAttribute('aria-label', name)
        }
        button.classList.toggle('selected', j === i)
        road[j].classList.toggle('selected', j === i)
        road[j].classList.toggle('passed', saved.has(j))
        button.querySelector('small').textContent = saved.has(j) ? '✓  已掌握' : j === i ? '训练中' : '开始'
      }
      set('lessonCount', '新手教程　' + String(i + 1).padStart(2, '0') + ' / ' + lessons.length)
      set('lessonTitle', row.name)
      let cue = pad ? controllerCue(row,game.direction) : touch ? row.touchCue : row.cue
      if (tilt) cue = !i ? '先向左倾，再向右倾，回正停步。大幅倾斜可向八个方向快移。点准星重新校准。'
        : cue.replace('「正手」', '右半屏（正手）').replace('「反手」', '左半屏（反手）')
      if (swipe) cue = !i ? '推左下摇杆，先向左走再向右走。轻推走位，推到底快移。上方滑动挥拍，左反手、右正手。'
        : cue.replace('「正手」', '右上方（正手）').replace('「反手」', '左上方（反手）')
      set('lessonCue', game.direction < 0 ? cue.replace('向右短扫', '向左短扫') : cue)
      const keys = lessonKeys(i, row, game.direction, touch, scheme)
      const steps=row.serve!=null?['引拍','抛球',row.serve===2?'侧扫':'击球']:
        [row.hand===1?'正手':'反手','引拍',!row.brush?'松手':row.brush>0?'上刷':'下切']
      for(const [index,name] of steps.entries())flow.children[index].textContent=name
      get('lessonKeys').replaceChildren(
        ...keys.map((label) => {
          const k = document.createElement('kbd')
          k.textContent = touch ? label : bindingText(label)
          return k
        }),
      )
    }
    const busy = game.phase === 'play' || game.phase === 'toss' || game.charging != null
    const serve = row.serve != null
    const count = i === 0 ? game.steps.size : game.hits
    const panel = get('lessonPanel')
    if (panel.classList.contains('busy') !== busy) panel.classList.toggle('busy', busy)
    if (!busy && !unavailable) {
      // The court may have the only WebGL context this device can allocate.
      if (!demo) {
        try { demo = makeCoach(get('coachDemo')) }
        catch {
          unavailable = true
          get('coachScreen').hidden = true
        }
      }
      const tag = demo?.(performance.now() / 1000, i, track, game.athleteId, row)
      if (tag) set('coachBeat', '▶ ' + tag)
    }
    const [step,index,hint]=busy?lessonBeat(game,touch,scheme):
      [game.done?'done':game.result&&!game.accepted?'retry':'ready',-1,'']
    if(panel.dataset.step!==step)panel.dataset.step=step
    if(flow.hidden===busy)flow.hidden=!busy
    if(busy)for(let j=0;j<3;j++) {
      flow.children[j].classList.toggle('active',j===index)
      flow.children[j].classList.toggle('passed',j<index || step==='hit')
    }
    const advance=game.done && !touch ? (i===lessons.length-1?' · 空格返回':' · 空格继续') : ''
    set(
      'lessonStatus',
      (hint || game.result || (i === 0 ? '移动完成 ' : serve ? '有效发球 ' : '有效回球 ') + count + ' / 2') + advance,
    )
    for (const [j, bar] of [...get('lessonGauge').children].entries()) bar.classList.toggle('done', count > j)
    get('lessonPrev').disabled = i === 0
    get('lessonFeed').hidden = i === 0 || game.done || busy
    set('lessonFeed', (touch ? '' : '空格　') + (serve ? '按住引拍' : '送一球'))
    set('lessonNext', i === lessons.length - 1 ? '回主菜单' : game.done ? '下一课 →' : '跳过 →')
    get('lessonNext').classList.toggle('passed', game.done)
  }
}
