import * as T from 'three'
import { makeAthlete } from './athlete.js'
import { trainingBall } from './feedback.js'
import { clamp } from './physics.js'
import { styles } from './motion.js'

const $ = (id) => document.getElementById(id)
const canvas = $('court')
const renderer = new T.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setScissorTest(true)
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.02, 25)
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
  scene.add(key, rim, floor, ball)
  const update = makeAthlete(scene, side < 0)
  return { side, scene, update, ball }
})
let angle = Number($('angle').value),
  mode = 'fore',
  ms = -300,
  running = true
let last = performance.now()
const focus = {
  fore: '观察右腿蓄力时的压肩、左手回收和随挥结束时拍头的位置。两边使用相同的触球点和力度。',
  back: '观察胸前引拍时的肩线、左右膝弯曲程度，以及击球后球拍回到身前的速度。',
  serve: '观察蓄力到触球时的躯干前倾和引拍。这里从抛球后开始慢放，两边均为正手侧身发球。',
}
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
    serve = mode === 'serve',
    hand = mode === 'back' ? -1 : 1
  const angleRad = (angle * Math.PI) / 180
  const w = canvas.clientWidth / 2,
    h = canvas.clientHeight
  for (const { side, scene, update, ball } of players) {
    const hit = {
      x: side * (serve ? styles[0].offset : hand === 1 ? 0.43 : -0.17),
      y: serve ? 1.135 : 1.04,
      z: side * (serve ? 1.54 : 1.55),
      hand,
      kind: serve ? 0 : null,
      top: serve ? -95 : 72,
      side: serve ? -41 : 0,
      label: serve ? '侧身发球' : hand === 1 ? '正手弧圈' : '反手快拨',
      power: 0.78,
      time: 1,
      impact: 0.85,
    }
    const p = {
      x: 0,
      z: 2 * side,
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
    b.y += b.vy * flight + 4.905 * flight ** 2
    b.z += b.vz * age
    ball.position.set(b.x, b.y, b.z - 0.021 * side)
    ball.visible = toss || Math.abs(age) < 0.135
    // A fresh input object skips temporal filtering so backwards seeking and
    // normal play land on the same pose, even at a different refresh rate.
    update(
      p,
      b,
      1 + age,
      false,
      toss,
      clamp((b.y - 1.13) / 0.45, 0, 1),
      0,
      0,
      hit,
      !serve && age < 0 ? { ...hit, age } : null,
      null,
      side,
    )
    const x = side === 1 ? 0 : w
    renderer.setViewport(x, 0, w, h)
    renderer.setScissor(x, 0, w, h)
    camera.position.set(side * 3 * Math.sin(angleRad), 1.4, side * (2 + 3 * Math.cos(angleRad)))
    camera.lookAt(0, 0.85, 2 * side)
    renderer.render(scene, camera)
  }
  $('time').value = ms
  $('phase').value =
    (ms < 0 ? '引拍' : ms < 8 ? '触球' : ms < 215 ? '随挥' : '还原') +
    '　' +
    (ms > 0 ? '+' : '') +
    Math.round(ms) +
    ' ms'
}
function play(on) {
  running = on
  $('play').textContent = on ? '暂停' : '播放'
}
function seek(value) {
  play(false)
  ms = clamp(value, -300, 500)
  draw()
}
function loop(now) {
  if (running) {
    ms += Math.min(now - last, 100) * Number($('speed').value)
    if (ms > 500) ms = -300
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
requestAnimationFrame(loop)
