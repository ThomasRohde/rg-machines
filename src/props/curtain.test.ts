import { expect, it } from 'vitest'
import { Mesh, Vector3 } from 'three/webgpu'
import { cordSides,divisions } from '../art/cable-curve'
import { retainPalette } from '../art/materials'
import { Sculpture } from '../viewport/sculpture'
import type { Machine, Part, Take } from '../model'
import { machine, part } from '../collection/tools'
import { curtain } from '../collection/curtain'
import { timeline } from '../cinema/timeline'
import { playbackCues } from '../cinema/sound'
import { cues, synthesize } from '../cinema/voices'
import { checkedTake, filmPoses, machineFrom, openFile, takeFile } from '../documents/format'
import { openMounts, placementProblem } from '../documents/placement'
import { simulate } from '../physics/simulate'
import { reach, terminal } from './power-layout'
import { powerAt } from './power-recording'

const get=(d:Machine,id:string)=>d.parts.find(p=>p.id===id)!
const mark=(t:Take,id:string)=>t.hits.find(h=>h.type==='signal' && h.a===id)?.t
const at=(t:Take,key:string,s:number,n:number)=>{
  const i=t.keys.indexOf(key)
  if(i<0)throw Error('Missing '+key)
  return t.samples[(Math.round(s*t.fps)*t.keys.length+i)*7+n]
}
async function run(doc:Machine){
  expect(placementProblem(doc.parts,undefined,doc.space)).toBeUndefined()
  const t=await simulate(machineFrom(doc))
  return checkedTake(t,t.samples)
}
function light(p:Part,flip=false,energy=48){
  const cell=part('battery','battery',[-.545,0,0],{tune:{energy}})
  const parts=[cell,p]
  for(const i of [0,1]){
    const lead=part('lead','wire'+i,[0,0,0],{ends:[terminal(cell,i),terminal(p,flip?1-i:i)]})
    lead.length=reach(lead,parts)!+.036
    parts.push(lead)
  }
  return machine('Stage',parts,2.4,'room')
}
it('raises a light car, balances equal masses and reverses the drive with a heavier car',async()=>{
  for(const [weight,start,y] of [[134,0,.451],[92,50,.239],[48,100,.027]]){
    const lift=part('lift','lift',[0,0,0],{yaw:.61,tune:{weight,start}})
    const t=await run(machine('Up and down',[lift],3))
    expect(at(t,'lift:0',3,1)).toBeCloseTo(y,3)
    expect(!!mark(t,'lift')).toBe(weight!==92)
    for(let i=0;i<180;i++){
      const sum=at(t,'lift:0',i/60,1)+at(t,'lift:1',i/60,1)
      expect(sum).toBeCloseTo(.503,2)
    }
  }
})
it('reverses a loaded lift and carries an unattached eraser by stage friction',async()=>{
  for(const lightLoad of [true,false]){
    const lift=part('lift','lift',[-.27,0,0],{tune:{start:50}})
    const box=part('weight','cargo',[-.27,.2483,0],{
      mass:lightLoad?.024:.082,length:.047,width:.037,height:.039,
    })
    const stage=part('stage','show',[.201,0,0],{tune:{speed:lightLoad?12:0}})
    const eraser=part('eraser','rubber',[.281,.0652,0],{yaw:Math.PI*.333})
    const t=await run(machine('Load test',[lift,box,stage,eraser],3))
    const floor=at(t,'lift:0',3,1)
    expect(floor).toBeCloseTo(lightLoad?.451:.027,3)
    expect(at(t,'cargo:0',3,1)).toBeCloseTo(floor+.009+box.height*.5,3)
    if(lightLoad){
      expect(at(t,'rubber:0',1.25,2)).toBeLessThan(-.07)
      expect(at(t,'rubber:0',2.5,0)).toBeLessThan(.14)
    }else{
      expect(at(t,'rubber:0',2.5,0)).toBeCloseTo(.281,3)
      expect(at(t,'rubber:0',2.5,2)).toBeCloseTo(0,3)
    }
  }
})
it('brings the bridge and clapper down from their real hinge angles and needs a load to open a hatch',async()=>{
  for(const raised of [true,false]){
    const bridge=part('drawbridge','span',[-.47,0,0],{yaw:-.52,tune:{raise:raised?36:0}})
    const slate=part('clapper','slate',[0,0,0],{yaw:.68,tune:{raise:raised?38:0}})
    const hatch=part('trapdoor','hatch',[.47,0,0])
    const parts=[bridge,slate,hatch]
    if(raised)parts.push(part('marble','ball',[.487,.179,0],{mass:.128}))
    const take=await run(machine('Opening night',parts,1.8))
    for(const id of ['span','slate','hatch']){
      expect(!!mark(take,id)).toBe(raised)
      if(raised)expect(mark(take,id)).toBeLessThan(.45)
    }
    expect(Math.abs(at(take,'hatch:0',1,5))).toBeCloseTo(raised?.722:0,1)
    if(raised)expect(cues(take).some(c=>c.signal==='clapper')).toBe(true)
  }
})
it('brakes an empty trolley, rolls a free car to the lower station and rejects unsafe clearances',async()=>{
  for(const load of [0,39]){
    const p=part('trolley','car',[0,0,0],{yaw:Math.PI*.5,tune:{load}})
    const t=await run(machine('In transit',[p],2.7,'room'))
    expect(at(t,'car:0',2.7,2)).toBeCloseTo((load?1:-1)*p.length*.5,3)
    expect(at(t,'car:0',2.7,1)).toBeCloseTo(p.height+(load?.283:0),3)
    expect(!!mark(t,'car')).toBe(!load)
  }
  for(const p of [part('trolley','car',[0,0,0],{tune:{fall:1000}}),
    part('disco','ball',[0,0,0],{length:.536,height:.172}),
    part('spotlight','lamp',[0,0,0],{height:.159,length:.256}),
    part('trapdoor','trap',[0,0,0],{height:.118})]){
    expect(placementProblem([p])).toBeTruthy()
  }
})
it('limits stage travel to the winding and lets the mirrored ball coast on its own inertia',async()=>{
  for(const active of [true,false]){
    const p=part('stage','table',[-.32,0,0],{tune:{turns:active?1:0}})
    const globe=part('disco','ball',[.32,0,0],{tune:{speed:active?-41:0}})
    const t=await run(machine('Dance floor',[p,globe],6.5))
    const speed=(key:string,j:number)=>2*Math.acos(Math.min(1,Math.abs(
      at(t,key,j,4)*at(t,key,j+.1,4)+at(t,key,j,6)*at(t,key,j+.1,6))))/.1
    expect(speed('table:0',1)).toBeCloseTo(active?Math.PI*.4:0,1)
    expect(speed('table:0',6)).toBeCloseTo(0,1)
    expect(speed('ball:0',.1)).toBeCloseTo(active?4.1:0,0)
    if(active)expect(speed('ball:0',4)).toBeLessThan(speed('ball:0',.1))
    for(const id of ['ball','table'])expect(!!mark(t,id)).toBe(active)
  }
})
it('drives the two leading bars in opposite directions and respects terminal polarity',async()=>{
  for(const flip of [true,false]){
    const p=part('curtains','cloth',[0,0,0],{yaw:Math.PI*.5})
    const t=await run(light(p,flip))
    const z=at(t,'cloth:0',2.4,2)
    expect(z).toBeCloseTo(p.length*(flip?.041:.415),2)
    expect(at(t,'cloth:1',2.4,2)).toBeCloseTo(-z,3)
    expect(!!mark(t,'cloth')).toBe(!flip)
  }
})
it('aims a lit lens at the wick and reads its level from the recording in either scrub direction',async()=>{
  const doc=curtain(),p=get(doc,'spot'),c=get(doc,'candle')
  const dx=c.pos[0]-p.pos[0],dz=c.pos[2]-p.pos[2],dy=c.pos[1]+c.height-p.pos[1]-p.height
  const angle=p.tune!.tilt*Math.PI/180
  const dot=(Math.cos(p.yaw)*dx-Math.sin(p.yaw)*dz)*Math.cos(angle)-dy*Math.sin(angle)
  expect(dot/Math.hypot(dx,dy,dz)).toBeGreaterThan(.999)
  for(const output of [0,87]){
    const lamp=part('spotlight','light',[0,0,0],{tune:{output}})
    const t=await run(light(lamp))
    expect(!!mark(t,'light')).toBe(!!output)
    expect(powerAt(t,'light',1.8)).toBeCloseTo(output*.01,2)
    expect(powerAt(t,'light',0)).toBe(0)
    expect(powerAt(t,'light',.5)).toBeCloseTo(output*.01,2)
  }
})
it('sounds the flap stop on the same recorded tick as the film, including between preview frames',async()=>{
  const doc=light(part('sign','word',[0,0,0],{message:'ACTION!',tune:{speed:4.5}}))
  const preview=await simulate(machineFrom(doc))
  const saved=await openFile(await takeFile(preview)) as Take
  const dense=filmPoses(preview)
  const clicks=(t:Take)=>playbackCues(t).filter(c=>c.signal==='sign').map(c=>c.start)
  expect(preview.fps).toBe(60)
  expect(dense.fps).toBe(240)
  expect(clicks(preview)).toEqual(clicks(dense))
  const full=clicks(dense),portable=clicks(saved)
  expect(full).toHaveLength(7)
  expect(portable).toHaveLength(7)
  expect(portable).toEqual(cues(saved).filter(c=>c.signal==='sign').map(c=>c.start))
  const lag=full.map((t,i)=>Math.round((portable[i]-t)*240))
  expect(Math.min(...lag)).toBeGreaterThanOrEqual(0)
  expect(Math.max(...lag)).toBeGreaterThan(0)
  expect(Math.max(...lag)).toBeLessThan(4)
})

