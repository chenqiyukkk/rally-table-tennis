import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { cleanName } from './scores.js'

export const playerKey = name => cleanName(name).toLowerCase()

// Public, name-only profiles. No password, personal data or payment details.
export function playerStore(path) {
  const profiles = new Map()
  try {
    for (const profile of JSON.parse(readFileSync(path, 'utf8'))) {
      const key = playerKey(profile.name)
      if (!key || profiles.has(key) || !Number.isSafeInteger(profile.likes) || profile.likes < 0)
        throw Error('Invalid player data')
      profiles.set(key, profile)
    }
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
  function save() {
    writeFileSync(path + '.tmp', JSON.stringify([...profiles.values()]), {mode: 0o600})
    renameSync(path + '.tmp', path)
  }
  return {
    get size() { return profiles.size },
    get: name => profiles.get(playerKey(name)),
    create(input) {
      const key = playerKey(input)
      if (!key || profiles.has(key)) return
      const profile = {name: cleanName(input), likes: 0}
      profiles.set(key, profile)
      try { save() } catch (err) { profiles.delete(key); throw err }
      return profile
    },
    like(profile) {
      if (profiles.get(playerKey(profile.name)) !== profile) throw Error('Unknown profile')
      profile.likes++
      try { save() } catch (err) { profile.likes--; throw err }
    }
  }
}
