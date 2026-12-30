import * as T from 'three'
import { activeLook, inkAthlete, inkMode } from './cel.js'
import { makeArena, shadow } from './arena.js'
import { makeAthlete } from './athlete.js'
import { replayCamera } from './replay-camera.js'
import { athlete } from './characters.js'
import { trainingBall, ballTrail } from './feedback.js'
import { H, L, W } from './physics.js'

// A replay shares some geometry, textures and ink materials with the live
// court. Three registers disposal listeners on those objects per renderer.
// Merely losing a context leaves all of those callbacks attached.
const stages = new WeakMap()
function collectAssets(scene, assets) {
  scene.traverse(node => {
    if (node.geometry) assets.add(node.geometry)
    if (node.skeleton?.boneTexture) assets.add(node.skeleton.boneTexture)
    if (!node.material) return
    const surfaces = Array.isArray(node.material) ? node.material : [node.material]
    for (const material of surfaces) {
      if (assets.has(material)) continue
      assets.add(material)
      for (const val of Object.values(material)) if (val?.isTexture) assets.add(val)
      if (material.uniforms) {
        for (const entry of Object.values(material.uniforms))
          if (entry?.value?.isTexture) assets.add(entry.value)
      }
    }
  })
}

// The GPU stage contains no tape, score or input state. Reopen a chapter
// without rebuilding the arena, the skinned players and all shader programs.
function createStage(canvas, arenaTheme) {
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(40, canvas.width / canvas.height, 0.03, 42)
  let style = activeLook()
  const mode = inkMode(style)
  const arena = makeArena(scene, arenaTheme, mode)
  scene.updateMatrixWorld(true)
  scene.traverse((node) => {
    if (node.isMesh) node.matrixAutoUpdate = node.matrixWorldAutoUpdate = false
  })
  const actors = [], roots = [], assets = new Set()
  const ball = trainingBall(0.039),
    shade = shadow(scene, 0.095, 0.095)
  const paintBall = inkAthlete(ball, true)
  paintBall(mode)
  scene.add(ball)
  const trail = ballTrail(scene, 0.034)
  trail.setCel(mode)
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.setSize(canvas.width, canvas.height, false)

  let timer, disposed = false
  function release() {
    if (disposed) return
    disposed = true
    clearTimeout(timer)
    window.removeEventListener('pagehide', leave)
    renderer.domElement.removeEventListener('webglcontextlost', release)
    stages.delete(canvas)
    collectAssets(scene, assets)
    // A shared buffer can be uploaded again by the live renderer on demand.
    // The CPU data is kept intact. Never dispose the live renderer itself.
    for (const asset of assets) asset.dispose()
    assets.clear()
    renderer.dispose()
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
  }
  function leave() {
    if (timer) release()
  }
  function whenIdle() {
    if (disposed || !timer) return
    // The live court may still be using a shared player atlas or buffer.
    // Defer re-upload costs until a break rather than interrupting a rally.
    if (document.hidden || document.body.classList.contains('in-menu') ||
        document.querySelector('#matchResult[open],#campResult[open],#menu[open]')) release()
    else timer = setTimeout(whenIdle, 15000)
  }
  function park() {
    if (disposed) return
    clearTimeout(timer)
    timer = setTimeout(whenIdle, 60_000)
  }
  window.addEventListener('pagehide', leave)
  renderer.domElement.addEventListener('webglcontextlost', release)
  return {
    arena, actors, ball, camera, renderer, scene, shade, trail, park, release,
    get lost() { return disposed || renderer.getContext().isContextLost() },
    prepare(count, theme) {
      clearTimeout(timer)
      timer = null
      if (style !== activeLook() || arena.theme !== theme) {
        collectAssets(scene, assets)
        style = activeLook()
        const look = inkMode(style)
        arena.setTheme(theme)
        arena.setCel(look)
        paintBall(look)
        trail.setCel(look)
      }
      arena.clearNet()
      while (roots.length < count) {
        const root = new T.Group()
        scene.add(root)
        actors.push(makeAthlete(root, actors.length % 2 === 1, () => style))
        roots.push(root)
      }
      roots.forEach((group, i) => { group.visible = i < count })
    },
  }
}

