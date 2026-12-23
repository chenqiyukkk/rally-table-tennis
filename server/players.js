import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { createProfiles } from '../src/player-profiles.js'
export { playerKey, ratingOf, ratingGain } from '../src/player-profiles.js'

export function playerStore(path) {
  let entries = []
  try {
    entries = JSON.parse(readFileSync(path, 'utf8'))
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
  return createProfiles(entries, next => {
    writeFileSync(path + '.tmp', JSON.stringify(next), {mode: 0o600})
    renameSync(path + '.tmp', path)
  })
}
