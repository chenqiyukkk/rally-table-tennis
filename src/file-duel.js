import { createProfiles, ratingOf } from './player-profiles.js'

// Only the worker owns the simulation. The Web Lock elects one tab to start
// it and persist profiles, never to receive another seat's private messages.
const channelKey = 'rally.file.duel.v3:' + location.pathname
const saveKey = 'rally.offline.players.v1'
const soloKey = 'rally.offline.solo.v1'
const readProfiles = () => JSON.parse(localStorage.getItem(saveKey) || '[]')
let host

export function fileProfiles() {
  return createProfiles(readProfiles(), (entries) => localStorage.setItem(saveKey, JSON.stringify(entries)))
}

function createReferee() {
  // Direct module consumers can use a module worker on HTTP. The offline
  // build embeds a standalone script because file: cannot load module workers.
  if (typeof refereeSource === 'undefined') return new Worker('src/file-referee.js', { type: 'module' })
  const url = URL.createObjectURL(new Blob([refereeSource], { type: 'text/javascript' }))
  try {
    return new Worker(url)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function startHost() {
  const profiles = readProfiles()
  const solo = JSON.parse(localStorage.getItem(soloKey) || '{}')
  const worker = createReferee()
  const channel = new BroadcastChannel(channelKey)
  let release
  const lifetime = new Promise((resolve) => {
    release = resolve
  })
  function stop() {
    window.removeEventListener('pagehide', stop)
    window.removeEventListener('storage', syncSolo)
    worker.terminate()
    channel.postMessage({ stopped: true })
    channel.close()
    host = null
    release()
  }
  function syncSolo(event) {
    if (event.key === soloKey) worker.postMessage({ solo: JSON.parse(event.newValue || '{}') })
  }
  worker.onmessage = ({ data }) => {
    try {
      localStorage.setItem(saveKey, JSON.stringify(data.profiles))
      worker.postMessage({ saved: true })
    } catch {
      stop()
    }
  }
  worker.onerror = stop
  window.addEventListener('pagehide', stop, { once: true })
  window.addEventListener('storage', syncSolo)
  worker.postMessage({ channelKey, profiles, solo })
  return lifetime
}

// A dedicated worker stops with its owner. At pagehide there is no time for
// another storage round trip. Only an unfinished rated match needs a final
// local write, and a result already persisted by the worker must win the race.
function settleOwnerExit({ pair, match }) {
  if (!pair?.rated || !match?.rated || match.ratingResult || (match.phase === 'over' && !match.bpPending))
    return
  const store = fileProfiles()
  const me = store.get(pair.me.name),
    rival = store.get(pair.rival.name)
  if (!me || !rival || ratingOf(me) !== ratingOf(pair.me) || ratingOf(rival) !== ratingOf(pair.rival)) return
  const [mine, theirs] = match.series.wins
  store.rate(rival, me, Math.max(0, theirs - mine))
}

// Mirror the socket callbacks consumed by online.js. No file URL or local
// player name is ever sent to a remote service.
export function openFileDuel(currentMatch) {
  const id = crypto.randomUUID()
  const channel = new BroadcastChannel(channelKey)
  const link = new BroadcastChannel(channelKey + ':' + id)
  const socket = {
    readyState: 0,
    bufferedAmount: 0,
    send: (packet) => link.postMessage({ packet }),
    close,
    pulse: () => {
      if (!host && !document.hidden) link.postMessage({})
    },
  }
  const heartbeat = setInterval(() => link.postMessage({}), 10000)
  function close(event) {
    if (socket.readyState === 3) return
    socket.readyState = 3
    clearInterval(heartbeat)
    window.removeEventListener('pagehide', close, true)
    link.postMessage({ closing: true })
    link.close()
    channel.close()
    if (event?.type === 'pagehide' && host && currentMatch) settleOwnerExit(currentMatch())
  }
  window.addEventListener('pagehide', close, true)
  channel.onmessage = ({ data }) => {
    if (data.ready && socket.readyState === 0) channel.postMessage({ connect: id })
    if (data.stopped) {
      close()
      socket.onclose?.()
    }
  }
  link.onmessage = ({ data }) => {
    if (data.connected) {
      socket.readyState = 1
      socket.onopen?.()
    } else socket.onmessage?.({ data: data.data })
  }
  navigator.locks
    .request(channelKey, { ifAvailable: true }, (lock) => {
      if (socket.readyState === 3) return
      if (lock) host = startHost()
      channel.postMessage({ connect: id })
      if (lock) return host
    })
    .catch(() => {
      close()
      socket.onmessage?.({ data: JSON.stringify({ error: '无法读取本机存档，请允许浏览器保存本地数据。' }) })
    })
  return socket
}
