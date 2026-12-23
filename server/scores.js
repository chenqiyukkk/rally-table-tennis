import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { createBoard } from '../src/solo-board.js'

export { cleanName } from '../src/solo-board.js'

export function boardStore(path) {
  let initial
  try {
    initial = JSON.parse(readFileSync(path, 'utf8'))
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
  return createBoard(initial, next => {
    writeFileSync(path + '.tmp', JSON.stringify(next), {mode: 0o600})
    renameSync(path + '.tmp', path)
  })
}
