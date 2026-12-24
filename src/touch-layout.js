// Positions use the safe viewport in CSS pixels, independently of WebGL resolution.
// Persist only user overrides so untouched controls follow new screen dimensions.
export const controls = {
  touchForehand: '正手',
  touchBackhand: '反手',
  touchStick: '摇杆',
  touchJump: '跳跃',
  touchCrouch: '下蹲',
  touchCenter: '回正',
  skillDock: '技能',
  servePanel: '发球栏',
}
// Leave the lower thumb controls outside the swipe start area.
export const swipeBoundary = .62

const limit = (n, low, high) => Math.max(low, Math.min(high, n))
const value = (n, fallback, min, max) => Number.isFinite(n) ? limit(n, min, max) : fallback

export function readLayout(raw) {
  const layout = { portrait: {}, landscape: {} }
  let data
  try { data = JSON.parse(raw) } catch { return layout }
  for (const mode of Object.keys(layout)) {
    for (const id of Object.keys(controls)) {
      const entry = data?.[mode]?.[id]
      if (!entry || typeof entry !== 'object') continue
      const setting = { size: value(entry.size, 100, 70, 150), fade: value(entry.fade, 0, 0, 75) }
      if (Number.isFinite(entry.x) && Number.isFinite(entry.y)) {
        setting.x = limit(entry.x, 0, 1)
        setting.y = limit(entry.y, 0, 1)
      }
      layout[mode][id] = setting
    }
  }
  return layout
}

export function layoutBounds(w, h) {
  // Leave space for the scoreboard, pause controls and editor toolbar.
  const top = Math.min(h * 0.42, w < 480 ? 118 : h < 350 ? 102 : 128)
  return { w, h, top }
}

function defaultBoxes({ w, h, top }, scheme) {
  const short = Math.min(w, h)
  const narrow = w < 500 && h > w
  const serve = Math.min(w, Math.round(limit(short * .65, 216, 270)))
  const barH = limit(Math.round(short * .13), 46, 56)
  const side = narrow ? w / 2 : (w - serve) / 2
  const shot = Math.floor(Math.min(limit(short * .208, 60, 104), (side - 18) / 2, (h - top) * .4))
  const pad = Math.floor(Math.min(limit(short * .31, 92, 166), side - (narrow ? 22 : 65), (h - top) * .62))
  const aux = Math.round(limit(short * .125, 42, 62))
  const inset = limit((side - 2 * shot - 14) * .38, 2, shot * .43)
  const low = Math.min(shot * .38, (h - top) - shot * 1.4 - aux - 12)
  const right = w - shot / 2 - inset
  const left = right - shot - Math.min(14, Math.max(8, side - 2 * shot - inset - 6))
  const base = shot / 2 + Math.max(3, low)
  const stickX = pad / 2 + limit((side - pad - (narrow ? 0 : aux + 16)) / 2, 3, pad * .38)
  const padClearance = narrow ? Math.max(3, h - top - pad - aux - barH - 22) : Infinity
  const stickY = pad / 2 + Math.min(pad * .32, (h - top) * .13, padClearance)
  const extraX = stickX + (pad + aux) / 2 + 12
  const split = scheme === 'swipe' || scheme === 'tilt'
  const auxY = split ? stickY : base + shot * .82 + aux / 2 + 8
  const row = narrow || extraX + aux / 2 > side - 4
  function box(cx, bottom, width, height = width) {
    return { x: Math.round(cx - width / 2), y: Math.round(h - bottom - height / 2), width, height }
  }
  const overPad = stickY + (pad + aux) / 2 + 9
  const serveY = narrow ? Math.max(overPad, auxY) + aux / 2 + 13 + barH / 2 : barH / 2 + 4
  const boxes = {
    servePanel: box(w / 2, serveY, serve, barH),
    touchStick: box(stickX, stickY, pad),
    touchForehand: box(right, base + shot * .35, shot),
    touchBackhand: box(left, base, shot),
    touchJump: box(right - shot * .19, auxY, aux),
    touchCrouch: box(left - shot * .05, auxY - shot * (split ? .14 : .28), aux),
    touchCenter: row ? box(stickX - aux * .64, overPad, aux) : box(extraX, stickY - aux * .68, aux),
    skillDock: row ? box(stickX + aux * .64, overPad, aux) : box(extraX, stickY + aux * .68, aux),
  }
  if (split) {
    delete boxes.touchForehand
    delete boxes.touchBackhand
    if (scheme === 'tilt') delete boxes.touchStick
  }
  return boxes
}

