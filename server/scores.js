import { readFileSync, writeFileSync, renameSync } from 'node:fs'

export function cleanName(input) {
  if (typeof input !== 'string') return ''
  const name = input.normalize('NFKC').trim().replace(/ +/g,' ')
  return /^[\p{L}\p{N} _.-]{1,16}$/u.test(name) ? name : ''
}
export function boardStore(path) {
  let data = {1:[],2:[]}
  try {
    const loaded = JSON.parse(readFileSync(path,'utf8'))
    for (const n of [1,2]) if(Array.isArray(loaded[n])) data[n]=loaded[n].slice(0,100)
  } catch (e) { if(e.code!=='ENOENT') throw e }
  function save(next) {
    writeFileSync(path+'.tmp',JSON.stringify(next),{mode:0o600})
    renameSync(path+'.tmp',path)
    data=next
  }
  return {
    list(level) { return (data[level] || []).slice(0,20) },
    records(level) { return data[level].slice() },
    remove({level,name,at,mine,cpu}) {
      if (![1,2].includes(level)) return
      const previous=data[level]
      const entry=previous.find(row=>row.name===name && row.at===at && row.mine===mine && row.cpu===cpu)
      if (!entry) return
      save({...data,[level]:previous.filter(row=>row!==entry)})
      return '移除'+(level===1?'中级':'高级')+'榜成绩 · '+name+' '+mine+'∶'+cpu
    },
    record(level, name, mine, cpu) {
      name = cleanName(name)
      if(!name || ![1,2].includes(level) || ![mine,cpu].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000) ||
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
