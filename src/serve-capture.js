import * as T from 'three'
import recordings from '../assets/serves.json' with { type: 'json' }
import { clamp, mix } from './physics.js'

const vector = (xyz) => new T.Vector3().fromArray(xyz).multiplyScalar(.001)
const smooth = T.MathUtils.smoothstep
const up = new T.Vector3(0,1,0)
const yaw = line => Math.atan2(-line.z,line.x)

function frame(clip,index) {
  const i = Math.floor(clamp(index,0,clip.frames.length-1))
  const j = Math.min(i+1,clip.frames.length-1)
  const a = clamp(index-i,0,1)
  const joints = new Map(clip.joints.map((id,k)=>[
    id,vector(clip.frames[i][k]).lerp(vector(clip.frames[j][k]),a)
  ]))
  return id=>joints.get(id).clone()
}
const midpoint = (sample,a,b) => sample(a).lerp(sample(b),.5)

export function serveRecording(kind) {
  return recordings[kind===2?'hook':kind===1?'back':'side']
}

// Independently retime the four observed phases around the actual ball apex
// and contact. For a replay the exact frame interval is available directly.
export function capturedServe(kind, plan, wind, ball, toss, swing, age) {
  const clip = serveRecording(kind)
  if(!clip || age > .72) return null
  let index
  if(Number.isFinite(plan?.previewAge)) index = clip.contact+plan.previewAge*clip.fps
  else if(swing) index = clip.contact + age*clip.fps
  else if(plan?.phase==='ready' || (ball.vy===0 && toss===0))
    index = mix(0,clip.toss-1,clamp(wind*.8,0,1))
  else if(ball.vy>=0)
    index = mix(clip.toss,clip.apex,1-Math.sqrt(1-toss))
  else index = mix(clip.apex,clip.contact,Math.sqrt(1-toss))

  const sample = frame(clip,index), contact = frame(clip,clip.contact)
  const hip = midpoint(sample,23,24)
  const shoulders = midpoint(sample,11,12)
  const chest = shoulders.clone().sub(hip)
  const shoulderYaw = yaw(sample(12).sub(sample(11)))
  const hipYaw = yaw(sample(24).sub(sample(23)))
  const local = chest.clone().applyAxisAngle(up,-shoulderYaw)
  const contactHip = midpoint(contact,23,24)
  const contactHead = midpoint(contact,7,8)
  const legs = [-1,1].map((s,i)=>{
    const h = sample(23+i), knee = sample(25+i), foot = sample(27+i)
    const pole = knee.clone().sub(h.clone().lerp(foot,.5)).normalize()
    return {foot, pole, yaw:Math.atan2(-(sample(31+i).x-foot.x),-(sample(31+i).z-foot.z))}
  })
  const armPole = side=>sample(side===1?14:13).sub(sample(side===1?12:11)).normalize()
  const recovery = swing ? 1 - smooth(age,.36,.73) : 1
  return {
    index, clip, recovery,
    hip, shoulderYaw, hipYaw,
    lean:clamp(Math.atan2(local.z,local.y),-1.22,.20),
    roll:clamp(-Math.atan2(local.x,local.y),-.48,.48),
    contactHip, contactHead,
    head:midpoint(sample,7,8),
    wrist:sample(16), contactWrist:contact(16),
    free:sample(15), leftPole:armPole(-1), rightPole:armPole(1),
    legs,
    // Head is a child of the neck. Only the torso/hip may move to occlude.
    nearContact:1-smooth(Math.abs(index-clip.contact),0,6)
  }
}
