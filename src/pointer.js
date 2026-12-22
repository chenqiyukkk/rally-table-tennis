// Pointer lock is asynchronous. Keep the desired state separate from the actual
// lock so a late grant cannot recapture the mouse over a menu or after Alt+Tab.
export function courtPointer(court, look, onAim, onEscape) {
  const hint = document.getElementById('pointerHint')
  const reticle = document.getElementById('reticle')
  const locked = () => document.pointerLockElement === court
  let active = false,
    alt = false,
    pending = false,
    exiting = false
  let fallback = !court.requestPointerLock

  function display() {
    reticle.hidden = !locked() || alt || !active
    court.classList.toggle('free', alt)
    hint.textContent = alt
      ? '松开 Alt 返回比赛'
      : !reticle.hidden
        ? '按住 Alt 显示鼠标'
        : fallback
          ? '普通鼠标模式 · 点击场地重试锁定'
          : '点击场地或按空格锁定鼠标'
  }
  function denied() {
    if (!pending) return
    pending = false
    fallback = true
    look.clearStroke()
    display()
  }
  function sync() {
    if (!active || alt) {
      if (locked() && !exiting) {
        exiting = true
        document.exitPointerLock()
      }
    } else if (!locked() && !pending && !exiting && court.requestPointerLock) {
      pending = true
      try {
        court.requestPointerLock()?.catch(denied)
      } catch {
        denied()
      }
    }
    display()
  }
  document.addEventListener('pointerlockerror', denied)
  document.addEventListener('pointerlockchange', () => {
    pending = false
    look.clearStroke()
    if (locked()) {
      fallback = false
    } else {
      const escaped = active && !alt && !exiting
      exiting = false
      if (escaped) onEscape()
    }
    sync()
  })
  court.addEventListener('mousemove', (e) => {
    if (!active || alt || !locked() || (!e.movementX && !e.movementY)) return
    look.relative((2 * e.movementX) / innerWidth, (-2 * e.movementY) / innerHeight, e.timeStamp / 1000)
    onAim()
  })
  court.addEventListener('pointerleave', () => {
    if (!locked()) look.clearStroke()
  })
  court.addEventListener('pointermove', (e) => {
    if (!active || alt || locked() || !fallback) return
    const batch = e.getCoalescedEvents?.() || []
    for (const pt of batch.length ? batch : [e])
      look.sample((pt.clientX * 2) / innerWidth - 1, 1 - (pt.clientY * 2) / innerHeight, pt.timeStamp / 1000)
    onAim()
  })
  display()
  return {
    get free() {
      return alt
    },
    enter() {
      if (active && (locked() || pending)) return
      active = true
      sync()
    },
    holdAlt(held) {
      if (alt === held) return
      alt = held
      look.clearStroke()
      sync()
    },
    leave() {
      active = alt = false
      look.clearStroke()
      sync()
    },
  }
}
