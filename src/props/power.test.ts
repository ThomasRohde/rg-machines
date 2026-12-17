import { expect, it } from 'vitest'
import type { Machine, Part, Take } from '../model'
import { cues, synthesize } from '../cinema/voices'
import { curtain } from '../collection/curtain'
import { transfer } from '../../tests/catalog-actuators'
import { power } from '../collection/power'
import { machine, part } from '../collection/tools'
import { Editor } from '../documents/editor'
import { checkedTake, machineFrom, openFile, takeFile } from '../documents/format'
import { connection, openMounts, placementProblem } from '../documents/placement'
import { simulate } from '../physics/simulate'
import { Box3, Vector3, Quaternion } from 'three'
import { bodies } from '../physics/layout'
import { tableBoard } from '../physics/surfaces'
import { eyelets } from './anchors'
import { fabricBounds } from './curtain-layout'
import { shaft } from './gearing'
import { dressLeads, plugRadius } from './lead'
import { reach, terminal, validPin } from './power-layout'
import { Network } from './network'
import { powerAt } from './power-recording'

const get=(m:Machine,id:string)=>m.parts.find(p=>p.id===id)!
const mark=(t:Take,id:string)=>t.hits.find(h=>h.type==='signal' && h.a===id)?.t
const xyz=(t:Take,id:string,i:number,n:number)=>t.samples[(i*t.keys.length+t.keys.indexOf(id+':0'))*7+n]
const angle=(t:Take,id:string,i:number)=>2*Math.atan2(xyz(t,id,i,5),xyz(t,id,i,6))
async function run(doc:Machine){
  expect(placementProblem(doc.parts)).toBeUndefined()
  const t=await simulate(machineFrom(doc))
  return checkedTake(t,t.samples)
}
function link(id:string,parts:Part[],a:Part,i:number,b:Part,j:number){
  const wire=part('lead',id,[0,0,.03],{ends:[terminal(a,i),terminal(b,j)]})
  wire.length=reach(wire,parts)!+.036
  parts.push(wire)
}
function simple(p:Part,k:Record<string,number>={},flip=false,extra:Part[]=[]){
  const pack=part('battery','battery',[-.31,0,0],{tune:k})
  const parts=[pack,p,...extra]
  link('plus',parts,pack,0,p,flip?1:0)
  link('minus',parts,pack,1,p,flip?0:1)
  return machine('sample',parts,1.3)
}
it('solves two independent returns, voltage division and finite energy without a rigid body',async()=>{
  const lamp=part('lamp','lamp',[0,0,0])
  const m=simple(lamp)
  const t=await run(m)
  expect(t.keys).toEqual([])
  expect(t.samples.byteLength).toBe(0)
  const r=m.parts.filter(p=>p.kind==='lead').reduce((n,p)=>n+.022+.059*p.length,0)
  const expected=6/(.78+lamp.tune!.ohms+r)
  expect(powerAt(t,'lamp',.5,1)).toBeCloseTo(expected,3)
  expect(powerAt(t,'lamp',.5,2)).toBeCloseTo(expected*32,3)
  expect(powerAt(t,'battery',1)).toBeCloseTo(1-expected*6/24,4)
  const take=await openFile(await takeFile(t)) as Take
  expect(take.circuit).toEqual(t.circuit)
  const next=part('lamp','second',[.146,0,0])
  m.parts.push(next)
  get(m,'minus').ends![1]=terminal(next,1)
  get(m,'minus').length=.55
  link('jumper',m.parts,lamp,1,next,0)
  const series=await run(m)
  expect(powerAt(series,'second',1,2)).toBeCloseTo(2.96,1)
  expect(powerAt(series,'lamp',1)).toBeLessThan(.25)
  expect(powerAt(series,'lamp',1)).toBe(powerAt(series,'second',1))
  const p=get(m,'battery')
  get(m,'jumper').ends![0]=terminal(p,0)
  get(m,'jumper').length=.624
  link('ground',m.parts,p,1,lamp,1)
  const parallel=await run(m)
  expect(powerAt(parallel,'lamp',1)).toBeGreaterThan(.88)
  expect(powerAt(parallel,'second',1)).toBeGreaterThan(.88)
  expect(powerAt(parallel,'lamp',1,1)+powerAt(parallel,'second',1,1))
    .toBeCloseTo(-powerAt(parallel,'battery',1,1),2)
})

