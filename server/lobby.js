import { randomInt, randomUUID } from 'node:crypto'
import { createLobbyEngine } from './lobby-engine.js'

export function createLobby(store, send, sendState) {
  return createLobbyEngine(store, send, sendState, {randomInt, randomUUID})
}
