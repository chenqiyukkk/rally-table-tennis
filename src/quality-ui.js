const get = (id) => document.getElementById(id)
const names = { auto: '自动', smooth: '流畅', sharp: '清晰' }
const hints = {
  smooth: '降低球场分辨率，简化模型和手部描边。文字和击球判定不变。',
  auto: '按设备调整画质。自动切换分辨率只在回合之间进行。',
  sharp: '提高分辨率上限。高分屏细节更清楚，耗电和发热可能增加。',
}

export function setupQuality(canvas, frames, read, select) {
  const panel = get('qualityPanel')
  const options = Array.from(panel.querySelectorAll('button[data-quality]'))
  function size() {
    get('qualitySize').textContent = canvas.width + ' × ' + canvas.height
  }
  function reflect() {
    const mode = read()
    for (const button of options) button.setAttribute('aria-pressed', String(mode === button.dataset.quality))
    get('qualityHint').textContent = hints[mode]
    size()
  }
  function report() {
    const { history, frames: count, fps, peak, p95 } = frames.read()
    get('qualityWindow').textContent = names[read()] + ' · ' + (count ? '最近 ' + count + ' 帧' : '等待采样')
    get('qualityRate').textContent = count ? fps + ' FPS' : '—'
    get('qualityP95').textContent = count ? p95 + ' ms' : '—'
    get('qualityPeak').textContent = count ? peak + ' ms' : '—'
    const max = Math.max(44, peak || 0)
    const path = history
      .map(
        (ms, i) =>
          (i ? 'L' : 'M') +
          ((500 * i) / Math.max(1, count - 1)).toFixed(2) +
          ' ' +
          (70 - (64 * ms) / max).toFixed(2),
      )
      .join(' ')
    get('qualityLine').setAttribute('d', path)
    get('qualityFill').setAttribute('d', count ? path + ' L500 70 L0 70 Z' : '')
    get('qualityAdvice').textContent =
      count < 30
        ? '先打几拍，再打开这里看帧率。暂停和后台时间不计入。'
        : p95 >= 30 || fps < 43
          ? read() === 'smooth'
            ? '画面间隔偏长，也可在暂停菜单精简击球特效。'
            : '画面间隔偏长，建议试试流畅优先。'
          : peak > 70
            ? '偶尔出现长帧。若击球时有停顿，可以试试流畅优先。'
            : '画面节奏较稳。图中每个波峰代表一次较长的等待。'
  }
  get('qualityOpen').onclick = () => {
    reflect()
    report()
    panel.showModal()
  }
  for (const option of options)
    option.onclick = () => {
      select(option.dataset.quality)
      reflect()
    }
  get('qualityDone').onclick = () => panel.close()
  // An online match may end and dismiss the parent while this panel is open.
  get('menu').addEventListener('close', () => {
    if (panel.open && !get('menu').open) panel.close()
  })
  return size
}