it('isolates open leads and dead packs, and splits a tick when a pack empties',async()=>{
  for(const mode of ['unwired','short','off','empty']){
    const m=simple(part('lamp','lamp',[0,0,0]))
    if(mode==='unwired')get(m,'plus').ends![0]=null
    if(mode==='short')get(m,'plus').length=.021
    if(mode==='empty')get(m,'battery').tune!.energy=0
    if(mode==='off')get(m,'battery').tune!.enabled=0
    const t=await run(m)
    expect(mark(t,'lamp')).toBeUndefined()
    expect(powerAt(t,'plus',1,1)).toBe(0)
    expect(powerAt(t,'battery',1)).toBe(mode==='empty'?0:1)
  }
  const doc=simple(part('lamp','lamp',[0,0,0]),{energy:.1})
  const net=new Network(doc.parts,1/240)
  let spent=0
  for(let i=0;i<240;i++){
    net.step(1/240)
    spent-=net.lines[0].current*6/240
  }
  expect(spent).toBeCloseTo(.1,10)
  expect(net.lines[0].energy).toBe(0)
  expect(net.lines[0].enabled).toBe(false)
  expect(net.lines[1].current).toBe(0)
})

it('a real load closes a normally open pad above the trip weight',async()=>{
  for(const mass of [.008,.154]){
    const lamp=part('lamp','lamp',[.271,0,0])
    const pad=part('pad','plate',[0,0,0])
    const battery=part('battery','bat',[-.213,0,0])
    const parts=[lamp,pad,battery,part('weight','weight',[0,.0392,-.011],{mass,width:.035,length:.034,height:.038})]
    link('plus',parts,battery,0,pad,0)
    link('wire',parts,pad,1,lamp,0)
    link('minus',parts,battery,1,lamp,1)
    const t=await run(machine('Weigh',parts,1.2))
    expect(powerAt(t,'plate',.5)).toBe(mass>.042?1:0)
    expect(mark(t,'plate')).toBe(mark(t,'lamp'))
    expect(powerAt(t,'plate',.5,2)).toBeCloseTo(mass>.042?.011:6,2)
    expect(xyz(t,'plate',0,1)-xyz(t,'plate',48,1)>.006).toBe(mass>.042)
  }
})

it('the plunger extends in its mount frame and retracts when charge runs out',async()=>{
  for(const yaw of [0,Math.PI*.5]){
    const t=await run(simple(part('solenoid','arm',[0,0,0],{yaw}),{energy:.76}))
    const axis=yaw?2:0
    expect((xyz(t,'arm',10,axis)-xyz(t,'arm',0,axis))*(yaw?-1:1)).toBeGreaterThan(.04)
    expect(mark(t,'arm')).toBeLessThan(.04)
    expect(xyz(t,'arm',60,axis)).toBeCloseTo(xyz(t,'arm',0,axis),3)
    expect(powerAt(t,'battery',.4)).toBe(0)
  }
})

