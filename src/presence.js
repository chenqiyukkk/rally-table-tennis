// The Guangzhou deployment enables this for the game only, never the admin or comparison pages.
export function startPresence(readMode) {
  if (!window.isSecureContext || !crypto.randomUUID) return
  let id = crypto.randomUUID()
  try {
    const key = 'rally.presence'
    const stored = localStorage.getItem(key)
    if (/^[a-f0-9-]{36}$/.test(stored)) id = stored
    else localStorage.setItem(key, id)
  } catch {
    /* Private windows can still count this tab. */
  }
  browserId = id
  let lastMode,
    lastSent = 0,
    pending = false
  function report() {
    if (document.hidden || pending) return
    const mode = readMode()
    if (mode === lastMode && Date.now() - lastSent < 20000) return
    lastMode = mode
    lastSent = Date.now()
    pending = true
    fetch('/presence', {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, mode }),
      signal: window.AbortSignal?.timeout?.(6000),
    })
      .catch(() => {})
      .finally(() => {
        pending = false
      })
  }
  document.addEventListener('visibilitychange', () => {
    lastSent = 0
    report()
  })
  setInterval(report, 2500)
  report()
}

export let browserId
