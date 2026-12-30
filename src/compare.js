import * as T from 'three'
import './render-style.js'
import { inkAthlete, inkMode } from './cel.js'
import { makeAthlete } from './athlete.js'
import { trainingBall } from './feedback.js'
import { clamp } from './physics.js'
import { diveTiming, styles } from './motion.js'
import { demoFlight, demoServe } from './service-motion.js'
import { normalizeEquipment } from './equipment.js'
import { athletes, jpenSkill } from './characters.js'

const $ = (id) => document.getElementById(id)
const canvas = $('court')
const renderer = new T.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setScissorTest(true)
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.02, 25)
const penhold = normalizeEquipment({ blade: 'jpen' })
const penShots = {
  penFore: ['正手攻球', '正手弧圈'],
  penBack: ['反手推挡', '直板反手攻'],
}
const players = [1, -1].map((side) => {
  const scene = new T.Scene()
  scene.background = new T.Color(0x1a3045)
  scene.add(new T.HemisphereLight(0xffffff, 0xcbd6eb, 1.75))
  const key = new T.DirectionalLight(0xfff3e9, 2.05)
  key.position.set(2 * side, 4, -2 * side)
  const rim = new T.DirectionalLight(0xb6e4ff, 2)
  rim.position.set(-2 * side, 2, 3 * side)
  const floor = new T.GridHelper(16, 32, 0x476178, 0x2a435b)
  floor.position.y = -0.005
  const ball = trainingBall()
  inkAthlete(ball, true)(inkMode())
  scene.add(key, rim, floor, ball)
  const update = makeAthlete(scene, side < 0)
  const guides = new T.Group()
  const marker = new T.Mesh(
    new T.RingGeometry(0.046, 0.066, 40),
    new T.MeshBasicMaterial({ color: 0xffda45, side: T.DoubleSide }),
  )
  marker.rotation.x = -Math.PI / 2
  const leg = new T.Line(
    new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3()]),
    new T.LineDashedMaterial({
      color: 0xffce51,
      dashSize: 0.045,
      gapSize: 0.028,
      depthTest: false,
      transparent: true,
    }),
  )
  guides.add(marker, leg)
  scene.add(guides)
  const trace = (enabled) => {
    const hips = scene.getObjectByName('Bip01_Pelvis')
    guides.visible = enabled && !!hips
    if (!guides.visible) return
    const h = hips.getWorldPosition(new T.Vector3())
    marker.position.set(h.x, 0.008, h.z)
    leg.geometry.setFromPoints([h, marker.position])
    leg.computeLineDistances()
    leg.frustumCulled = false
  }
  return { side, scene, update, ball, trace }
})
let angle = Number($('angle').value),
  mode = 'fore',
  ms = -300,
  running = true