it('reversing the leads turns the crank and the connected flywheel the other way',async()=>{
  for(const flip of [true,false]){
    const motor=part('motor','wheel',[0,0,0])
    const wheel=part('flywheel','rim',[.23,0,0],{ends:[shaft(motor),null]})
    const t=await run(simple(motor,{},flip,[wheel]))
    const sign=flip?-1:1
    expect(angle(t,'wheel',14)*sign).toBeGreaterThan(.45)
    expect(angle(t,'rim',14)*sign).toBeGreaterThan(.42)
    expect(powerAt(t,'wheel',.2,1)*sign).toBeGreaterThan(0)
    expect(powerAt(t,'wheel',.2,1)*sign).toBeLessThan(powerAt(t,'wheel',.01,1)*sign)
  }
})
it('opposite poles pull, like poles repel, and a field pulls a steel marble but leaves glass alone',async()=>{
  for(const flip of [true,false]){
    const bar=part('magnet','mobile',[.109,0,-.011])
    const other=part('magnet','other',[0,0,0],{yaw:flip?Math.PI:0})
    const pair=await run(machine('Pair',[bar,other],1.2))
    expect(xyz(pair,'mobile',61,0)>.109).toBe(flip)
    const coil=part('coil','coil',[0,0,0])
    const t=await run(simple(coil,{},flip,[{...bar,pos:[.129,0,-.011]}]))
    expect(xyz(t,'mobile',60,0)>.129).toBe(flip)
    expect(mark(t,'mobile')).toBeLessThan(.12)
  }
  for(const material of ['steel','glass'] as const){
    const t=await run(machine('Attract',[part('magnet','bar',[0,0,0]),
      part('marble','ball',[.098,0,0],{mass:.024,length:.032,material})],1.1))
    expect(xyz(t,'ball',56,0)<.075).toBe(material==='steel')
  }
})

it('only real terminals accept leads, copied circuits are separate and undo restores broken wires',async()=>{
  const lamp=part('lamp','lamp',[0,0,0])
  const m=simple(lamp)
  const wire=get(m,'plus')
  expect(eyelets(lamp).filter(e=>validPin(lamp,e.eye))).toHaveLength(2)
  expect(connection(part('lead','add',[0,0,0]),lamp)?.part.ends![0]).toEqual(terminal(lamp,0))
  const editor=new Editor(machineFrom(m))
  editor.ids=m.parts.map(p=>p.id)
  editor.duplicate([0,0,-.246])
  const copy=editor.selected.find(p=>p.kind==='lamp')!
  for(const p of editor.selected.filter(p=>p.ends)){
    expect(p.ends!.every(e=>e && editor.ids.includes(e.part))).toBe(true)
  }
  editor.select(lamp.id)
  editor.remove()
  const t=await run(editor.doc)
  expect(get(editor.doc,wire.id).ends![1]).toBeNull()
  expect(mark(t,copy.id)).toBeDefined()
  editor.undo()
  expect(mark(await run(editor.doc),'lamp')).toBeDefined()
  wire.ends![1]!.local=[0,0,0]
  expect(()=>machineFrom(m)).toThrow(/terminal/)
  wire.ends![1]=terminal(lamp,1)
  get(m,'battery').tune!.enabled=.5
  expect(()=>machineFrom(m)).toThrow(/Power/)
})

