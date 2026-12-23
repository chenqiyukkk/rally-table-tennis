import * as T from 'three'
import { blueSkill, redSkill, purpleSkill, sixEyesSkill } from './characters.js'
import { sixEyesRate } from './gojo.js'
import { trainingBall } from './feedback.js'
import { gojoEffects } from './gojo-fx.js'
import { skillColor } from './skill-icons.js'
import { gojoCheers, gojoCheerCamera } from './celebration.js'

// Both seats and the gallery use the same push-in. The camera stays on
// the front of the winner even after a wide recovery outside the table.
export function domainCamera(camera, player, side, age) {
  const u = T.MathUtils.smootherstep(age, 0, 1.32)
  const portrait = Math.max(0, 1 - camera.aspect)
  camera.position.set(
    player.x + side * (0.36 - 0.26 * u),
    1.65 + 0.01 * u,
    player.z - side * (1.68 - 0.76 * u + portrait * 0.32),
  )
  camera.lookAt(player.x + side * (0.08 - 0.095 * u), 1.46 + 0.15 * u, player.z - side * 0.07)
  camera.fov = 34 + portrait * 15
}

// The point is already void when Purple fires. Both seats can cut to the
// caster's side without changing any live-ball aim or movement.
export function purpleCamera(camera, player, side, age) {
  const orbit = T.MathUtils.smootherstep(age, 0, 0.72)
  const strike = T.MathUtils.smootherstep(age, 0.88, 1.21)
  const pull = T.MathUtils.smootherstep(age, 1.16, 1.92)
  const portrait = Math.max(0, 1 - camera.aspect)
  const distance = 1.29 - 0.35 * orbit + 0.39 * strike + 1.21 * pull + 0.69 * portrait
  camera.position.set(
    player.x + side * (0.53 - 0.56 * orbit + 0.16 * strike),
    1.85 - 0.31 * orbit - 0.14 * strike,
    player.z - side * distance,
  )
  camera.lookAt(
    player.x - side * (0.056 + 0.02 * orbit),
    1.595 + 0.035 * orbit - 0.08 * strike - 0.32 * pull,
    player.z - side * 0.088,
  )
  camera.fov = 30 + portrait * 25 + strike * 7 + pull * 10
}

const sequence = [
  { kind: 'sixEyes', label: '六眼', skill: sixEyesSkill, length: 2 },
  { ...blueSkill, skill: blueSkill, length: 1.55 },
  { ...redSkill, skill: redSkill, length: 1.55 },
  { ...purpleSkill, skill: purpleSkill, length: purpleSkill.duration },
  { kind: 'domain', label: '无量空处', skill: sixEyesSkill, length: 4.45 },
  {
    kind: 'cheer',
    label: '庆祝',
    skill: sixEyesSkill,
    length: gojoCheers.reduce((t, clip) => t + clip.duration, 0),
  },
]

function previewCheer(time) {
  for (const clip of gojoCheers) {
    if (time < clip.duration) return { ...clip, side: 1, age: time, gojo: true }
    time -= clip.duration
  }
}

