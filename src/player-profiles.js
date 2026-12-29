import { cleanName } from './solo-board.js'

export const playerKey = name => cleanName(name).toLowerCase()
export const ratingOf = profile => profile.rating ?? 1500

// One transfer keeps the two rounded results zero-sum, even at large rating gaps.
export function ratingGain(winner, loser) {
  return Math.max(1, Math.round(32 / (1 + 10 ** ((winner - loser) / 400))))
}

// Public, name-only profiles. No password, personal data or payment details.
export function createProfiles(entries, persist) {
  const profiles = new Map()
  for (const profile of entries) {
    const key = playerKey(profile.name)
    if (!key || profiles.has(key) || !Number.isSafeInteger(profile.likes) || profile.likes < 0 ||
        !Number.isSafeInteger(ratingOf(profile)) ||
        ![profile.wins ?? 0, profile.losses ?? 0].every(n => Number.isSafeInteger(n) && n >= 0))
      throw Error('Invalid player data')
    profiles.set(key, profile)
  }
  function save(next = [...profiles.values()]) {
    persist(next)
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
    },
    rate(winner, loser, margin = 0) {
      const players = [winner, loser]
      if (winner === loser || players.some(p => profiles.get(playerKey(p.name)) !== p))
        throw Error('Invalid match')
      // Apply the series margin after rounding Elo so a sweep always pays
      // more than a narrow win at the same pre-match ratings.
      const bonus = Number.isSafeInteger(margin) ? Math.min(3, Math.max(0, margin)) : 0
      const gain = ratingGain(ratingOf(winner), ratingOf(loser)) + bonus
      const results = players.map((p, i) => {
        const before = ratingOf(p), delta = i ? -gain : gain
        const result = { before, delta, after: before + delta }
        if (bonus) result.marginDelta = i ? -bonus : bonus
        return result
      })
      // Keep live references stable for both sockets. Publish only after the
      // complete pair of changes has been atomically saved.
      const next = players.map((p, i) => ({
        ...p, rating: results[i].after, wins: (p.wins ?? 0) + (1 - i), losses: (p.losses ?? 0) + i,
      }))
      save([...profiles.values()].map(p => p === winner ? next[0] : p === loser ? next[1] : p))
      players.forEach((p, i) => Object.assign(p, next[i]))
      return results
    },
    standings(page = 1, name) {
      const size = 20
      const players = [...profiles.values()].filter(p => p.wins || p.losses)
        .sort((a,b) => b.rating - a.rating || b.wins - a.wins || a.name.localeCompare(b.name,'zh-CN'))
      const pages = Math.max(1, Math.ceil(players.length / size))
      const key = playerKey(name)
      const mine = players.findIndex(p => playerKey(p.name) === key) + 1
      if (page === 'me') page = Math.ceil(mine / size)
      page = Number.isSafeInteger(page) ? Math.max(1, Math.min(pages, page)) : 1
      const offset = (page - 1) * size
      const rows = players.slice(offset, offset + size).map(({name, rating, wins, losses}, i) =>
        ({ name, rating, wins, losses, rank: offset + i + 1 }))
      return { page, pages, total: players.length, mine, rows }
    }
  }
}
