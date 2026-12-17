import * as T from 'three/webgpu'
import type { Part,Take,V3 } from '../model.ts'
import { drumRoute,tackleRoute } from '../props/cables.ts'
import { sides,turn,yaw } from '../props/rig.ts'
import { blockShank,cordRadius,drumLead,looseCable,returnHeight,wheel } from '../props/wire-layout.ts'
import { type Build,front } from './craft.ts'
import { drive,layer,movingLayer,strand } from './detail.ts'
import { faces,machined } from './hoist.ts'
import { reelTwist } from './toy.ts'
import { ribbonEnds } from './wish.ts'

const pi=Math.PI,tau=2*pi
const first=-3.82*tau
const lead=80,crown=80,turns=456
const blank=(n:number)=>Array.from({length:n+1},()=>new T.Vector3())
const up=new T.Vector3(0,1,0)

/** Leave each groove in its own plane until the cord clears the outer
 * flange. Fit the excess to a hanging loop by measuring the actual
 * polyline. Past the bench the bight spreads along the surface. */
function leg(path:T.Vector3[],j:number,a:V3,b:V3,enter:number,leave:number,
             target:number,floor:number,side:number,radius:number,axis?:T.Vector3){
  const [x,y,z]=a,[u,v,w]=b
  const d=Math.hypot(u-x,v-y)
  const span=Math.max(d,1.1*(enter+leave),1e-8)
  const start=enter/span,end=1-leave/span
  const sample=(bow:number)=>{
    let total=0
    for(let i=0;i<=lead;i++){
      const t=i/lead,flare=Math.max(0,Math.min(1,(t-start)/(end-start)))
      const bend=bow*Math.sin(pi*flare)**2
      const base=y+(v-y)*t
      const sag=bend*flare*flare*(1-flare)*6
      const drop=Math.min(sag,Math.max(0,base-floor))
      const q=path[j+i].set(x+(u-x)*t+side*(sag-drop+(side<0?.46:.24)*bend),base-drop,
        z+(w-z)*flare+(side===0?-.69:side<0?-.43:.59)*bend)
      if(axis&&t>start&&t<1){
        const reach=Math.hypot(q.x-u,q.y-v,q.z-w)/radius
        const height=axis.x*(q.x-u)+axis.y*(q.y-v)+axis.z*(q.z-w)
        if(reach<7)q.addScaledVector(axis,Math.max(0,radius*Math.min(.58*reach,1.3,(7-reach)*.65)-height))
      }
      if(i)total+=q.distanceTo(path[j+i-1])
    }
    return total
  }
  if(sample(0)>=target-1e-7)return
  let lo=0,hi=target*1.65
  for(let i=0;i<20;i++){
    const mid=(lo+hi)*.5
    if(sample(mid)<target)lo=mid
    else hi=mid
  }
  sample((lo+hi)*.5)
}

/** A continuous helix begins at the same point on the rotating barrel
 * and ends at the instantaneous tangent. Preserve a little more than
 * half a turn under the retaining collar at full payout. */
export function winding(p:Part){
  const r=wheel(p),radius=cordRadius(p)
  const path=blank(turns+lead)
  return (a:V3,spin:number,axis?:T.Vector3,floor=radius-p.pos[1])=>{
    const route=drumRoute(p,a,spin)
    const wrap=route.angle-spin-first
    for(let i=0;i<turns;i++){
      const theta=first+wrap*i/turns
      path[i].set(-r*Math.cos(theta+spin),p.height-r*Math.sin(theta+spin),drumLead(p,theta))
    }
    const length=p.length+r*(spin-route.angle)
    leg(path,turns,route.start,a,0,0,length,floor,-1,radius,axis)
    return {path,wrap,route}
  }
}

export function reeve(p:Part){
  const r=wheel(p),radius=cordRadius(p),h=p.height
  const path=blank(3*lead+2*crown)
  const clear=Math.sqrt((p.width*.5+radius)**2-r*r)
  return (a:V3,b:V3,axis?:T.Vector3,floor=radius-p.pos[1],shank=0)=>{
    const route=tackleRoute(p,a,b,shank)
    const {left,lower,peg,from,to,last,topArc,bottomArc,fall,rise,angle,out}=route
    const excess=Math.max(0,p.length-route.length)/(left.length+rise+fall||1)
    leg(path,0,left.contact,a,clear,0,left.length*(1+excess),floor,-1,radius,axis)
    for(let i=0;i<lead/2;i++){
      const tmp=path[i]
      path[i]=path[lead-i]
      path[lead-i]=tmp
    }
    for(let i=1;i<crown;i++){
      const top=left.angle-i*topArc/(r*crown),bottom=angle+pi+i*bottomArc/(r*crown)
      path[lead+i].set(r*Math.cos(top),h+r*Math.sin(top),0)
      path[2*lead+crown+i].set(lower[0]+r*Math.cos(bottom),lower[1]+r*Math.sin(bottom),lower[2])
    }
    leg(path,lead+crown,from,to,clear,clear,fall*(1+excess),floor,0,radius)
    leg(path,2*(lead+crown),last,peg,clear,0,rise*(1+excess),floor,1,radius)
    return {path,route,head:left.length/r+left.angle,tail:rise/r+out}
  }
}

