import pcm from '../assets/court-bank.json' with { type: 'json' }
import extra from '../assets/court-extra.json' with { type: 'json' }

export const categories = {
  court: '球拍与碰撞',
  feet: '步法',
  skill: '技能',
  voice: '语音',
  crowd: '场馆与观众',
  ui: '界面与裁判',
}
const defaults = { muted: false, master: 85, court: 100, feet: 75, skill: 82, voice: 85, crowd: 68, ui: 78 }
const storageKey = 'rally.audio.v1'
export function readLevels() {
  const levels = { ...defaults }
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey))
    for (const key in defaults) {
      const v = saved?.[key]
      if (key === 'muted' ? typeof v === 'boolean' : Number.isFinite(v) && v >= 0 && v <= 100) levels[key] = v
    }
  } catch {}
  return levels
}
export function saveLevels(levels) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(levels))
  } catch {}
}
export function category(id) {
  if (/^(ja\.|voice-|yoshi)/.test(id)) return 'voice'
  if (/^(step|jump|dive|shoe)(?:\.|$)/.test(id)) return 'feet'
  if (/^(fans|arena)\./.test(id)) return 'crowd'
  if (/^(ref|score|ui|hall)\./.test(id)) return 'ui'
  if (
    /^(gojo|sukuna|curse|slash|fire|manong|emote|captain|passive|chop|recover|reach|shout|pen|victory)(?:\.|$)/.test(
      id,
    )
  )
    return 'skill'
  return 'court'
}
function bytes(data) {
  const s = atob(data),
    a = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i)
  return a
}
function decode(ctx, key) {
  const samples = new Int16Array(bytes(pcm[key]).buffer)
  const buffer = ctx.createBuffer(1, samples.length, 32000)
  const channel = buffer.getChannelData(0)
  for (let i = 0; i < samples.length; i++) channel[i] = samples[i] / 32768
  return buffer
}
const groups = {}
for (const id of [...Object.keys(pcm), ...Object.keys(extra)])
  (groups[id.replace(/\.\d+$/, '')] ??= []).push(id)
const limits = { court: 10, feet: 4, crowd: 3, voice: 4, skill: 6, ui: 4 }
export function mixer(ctx, project, levels) {
  const active = new Set(),
    buffers = new Map(),
    counts = new Map()
  let notificationAt = -1
  const master = ctx.createGain(),
    behind = ctx.createGain(),
    buses = {}
  master.connect(ctx.destination)
  behind.connect(master)
  for (const k in categories) {
    buses[k] = ctx.createGain()
    buses[k].connect(k === 'court' ? master : behind)
  }
  function cancel(test = () => true) {
    for (const node of active)
      if (test(node)) {
        active.delete(node)
        const t = ctx.currentTime
        node.level.gain.cancelScheduledValues(t)
        node.level.gain.setTargetAtTime(0, t, 0.002)
        node.stop(t + 0.012)
      }
  }
  function refresh() {
    master.gain.value = levels.muted ? 0 : levels.master / 100
    for (const k in buses) buses[k].gain.value = levels[k] / 100
    cancel((n) => !master.gain.value || !levels[n.bus])
  }
  refresh()
  // A missed UI tap must never play seconds later. PCM is always available.
  // Decode compressed layers once, keeping parallel work bounded on phones.
  const queue = Object.keys(extra).sort(
    (a, b) => Number(b.startsWith('voice-')) - Number(a.startsWith('voice-')),
  )
  async function warm() {
    while (queue.length) {
      const id = queue.shift()
      try {
        buffers.set(id, await ctx.decodeAudioData(bytes(extra[id]).buffer))
      } catch {
        console.warn('RALLY audio decode failed', id)
      }
    }
  }
  const ready = Promise.all([warm(), warm(), warm()])
  function duck() {
    const t = ctx.currentTime,
      p = behind.gain
    p.cancelScheduledValues(t)
    p.setValueAtTime(0.4, t)
    p.setValueAtTime(0.4, t + 0.053)
    p.linearRampToValueAtTime(1, t + 0.14)
  }
  function play(group, pos, volume = 1, delay = 0, tag = '', loop = false, variant, duration) {
    if (document.hidden || levels.muted || !levels.master || ctx.state === 'closed') return
    const bus = category(group),
      options = groups[group] ?? (Object.hasOwn(extra, group) ? [group] : null)
    if (!levels[bus] || !options) return
    if (group === 'hall.notify') {
      if (ctx.currentTime - notificationAt < 0.85) return
      notificationAt = ctx.currentTime
    }
    const index = variant ?? counts.get(group) ?? (pos?.hand === -1 ? 1 : 0)
    const key = options[index % options.length]
    if (!buffers.has(key) && pcm[key]) buffers.set(key, decode(ctx, key))
    const buffer = buffers.get(key)
    if (!buffer) return
    counts.set(group, index + 1)
    const same = [...active].filter((n) => n.bus === bus && !n.loop)
    if (same.length >= limits[bus]) cancel((n) => n === same[0])
    const node = ctx.createBufferSource(),
      gain = ctx.createGain()
    node.buffer = buffer
    node.loop = loop
    node.cue = key
    node.bus = bus
    node.tag = tag
    node.level = gain
    node.connect(gain)
    gain.gain.value = volume * (pos?.z < 0 ? 0.71 : 1)
    if (pos && ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner()
      pan.pan.value = Math.max(-0.48, Math.min(0.48, project(pos) || 0))
      gain.connect(pan).connect(buses[bus])
    } else gain.connect(buses[bus])
    active.add(node)
    node.onended = () => active.delete(node)
    const when = ctx.currentTime + delay
    if (duration) {
      gain.gain.setValueAtTime(gain.gain.value, when + duration * 0.65)
      gain.gain.linearRampToValueAtTime(0, when + duration)
      node.start(when, 0, duration)
    } else node.start(when)
    return node
  }
  return { play, cancel, refresh, duck, ready, active }
}
