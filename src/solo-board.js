import { isRankedLevel, levelNames, rankedLevels } from './difficulty.js'

export function cleanName(input) {
  if (typeof input !== 'string') return ''
  const name = input.normalize('NFKC').trim().replace(/ +/g,' ')
  return /^[\p{L}\p{N} _.-]{1,16}$/u.test(name) ? name : ''
}

// Reopen on each list or save so other tabs' completed games are visible.
export function localSoloBoard(storage = localStorage) {
  const key = 'rally.offline.solo.v1'
  const initial = JSON.parse(storage.getItem(key) || '{}')
  return createBoard(initial, next => storage.setItem(key, JSON.stringify(next)))
}

export function createBoard(loaded, persist) {
  let data = Object.fromEntries(rankedLevels.map(level => [level, []]))
  if (loaded) {
    // Keep the retired intermediate scores intact on disk, outside all live boards.
    if (Array.isArray(loaded[1])) data[1] = loaded[1]
    for (const n of rankedLevels) if(Array.isArray(loaded[n])) data[n]=loaded[n].slice(0,100)
  }
  function save(next) {
    persist(next)
    data=next
  }
  return {
    // Older solo-only players had a leaderboard row but no PVP profile.
    // Preserve the stored spelling. Retired tables remain read-only.
    legacyName(input) {
      const key = cleanName(input).toLowerCase()
      if (!key) return
      for (const level of [...rankedLevels, 1]) {
        const row = data[level]?.find(r => cleanName(r?.name).toLowerCase() === key)
        if (row) return cleanName(row.name)
      }
    },
    list(level) { return isRankedLevel(level) ? data[level].slice(0,20) : [] },
    records(level) { return isRankedLevel(level) ? data[level].slice() : [] },
    remove({level,name,at,mine,cpu}) {
      if (!isRankedLevel(level)) return
      const previous=data[level]
      const entry=previous.find(row=>row.name===name && row.at===at && row.mine===mine && row.cpu===cpu)
      if (!entry) return
      save({...data,[level]:previous.filter(row=>row!==entry)})
      return '移除'+levelNames[level]+'榜成绩 · '+name+' '+mine+'∶'+cpu
    },
    record(level, name, mine, cpu) {
      name = cleanName(name)
      if(!name || !isRankedLevel(level) || ![mine,cpu].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000) ||
          Math.max(mine,cpu)<11 || Math.abs(mine-cpu)<2 ||
          (Math.max(mine,cpu)>11 && Math.abs(mine-cpu)!==2)) return false
      const entries=data[level], key=name.toLocaleLowerCase(), diff=mine-cpu
      if(entries.some(x=>x.name.toLocaleLowerCase()===key && x.diff>=diff)) return true
      const next={...data,[level]:[...entries.filter(x=>x.name.toLocaleLowerCase()!==key),{name,mine,cpu,diff,at:Date.now()}]
        .sort((a,b)=>b.diff-a.diff||a.at-b.at).slice(0,100)}
      save(next)
      return true
    },
  }
}
