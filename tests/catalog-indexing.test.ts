import { expect,it } from 'vitest'
import {Vector3,Triangle} from 'three/webgpu'
import type {Part,Take,V3} from '../src/model'
import { machine,part } from '../src/collection/tools'
import { clockmaker } from '../src/collection/clock'
import { localPoint } from '../src/props/rig'
import { beak,clickAngle,cutBlank,deadbeat,drivePin,indexingStar,laceWheel,palletEdges,raceway,
  ratchetProfile,rotatePair,starPath,toeAt,type Pair } from '../src/props/indexing'
import { inputPort,quarter,shaft,tau } from '../src/props/gearing'
import { cues } from '../src/cinema/voices'
import { direct } from '../src/cinema/director'
import { project } from '../src/cinema/framing'
import { poses } from './catalog-rigging'
import { watertight } from './catalog-solids'
import { replay } from './catalog-check'

function bench(p:Part,wind:number){
  const [x,h,z]=inputPort(p)
  const geneva=p.kind==='geneva'
  const lift=Math.max(0,h-.368)
  const motor=part('clockmotor','power',localPoint(p,geneva?[x-.25,0,z-.016]:[x,lift,z-.183]),
    {yaw:p.yaw,height:geneva?h+.141:h-lift,tune:{wind}})
  p.ends=[shaft(motor),null]
  return machine('A click at a time',[motor,p],2)
}

function movement(take:Take,p:Part) {
  const phase=[0,0],up=p.kind==='geneva'
  const points:number[][]=[]
  let drift=0
  for(let i=0;i<=Math.round(take.fps*take.duration);i++){
    const {at}=poses(take,p,i)
    points.push(phase.map((last,j)=>{
      const {rotation:q,position}=at(p.id+':'+j)
      const t=2*Math.atan2(up?q.y:q.z,q.w)
      drift=Math.max(drift,position.distanceTo(poses(take,p,0).at(p.id+':'+j).position))
      return phase[j]=last+Math.atan2(Math.sin(t-last),Math.cos(t-last))
    }))
  }
  expect(drift).toBeLessThan(1e-6)
  return points
}

function margins(t:Take,p:Part,targets:V3[]){
  for(const aspect of [16/9,9/16]){
    let margin=1
    for(let i=0;i<=t.duration*t.fps;i+=4){
      const view=direct(t,i/t.fps,aspect)
      for(const q of targets){
        const {x,y}=project(view,localPoint(p,q),aspect)
        margin=Math.min(margin,x,y,1-x,1-y)
      }
    }
    expect(margin).toBeGreaterThan(.03)
  }
}

it('closes both wheel rims, the toe, pallets, drum and guides',()=>{
  for(const teeth of [10,23,36]){
    const p=part('escapement','p',[0,0,0],{tune:{teeth}})
    for(const kind of ['escapement','ratchet'] as const){
      const s=laceWheel({...p,kind})
      watertight(s)
      expect(new Set(s.indices).size-s.indices.length/6).toBe(-8)
    }
    for(const arc of [...palletEdges(p),beak])watertight(cutBlank(arc,0,.1,.049,'brass'))
  }
  for(const slots of [4,5,6]){
    const p=part('geneva','p',[0,0,0],{length:.062,tune:{slots}})
    watertight(indexingStar(p))
    for(const tag of ['shelf','keeper','rim',...Array.from({length:slots},(_,i)=>'pocket-'+i)])
      watertight(raceway(p,tag)!)
  }
})

it('checks the heel and tip against every ratchet flank through the return',()=>{
  let best=1,most=0
  for(let n=10;n<=36;n++){
    const pitch=tau/n
    // Intersect a ray through the toe with the actual tooth polyline.
    const edge=ratchetProfile(n).slice(-108).map(({a,r})=>rotatePair([r,0],a))
    for(let i=0;i<240;i++)for(const end of beak.slice(1))for(const u of [0,.02,.1,.3,.6,1]){
      const f=i/240
      const pt:Pair=[beak[0][0]*(1-u)+end[0]*u,beak[0][1]*(1-u)+end[1]*u]
      const [x,y]=rotatePair(toeAt(clickAngle(f),pt),-f*pitch)
      for(let j=0;j<edge.length;j++){
        const [a,b]=edge[j],[s,t]=edge[(j+1)%edge.length]
        if(a*y-b*x<0||s*y-t*x>0)continue
        const gap=(1-(a*t-b*s)/(x*(t-b)-y*(s-a)))*Math.hypot(x,y)
        best=Math.min(best,gap)
        if(u===0)most=Math.max(most,gap)
      }
    }
  }
  expect(best).toBeGreaterThan(.00039)
  expect(most).toBeLessThan(.00065)
})

