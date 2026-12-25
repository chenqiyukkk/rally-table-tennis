import { MatchTape } from './replay.js'
import { replayView } from './replay-view.js'
import { encodeVideo } from './replay-video.js'

const $ = (id) => document.getElementById(id)
const clock = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0')
const hint = '轻量回放可在主页「录像」打开。视频为无声画面。'

export function setupReplay(getArenaTheme = () => undefined) {
  const dialog = $('replayDialog'),
    canvas = $('replayCanvas'),
    play = $('replayPlay'),
    seek = $('replaySeek')
  const save = $('replaySave'),
    exportBtn = $('replayExport'),
    dock = $('replayDownload'),
    status = $('replayStatus')
  const input = $('replayFile'),
    speed = $('replaySpeed')
  let tape = new MatchTape(),
    active,
    view,
    animation,
    at,
    last,
    job,
    filename,
    generation = 0

  function stop() {
    cancelAnimationFrame(animation)
    animation = null
    play.textContent = '播放'
  }
  function clear() {
    generation++
    stop()
    job?.abort()
    job = null
    view?.close()
    view = active = null
    if (dock.hasAttribute('href')) URL.revokeObjectURL(dock.href)
    dock.removeAttribute('href')
    dock.hidden = true
  }
  function close() {
    clear()
    dialog.close()
  }
  function render(t) {
    at = Math.min(t, active.duration)
    seek.value = at
    $('replayTime').textContent = clock(at) + ' / ' + clock(active.duration)
    view.render(at)
  }
  function preview(t) {
    try {
      render(t)
      return true
    } catch {
      stop()
      status.textContent = '当前设备无法预览，可先保存轻量回放。'
      play.disabled = seek.disabled = exportBtn.disabled = true
      return false
    }
  }
  function frame(now) {
    const dt = (now - last) / 1000
    if (dt >= 1 / 30 - 0.001) {
      last = now
      if (!preview(at + Math.min(dt, 0.25) * Number(speed.value))) return
      if (at >= active.duration) return stop()
    }
    animation = requestAnimationFrame(frame)
  }
  function start() {
    if (at >= active.duration) at = 0
    last = performance.now()
    play.textContent = '暂停'
    animation = requestAnimationFrame(frame)
  }
  function busy(state) {
    play.disabled = seek.disabled = speed.disabled = exportBtn.disabled = state
    $('replayCancel').hidden = !state
    exportBtn.hidden = state
    $('replayProgress').hidden = !state
  }
  function open(value) {
    clear()
    active = value
    const end = active.sample(active.duration)
    filename = 'RALLY-' + end.score.join('-') + '-' + new Date().toISOString().replace(/[:.]/g, '-')
    seek.max = active.duration
    speed.value = '1'
    status.textContent = active.full ? '本局超出记录时长，只保留了前段录像。' : hint
    busy(false)
    dialog.showModal()
    try {
      view = replayView(canvas, active, getArenaTheme?.())
    } catch {
      view = null
    }
    if (preview(0)) start()
  }
  $('replayClose').onclick = close
  dialog.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  $('saveReplay').onclick = () => open(tape)
  $('homeReplay').onclick = () => input.click()
  input.onchange = async () => {
    const file = input.files[0],
      id = generation
    if (!file) return
    input.value = ''
    try {
      const value = await MatchTape.open(file)
      if (generation === id && $('homeMenu').open) open(value)
    } catch {
      if (generation === id) window.alert('无法读取这份录像，请选择完整的 .rally 文件。')
    }
  }
  play.onclick = () => (animation == null ? start() : stop())
  seek.oninput = () => {
    stop()
    preview(Number(seek.value))
  }
  save.onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(active.file())
    link.download = filename + '.rally'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }
  $('replayCancel').onclick = () => job?.abort()
  exportBtn.onclick = async () => {
    if (job) return
    stop()
    const controller = (job = new AbortController()),
      resume = at
    busy(true)
    const progress = (p) => {
      $('replayProgress').value = p
      status.textContent = '正在生成无声视频 ' + Math.floor(100 * p) + '% · 请保持页面在前台'
    }
    try {
      const blob = await encodeVideo({
        canvas,
        render,
        duration: active.duration,
        signal: controller.signal,
        progress,
      })
      if (job !== controller) return
      const format = blob.type.includes('mp4') ? 'mp4' : 'webm'
      dock.href = URL.createObjectURL(blob)
      dock.download = filename + '.' + format
      dock.textContent = '下载 ' + format.toUpperCase()
      dock.hidden = false
      status.textContent = '视频已生成 · ' + (blob.size / 1048576).toFixed(1) + ' MB · 关闭前请下载保存'
    } catch (error) {
      if (job === controller)
        status.textContent = error.name === 'AbortError' ? '已取消导出。' + hint : error.message
    } finally {
      if (job === controller) {
        job = null
        busy(false)
        exportBtn.hidden = !dock.hidden
        preview(resume)
      }
    }
  }
  return {
    get tape() {
      return tape
    },
    get open() {
      return dialog.open
    },
    finish(g) {
      $('saveReplay').hidden = !tape.finish(g)
    },
    reset() {
      if (dialog.open) close()
      generation++
      tape = new MatchTape()
      $('saveReplay').hidden = true
    },
  }
}
