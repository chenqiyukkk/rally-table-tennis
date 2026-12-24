import test from 'node:test'
import assert from 'node:assert/strict'
import { athletes, playableId, skillsOf } from '../src/characters.js'
import { pointReaction } from '../src/celebration.js'
import { armShot, canArm, voidShots } from '../src/striker.js'
import { conditionProfile, exert, form, spendStroke } from '../src/condition.js'
import { criticalDrive, criticalSpin, criticalServe } from '../src/manong.js'
import { advance, dt, placeServe } from '../src/physics.js'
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
  for (const seat of [0, 1]) for (const [key, name, turns] of [['drive','捌',2],['fire','開',5]]) {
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
        if (skill !== 'slice') match.input(seat,{op:'armShot',v:'drive'})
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

test('诅咒之王 scales all six ratings, restores morale and saves stamina at five stacks', () => {
  const g=new Game()
  g.athleteId='sukuna'
  const c = g.conditions[0], base = conditionProfile(c)
  const normal = form(c).cost
  for (let i=1;i<=6;i++) {
    feed(g,1,0,0,null,i+1)
    g.tryReturn()
    assert.equal(g.striker.stacks,Math.min(5,i))
    for (const stat of ['speed','power','forehand','backhand','stamina','morale'])
      assert.equal(conditionProfile(c)[stat],base[stat]*(1+.05*Math.min(5,i)))
    assert.equal(form(c).cost, normal*(i >= 5 ? .3 : 1))
  }
  c.morale=40
  exert(c,.5,0,form(c).cost,1)
  assert.equal(c.morale,48)
  assert.ok(spendStroke(c,'摆短',0,1)<.2)
  g.point(1,'得分')
  assert.equal(g.striker.stacks,0)
  assert.equal(conditionProfile(c),base)
  assert.equal(form(c).cost,normal)
})

test('解 is immediate and independent, lasts 1.5 real seconds and follows the caster through both views', () => {
  for (const seat of [0,1]) {
    const m = new Match(['sukuna','sukuna'],seat)
    const receiver = 1-seat, s = m.games[receiver].striker
    for (const kind of ['slice','drive']) {
      assert.equal(m.input(seat,{op:'armShot',v:kind}),false)
      assert.ok(m.input(receiver,{op:'armShot',v:kind}))
    }
    assert.equal(s.veil,1.5)
    assert.equal(s.armed,'drive')
    assert.equal(s.slice,3)
    assert.equal(m.state(seat).rivalStriker.veil,1.5)
    for (const i of [0,1]) assert.equal(m.state(i).events.find(e=>e[0]==='skillCast')[1].mine,i===receiver)
    for (let i=0;i<14;i++) m.update(.1)
    assert.ok(s.veil>0 && s.veil<.12)
    m.update(.1)
    m.update(.01)
    assert.equal(s.veil,0)
    assert.equal(m.input(receiver,{op:'armShot',v:'slice'}),false)
  }
})

test('開 during serve spends morale only on contact, keeps both bounces and kicks off the far half', () => {
  for (let kind=0;kind<4;kind++) {
    const g = new Game()
    g.athleteId='sukuna'
    g.kind=kind
    g.server=1
    g.ready()
    assert.ok(armShot(g,'fire'))
    g.start(.5)
    assert.ok(armShot(g,'fire'))
    assert.ok(!armShot(g,'slice') && !armShot(g,'drive'))
    const c=g.conditions[0], mood=c.morale
    assert.equal(mood,60)
    g.ball.y=1.13
    g.launchServe(.75)
    assert.equal(c.morale,0)
    assert.equal(g.striker.fire,5)
    assert.equal(g.human.swing.critical,true)
    assert.equal(g.ball.top,criticalSpin)
    assert.equal(g.ball.attack,'fire')
    const ball={...g.ball}, bounces=[]
    for(let i=0;i<240 && bounces.length<2;i++) {
      const e=advance(ball,dt)
      if(e) bounces.push([e, Math.sign(ball.z)])
    }
    assert.deepEqual(bounces,[['table',1],['table',-1]])
    assert.ok(Math.hypot(ball.vx,ball.vz)>19)
    voidShots(g)
    assert.equal(c.morale,mood)
    assert.equal(g.striker.fire,0)
  }
})

test('wide critical serves still land on both halves from either corner', () => {
  for (const x of [-.85,.85]) for (const y of [1.035,1.135,1.355]) {
    const stroke = criticalServe({aim:x},x)
    const b = placeServe(blank(x,y,1.4),stroke.aim,stroke)
    const events=[]
    for(let i=0;i<300 && events.length<2;i++) {
      const e=advance(b,dt)
      if(e) events.push([e,Math.sign(b.z)])
    }
    assert.deepEqual(events,[['table',1],['table',-1]])
  }
})

test('開 mirrors the critical solver and a legal counter shocks only the receiver next point', () => {
  const m=new Match(['sukuna','ma']), g=m.current
  feed(g,1,0,0,null,2)
  const desired=criticalDrive(g.ball,0,1)
  armShot(g,'fire')
  g.tryReturn()
  for(const key of ['vx','vy','vz','top','side']) assert.equal(g.ball[key],desired[key])
  assert.equal(g.conditions[0].morale,0)
  assert.ok(g.conditions[0].stamina>55)
  m.settle()
  const p=m.current
  feed(p,1,0,0,null,3)
  Object.assign(p.ball,{critical:true,attack:'fire'})
  p.tryReturn()
  assert.equal(p.ball.fireReply,undefined)
  assert.ok(p.ball.criticalReply)
  m.settle()
  Object.assign(g.ball,{x:0,y:.781,z:.7,vz:4,vy:-2})
  g.tick(dt)
  assert.ok(g.striker.shockNext)
  g.point(1,'测试')
  m.settle()
  assert.ok(m.input(0,{op:'armShot',v:'drive'}))
  m.ready()
  assert.equal(m.state(0).striker.armed,'drive')
  assert.ok(m.state(1).rivalStriker.shock)
  m.current.point(1,'测试')
  m.settle()
  assert.ok(!m.state(1).rivalStriker.shock)
})