function terminal(g:T.Group,r:number){
  const socket=layer(g,b=>b.turn([[0,0],[1.22*r,0],[1.36*r,.19*r],[1.36*r,2.7*r],
    [1.13*r,3*r],[r,3*r],[r,0]],'brass',32))
  const tangent=new T.Vector3()
  return (eye:T.Vector3,next:T.Vector3)=>{
    socket.position.copy(eye)
    tangent.subVectors(next,eye)
    socket.quaternion.setFromUnitVectors(up,tangent.lengthSq()?tangent.normalize():up)
  }
}
function guide(g:T.Group,groups:Map<string,T.Group>,part:Part){
  const e=part.ends?.[0]
  if(!e||e.local[0]||e.local[2]||e.local[1]<=0)return
  const end=groups.get(e.part+':'+e.body)
  return end&&up.clone().applyQuaternion(end.quaternion).applyQuaternion(g.quaternion.clone().invert())
}

/** Fixed dead end. The small crimp seats into the barrel and turns
 * with the same local datum as the start of the helical winding. */
export function crimp(b:Build,p:Part){
  const r=cordRadius(p)
  b.at([0,0,drumLead(p,first)],turn(first+pi),()=>b.at([wheel(p),0,0],undefined,()=>{
    b.turn([[0,-1.62*r],[.89*r,-1.62*r],[1.12*r,-1.46*r],[1.12*r,1.27*r],
      [1.05*r,1.44*r],[0,1.44*r]],'bronze',36)
  }))
}

export function playDrum(g:T.Group,p:Part){
  const radius=cordRadius(p),solve=winding(p)
  const eye=terminal(g,radius),count=turns+lead,line=strand(g,'scarlet',count,10)
  let cached:Take|undefined,twist:((t:number)=>number)|undefined
  drive(g,p,(part,groups,take,t)=>{
    if(cached!==take){
      const key=part.id+':0'
      cached=take
      twist=take&&take.keys.includes(key)?reelTwist(take,key):undefined
    }
    const [a]=ribbonEnds(g,groups,part),spin=twist?.(t)??0
    if(!groups.size||!part.ends?.[0])a.fromArray(looseCable(part,0,spin))
    const {path}=solve(a.toArray(),spin,guide(g,groups,part),radius-g.position.y)
    line(radius,(v,t)=>v.copy(path[Math.round(count*t)]))
    eye(a,path[count-1])
  })
}

export function playTackle(g:T.Group,p:Part){
  const w=p.width,radius=cordRadius(p),solve=reeve(p)
  const head=movingLayer(g,b=>faces(b,p)),tail=movingLayer(g,b=>faces(b,p))
  head.position.y=p.height
  const block=movingLayer(g,b=>{
    machined(b,p)
    // The clevis pins must clear a flat load (in particular the lift
    // deck). Only the foot of the stud meets the attachment plane.
    const h=returnHeight(p)-.064*w,z=.187*w
    b.at([0,-returnHeight(p),0],undefined,()=>b.turn([[0,0],[.041*w,0],
      [.044*w,.004*w],[.044*w,.009*w],[.031*w,.015*w],[.031*w,.027*w],[0,.027*w]],'bronze',44))
    b.at([0,0,0],front,()=>b.cylinder(.059*w,2*.162*w,[0,0,0],'satin',48))
    b.box([.118*w,.074*w,.324*w],[0,-h,0],'brass',.011*w)
    for(const s of sides)b.at([0,0,s*z],yaw(s<0?pi:0),()=>{
      b.box([.122*w,h+.094*w,.05*w],[0,-h*.5,0],'bronze',.016*w)
      for(const y of [0,-h]){
        b.at([0,y,.025*w],front,()=>b.cylinder(.046*w,.013*w,[0,.0065*w,0],'brass',36))
        b.screw([0,y,.038*w],.031*w,front,'satin')
      }
    })
  })
  const stem=movingLayer(g,b=>b.cylinder(.001,.01,[0,.005,0],'satin',36))
  const swivel=movingLayer(g,b=>b.ball(.001,[0,0,0],'bronze',36))
  const eye=terminal(g,radius),count=3*lead+2*crown,line=strand(g,'scarlet',count,10)
  let start=0,end=0
  drive(g,p,(part,groups,take)=>{
    const eyes=ribbonEnds(g,groups,part)
    eyes.forEach((v,i)=>{
      if(!groups.size||!part.ends?.[i])v.fromArray(looseCable(part,i))
    })
    const hook=part.ends?.[1]
    const load=hook?groups.get(hook.part+':'+hook.body)?.userData.tow:undefined
    const shank=blockShank(part,load)
    stem.visible=swivel.visible=shank>0
    if(shank){
      const size=Math.min(.025*w,.049*load.length)
      stem.position.copy(eyes[1])
      stem.scale.set(size*1000,shank*100,size*1000)
      swivel.position.copy(eyes[1])
      swivel.scale.setScalar(1000*Math.max(.032*load.length,1.53*size))
    }
    const {path,route,head:a,tail:b}=solve(eyes[0].toArray(),eyes[1].toArray(),
      guide(g,groups,part),radius-g.position.y,shank)
    if(!take){start=a;end=b}
    head.rotation.z=a-start
    tail.rotation.z=b-end
    block.position.fromArray(route.lower)
    tail.position.copy(block.position)
    line(radius,(v,t)=>v.copy(path[Math.round(count*t)]))
    eye(eyes[0],path[1])
  })
}