let last = performance.now()
const stages = [...document.querySelectorAll('[data-step]')]
let guides = false
$('markers').onclick = () => {
  guides = !guides
  $('markers').setAttribute('aria-pressed', String(guides))
  draw()
}
stages.forEach(
  (button, i) =>
    (button.onclick = () => {
      const stops = serveMode()
        ? [-demoFlight * 1000 - 4, -demoFlight * 500, 0, 108, 390]
        : mode === 'dive' ? [-180, -58, 0, 365, 779, 1290]
        : mode === 'banana' ? [-150, -55, 0, 125, 385] : [-180, -58, 0, 128, 385]
      seek(stops[mode === 'dive' ? i : Number(button.dataset.step)])
    }),
)
const focus = {
  dive: '右手将双击 A，左手将双击 D，第二下持续按住。快移中用左键正手爆冲，触球后用空手撑地，低身转一圈再起身。',
  fore: '两边触球点和力度一致。对比小蓝的转肩引拍和小橙随挥时的重心转移。',
  back: '观察小橙胸前收拍的幅度和肘部位置，再看小蓝击球后向前送拍的距离。',
  penFore: '同样的来球，左侧迎前快攻，右侧沉髋引拍、蹬地转腰，拍头从低处向前上方加速，最后收到额前。',
  penBack: '柳哥用同一面胶皮击球。左侧推挡在身前借力，右侧反手攻先转腰引拍，再展开前臂。装备日直后，接出台球时右键力度达到 ' +
    Math.round(jpenSkill.attackPower * 100) + '% 即可反手攻。',
  banana: '从斜后方看引拍。右肘先向前架起，手腕内收，拍头朝向自己。触球时前臂绕肘展开，向前上方摩擦，再向右随挥。',
  serve: '看右手收至肩侧，红面朝外，落拍时翻腕，用黑面摩擦球。',
  hook: '左肩朝向对手，抛球时向后提肘，俯身用正手黑面勾扫。左侧无遮挡，右侧头部遮挡。',
  backserve: '反手发球：参考训练开球关节轨迹，再按反手发球触点调整。',
  axe: '砍式发球：参考训练开球重心与脚步，拍路根据砍式发球生成。',
}
const serveKinds = { serve: 0, backserve: 1, hook: 2, axe: 3 }
const serveMode = () => Object.hasOwn(serveKinds, mode)
const startMs = () => (serveMode() ? -1450 : -300)
const endMs = () => (serveMode() ? 750 : mode === 'dive' ? 1600 : 500)
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight
  renderer.setSize(w, h, false)
  const aspect = w / (2 * h)
  camera.top = Math.max(1.06, 0.78 / aspect)
  camera.bottom = -camera.top
  camera.right = camera.top * aspect
  camera.left = -camera.right
  camera.updateProjectionMatrix()
  draw()
}
new ResizeObserver(resize).observe(canvas)
resize()
function draw() {
  const age = ms / 1000,
    serve = serveMode(),
    kind = serve ? serveKinds[mode] : 0,
    banana = mode === 'banana',
    pen = penShots[mode],
    hand = mode === 'back' || mode === 'penBack' || banana || kind === 1 ? -1 : 1
  const angleRad = (angle * Math.PI) / 180
  const w = canvas.clientWidth / 2,
    h = canvas.clientHeight
  for (const { side, scene, update, ball, trace } of players) {
    const hit = {
      x: side * (serve ? styles[kind].offset : hand === 1 ? 0.43 : -0.17),
      y: serve ? 1.135 : banana ? 0.94 : 1.04,
      z: side * (serve ? 1.54 : banana ? 1.02 : 1.55),
      short: banana,
      hand,
      kind: serve ? kind : null,
      hook: mode === 'hook' && side < 0 ? { x: -0.041, y: 0.029, z: -0.16 } : undefined,
      top: serve ? -95 : 72,
      side: serve ? -41 : 0,
      label: pen ? pen[side === 1 ? 0 : 1] : serve ? styles[kind].name : banana ? '反手拧拉' : mode === 'dive' ? '倒地爆冲' : hand === 1 ? '正手弧圈' : '反手快拨',
      power: pen && side === 1 ? 0.5 : 0.78,
      time: 1,
      impact: 0.85,
    }
    const p = {
      x: 0,
      z: (banana ? 1.7 : 2) * side,
      vx: 0,
      vz: 0,
      phase: 0,
      grip: hand,
      wind: age < 0 ? 0.78 * T.MathUtils.smoothstep(age, -0.3, -0.15) : 0,
      swing: age < 0 ? null : hit,
    }
    const toss = serve && age < 0
    const b = {
      ...hit,
      vy: (toss ? -2.96 : age < 0 ? 0.1 : 0.85) - 9.81 * Math.min(age, 0.14),
      vz: toss ? 0 : side * (age < 0 ? 4 : -6),
    }
    const flight = Math.min(age, 0.14)
    const demo = toss ? demoServe(age) : null
    if (toss) {
      hit.phase = demo.phase
      b.y = demo.y
      b.vy = demo.vy
    } else b.y += b.vy * flight + 4.905 * flight ** 2
    b.z += b.vz * age
    ball.position.set(b.x, b.y, b.z)
    ball.visible = toss || Math.abs(age) < 0.135
    // A fresh input object skips temporal filtering so backwards seeking and
    // normal play land on the same pose, even at a different refresh rate.
    update(
      p,
      b,
      1 + age,
      false,
      toss,
      demo?.progress ?? 0,
      kind,
      demo?.charge ?? 0,
      hit,
      !serve && age < 0 ? { ...hit, age } : null,
      null,
      pen ? athletes.liuge.track : side,
      pen ? athletes.liuge.id : undefined,
      null,
      pen ? penhold : undefined,
    )
    const x = side === 1 ? 0 : w
    renderer.setViewport(x, 0, w, h)
    renderer.setScissor(x, 0, w, h)
    const focusZ = banana ? p.z - 0.29 * side : p.z
    camera.position.set(side * 3 * Math.sin(angleRad), banana ? 1.96 : 1.4, focusZ + side * 3 * Math.cos(angleRad))
    camera.lookAt(0, 0.85, focusZ)
    trace(guides)
    renderer.render(scene, camera)
  }
  const active = ms < (serve ? -demoFlight * 1000 : -112) ? 0 : ms < -7 ? 1 : ms <= 7 ? 2 : ms < (mode === 'dive' ? diveTiming.turn * 1000 : 215) ? 3
    : mode === 'dive' && ms < diveTiming.rise * 1000 ? 4 : 5
  stages.forEach((btn, i) => {
    if (btn.getAttribute('aria-pressed') !== String(i === active))
      btn.setAttribute('aria-pressed', String(i === active))
  })
  $('time').value = ms
  $('phase').value = stages[active].textContent + '　' + (ms > 0 ? '+' : '') + Math.round(ms) + ' ms'
}
function play(on) {
  running = on
  $('play').textContent = on ? '暂停' : '播放'
}
function seek(value) {
  play(false)
  ms = clamp(value, startMs(), endMs())
  draw()
}
function loop(now) {
  if (running) {
    ms += Math.min(now - last, 100) * Number($('speed').value)
    if (ms > endMs()) ms = startMs()
    draw()
  } else if (!loaded && document.documentElement.dataset.athlete && document.documentElement.dataset.opponent)
    draw()
  loaded = !!(document.documentElement.dataset.athlete && document.documentElement.dataset.opponent)
  last = now
  requestAnimationFrame(loop)
}
$('play').onclick = () => play(!running)
$('hit').onclick = () => seek(0)
$('prev').onclick = () => seek(((Math.round(ms * 0.03) - 1) * 1000) / 30)
$('next').onclick = () => seek(((Math.round(ms * 0.03) + 1) * 1000) / 30)
$('time').oninput = (e) => seek(e.target.valueAsNumber)
$('angle').onchange = (e) => {
  angle = Number(e.target.value)
  draw()
}
for (const button of $('strokes').children)
  button.onclick = () => {
    mode = button.dataset.mode
    if (mode === 'banana' && angle === 155) {
      angle = 48
      $('angle').value = String(angle)
    }
    const labels = document.querySelectorAll('.labels b')
    labels[0].textContent = penShots[mode]?.[0] ?? (mode === 'hook' ? '小蓝 · 勾手无遮挡' : '小蓝 · 蓝方')
    labels[1].textContent = penShots[mode]?.[1] ?? (mode === 'hook' ? '小橙 · 勾手遮挡' : '小橙 · 橙方')
    $('time').min = startMs()
    $('time').max = endMs()
    stages[3].textContent = mode === 'dive' ? '撑地' : '随挥'
    stages[4].hidden = mode !== 'dive'
    stages[5].textContent = mode === 'dive' ? '起身' : '还原'
    stages[0].textContent = serveMode() ? '蓄力引拍' : mode === 'banana' ? '架肘引拍' : '引拍'
    stages[1].textContent = serveMode() ? '抛球' : mode === 'banana' ? '拧转' : '发力'
    $('time').parentElement.style.setProperty('--impact', (-100 * startMs()) / (endMs() - startMs()) + '%')
    ms = startMs()
    for (const other of $('strokes').children) other.setAttribute('aria-pressed', String(other === button))
    $('focus').textContent = focus[mode]
    draw()
  }
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && e.target.tagName !== 'SELECT') {
    e.preventDefault()
    if (!e.repeat) play(!running)
  }
})
canvas.onpointerdown = (e) => canvas.setPointerCapture(e.pointerId)
canvas.onpointermove = (e) => {
  if (!canvas.hasPointerCapture(e.pointerId)) return
  angle += e.movementX * 0.45
  $('angle').value = 'custom'
  draw()
}
let loaded = false
$('focus').textContent = focus[mode]
if (location.hash === '#jpen') $('strokes').querySelector('[data-mode="penFore"]').click()
$('comparison').removeAttribute('inert')
$('comparison').removeAttribute('aria-busy')
requestAnimationFrame(loop)
