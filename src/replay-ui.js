import { MatchTape } from './replay.js'
import { replayView } from './replay-view.js'
import { adjacentSample } from './replay-camera.js'
import { setupReplayDirector } from './replay-director.js'
import { encodeVideo } from './replay-video.js'
import { chapterAt, playbackRange, pointIndex } from './recap.js'
import { pointLabel, recapPanel } from './recap-view.js'
import { replayDrill, lostReturns } from './replay-drill.js'
import { setupLibrary } from './library-ui.js'
import { setupLandingMap } from './landing-view.js'

const $ = (id) => document.getElementById(id)
const clock = (sec) => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0')
const hint = '轻量回放可在主页「录像」打开。视频按原速无声导出。'

export function setupReplay(getArenaTheme = () => undefined, practice) {
  const dialog = $('replayDialog'),
    canvas = $('replayCanvas'),
    play = $('replayPlay'),
    seek = $('replaySeek')
  const save = $('replaySave'),
    exportBtn = $('replayExport'),
    dock = $('replayDownload'),
    status = $('replayStatus')
  const input = $('replayFile'),
    speed = $('replaySpeed'),
    picker = $('replayPoint'),
    loop = $('replayLoop'),
    drill = $('replayDrill'),
    train = $('trainLosses'),
    previous = $('replayPrev'),
    next = $('replayNext')
  const showRecap = recapPanel(index => open(tape, index))
  const library = setupLibrary((value,index)=>open(value,index,true))
  const map = setupLandingMap()
  let bookmark, losses, savedLosses
  let fromLibrary = false
  let tape = new MatchTape(),
    active,
    report,
    exercise,
    summary,
    selected,
    range,
    neighbors,
    view,
    animation,
    at,
    last,
    job,
    filename,
    generation = 0

  const director=setupReplayDirector(canvas,{
    pause: stop,
    toggle: () => play.click(),
    step(dir) {
      if (!active || job || play.disabled) return
      stop()
      preview(adjacentSample(active,at,dir,range))
    },
    change() {
      if (!active || job || play.disabled) return
      if (!dock.hidden) {
        forgetVideo()
        status.textContent='机位已切换 · 导出视频将采用当前视角。'
      }
      preview(at)
    },
  })
  function stop() {
    cancelAnimationFrame(animation)
    animation = null
    play.textContent = '播放'
    if (active && !job) director.paused(at,range)
  }
  function forgetVideo() {
    if (dock.hasAttribute('href')) URL.revokeObjectURL(dock.href)
    dock.removeAttribute('href')
    dock.hidden = true
    exportBtn.hidden = false
  }
  function clear() {
    generation++
    map.close()
    bookmark = null
    stop()
    job?.abort()
    job = null
    director.reset()
    view?.close()
    view = active = report = exercise = savedLosses = null
    picker.replaceChildren()
    forgetVideo()
  }
  function close(restore = true) {
    const back = fromLibrary
    fromLibrary = false
    clear()
    dialog.close()
    if (back && restore && $('homeMenu').open) library.show(true)
  }
  function render(t) {
    at = Math.max(range.from, Math.min(t, range.to))
    seek.value = at
    const duration=range.to-range.from
    const elapsed=at-range.from
    $('replayTime').textContent = duration<10
      ? elapsed.toFixed(2) + ' / ' + duration.toFixed(2) + 's'
      : clock(elapsed) + ' / ' + clock(duration)
    view.render(at,director.pose)
    if (animation == null && !job) director.paused(at,range)
    if (report.points.length && !job) {
      const current = selected >= 0 ? selected : chapterAt(report, at)
      if (current >= 0) neighbors = [current - 1, current + 1]
      else {
        const after = report.points.findIndex(p => p.from > at)
        const position = after < 0 ? report.points.length : after
        neighbors = [position-1, position]
      }
      previous.disabled = neighbors[0] < 0
      next.disabled = neighbors[1] >= report.points.length
    }
  }
  function preview(t) {
    try {
      render(t)
      return true
    } catch {
      stop()
      status.textContent = '当前设备无法预览，可先保存轻量回放。'
      director.busy(true)
      play.disabled = seek.disabled = exportBtn.disabled = picker.disabled = true
      loop.disabled = previous.disabled = next.disabled = true
      return false
    }
  }
  function frame(now) {
    if (!active || animation == null) return
    const dt = (now - last) / 1000
    if (dt >= 1 / 30 - 0.001) {
      last = now
      if (!preview(at + Math.min(dt, 0.25) * Number(speed.value))) return
      if (at >= range.to) {
        if (loop.getAttribute('aria-pressed') !== 'true') return stop()
        if (!preview(range.from)) return
      }
    }
    animation = requestAnimationFrame(frame)
  }
  function start() {
    if (at >= range.to && !preview(range.from)) return
    last = performance.now()
    play.textContent = '暂停'
    director.playing()
    animation = requestAnimationFrame(frame)
  }
  function busy(state) {
    director.busy(state)
    $('replayMap').disabled = state
    play.disabled = seek.disabled = speed.disabled = exportBtn.disabled = state
    drill.disabled = state
    picker.disabled = loop.disabled = previous.disabled = next.disabled = state
    $('replayCancel').hidden = !state
    exportBtn.hidden = state
    $('replayProgress').hidden = !state
  }
  function choose(index, mark) {
    if (job || !active) return
    bookmark = mark
    stop()
    forgetVideo()
    selected = report.points[index] ? index : -1
    picker.value = String(selected)
    range = playbackRange(active,report,selected)
    seek.min = range.from
    seek.max = range.to
    exportBtn.textContent = selected < 0 ? '导出视频' : '导出这一分'
    save.textContent = selected < 0 ? '保存轻量回放' : '保存整局回放'
    const canTrain = practice?.available()
    const batch = canTrain && selected < 0 && savedLosses?.length
    exercise = batch ? savedLosses : canTrain && selected >= 0 ? replayDrill(active, report.points[selected]) : null
    drill.textContent = batch ? '练失分' : '练这球'
    drill.title = batch ? '重接最近失分时的来球，共练五球' : '单独训练这一分中最后一颗轮到你接的上台球'
    drill.hidden = !exercise
    status.textContent = batch ? '从失分中选出 ' + savedLosses.length + ' 个来球，轮流接 5 球。选单分可只练那一球。' : exercise
      ? '第 ' + exercise.rally + ' 拍 · ' + exercise.spin + ' · ' + exercise.speed + ' km/h　加练 5 球后可返回录像'
      : selected >= 0 ? '单分视频按原速无声导出。轻量回放保留整段录像。'
      : active.full ? '本局超出记录时长，只保留了前段录像。'
      : canTrain && report.points.length ? '选择单分可加练来球。保存轻量回放后可从主页打开。' : hint
    if (preview(mark ? Math.max(range.from,mark.time-.35) : range.from)) start()
  }
  function open(value, initial = -1, stored = false, mark) {
    clear()
    fromLibrary = stored
    active = value
    report = active === tape && summary ? summary : pointIndex(active)
    if (practice?.available()) savedLosses = active === tape && losses ? losses : lostReturns(active, report)
    map.prepare(active,report,$('replayMap'))
    $('replayChapters').hidden = !report.points.length
    const options = document.createDocumentFragment()
    options.append(new Option(active.full ? '全部片段' : '整局回放', '-1'))
    report.points.forEach((p,i) => {
      const tag = i === report.longest ? ' · 最长' : p.gamePoint ? ' · 局点' : ''
      options.append(new Option(pointLabel(p) + tag, String(i)))
    })
    picker.append(options)
    loop.setAttribute('aria-pressed','false')
    const end = active.sample(active.duration)
    filename = 'RALLY-' + end.score.join('-') + '-' + new Date().toISOString().replace(/[:.]/g, '-')
    speed.value = initial >= 0 ? '0.5' : '1'
    busy(false)
    dialog.showModal()
    try {
      view = replayView(canvas, active, getArenaTheme?.())
    } catch {
      view = null
    }
    choose(initial, mark)
  }
  $('recapMap').onclick = () => map.open(summary, mark => open(tape,mark.point,false,mark))
  $('replayMap').onclick = () => {
    if (!active || job) return
    stop()
    map.open(report, mark => choose(mark.point,mark),selected,bookmark)
  }
  picker.onchange = () => choose(Number(picker.value))
  previous.onclick = () => choose(neighbors[0])
  next.onclick = () => choose(neighbors[1])
  loop.onclick = () => loop.setAttribute('aria-pressed',String(loop.getAttribute('aria-pressed') !== 'true'))
  train.onclick = () => {
    if (losses?.length && !job && !dialog.open && practice?.available()) practice.start(losses)
  }
  drill.onclick = () => {
    if (!exercise || job || !dialog.open || !practice?.available()) return
    stop()
    dialog.close()
    // Keep the original tape, video download and cursor intact.
    const current = generation
    practice.start(exercise, () => {
      if (current !== generation || !active) return
      dialog.showModal()
      preview(at)
      drill.focus()
    })
  }
  $('replayClose').onclick = () => close()
  dialog.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  $('saveReplay').onclick = () => open(tape)
  input.onchange = async () => {
    const file = input.files[0],
      id = ++generation
    if (!file) return
    input.value = ''
    const archive = $('replayLibrary')
    const browsing = archive.open
    try {
      const value = await MatchTape.open(file)
      if (generation !== id || !$('homeMenu').open || browsing !== archive.open) return
      if (browsing) archive.close()
      open(value,-1,browsing)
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
    try {
      link.href = URL.createObjectURL(active.file())
    } catch {
      status.textContent = '无法保存整局录像，请尝试选择单分并导出视频。'
      return
    }
    link.download = filename + '.rally'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }
  $('replayCancel').onclick = () => job?.abort()
  exportBtn.onclick = async () => {
    if (job) return
    stop()
    const controller = (job = new AbortController()),
      resume = at,
      { from, to } = range
    busy(true)
    const progress = (p) => {
      if (job !== controller) return
      $('replayProgress').value = p
      status.textContent = '正在生成无声视频 ' + Math.floor(100 * p) + '% · 请保持页面在前台'
    }
    try {
      const blob = await encodeVideo({
        canvas,
        render: t => { if (job === controller) render(from + t) },
        duration: to - from,
        signal: controller.signal,
        progress,
      })
      if (job !== controller) return
      const format = blob.type.includes('mp4') ? 'mp4' : 'webm'
      dock.href = URL.createObjectURL(blob)
      const suffix = selected < 0 ? '' : '-P' + report.points[selected].number
      dock.download = filename + suffix + '.' + format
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
      summary = $('saveReplay').hidden ? null : pointIndex(tape)
      if (summary && g.doubles) summary.seat = g.doubles.seat
      if (summary && g.endgame && !tape.full) {
        const played = g.score[0] + g.score[1] - g.endgame.score[0] - g.endgame.score[1]
        summary.endgame = played === summary.points.length
      }
      map.prepare(tape,summary,$('recapMap'))
      showRecap(summary)
      losses = !g.localRank && !g.spectating && (!g.online || g.localPractice) ? lostReturns(tape, summary) : null
      train.hidden = !losses?.length
      if (!train.hidden) train.title = '第 ' + losses.map(s=>s.number).join('、') + ' 分的来球，轮流接 5 球'
      if (summary && !g.training && !g.spectating && g.phase === 'over') {
        const finished = tape
        library.save(g,tape,summary,()=>tape===finished)
      }
    },
    reset(previous) {
      if (active || dialog.open) close(false)
      else map.close()
      generation++
      tape = previous ?? new MatchTape()
      summary = null
      losses = null
      train.hidden = true
      showRecap(null)
      $('saveReplay').hidden = true
    },
  }
}
