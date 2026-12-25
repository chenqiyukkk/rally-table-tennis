import * as T from 'three'
import { makeArena, shadow } from './arena.js'
import { readArenaTheme } from './arena-theme.js'
import { makeAthlete } from './athlete.js'
import { watchCamera } from './stands.js'
import { athlete } from './characters.js'
import { trainingBall, ballTrail } from './feedback.js'
import { H, L, W } from './physics.js'

// Created on demand after the point of victory. The live renderer keeps its
// camera, effects, resolution and input state throughout preview and export.
export function replayView(canvas, tape) {
  const ctx = canvas.getContext('2d', { alpha: false })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(40, canvas.width / canvas.height, 0.03, 42)
  const arena = makeArena(scene, readArenaTheme())
  scene.updateMatrixWorld(true)
  scene.traverse((node) => {
    if (node.isMesh) node.matrixAutoUpdate = node.matrixWorldAutoUpdate = false
  })
  const actors = [makeAthlete(scene, false), makeAthlete(scene, true)]
  const players = tape.players.map((p) => athlete(p.id, p.equipment))
  const ball = trainingBall(0.039),
    shade = shadow(scene, 0.095, 0.095)
  scene.add(ball)
  const trail = ballTrail(scene, 0.034)
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.setSize(canvas.width, canvas.height, false)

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
  function draw(g, t) {
    // Recompute the short trail from the recorded path, including when
    // scrubbing backwards. Never connect separate points across a cut.
    trail.clear()
    if (g.phase === 'play') {
      for (let i = 12; i > 0; i--) {
        const before = tape.sample(Math.max(0, t - i / 180), true)
        if (before.phase === g.phase && before.rally === g.rally) trail.sample(before.ball)
      }
    }
    for (let i = 0; i < 2; i++) {
      const side = i ? -1 : 1,
        p = i ? g.ai : g.human,
        model = players[i]
      const serving = (g.phase === 'ready' || g.phase === 'toss') && g.server === side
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
        g.receiver === side ? g.incoming : null,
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
    watchCamera(camera, null, g)
    camera.updateProjectionMatrix()
    arena.setTime(t)
    renderer.render(scene, camera)
    ctx.drawImage(renderer.domElement, 0, 0)
    for (let i = 0; i < 2; i++) {
      const top = 22 + i * 39
      box(24, top, 185, 37, '#061627ee')
      box(24, top, 5, 37, i ? '#ff855a' : '#46daff')
      text(players[i].name, 40, top + 26, '#f8fcff', 'bold 21px')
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
          ? '回合结束'
          : g.server === 1
            ? '我方发球'
            : '对方发球'
    ctx.font = 'bold 20px Arial, "Microsoft YaHei", sans-serif'
    box(24, 476, ctx.measureText(caption).width + 32, 40, '#061627e6')
    text(caption, 40, 503, final ? '#dcff60' : '#fff', 'bold 20px')
  }
  return {
    render(t) {
      if (renderer.getContext().isContextLost()) throw new Error('画面已中断，请重新打开回放。')
      draw(tape.sample(t), t)
    },
    close() {
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