it('flips a rotated sign in sequence, clicks once per arriving flap, and stops when the battery runs out',async()=>{
  const sign=part('sign','word',[0,0,0],{message:'ONE! 42',yaw:-1.43})
  for(const energy of [48,.21,0]){
    const t=await run(light(sign,false,energy))
    const flips=cues(t).filter(c=>c.signal==='sign')
    expect(!!mark(t,'word')).toBe(energy===48)
    if(energy===48){
      expect(flips).toHaveLength(7)
      for(let i=1;i<7;i++)expect(flips[i].start).toBeGreaterThan(flips[i-1].start)
      const copy=await openFile(await takeFile(t)) as Take
      expect(get(copy.machine,'word').message).toBe('ONE! 42')
      const audio=cues(copy).filter(c=>c.signal==='sign')
      expect(audio).toEqual(flips)
      expect(synthesize(audio[3],48000)).toEqual(synthesize(flips[3],48000))
    }else{
      expect(flips.length).toBeLessThan(7)
      if(!energy)expect(flips).toHaveLength(0)
    }
  }
  for(const message of ['',undefined,'abcdefgh','   ','NAME<1','TOO LONG','ø']){
    expect(()=>machineFrom(light({...sign,message}))).toThrow(/sign/)
  }
})
// Sample the rendered strand against the guides. Its endpoints can
// both be above the board even when the slack loop cuts through it.
function checkRibbon(t:Take){
  const keep=new Set(['velvet','duck','ribbon','ice','board','lip0','lip1','brake0','brake1'])
  const parts=t.machine.parts.filter(p=>keep.has(p.id))
  const keys=t.keys.filter(k=>keep.has(k.split(':')[0]))
  const slim={...t,keys,samples:t.samples.filter((_,i)=>keys.includes(t.keys[Math.floor(i/7)%t.keys.length]))}
  const blocks=parts.filter(p=>p.kind==='support')
  const release=retainPalette(),rig=new Sculpture()
  try{
    rig.update(parts,[])
    const body=(key:string)=>rig.root.children.find(n=>n.userData.key===key+':0')!
    const line=rig.root.children.find(n=>n.userData.part==='ribbon')!
    const strand=line.children.find(m=>m instanceof Mesh&&m.geometry.attributes.position.count===cordSides*(divisions+1)) as Mesh
    const a=strand.geometry.attributes.position,v=new Vector3()
    const d=get(t.machine,'ice').length
    let gap=1,clear=1,ring=1
    for(let i=0;i<=t.duration*t.fps;i++){
      if(i&&i<7.6*t.fps)continue
      rig.sample(slim,i/t.fps)
      rig.root.updateMatrixWorld(true)
      const inv=body('ice').matrixWorld.clone().invert()
      const cold=()=>{
        // Rounded cube with 11% corner radius.
        v.applyMatrix4(inv)
        return Math.hypot(...v.toArray().map(x=>Math.max(0,Math.abs(x)-d*.39)))-d*.11
      }
      for(let j=0;j<a.count;j++){
        v.fromBufferAttribute(a,j).applyMatrix4(strand.matrixWorld)
        for(const p of blocks){
          gap=Math.min(gap,Math.max(Math.abs(v.x-p.pos[0])-p.length*.5,
            v.y-p.pos[1]-p.height,Math.abs(v.z-p.pos[2])-p.width*.5))
        }
        clear=Math.min(clear,cold())
      }
      const duck=body('duck')
      if(duck.position.x<1.88)continue
      for(const m of duck.children)if(m instanceof Mesh&&m.material.name==='brass'){
        const b=m.geometry.attributes.position
        for(let j=0;j<b.count;j++)if(b.getX(j)>.044){
          v.fromBufferAttribute(b,j).applyMatrix4(m.matrixWorld)
          ring=Math.min(ring,cold())
        }
      }
    }
    expect(gap).toBeGreaterThan(.0002)
    expect(clear).toBeGreaterThan(.003)
    expect(ring).toBeGreaterThan(.002)
    expect(ring).toBeLessThan(.006)
  }finally{rig.dispose();release()}
}

