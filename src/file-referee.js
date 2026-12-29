import { createLobbyEngine } from '../server/lobby-engine.js'
import { encodeSnapshot } from '../server/snapshots.js'
import { createProfiles } from './player-profiles.js'
import { createBoard } from './solo-board.js'

// Both player links terminate here, including the seat that owns the Web Lock.
// The owner page handles persistence but never routes either player's packets.
self.onmessage = ({ data: { channelKey, profiles, solo } }) => {
  const channel = new BroadcastChannel(channelKey)
  const peers = new Map()
  let saving = 0
  const outbox = []
  const store = createProfiles(profiles, (entries) => {
    saving++
    self.postMessage({ profiles: entries })
  })
  store.legacyName = createBoard(solo).legacyName
  function send(ws, data) {
    // Publish results only once the owner has saved the new profiles.
    if (saving) outbox.push([ws, data])
    else if (ws.readyState === 1) ws.link.postMessage({ data })
  }
  self.onmessage = ({ data }) => {
    if (data.solo) store.legacyName = createBoard(data.solo).legacyName
    if (data.saved && --saving === 0) {
      for (const [ws, packet] of outbox) send(ws, packet)
      outbox.length = 0
    }
  }
  const lobby = createLobbyEngine(
    store,
    (ws, message) => send(ws, JSON.stringify(message)),
    (ws, game, seat, start, frame) => send(ws, encodeSnapshot(ws, game, seat, start, frame)),
    {
      randomInt: (max) => Math.floor(Math.random() * max),
      randomUUID: () => crypto.randomUUID(),
    },
  )
  let last = performance.now(),
    frame = 0
  function tick() {
    const now = performance.now()
    if (now - last < 8) return
    if (peers.size) lobby.tick((now - last) / 1000, ++frame)
    last = now
  }
  setInterval(tick, 12)
  setInterval(() => {
    lobby.expire(Date.now())
    for (const peer of peers.values()) if (Date.now() - peer.seen > 90000) drop(peer)
  }, 15000)
  function drop(peer) {
    peers.delete(peer.id)
    peer.readyState = 3
    lobby.disconnect(peer)
    peer.link.close()
  }
  channel.onmessage = ({ data: { connect: id } }) => {
    if (!id || peers.has(id)) return
    const peer = { id, readyState: 1, seen: Date.now(), link: new BroadcastChannel(channelKey + ':' + id) }
    peers.set(id, peer)
    peer.link.onmessage = ({ data }) => {
      if (data.closing) return drop(peer)
      tick()
      peer.seen = Date.now()
      if (!data.packet) return
      const msg = JSON.parse(data.packet)
      if (msg.op === 'ping') send(peer, '{"pong":true}')
      else lobby.input(peer, msg)
    }
    peer.link.postMessage({ connected: true })
  }
  channel.postMessage({ ready: true })
}