it('holds the first reed electrically and plays a note only while the load passes the second reed',async()=>{
  const doc=power(),t=await run(doc)
  expect(openMounts(doc)).toEqual([])
  expect(mark(t,'bulb')).toBe(mark(t,'relay'))
  expect(mark(t,'winch')).toBeGreaterThan(mark(t,'relay')!)
  expect(mark(t,'haul')).toBeGreaterThan(mark(t,'winch')!)
  expect(xyz(t,'cargo',52,1)).toBeGreaterThan(.088)
  expect(mark(t,'buzz')).toBe(mark(t,'ear'))
  expect(powerAt(t,'bulb',.127)).toBe(0)
  expect(powerAt(t,'bulb',.608)).toBeGreaterThan(.68)
  expect(powerAt(t,'pack',2.2)).toBe(0)
  // The falling magnet back-drives the crank. The empty pack contributes
  // no current, but the motor briefly generates a tiny reverse current.
  expect(powerAt(t,'pack',2.2,1)).toBe(0)
  expect(powerAt(t,'winch',2.2,1)).toBeLessThan(0)
  expect(powerAt(t,'bulb',2.2)).toBeLessThan(.005)
  expect(powerAt(t,'bulb',3)).toBe(0)
  const tones=cues(t).filter(c=>c.signal==='buzzer')
  expect(tones).toHaveLength(1)
  expect(tones[0].start).toBeCloseTo(mark(t,'buzz')!,6)
  expect(tones[0].pitch*440).toBeCloseTo(get(doc,'buzz').tune!.pitch)
  const off=tones[0].start+tones[0].duration
  expect(powerAt(t,'buzz',off-.01)).toBeGreaterThan(.5)
  expect(powerAt(t,'buzz',off)).toBe(0)
  const samples=synthesize(tones[0],48000)
  const copy=await openFile(await takeFile(t)) as Take
  expect(synthesize(cues(copy).find(c=>c.signal==='buzzer')!,48000)).toEqual(samples)
  expect(samples.some(v=>Math.abs(v)>.2)).toBe(true)
  expect(powerAt(copy,'bulb',2.2)).toBe(powerAt(t,'bulb',2.2))
  expect(powerAt(copy,'bulb',.608)).toBe(powerAt(t,'bulb',.608))
  for(const mode of ['unlatched','miss','flat','broken']){
    const m=power()
    if(mode==='unlatched')get(m,'latch').tune!.strength=0
    if(mode==='miss')get(m,'starter').pos[2]+=.08
    if(mode==='flat')get(m,'pack').tune!.energy=2
    if(mode==='broken')get(m,'live').ends![1]=null
    const silent=await run(m)
    expect(mark(silent,'buzz')).toBeUndefined()
    expect(cues(silent).some(c=>c.signal==='buzzer')).toBe(false)
    if(mode==='unlatched'){
      expect(mark(silent,'bulb')).toBeDefined()
      expect(powerAt(silent,'bulb',.3)).toBe(0)
      expect(mark(silent,'haul')).toBeUndefined()
    }
    if(mode==='flat')expect(powerAt(silent,'pack',.815)).toBe(0)
    if(mode==='miss'||mode==='broken')expect(mark(silent,'bulb')).toBeUndefined()
  }
},16000)

it('rejects unknown modules, truncated or unordered readings, counterfeit charge and non-finite numbers',async()=>{
  const t=await run(simple(part('lamp','lamp',[0,0,0])))
  for(const rows of [[0,0,0],[1,0,0,1],[0,0,0,10000,1,0,0,500,2,0,0,501],
    [0,0,0,10000,0,0,0,1],[0,NaN,0,10000],[0,0,0,10000,1,0,0,10001]]){
    const circuit=t.circuit!.map((c,i)=>i?c:{...c,rows})
    expect(()=>checkedTake({...t,circuit},t.samples)).toThrow(/circuit/)
  }
  expect(()=>checkedTake({...t,circuit:undefined},t.samples)).toThrow(/circuit/)
  expect(()=>checkedTake({...t,circuit:t.circuit!.slice().reverse()},t.samples)).toThrow(/circuit/)
})
it('the insulated paths clear the lamp, supports and swinging magnets in all recorded frames',async()=>{
  const doc=power()
  verifyLeads(doc,await run(doc))
},16000)
it('keeps the stage wiring clear of the trolley, wings and every sign flap through the entire take',async()=>{
  const doc=curtain()
  verifyLeads(doc,await run(doc))
},32000)

it('dresses a low crank and transverse loads without touching the moving parts or the other plug',async()=>{
  for(const [kind,length,yaw,slack] of [
    ['motor',.151,0,.005],['motor',.151,0,.037],['motor',.08,0,.25],
    ['solenoid',.24,Math.PI/2,.021],['buzzer',.08,Math.PI/2,.037],
  ] as const){
    const load=part(kind,'driver',[0,0,0],{length,yaw,...(kind==='motor'?{height:.099}:{})})
    const doc=simple(load,{energy:.6})
    get(doc,'battery').pos[0]=-.27
    get(doc,'minus').material='rubber'
    for(const lead of doc.parts.filter(p=>p.kind==='lead'))lead.length=reach(lead,doc.parts)!+slack
    verifyLeads(doc,await run(doc))
  }
  const {design}=transfer()
  const t=await simulate(machineFrom(design))
  verifyLeads(design,{...t,fps:t.hz,samples:t.solverSamples!})
},20000)

