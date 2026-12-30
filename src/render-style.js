const key = 'rally.renderStyle'
const styles = ['anime', 'cel', 'classic']
const valid = (value) => styles.includes(value)

function initialStyle() {
  const preview = new URLSearchParams(globalThis.location?.search).get('style')
  if (valid(preview)) return preview
  try {
    const saved = localStorage.getItem(key)
    if (valid(saved)) return saved
  } catch {}
  return 'anime'
}

// The current session is authoritative even if localStorage is unavailable.
const root = globalThis.document?.documentElement
let current = initialStyle()
if (root) root.dataset.renderStyle = current

export function setupRenderStyle(onChange) {
  const home = document.getElementById('homeRenderStyle')
  const choices = [...document.querySelectorAll('#renderStyle button')]
  const next = () => styles[(styles.indexOf(current) + 1) % styles.length]
  function apply() {
    root.dataset.renderStyle = current
    for (const button of choices) {
      const selected = button.dataset.style === current
      button.classList.toggle('selected', selected)
      button.setAttribute('aria-pressed', String(selected))
      if (selected) home.querySelector('b').textContent = button.textContent
      if (button.dataset.style === next()) home.title = '切换到' + button.textContent
    }
    home.setAttribute('aria-label', '画风 ' + home.querySelector('b').textContent + '，' + home.title)
    onChange(current)
  }
  function select(style) {
    if (current === style) return
    current = style
    try {
      localStorage.setItem(key, current)
    } catch {}
    // A preview link must not override an explicit change on the next reload.
    const url = new URL(location.href)
    if (valid(url.searchParams.get('style'))) {
      url.searchParams.delete('style')
      try {
        history.replaceState(history.state, '', url)
      } catch {}
    }
    apply()
  }
  home.onclick = () => select(next())
  for (const button of choices) button.onclick = () => select(button.dataset.style)
  apply()
}
