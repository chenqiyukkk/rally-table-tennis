import test from 'node:test'
import assert from 'node:assert/strict'
import { athletes, playableId, skillsOf } from '../src/characters.js'
import { pointReaction } from '../src/celebration.js'
import { armShot, boostReturn, canArm } from '../src/striker.js'
import { Game } from '../src/game.js'
import { normalizeEquipment } from '../src/equipment.js'
import { blank } from '../src/physics.js'
import { Match } from '../server/match.js'
import { RankedGame } from '../server/ranked.js'

test('Sukuna is selectable in both game modes without exposing the trial profile', () => {
  assert.equal(athletes.striker, undefined)
  assert.equal(playableId('striker'), 'ma')
  assert.equal(playableId('sukuna'), 'sukuna')
  assert.deepEqual(skillsOf(athletes.sukuna).map(s => s.name), ['诅咒之王', '解', '捌', '開'])
  const ranked = new RankedGame(2, 'player', null, 'sukuna')
  assert.equal(ranked.state().athleteId, 'sukuna')
  assert.equal(ranked.state().striker.stacks, 0)
})

test('both seats receive only the final committed technique, under the correct character ID', () => {
  for (const seat of [0, 1]) for (const [key, name, turns] of [['slice','解',3],['drive','捌',2],['fire','開',5]]) {
    const match = new Match(['sukuna','sukuna'], seat)
    const g = match.current
    const ball = { ...blank(.404,1.21,1.7), vz: 4 }
    Object.assign(g.human,{ x:0, z:2.04 })
    Object.assign(g, { phase:'play', receiver:1, remaining:0, elapsed:.4, ball,
      rally:2, samples:[{ ...ball, z:2 }], queue:{ hand:1,power:.69 } })
    assert.ok(armShot(g,'drive'))
    assert.ok(armShot(g,key))
    assert.ok(!match.events.some(([n]) => n === 'skillCast'))
    g.tryReturn()
    assert.equal(g.ball.attack,key)
    assert.equal(g.striker[key],turns)
    assert.equal(g.striker.stacks,1)
    for (const viewer of [0,1]) {
      const casts = match.state(viewer).events.filter(([n]) => n === 'skillCast').map(([,v]) => v)
      assert.deepEqual(casts,[{ athleteId:'sukuna',skill:name,mine:viewer===seat }])
    }
  }
})

test('the shrine belongs only to the winning Sukuna seat at match end', () => {
  const state={ phase:'over', score:[11,7], athleteId:'sukuna', rivalId:'ma', winner:1,
    rally:4, human:{ x:0 }, ai:{ x:0 } }
  assert.equal(pointReaction(state).sukuna,true)
  assert.ok(!pointReaction({ ...state, hasNextGame:true }).sukuna)
  assert.ok(!pointReaction({ ...state, phase:'point' }).sukuna)
  assert.ok(!pointReaction({ ...state, winner:-1 }).sukuna)
  assert.equal(pointReaction({ ...state, winner:-1,rivalId:'sukuna' }).sukuna,true)
  assert.equal(pointReaction({ ...state, warning:true }),null)
})

function feed(g, hand, top, side, launch, rally = 1) {
  const ball = { ...blank(hand > 0 ? .404 : -.156, 1.11, 1.56), vz: 5, top, side }
  Object.assign(g.human, { x:0, z:2 })
  Object.assign(g, { phase:'play', server:-1, receiver:1, remaining:0, elapsed:.35, ball, launch,
    rally, samples:[ball], queue:{ hand, power:.23, until:1 } })
}

test('捌 removes incoming spin at contact across racket surfaces, without changing the incoming flight', t => {
  t.mock.method(Math, 'random', () => .5)
  for (const hand of [1,-1]) for (const type of ['inverted','short','medium','long']) {
    function receive(top, side, hidden) {
      const g = new Game()
      g.athleteId = 'sukuna'
      g.equipment = normalizeEquipment({ forehand:{type}, backhand:{type} })
      feed(g,hand,top,side,{ kind:2, hidden })
      assert.ok(armShot(g,'drive'))
      const original = g.ball
      g.tryReturn()
      assert.deepEqual([original.top,original.side],[top,side])
      assert.equal(g.ball.attack,'drive')
      assert.equal(g.launch.deflected,undefined)
      assert.equal(g.spinFault,'')
      if (hidden) assert.equal(g.launch.neutralizedBy,'drive')
      return [g.last,g.ball,g.landing]
    }
    const flat = receive(0,0,false)
    for (const [top,side] of [[-160,125],[170,-95],[0,210]]) assert.deepEqual(receive(top,side,true),flat)
  }
})

test('捌 counters hidden serves and 藏锋, including both together, only when committed, for both seats', () => {
  for (const seat of [0,1]) for (const [hidden,captainServe] of [[true,false],[false,true],[true,true]]) {
    for (const skill of ['drive','slice','fire',null]) {
      const match = new Match(seat ? ['captain','sukuna'] : ['sukuna','captain'],seat)
      const g = match.current
      feed(g,1,-110,73,{kind:2,hidden,captainServe})
      if (skill) {
        match.input(seat,{op:'armShot',v:'drive'})
        match.input(seat,{op:'armShot',v:skill})
      }
      g.tryReturn()
      match.settle()
      for (const viewer of [0,1]) {
        const launch=match.state(viewer).launch
        assert.equal(!!launch.deflected,skill!=='drive')
        assert.equal(launch.neutralizedBy,skill==='drive' ? 'drive' : undefined)
      }
    }
  }
})

test('捌 cooldown counts two subsequent scored points and skips lets', () => {
  const m=new Match(['sukuna','ma'])
  const g=m.current, state=g.striker
  feed(g,1,0,0,{kind:2,hidden:true})
  assert.ok(armShot(g,'drive'))
  g.tryReturn()
  for (const left of [2,1,0]) {
    m.current.point(1,'得分')
    m.settle()
    m.ready()
    m.current.phase='play'
    assert.equal(state.drive,left)
    assert.equal(canArm(m.current,state,'drive'),left===0)
    m.current.warning=true
    m.current.phase='point'
    m.settle()
    m.ready()
    assert.equal(state.drive,left)
  }
})

test('诅咒之王 reaches +40% on hit ten and resets only at the end of the point', () => {
  const g=new Game()
  g.athleteId='sukuna'
  for (let i=1;i<=12;i++) {
    feed(g,1,0,0,null,i+1)
    const out={top:-100,side:50}
    const multiplier=1+.04*Math.min(10,i)
    assert.equal(boostReturn(g.striker,out,1),1/multiplier)
    assert.deepEqual(out,{top:-100*multiplier,side:50*multiplier})
    g.tryReturn()
    assert.equal(g.striker.stacks,Math.min(10,i))
  }
  for (const kind of ['drive','fire']) {
    armShot(g,kind)
    assert.equal(boostReturn(g.striker,{top:5,side:2},1),1/1.4)
  }
  g.point(1,'得分')
  assert.equal(g.striker.stacks,0)
})