it('keeps the supply pair clear of each other and the journal at intermediate lengths',async()=>{
  for(const [d,h,x,extra,flip] of [
    [.149,.098,-.27,.062,false],[.265,.15315,-.27,.138,true],
    [.149,.098,-.52,.1235,true],[.149,.098,.57,.113,true],
    [.149,.255,.27,.315,false],[.149,.41,.27,.595,false],
  ] as const){
    const doc=simple(part('motor','driver',[0,0,0],{length:d,height:h}),{energy:.6},flip)
    get(doc,'battery').pos[0]=x
    for(const lead of doc.parts.filter(p=>p.kind==='lead')){
      lead.width=.008
      lead.length=reach(lead,doc.parts)!+extra
    }
    verifyLeads(doc,await run(doc))
  }
},20000)

it('keeps paired leads apart for either plug order, even when both leads are red',async()=>{
  for(const [kind,d,yaw,width,extra,flip] of [
    ['motor',.151,0,.008,0,false],['motor',.24,Math.PI/2,.006,.003,true],
    ['solenoid',.24,Math.PI/2,.008,.012,true],['buzzer',.08,0,.008,.007,true],
    ['motor',.08,0,.004,.083,true],['buzzer',.211,Math.PI/2,.006,.65,false],
    ['solenoid',.152,0,.008,2.1,true],['motor',.24,Math.PI/2,.008,2.55,false],
    ['motor',.265,Math.PI/2,.008,.609,false],['solenoid',.21,0,.008,.49,true],
    ['buzzer',.151,0,.008,.39,false],['motor',.08,Math.PI/2,.002,11.6,false],['buzzer',.08,0,.008,12,true],
  ] as const){
    const load=part(kind,'driver',[0,0,0],{length:d,yaw,
      ...(kind==='motor'?{height:Math.max(.099,d*.51+.018)}:{})})
    const doc=simple(load,{energy:.6},flip)
    get(doc,'battery').pos[0]=extra===2.1?.27:-.27
    const wires=doc.parts.filter(p=>p.kind==='lead')
    for(const lead of wires){
      lead.material='red'
      lead.width=width
      lead.length=Math.min(12,reach(lead,doc.parts)!+extra)
    }
    const before=dressLeads(doc.parts)
    for(const w of wires)w.ends=[w.ends![1],w.ends![0]]
    const after=dressLeads(doc.parts)
    for(const w of wires){
      const path=after.get(w.id)!.points
      expect(path).toEqual(before.get(w.id)!.points.reverse())
      // The thickest full cable should wind below the diameter of its coil.
      if(extra===12)expect(Math.max(...path.map(q=>q[1]))).toBeLessThan(.18)
      if(extra>=.39){
        const edge=Math.max(...path.map(q=>Math.abs(q[2])))+width/2
        expect(edge).toBeLessThan(tableBoard.size[2]/2-.005)
      }
    }
    verifyLeads(doc,await run(doc))
  }
},20000)