// Borrow the roster's renderer and rig only while the demonstration is
// open. No match clocks, positions, equipment picks or cooldowns are changed.
export function setupShowcase(reduceMotion, unlock, audio) {
  const $ = (id) => document.getElementById(id)
  const modal = $('gojoShowcase'),
    strip = $('techniqueList')
  const canvas = $('characterModel')
  const caption = $('cheerCaption')
  const player = { x: 0, z: 2, vx: 0, vz: 0, phase: 0, grip: 1, wind: 0.17 }
  // Sample one straight approach with the same distance curve used on
  // court. The preview shows the change in speed without needing a match.
  const approach = {
    phase: 'play',
    receiver: 1,
    gojo: {},
    human: player,
    ball: { x: 0.17, y: 1.17, z: 0.001 },
  }
  const samples = [approach.ball.z]
  while (approach.ball.z < 1.68) {
    approach.ball.z += 0.008 * sixEyesRate(approach)
    samples.push(approach.ball.z)
  }
  const camera = new T.PerspectiveCamera(34, 1, 0.025, 12)
  let scene, renderer, drawModel, effects, ball, kit, index, age, last, timer, origin
  const buttons = sequence.map(({ label, skill }, i) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.style.setProperty('--tint', skillColor(skill))
    button.onclick = () => select(i)
    strip.append(button)
    return button
  })
  function select(i) {
    index = i
    age = 0
    caption.textContent = ''
    effects.clear()
    buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)))
    modal.style.setProperty('--tint', skillColor(sequence[i].skill))
    modal.dataset.stage = sequence[i].kind
  }
  function close() {
    if (!origin) return
    effects.clear()
    ball.visible = false
    caption.textContent = ''
    origin.before(canvas)
    origin = null
    modal.close()
  }
  $('exitShowcase').onclick = close
  modal.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  $('characters').addEventListener('close', close)
  return {
    attach(s, r, draw) {
      scene = s
      renderer = r
      drawModel = draw
    },
    open(equipment) {
      if (!scene || origin) return
      unlock()
      kit = equipment
      effects ??= gojoEffects(reduceMotion, audio, modal)
      if (!ball) {
        ball = trainingBall()
        scene.add(ball)
      }
      origin = canvas.nextElementSibling
      modal.prepend(canvas)
      modal.showModal()
      timer = last = 0
      select(0)
    },
    draw(now) {
      if (!modal.open) return false
      const dt = last ? T.MathUtils.clamp((now - last) / 1000, 0, 0.083) : 0
      last = now
      age += dt
      timer += dt
      if (age >= sequence[index].length && index + 1 < sequence.length) select(index + 1)
      const { kind, length, duration } = sequence[index]
      const u = Math.min(age / length, 1)
      const domain = kind === 'domain' && u < 1
      const cheer = kind === 'cheer' ? previewCheer(age) : null
      const field = duration ? { kind, age: u * duration, duration } : null
      const reaction = domain ? { domain, age, duration: length, side: 1 } : null
      const spell = cheer
        ? null
        : domain
          ? { kind, age, duration: length }
          : (field ?? { kind: 'portrait', age: 1 })
      const w = modal.clientWidth,
        h = modal.clientHeight
      const scale = Math.min(devicePixelRatio, 1.75, Math.sqrt(2400000 / (w * h)))
      if (canvas.width !== Math.floor(w * scale) || canvas.height !== Math.floor(h * scale))
        renderer.setSize(w * scale, h * scale, false)
      camera.aspect = w / h
      const narrow = Math.max(0, 1.2 - camera.aspect)
      const drift = reduceMotion.matches ? 0 : Math.sin(timer * 0.64)
      camera.position.set(0.49 + drift * 0.3, 1.4, -0.22 - narrow * 0.89)
      camera.lookAt(0.025, 1.26, 1.82)
      camera.fov = 39 + narrow * 14
      if (domain && !reduceMotion.matches) domainCamera(camera, player, 1, age)
      if (kind === 'purple' && !reduceMotion.matches) purpleCamera(camera, player, 1, age)
      if (cheer && !reduceMotion.matches) gojoCheerCamera(camera, player, cheer)
      if (kind === 'sixEyes') {
        const phone = T.MathUtils.smoothstep(narrow, 0, 0.84)
        camera.position.set(3.35 - 2.02 * phone, 1.54 + 0.65 * phone, -0.16 - 1.92 * phone)
        camera.lookAt(0.04, 0.875 + 0.15 * phone, 1.055 + 0.11 * phone)
        camera.fov = 35 + 16 * phone
      }
      camera.updateProjectionMatrix()
      ball.visible = kind === 'sixEyes' || kind === 'blue' || kind === 'red'
      const progress = reduceMotion.matches ? 0.5 : T.MathUtils.smoothstep(u, 0, 1)
      const offset = kind === 'red' ? progress : 1 - progress
      ball.position.set(0.2 + offset * 0.26, 1.23 + 0.08 * Math.sin(u * Math.PI), 1.57 - offset * 0.22)
      let ballRate = 1
      if (kind === 'sixEyes') {
        const sample = samples[Math.round((samples.length - 1) * (reduceMotion.matches ? 0.6 : u))]
        approach.ball.z = sample
        ball.position.set(approach.ball.x, 1.17 + 0.12 * Math.sin(sample * 2.1), sample)
        ballRate = sixEyesRate(approach)
      }
      const title = kind === 'sixEyes' ? '六眼　' + ballRate.toFixed(2) + '×' : (cheer?.title ?? '')
      if (caption.textContent !== title) caption.textContent = title
      ball.rotation.x += dt * 4 * ballRate
      const g = { phase: 'play', ball: ball.position, ballRate, sixEyes: kind === 'sixEyes', gojo: { field } }
      drawModel(
        player,
        { ...g.ball, vz: 0, vy: 0 },
        timer,
        false,
        false,
        0,
        0,
        0,
        null,
        null,
        null,
        1,
        'gojo',
        cheer,
        kit,
        null,
        spell,
      )
      renderer.render(scene, camera)
      effects.draw(g, camera, dt, reaction, scene)
      strip.style.setProperty('--progress', u)
      return true
    },
  }
}