export function overlaps(a, b) {
  const gap = 5
  return a.x < b.x + b.width + gap && b.x < a.x + a.width + gap &&
    a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
}

// Try the chosen position first. If a toolbar appeared or the viewport narrowed,
// the nearest free point is on either a boundary or another button's edge.
export function fitBox(bounds, box, others) {
  const maxX = bounds.w - box.width, maxY = bounds.h - box.height
  const x = limit(box.x, 0, maxX), y = limit(box.y, bounds.top, maxY)
  const fits = rect => !others.some(other => overlaps(rect, other))
  if (fits({ ...box, x, y })) return { ...box, x, y }
  const xs = [x, 0, maxX], ys = [y, bounds.top, maxY]
  for (const o of others) {
    xs.push(o.x - box.width - 6, o.x + o.width + 6)
    ys.push(o.y - box.height - 6, o.y + o.height + 6)
  }
  let best, distance = Infinity
  for (const cx of xs) for (const cy of ys) {
    if (cx < 0 || cx > maxX || cy < bounds.top || cy > maxY) continue
    const d = (cx - x) ** 2 + (cy - y) ** 2
    if (d >= distance) continue
    const rect = { ...box, x: cx, y: cy }
    if (fits(rect)) { best = rect; distance = d }
  }
  return best
}

export function savePosition(bounds, rect) {
  return {
    x: rect.x / Math.max(1, bounds.w - rect.width),
    y: (rect.y - bounds.top) / Math.max(1, bounds.h - bounds.top - rect.height),
  }
}

export function buttonBox(bounds, id, entry = {}, scheme) {
  const box = defaultBoxes(bounds, scheme)[id]
  const size = (entry.size ?? 100) / 100
  const bar = id === 'servePanel'
  const min = id === 'touchStick' ? 76 : id === 'touchForehand' || id === 'touchBackhand' ? 48 : 36
  const width = Math.min(bounds.w, Math.max(bar ? 196 : min, Math.round(box.width * size)))
  const height = bar ? Math.max(42, Math.round(box.height * size)) : width
  const x = entry.x == null ? box.x + (box.width - width) / 2 : entry.x * (bounds.w - width)
  const y = entry.y == null ? box.y + (box.height - height) / 2 :
    bounds.top + entry.y * (bounds.h - bounds.top - height)
  return { x, y, width, height, fade: entry.fade ?? 0 }
}

export function arrangeControls(bounds, entries = {}, scheme) {
  const result = {}
  // Keep stock targets fixed when the player drags one control across another.
  const ids = Object.keys(defaultBoxes(bounds, scheme))
  const changed = id => +(entries[id]?.x != null || (entries[id]?.size ?? 100) !== 100)
  for (const id of ids.sort((a, b) => changed(a) - changed(b))) {
    const box = buttonBox(bounds, id, entries[id], scheme)
    const fit = fitBox(bounds, box, Object.values(result))
    if (!fit && Object.keys(entries).length) return arrangeControls(bounds, {}, scheme)
    result[id] = fit ?? fitBox(bounds, box, [])
  }
  return result
}

// Anchor the three counters to the editable skill control. Fit the two
// satellite buttons around the other seven targets, never on top of a shot.
export function techniqueBoxes(bounds, layout) {
  const anchor = layout.skillDock
  const occupied = Object.values(layout)
  const result = { blue: anchor }
  for (const kind of ['red', 'purple']) {
    const last = kind === 'red' ? anchor : result.red
    let fit
    for (let size = anchor.width; size >= 36 && !fit; size = Math.max(36, size - 6)) {
      fit = fitBox(bounds, { ...anchor, x: last.x + last.width + 7, width: size, height: size }, occupied)
      if (size === 36) break
    }
    // On a very small custom layout, use the vacant serve strip during play.
    result[kind] = fit ?? { ...anchor, width: 36, height: 36,
      x: layout.servePanel.x + (kind === 'red' ? 0 : layout.servePanel.width - 36), y: layout.servePanel.y }
    occupied.push(result[kind])
  }
  return result
}