export function replayView(canvas, tape, arenaTheme) {
  const ctx = canvas.getContext('2d', { alpha: false })
  let stage = stages.get(canvas)
  if (stage?.lost) {
    stage.release()
    stage = null
  }
  if (!stage) stages.set(canvas, stage = createStage(canvas, arenaTheme))
  try {
    stage.prepare(tape.players.length, arenaTheme)
  } catch (error) {
    stage.release()
    throw error
  }
  const { scene, camera, arena, actors, ball, shade, trail, renderer } = stage
  const players = tape.players.map((p) => athlete(p.id, p.equipment))
  const doubles = players.length === 4
  function box(x, y, w, h, color) {
    ctx.fillStyle = color
    ctx.fillRect(x, y, w, h)
  }
  function text(s, x, y, color, font, align = 'left') {
    ctx.fillStyle = color
    ctx.font = font + ' Arial, "Microsoft YaHei", sans-serif'
    ctx.textAlign = align
    ctx.fillText(s, x, y)
  }
  function draw(g, t, pose) {
    // Recompute the short trail from the recorded path, including when
    // scrubbing backwards. Never connect separate points across a cut.
    trail.clear()
    if (g.phase === 'play') {
      for (let i = 12; i > 0; i--) {
        const before = tape.sample(Math.max(0, t - i / 180), true)
        if (before.phase === g.phase && before.rally === g.rally) trail.sample(before.ball)
      }
    }
    const poses = [g.human, g.ai, g.partner, g.rivalPartner]
    for (let i = 0; i < players.length; i++) {
      const side = i % 2 ? -1 : 1,
        p = poses[i],
        model = players[i]
      const serving = (g.phase === 'ready' || g.phase === 'toss') &&
        (doubles ? g.serverSeat === i : g.server === side)
      actors[i](
        p,
        g.ball,
        p.time,
        false,
        serving,
        g.toss,
        g.kind,
        g.charge,
        serving ? g.plan : null,
        (doubles ? g.activeSeat === i : g.receiver === side) ? g.incoming : null,
        null,
        model.track,
        model.id,
        g.cheer,
        tape.players[i].equipment,
        p.shoutAge,
      )
    }
    const { x, y, z } = g.ball
    ball.visible = shade.visible = g.phase !== 'point' && g.phase !== 'over'
    ball.position.set(x, y, z)
    ball.quaternion.fromArray(g.rotation).normalize()
    shade.position.set(x, Math.abs(x) < W && Math.abs(z) < L ? H + 0.002 : 0.01, z)
    replayCamera(camera, g, pose)
    arena.setTime(t,tape.netAt(t))
    renderer.render(scene, camera)
    ctx.drawImage(renderer.domElement, 0, 0)
    for (let i = 0; i < 2; i++) {
      const top = 22 + i * 39
      box(24, top, 185, 37, '#061627ee')
      box(24, top, 5, 37, i ? '#ff855a' : '#46daff')
      if (doubles) {
        for (let j = 0; j < 2; j++) {
          const seat = i + j * 2
          text(players[seat].name, 40, top + 16 + j * 16, g.activeSeat === seat ? '#dcff60' : '#f8fcff', 'bold 14px')
        }
      } else text(players[i].name, 40, top + 26, '#f8fcff', 'bold 21px')
      if (g.server === (i ? -1 : 1)) {
        ctx.fillStyle = '#d6ff60'
        ctx.beginPath()
        ctx.arc(146, top + 19, 4, 0, Math.PI * 2)
        ctx.fill()
      }
      box(164, top, 45, 37, '#d6ff60')
      text(g.score[i], 186, top + 27, '#071626', 'bold 24px', 'center')
    }
    text('RALLY', 935, 49, '#dcff60', 'italic 1000 30px', 'right')
    text('MATCH REPLAY', 935, 69, '#ffffff', 'bold 13px', 'right')
    const final = g.phase === 'over'
    const caption = final
      ? '本局结束'
      : g.phase === 'play'
        ? g.rally + ' 拍　' + (g.last || '相持')
        : g.phase === 'point'
          ? g.swapped ? '乾坤 · 比分交换' : '回合结束'
          : g.server === 1
            ? '我方发球'
            : '对方发球'
    ctx.font = 'bold 20px Arial, "Microsoft YaHei", sans-serif'
    box(24, 476, ctx.measureText(caption).width + 32, 40, '#061627e6')
    text(caption, 40, 503, final ? '#dcff60' : '#fff', 'bold 20px')
  }
  return {
    render(t, pose) {
      if (stage.lost) throw new Error('画面已中断，请重新打开回放。')
      draw(tape.sample(t), t, pose)
    },
    close: stage.park,
  }
}