it('connects the ride, score, water pulley, stage, ice and final breath through real events',async()=>{
  const doc=curtain()
  expect(openMounts(doc)).toEqual([])
  const t=await run(doc)
  checkRibbon(t)
  const chain=['hatch','car','start','drive','gear','pull','haul','can','cork','relay',
    'spot','velvet','ribbon','duck','encore','ice','pump','reed','candle']
  const times=chain.map(id=>mark(t,id)!)
  expect(times.every(Number.isFinite)).toBe(true)
  expect(times).toEqual([...times].sort((a,b)=>a-b))
  expect(mark(t,'candle')).toBe(mark(t,'pump'))
  expect(mark(t,'candle')).toBeCloseTo(11.375,3)
  expect(t.hits.filter(h=>h.type==='signal' && h.a==='score')).toHaveLength(17)
  expect(cues(t).filter(c=>c.signal==='sign')).toHaveLength(7)
  expect(t.water!.initial).toBeCloseTo(.001879,6)
  expect(t.water!.spilled).toBe(0)
  expect(powerAt(t,'spot',11)).toBeGreaterThan(.6)
  expect(powerAt(t,'spot',7)).toBe(0)
  const cuts=timeline(t)
  expect(cuts.map(c=>c.kind)).toEqual(['book','trapdoor','trolley','musicbox','spur','wateringcan',
    'cork','curtains','duck','bellows','candle'])
  expect(cuts.at(-1)!.end).toBe(t.duration)
  expect(cuts.every((c,i)=>!i||c.t===cuts[i-1].end)).toBe(true)
},30000)
it('keeps the tune going when the gear, pour or final tow fails and never adds a scripted ending',async()=>{
  for(const id of ['go','gear','can','ribbon','ice']){
    const d=curtain()
    if(id==='gear')get(d,id).tune!.engaged=0
    else if(id==='can')get(d,id).tune!.fill=0
    else d.parts=d.parts.filter(p=>p.id!==id)
    const t=await run(d)
    expect(t.hits.filter(h=>h.type==='signal' && h.a==='score')).toHaveLength(17)
    expect(!!mark(t,'encore')).toBe(id==='ice'||id==='ribbon')
    expect(mark(t,'candle')).toBeUndefined()
    expect(timeline(t).some(c=>c.kind==='candle')).toBe(false)
  }
},75000)