// Closest points on two finite straight sections of the rendered wire.
// Include the glands and plugs in the clearance check at each end.
function checkInsulation(paths:{p:Part,points:Vector3[],limit:Box3}[]){
  const v=new Vector3(),w=new Vector3(),z=new Vector3()
  const clamp=(n:number)=>Math.max(0,Math.min(1,n))
  const cables=paths.map(({p,limit,points})=>{
    const n=points.length-1,step=p.length/n
    const radius=points.slice(1).map((_,i)=>{
      const l=Math.min(i,n-1-i)*step
      return l<.0055?plugRadius:p.width*.5+Math.max(0,1-l/.015)*.0019
    })
    return {p,points,limit:limit.clone().expandByScalar(plugRadius),radius,n,step}
  })
  for(const [index,A] of cables.entries())for(const B of cables.slice(0,index+1)){
    if(!A.limit.intersectsBox(B.limit))continue
    for(let i=0;i<A.n;i++)for(let j=0;j<(A===B?i:B.n);j++){
      if(A===B&&(i-j-1)*A.step<.023)continue
      const gap=A.radius[i]+B.radius[j]
      if(A.points[i].distanceToSquared(B.points[j])>(gap+2*(A.step+B.step))**2)continue
      v.subVectors(A.points[i+1],A.points[i])
      w.subVectors(B.points[j+1],B.points[j])
      z.subVectors(A.points[i],B.points[j])
      const a=v.dot(v),b=v.dot(w),c=w.dot(w),d=v.dot(z),e=w.dot(z),det=a*c-b*b
      let x=det>1e-20?clamp((b*e-c*d)/det):0
      const y=(b*x+e)/c
      if(y<0||y>1)x=clamp((b*clamp(y)-d)/a)
      if(z.addScaledVector(v,x).addScaledVector(w,-clamp(y)).length()<gap)
        throw Error(A.p.id+' section '+i+' touches '+B.p.id+' section '+j)
    }
  }
}

function verifyLeads(doc:Machine,take:Take){
  const routes=dressLeads(doc.parts)
  const paths=doc.parts.filter(p=>p.kind==='lead').map(p=>{
    const {points:xyz,pinned}=routes.get(p.id)!
    expect(pinned).toEqual([true,true])
    const points=xyz.map(q=>new Vector3(...q))
    const length=points.slice(1).reduce((sum,q,i)=>sum+q.distanceTo(points[i]),0)
    expect(Math.abs(length-p.length)).toBeLessThan(.0002)
    return {p,points,limit:new Box3().setFromPoints(points)}
  })
  checkInsulation(paths)
  const local=new Vector3(),centre=new Vector3(),inv=new Quaternion()
  for(const p of doc.parts.filter(p=>p.kind!=='lead'&&p.kind!=='cord')){
    for(const body of bodies(p)){
      const index=take.keys.indexOf(body.key)
      const shapes=body.shapes.map(s=>({s,point:new Vector3(...s.pos),
        inverse:new Quaternion(...(s.rot??[0,0,0,1] as const)).invert()}))
      const velvet=shapes.find(({s})=>s.tag==='velvet')
      const radius=Math.max(...shapes.map(({s,point})=>point.length()+Math.hypot(...s.size)/2))
      for(let frame=0;frame<=(index<0?0:Math.round(take.fps*take.duration));frame++){
        const offset=(frame*take.keys.length+index)*7
        if(index<0){centre.fromArray(body.pos);inv.fromArray(body.rot)}
        else{centre.fromArray(take.samples,offset);inv.fromArray(take.samples,offset+3)}
        inv.invert()
        if(velvet){
          // The nap gets deeper as the leading bar moves. The other
          // selvage stays at the post, even at full extension.
          const side=body.key.endsWith(':0')?-1:1
          const x=(centre.x-body.pos[0])*Math.cos(p.yaw)-(centre.z-body.pos[2])*Math.sin(p.yaw)
          velvet.s=fabricBounds(p,side,side*x)
          velvet.point.fromArray(velvet.s.pos)
        }
        for(const {p:wire,points,limit} of paths){
          if(limit.distanceToPoint(centre)>radius+wire.width)continue
          for(const {s,point,inverse} of shapes){
            const [x,y,z]=s.size.map(n=>(n+wire.width)*.5)
            for(const v of points){
              local.copy(v).sub(centre).applyQuaternion(inv).sub(point).applyQuaternion(inverse)
              const overlap=s.type==='sphere'?local.lengthSq()<x*x:Math.abs(local.y)<y &&
                (s.type==='cylinder'?local.x**2+local.z**2<x*x:Math.abs(local.x)<x && Math.abs(local.z)<z)
              if(overlap)throw Error(wire.id+' enters '+p.id+' '+s.tag+' in frame '+frame)
            }
          }
        }
      }
    }
  }
}
