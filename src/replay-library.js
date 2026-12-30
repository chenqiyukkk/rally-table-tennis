import { levelNames } from './difficulty.js'
import { partnerLevels, practiceLabel } from './partner-practice.js'

const capacity = 5
const byteLimit = 24 * 1024 * 1024
const database = 'rally.replays.v1'
const byDate = (a, b) => b.date - a.date || b.id - a.id

function matchType(g) {
  if (g.practiceDoubles || g.practiceSingles) return practiceLabel(g)
  if (g.coopLevel != null) return '合作双打 · ' + partnerLevels[g.coopLevel]
  if (g.doubles) return '四人双打'
  if (g.career) return '生涯赛'
  if (g.endgame) return '决胜时刻 · ' + levelNames[g.level]
  if (g.isPvp) return g.rated ? '联机排位' : g.randomPair ? '随机匹配' : '好友约战'
  return (g.localRank || g.ranked ? '人机排位' : '人机对战') + ' · ' + levelNames[g.level]
}

// Only store court information. The file format omits profiles and the
// library must never persist the game, the room or any live connection.
export function libraryCard(g, tape, report, date = Date.now()) {
  return {
    date,
    mode: matchType(g),
    players: tape.players.map((p) => p.id),
    score: g.score.slice(),
    winner: g.winner,
    partial: !!tape.full,
    duration: tape.duration,
    high: report.points[report.longest]?.hits || 0,
    fast: report.points[report.fastest]?.kmh || 0,
    favorite: false,
  }
}

export function libraryPlan(cards, entry) {
  if (entry.size > byteLimit) return { error: 'size' }
  const group = cards.filter((c) => c.id !== entry.id && c.favorite === entry.favorite)
  group.sort(byDate)
  let bytes = entry.size + group.reduce((size, c) => size + c.size, 0)
  const remove = []
  while (group.length >= capacity || bytes > byteLimit) {
    if (entry.favorite) return { error: 'favorite' }
    const oldest = group.pop()
    bytes -= oldest.size
    remove.push(oldest.id)
  }
  return { remove }
}

function connect(factory) {
  return new Promise((resolve, reject) => {
    const request = factory().open(database, 1)
    let blocked = false
    request.onupgradeneeded = () => {
      const db = request.result
      db.createObjectStore('cards', { keyPath: 'id', autoIncrement: true })
      db.createObjectStore('files')
      db.createObjectStore('settings')
    }
    request.onblocked = () => {
      blocked = true
      reject(new Error('Database is in use'))
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => {
      if (blocked) request.result.close()
      else resolve(request.result)
    }
  })
}

export function createLibrary(factory = () => globalThis.indexedDB) {
  // A single read/write transaction serialises competing tabs. If a quota
  // failure aborts the new write, the previous games are restored as well.
  async function transaction(write, action) {
    const db = await connect(factory)
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(['cards', 'files', 'settings'], write ? 'readwrite' : 'readonly')
        const cards = tx.objectStore('cards'),
          files = tx.objectStore('files'),
          settings = tx.objectStore('settings')
        let result, failure
        tx.onabort = () => reject(failure || tx.error || new Error('Storage unavailable'))
        tx.oncomplete = () => resolve(result)
        const pref = settings.get('auto')
        const list = cards.getAll()
        list.onsuccess = () => {
          try {
            const erase = (id) => {
              cards.delete(id)
              files.delete(id)
            }
            const read = (id) => {
              const request = files.get(id)
              request.onsuccess = () => {
                result = request.result
              }
            }
            result = action({
              rows: list.result,
              auto: pref.result !== false,
              cards,
              files,
              settings,
              erase,
              read,
            })
          } catch (error) {
            failure = error
            tx.abort()
          }
        }
      })
    } finally {
      db.close()
    }
  }
  return {
    list: () => transaction(false, ({ rows, auto }) => ({ cards: rows.sort(byDate), auto })),
    get: (id) => transaction(false, ({ read }) => read(id)),
    auto: (value) =>
      transaction(true, ({ settings }) => {
        settings.put(value === true, 'auto')
      }),
    remove: (id) => transaction(true, ({ erase }) => erase(id)),
    save: (card, encode) =>
      transaction(true, ({ auto, rows, cards, files, erase }) => {
        if (!auto) return 'off'
        const file = typeof encode === 'function' ? encode() : encode
        const entry = { ...card, size: file.size, favorite: false }
        const plan = libraryPlan(rows, entry)
        if (plan.error) return plan.error
        plan.remove.forEach(erase)
        const added = cards.add(entry)
        added.onsuccess = () => {
          try {
            files.put(file, added.result)
          } catch {
            files.transaction.abort()
          }
        }
        return 'saved'
      }),
    favorite: (id, value) =>
      transaction(true, ({ rows, cards, erase }) => {
        const row = rows.find((r) => r.id === id)
        if (!row) return 'missing'
        if (row.favorite === value) return 'saved'
        const entry = { ...row, favorite: value }
        const plan = libraryPlan(rows, entry)
        if (plan.error) return plan.error
        plan.remove.forEach(erase)
        cards.put(entry)
        return 'saved'
      }),
  }
}
