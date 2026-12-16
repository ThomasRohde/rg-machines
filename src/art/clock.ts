import * as T from 'three/webgpu'
import type { BodySpec, Part, Take, V3 } from '../model.ts'
import { sides } from '../props/rig.ts'
import { driveAxis, inputPort, tau } from '../props/gearing.ts'
import { journal, toothed } from '../props/teeth.ts'
import { axialTool } from '../props/rotary.ts'
import { connectingRod,followerWheel,rotaryStock } from './rotary.ts'
import { springMotor, transmissionStock } from './gears.ts'
import { indexingPin,indexingStock,innerClick } from './indexing.ts'
import { Build } from './craft.ts'
import { drive, layer, ring } from './detail.ts'
import { ribbonEnds } from './wish.ts'
import type { Surface } from './materials.ts'

const pi=Math.PI,zero:V3=[0,0,0]
export function drawClock(b:Build,p:Part,body:BodySpec){
  if(axialTool(p))return rotaryStock(b,p,body)
  if(p.kind==='clockmotor')return springMotor(b,p,body)
  if(toothed(p))return transmissionStock(b,p,body)
  return indexingStock(b,p,body)
}

const yAxis=new T.Vector3(0,1,0)
function connect(g:T.Group,diameter:number,m:Surface) {
  const rod=layer(g,b=>{
    b.cylinder(diameter*.5,1,zero,m,20)
    b.box([diameter*.21,1,diameter*.12],[0,0,diameter*.48],'brassRim',0)
  })
  const joints=sides.map(()=>layer(g,b=>b.ball(diameter*.921,zero,'bronze',16)))
  return (a:T.Vector3,b:T.Vector3,visible:boolean,spin=0)=>{
    const delta=b.clone().sub(a),length=delta.length()
    rod.visible=joints[0].visible=joints[1].visible=visible && length>.0001
    if(!rod.visible)return
    rod.position.copy(a).lerp(b,.5)
    rod.scale.y=length
    rod.quaternion.setFromUnitVectors(yAxis,delta.normalize())
    rod.rotateY(spin)
    joints[0].position.copy(a)
    joints[1].position.copy(b)
  }
}

/** Cache true unwrapped travel in a take, so a seek needs no prior frames. */
function barrel(take:Take,p:Part) {
  const i=take.keys.indexOf(p.id+':0')
  const s=Math.sin(p.yaw*.5),c=Math.cos(p.yaw*.5)
  const angle=new Float64Array(Math.round(take.fps*take.duration)+1)
  if(i<0)return angle
  for(let f=1;f<angle.length;f++){
    const j=(f*take.keys.length+i)*7
    const a=2*Math.atan2(take.samples[j+5]*c+take.samples[j+3]*s,take.samples[j+6]*c+take.samples[j+4]*s)
    const prev=angle[f-1]
    angle[f]=prev+Math.atan2(Math.sin(a-prev),Math.cos(a-prev))
  }
  return angle
}

export function playClock(g:T.Group,p:Part,body:BodySpec){
  if(p.kind==='cam'&&body.motion==='slide')return followerWheel(g,p)
  if(body.motion!=='fixed')return
  const d=p.length,k=p.tune!
  if(p.kind==='clockmotor'){
    const cache=new WeakMap<Take,Float64Array>()
    const hand=layer(g,b=>{
      // A brass bezel carries the pointer clear of both the graduated
      // scale and the rotating key. The scale itself stays on the case.
      ring(b,[0,0,-.013*d],.481*d,.009*d,'bronze',undefined,96)
      b.box([d*.037,d*.119,d*.024],[0,d*.436,0],'scarlet',d*.007)
      b.box([d*.018,d*.036,d*.007],[0,d*.41,d*.013],'parchment',d*.003)
    })
    hand.position.set(0,p.height,d*.085)
    drive(g,p,(_part,_groups,take,t)=>{
      let turns=0
      if(take) {
        if(!cache.has(take))cache.set(take,barrel(take,p))
        const seq=cache.get(take)!
        const at=Math.min(seq.length-1,Math.max(0,t*take.fps))
        const i=Math.floor(at),f=at-i
        turns=(seq[i]*(1-f)+seq[Math.ceil(at)]*f)/tau
      }
      const rest=k.wind?Math.min(1,Math.max(0,1-turns/k.wind)):0
      hand.rotation.z=(.5-rest)*pi*1.63
    })
    return
  }
  const shaft=connect(g,d*.058,'steel')
  const origin=new T.Vector3(...inputPort(p))
  const bar=p.kind==='crank'?connectingRod(g,p):null
  const toe=p.kind==='ratchet'?innerClick(g,p):null
  const stud=p.kind==='geneva'&&k.engaged?indexingPin(g,p):null
  drive(g,p,(part,groups)=>{
    const input=groups.get(p.id+':0')
    const q=input?.quaternion
    const c=Math.cos(part.yaw*.5),s=Math.sin(part.yaw*.5)
    const a=q?2*Math.atan2(p.kind==='geneva'?q.y*c-q.w*s:q.z*c+q.x*s,q.w*c+q.y*s):0
    toe?.(a)
    if(stud){
      const disk=groups.get(p.id+':1')?.quaternion
      stud(a,disk?2*Math.atan2(disk.y*c-disk.w*s,disk.w*c+disk.y*s):0)
    }
    const link=part.ends?.[0]
    const [tip]=ribbonEnds(g,groups,part)
    // The local eyelet denotes the centre of rotation. End a diagonal
    // shaft at the exterior trunnions, not inside a wheel or the dial.
    const host=link&&groups.get(link.part+':'+link.body)
    const source:Part|undefined=host?.userData.rotor
    const end=origin.clone()
    if(host&&source){
      // A motor can drive a neighbouring flywheel in the same plane.
      // Choose the socket in the fixed housing frame. Using the turning
      // rotor here let sub-micron drift flip the shaft through the case.
      const fixed=groups.get(source.id+':base')??host
      const axis=new T.Vector3(...driveAxis(source,1)).applyQuaternion(fixed.quaternion)
        .applyQuaternion(g.quaternion.clone().invert())
      const reach=axis.dot(end.clone().sub(tip))
      const sign=source.kind==='motor'?(reach>.048?1:-1):reach<0?-1:1
      tip.addScaledVector(axis,journal(source,false,sign,d)*sign)
      if(part.kind==='geneva'){
        const side=tip.y<origin.y?-1:1
        end.y+=side*journal(part,true,side,d)
      }else if(toothed(part)||axialTool(part)||part.kind==='ratchet'||part.kind==='escapement'){
        const side=tip.z<origin.z?-1:1
        end.z+=side*journal(part,true,side,d)
      }
    }
    shaft(tip,end,!!host,a)
    if(!bar)return
    const stroke=groups.get(p.id+':1')
    const x=stroke?stroke.position.clone().sub(g.position).applyQuaternion(g.quaternion.clone().invert()).x:d*(k.rod-.5)
    bar(a,x)
  })
}
