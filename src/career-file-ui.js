import { careerFile, readCareerFile } from './career-files.js'

const $ = (id) => document.getElementById(id)

export function setupCareerFiles({ current, previous, describe, replace, temporary }) {
  const dialog = $('careerVault'),
    picker = $('careerFile'),
    status = $('careerFileStatus')
  let candidate,
    version = 0
  function report(message, error = false) {
    status.textContent = message
    status.dataset.error = String(error)
  }
  function close() {
    version++
    candidate = null
    if (dialog.open) dialog.close()
  }
  function preview(next, source) {
    const pending = !!next
    candidate = next
    $('careerPreview').hidden = $('careerFileConfirm').hidden = !pending
    $('careerFileActions').hidden = pending
    if (pending) {
      $('careerSource').textContent = source
      $('careerIncoming').textContent = describe(next)
    }
    const note = temporary()
      ? '存储不可用，替换仅本次有效。'
      : pending
        ? '确认后替换当前进度。下次存档前可恢复上一版。'
        : '上一版保留到下次保存。换设备前可导出文件。'
    report(note)
    if (dialog.open) $(pending ? 'discardCareer' : 'importCareer').focus({ preventScroll: true })
  }
  function open() {
    const s = current()
    $('careerCurrent').textContent = s ? describe(s) : '存档损坏，可导入文件或恢复上一版。'
    $('exportCareer').disabled = !s
    $('restoreCareer').disabled = !previous()
    preview(null)
    dialog.showModal()
  }
  $('careerFiles').onclick = open
  $('closeCareerFiles').onclick = close
  dialog.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  $('exportCareer').onclick = () => {
    try {
      const s = current()
      const url = URL.createObjectURL(careerFile(s))
      const a = document.createElement('a')
      a.href = url
      a.download = 'RALLY-生涯-S' + s.season + '-' + new Date().toISOString().slice(0, 10) + '.rallycareer'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
      report('已请求下载存档，请在浏览器下载列表中确认。')
    } catch {
      report('导出失败，当前进度未改变。', true)
    }
  }
  $('importCareer').onclick = () => picker.click()
  picker.onchange = async () => {
    const file = picker.files[0]
    picker.value = ''
    if (!file) return
    const ticket = ++version
    try {
      const s = await readCareerFile(file)
      if (ticket === version && dialog.open) preview(s, '导入预览')
    } catch (error) {
      if (ticket === version && dialog.open) report(error.message, true)
    }
  }
  $('restoreCareer').onclick = () => {
    version++
    const s = previous()
    if (s) preview(s, '上一版进度')
    else report('上一版存档不可用，未替换进度。', true)
  }
  $('discardCareer').onclick = () => {
    version++
    preview(null)
  }
  $('applyCareer').onclick = () => {
    if (!candidate || !dialog.open) return
    if (!replace(candidate) && dialog.open) report('无法保存，未替换当前进度。请检查本机存储空间。', true)
  }
  return { close }
}