it.each([[1,3,16],[1,-4,10],[0,-4,36]])('seats pawl %i when wound %i turns on %i teeth',async(engaged,wind,teeth)=>{
  const p=part('ratchet','p',[0,0,0],{yaw:.37,tune:{engaged,teeth}})
  const {take}=await replay(bench(p,wind),t=>{
    const states=movement(t,p)
    let error=0
    for(const [a,b] of states)error=Math.max(error,Math.abs(b-(engaged?clickAngle(a*teeth/tau):0)))
    expect(error).toBeLessThan(1e-5)
    const turns=states.at(-1)![0],count=engaged?Math.floor(turns*teeth/tau+1e-5):0
    if(!engaged)expect(turns).toBeLessThan(-tau)
    else if(wind<0)expect(Math.abs(turns)).toBeLessThan(.00001)
    else expect(count).toBeGreaterThan(16)
    expect(t.hits.filter(h=>h.type==='signal'&&h.a===p.id)).toHaveLength(count)
    expect(cues(t).filter(c=>c.signal==='ratchet')).toHaveLength(count)
  })
  const {length:d,height:h}=p
  margins(take,p,[[-.5*d,h+d*.87,.18*d],[.5*d,h,0],[0,h-.5*d,0]])
})

function palletGap(p:Part){
  const {pins,pallets,r,h,pin}=deadbeat(p.tune!.teeth)
  const edges=palletEdges(p)
  return (wheel:number,anchor:number)=>{
    let min=1
    for(const a of pins){
      const [x,y]=rotatePair([r*Math.cos(a+wheel),r*Math.sin(a+wheel)-h],-anchor)
      const d=Math.hypot(x,y)
      for(const [j,{inside,outside}] of pallets.entries()){
        if(d>outside+pin+.003||d<inside-pin-.003)continue
        min=Math.min(min,distance(edges[j],x,y)-pin)
      }
    }
    return min
  }
}

it.each([[10,71],[20,301],[26,71],[30,114],[36,454]])('alternates locks on %i pins with a %i mm pendulum',async(teeth,swing)=>{
  const p=part('escapement','p',[0,0,0],{yaw:.24,height:Math.max(.252,swing*.001),tune:{teeth,swing}})
  const separation=palletGap(p)
  const {take}=await replay(bench(p,4),t=>{
    const states=movement(t,p)
    let gap=1
    const steps=t.fps===60?24:6
    for(let i=0;i<states.length-1;i++){
      const [a,b]=states[i],[x,y]=states[i+1]
      for(let j=0;j<steps;j++){
        const f=j/steps
        gap=Math.min(gap,separation(a+(x-a)*f,b+(y-b)*f))
      }
    }
    expect(gap).toBeGreaterThan(.0003)
    expect(gap).toBeLessThan(.0004)
  })
  const states=movement(take,p)
  const ticks=take.hits.filter(h=>h.type==='signal'&&h.a===p.id)
  expect(ticks.length).toBeGreaterThanOrEqual(3)
  for(const [i,tick] of ticks.entries()){
    const [a,b]=states[Math.round(tick.t*take.fps)]
    expect(a).toBeCloseTo((i+1)*Math.PI/teeth,4)
    if(i>0)expect(Math.sign(b)).toBe(i%2?-1:1)
  }
  const {length:d,height:h}=p
  margins(take,p,[[0,h+.89*d,0],[0,h-.48*d,0],[0,h+.605*d-swing*.001,.31*d]])
})

function distance(edge:Pair[],x:number,y:number){
  let min=Infinity
  for(let i=0;i<edge.length;i++){
    const [p,q]=edge[i],[s,t]=edge[(i+1)%edge.length],m=s-p,h=t-q
    const f=Math.min(1,Math.max(0,((x-p)*m+(y-q)*h)/(m*m+h*h)))
    min=Math.min(min,(x-p-f*m)**2+(y-q-f*h)**2)
  }
  return Math.sqrt(min)
}

function pinGap(edge:Pair[],a:number,b:number,n:number){
  const [u,v]=drivePin(a,b,n)
  return distance(edge,...rotatePair([u-1,v],-b))-.023
}

