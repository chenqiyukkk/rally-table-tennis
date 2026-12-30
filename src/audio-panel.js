import { categories, saveLevels } from './audio-mixer.js'

export function audioPanel(levels, apply, toggle, play, haptics) {
  const $ = (id) => document.getElementById(id)
  const dialog = document.createElement('dialog')
  dialog.id = 'audioSettings'
  dialog.setAttribute('aria-label', '音量设置')
  dialog.innerHTML =
    '<header><h2>音量设置</h2><button id="audioClose" aria-label="关闭音量设置">×</button></header><section></section><footer><button id="audioMute"></button><button id="audioDone">完成</button></footer>'
  document.body.append(dialog)
  const icon =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 3v6m0 4v8M12 3v11m0 4v3M20 3v3m0 4v11M1 11h6m2 5h6m2-8h6"/></svg>'
  $('homeAudio').insertAdjacentHTML(
    'afterend',
    '<button type="button" id="homeMixer" title="音量设置" aria-label="音量设置">' + icon + '</button>',
  )
  $('pauseSettings').insertAdjacentHTML(
    'afterend',
    '<button type="button" id="pauseMixer" title="音量设置" aria-label="音量设置">' + icon + '</button>',
  )
  $('watchPanel').insertAdjacentHTML(
    'beforeend',
    '<button type="button" id="watchMixer" title="音量设置" aria-label="音量设置">' + icon + '</button>',
  )
  const vibration=document.createElement('button')
  vibration.id='hapticLevel'
  vibration.type='button'
  vibration.setAttribute('aria-live','polite')
  vibration.onclick=()=>{
    haptics.change((haptics.level+1)%3)
    sync()
  }
  $('audioMute').after(vibration)
  for (const key of ['homeMixer', 'pauseMixer', 'watchMixer'])
    $(key).onclick = () => {
      sync()
      dialog.showModal()
    }
  $('audioClose').onclick = $('audioDone').onclick = () => dialog.close()
  $('audioMute').onclick = () => {
    toggle()
    sync()
  }
  function sync() {
    vibration.hidden = !haptics?.available()
    vibration.textContent = '击球震动 · ' + ['关', '轻', '强'][haptics?.level || 0]
    vibration.dataset.level = String(haptics?.level || 0)
    const title = vibration.hidden ? '音量设置' : '声音与震动'
    dialog.querySelector('h2').textContent = title
    dialog.setAttribute('aria-label',title)
    $('audioMute').textContent = levels.muted ? '开启声音' : '全部静音'
    dialog.dataset.muted = String(levels.muted)
  }
  dialog.onkeydown = (e) => e.stopPropagation()
  for (const [key, label] of Object.entries({ master: '总音量', ...categories })) {
    const row = document.createElement('label')
    row.innerHTML =
      '<span>' +
      label +
      '</span><input type="range" id="volume-' +
      key +
      '" min="0" max="100" step="1" aria-label="' +
      label +
      '"><output></output>'
    const range = row.querySelector('input'),
      out = row.querySelector('output')
    range.value = levels[key]
    out.textContent = range.value + '%'
    range.oninput = () => {
      levels[key] = Number(range.value)
      out.textContent = range.value + '%'
      saveLevels(levels)
      apply()
    }
    range.onchange = () =>
      play(
        { court: 'drive', feet: 'step', skill: 'victory.snap', voice: 'ja.gojo.point', crowd: 'fans.polite' }[
          key
        ] ?? 'ui.select',
      )
    dialog.querySelector('section').append(row)
  }
  // One click path for physical keys, pointer and compatibility taps.
  let last = -Infinity
  document.addEventListener(
    'click',
    (e) => {
      const b = e.target.closest?.('button')
      if (
        !b ||
        b.disabled ||
        !b.closest('dialog') ||
        b.matches('#homeAudio,#audioMute,#hapticLevel,#lockEquipment,[data-watch],#hallSend,#techniqueList button')
      )
        return
      const now = performance.now()
      if (now - last < 0.065 * 1000) return
      last = now
      const name = b.id + ' ' + b.getAttribute('aria-label')
      const cue = /cancel|back|exit|close|取消|返回|关闭/i.test(name)
        ? 'ui.back'
        : /save|lock|done|confirm/i.test(name)
          ? 'ui.lock'
          : b.matches('[data-value],[data-profile],[aria-pressed]')
            ? 'ui.select'
            : b.matches('.mode-tile')
              ? 'ui.swipe'
              : 'ui.tap'
      play(cue)
    },
    true,
  )
  $('homeMenu').addEventListener('keydown', (e) => {
    if (!e.repeat && e.key.startsWith('Arrow') && performance.now() - last > 80) {
      last = performance.now()
      play('ui.tap')
    }
  })
}
