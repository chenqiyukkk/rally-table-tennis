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
  return {
    list(level) { return (data[level] || []).slice(0,20) },
    record(level, name, mine, cpu) {
      name = cleanName(name)
      if(!name || ![1,2].includes(level) || ![mine,cpu].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000) ||
          Math.max(mine,cpu)<11 || Math.abs(mine-cpu)<2 ||
          (Math.max(mine,cpu)>11 && Math.abs(mine-cpu)!==2)) return false
      const entries=data[level], key=name.toLocaleLowerCase(), diff=mine-cpu
      if(entries.some(x=>x.name.toLocaleLowerCase()===key && x.diff>=diff)) return true
      const next={...data,[level]:[...entries.filter(x=>x.name.toLocaleLowerCase()!==key),{name,mine,cpu,diff,at:Date.now()}]
        .sort((a,b)=>b.diff-a.diff||a.at-b.at).slice(0,100)}
      writeFileSync(path+'.tmp',JSON.stringify(next),{mode:0o600})
      renameSync(path+'.tmp',path)
      data=next
      return true
    },
  }
}