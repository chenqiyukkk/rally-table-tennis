import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync,rmSync,readFileSync,writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Tutorial,lessons } from '../src/tutorial.js'
import { dt } from '../src/physics.js'
import { boardStore } from '../server/scores.js'
import { RankedGame } from '../server/ranked.js'
test('the seven tutorial feeds are returnable using the target stroke',()=>{
 const old=Math.random
 Math.random=()=>0.5
 try {
  const cues=[[75,64],[75,64],[105,42],[105,42],[120,64],[105,42],[105,25]]
  for(let i=1;i<=cues.length;i++){
   const g=new Tutorial();g.next(i)
   const row=lessons[i],[press,hold]=cues[i-1]
   for(let attempt=0;attempt<2;attempt++){
    g.feed()
    g.motion={...g.motion,up:(row.brush||0)*.62}
    for(let n=0;n<670&&g.phase==='play';n++){
     if(n===press)g.press(row.hand)
     if(n===press+hold)g.release(row.hand)
     g.tick(dt)
    }
    assert.equal(g.result.startsWith('好球'),true,row.name+': '+g.result)
   }
   assert.equal(g.done,true)
   assert.deepEqual(g.score,[0,0])
  }
 }finally{Math.random=old}
})
test('ranked server records best net score separately per level and persists it',()=>{
 const dir=mkdtempSync(join(tmpdir(),'rally-test-')), path=join(dir,'scores.json')
 try {
  const board=boardStore(path)
  const rank=new RankedGame(2,'训练员',board)
  rank.g.score=[10,6]
  rank.g.point(1,'test uses real Game scoring')
  rank.update(0)
  assert.match(rank.state().rankMessage,/\+5/)
  assert.equal('rate' in rank.state(),false)
  assert.equal(board.record(2,'训练员',11,7),true)
  assert.equal(board.record(3,'训练员',7,11),true)
  assert.equal(board.record(2,'other',10,8),false)
  const again=boardStore(path)
  assert.equal(again.list(2)[0].diff,5)
  assert.equal(again.list(3)[0].diff,-4)
 }finally{rmSync(dir,{recursive:true,force:true})}
})
test('upgrading from intermediate + advanced keeps retired scores private and starts hell empty',()=>{
 const dir=mkdtempSync(join(tmpdir(),'rally-upgrade-')), path=join(dir,'rankings.json')
 try {
  const old={name:'旧成绩',mine:11,cpu:2,diff:9,at:123}
  const advanced={name:'高级成绩',mine:11,cpu:6,diff:5,at:456}
  writeFileSync(path,JSON.stringify({1:[old],2:[advanced]}))
  const board=boardStore(path)
  for (const level of [0,1,4,'1','3',null]) {
   assert.deepEqual(board.list(level),[])
   assert.deepEqual(board.records(level),[])
   assert.equal(board.record(level,old.name,11,0),false)
   assert.equal(board.remove({level,...old}),undefined)
  }
  assert.deepEqual(board.list(3),[])
  assert.equal(board.record(3,old.name,9,11),true)
  const again=boardStore(path)
  assert.deepEqual(again.list(2),[advanced])
  assert.deepEqual(again.list(3).map(r=>r.diff),[-2])
  assert.deepEqual(JSON.parse(readFileSync(path,'utf8'))[1],[old])
 }finally{rmSync(dir,{recursive:true,force:true})}
})
test('both serving lessons require legal serves, hook also needs a real sideways brush',()=>{
  for (const row of lessons.filter(row=>row.serve!=null)) {
    const g=new Tutorial()
    g.next(lessons.indexOf(row))
    for(const across of (row.serve?[0,.58,.58]:[0,0])){
      g.beginToss()
      for(let i=0;i<85;i++)g.tick(dt)
      g.releaseToss()
      g.press(1)
      g.motion={...g.motion,across,speed:Math.abs(across)}
      for(let i=0;i<720&&g.phase!=='point';i++)g.tick(dt)
      assert.equal(g.phase,'point')
      if(row.serve && !across)assert.equal(g.hits,0)
      assert.deepEqual(g.score,[0,0])
    }
    assert.ok(g.done)
  }
})