it.each([[4,4],[5,-4],[6,5]])('keeps the pin clear of all %i slots at %i turns of wind',async(slots,wind)=>{
  const p=part('geneva','p',[0,0,0],{yaw:.31,tune:{slots}})
  const edge=starPath(slots)
  const {take}=await replay(bench(p,wind),t=>{
    const states=movement(t,p)
    let gap=1,error=0
    for(let i=0;i<states.length-1;i++){
      const [a,b]=states[i],[x,y]=states[i+1]
      error=Math.max(error,Math.abs(b-quarter(a,slots).position))
      // Include in-between poses on the original 60 Hz preview.
      for(const f of [0,.25,.5,.75])gap=Math.min(gap,pinGap(edge,a+(x-a)*f,b+(y-b)*f,slots))
    }
    expect(error).toBeLessThan(1e-6)
    expect(gap).toBeGreaterThan(.0014)
    expect(gap).toBeLessThan(.0016)
    expect(Math.sign(states.at(-1)![1])).toBe(-Math.sign(wind))
  })
  const states=movement(take,p),events=take.hits.filter(h=>h.type==='signal'&&h.a===p.id)
  expect(events.length).toBeGreaterThanOrEqual(1)
  for(const [i,event] of events.entries()){
    const [a,b]=states[Math.round(event.t*take.fps)]
    expect(quarter(a,slots).ratio).toBeCloseTo(0,4)
    expect(b).toBeCloseTo(-Math.sign(wind)*(i+1)*tau/slots,5)
  }
})

it('removes the pin entirely in freewheel mode',async()=>{
  const p=part('geneva','p',[0,0,0],{tune:{engaged:0}})
  const {take}=await replay(bench(p,5))
  const states=movement(take,p)
  expect(Math.max(...states.map(s=>Math.abs(s[1])))).toBeLessThan(.0001)
  expect(states.at(-1)![0]).toBeGreaterThan(6)
  expect(take.hits.some(h=>h.a===p.id&&h.type==='signal')).toBe(false)
})

it('carries four marbles against the cut pockets before all four land inside the mug',async()=>{
  const {take}=await replay(clockmaker())
  const p=take.machine.parts.find(p=>p.kind==='geneva')!
  const balls=take.machine.parts.filter(p=>p.kind==='marble')
  const near=new Vector3()
  const mesh=['shelf','rim','keeper','pocket-0','pocket-1','pocket-2','pocket-3'].map(tag=>{
    const {vertices:v,indices:k}=raceway(p,tag)!
    const point=(i:number)=>new Vector3().fromArray(v,k[i]*3)
    const faces:Triangle[]=[]
    for(let i=0;i<k.length;i+=3)faces.push(new Triangle(point(i),point(i+1),point(i+2)))
    return {moving:tag.startsWith('pocket'),faces}
  })
  let worst=1
  const mug=take.machine.parts.find(p=>p.kind==='mug')!
  for(let i=0;i<=Math.round(take.fps*take.duration);i++){
    const {at}=poses(take,p,i)
    const tray=at(p.id+':1')
    const inv=tray.rotation.invert()
    for(const ball of balls){
      const q=at(ball.id+':0').position
      if(i===take.fps*take.duration){
        const {x,y,z}=q.sub(at(mug.id+':0').position)
        expect(Math.hypot(x,z)+ball.length*.5).toBeLessThan(mug.length*.5)
        expect(y).toBeLessThan(mug.height*.5)
      }else if(Math.abs(q.y-p.height)<p.length*.3){
        const local=q.clone().sub(tray.position).applyQuaternion(inv)
        for(const {moving,faces} of mesh){
          const c=moving?local:q
          for(const tri of faces){
            tri.closestPointToPoint(c,near)
            worst=Math.min(worst,c.distanceTo(near)-ball.length*.5)
          }
        }
      }
    }
  }
  expect(worst).toBeGreaterThan(-.000041)
  expect(worst).toBeLessThan(1e-5)
  expect(cues(take).filter(c=>c.signal==='geneva')).toHaveLength(4)
  const last=direct(take,take.duration-.1,16/9)
  const wheel=take.machine.parts.find(p=>p.kind==='flywheel')!
  expect(Math.hypot(...last.target.map((x,i)=>x-localPoint(wheel,inputPort(wheel))[i]))).toBeLessThan(.06)
},45000)
