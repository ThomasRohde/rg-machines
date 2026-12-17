import {beforeAll,expect,it} from 'vitest'
import {Quaternion,SpotLight,Vector3} from 'three/webgpu'
import {workshopMeshes} from '../renderer/mesh'
import {retainPalette} from '../src/art/materials'
import {lensBlank} from '../src/art/spotlight'
import {cues,synthesize} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {openMounts,placementProblem} from '../src/documents/placement'
import type {Part,Take} from '../src/model'
import {bodies} from '../src/physics/layout'
import {simulate} from '../src/physics/simulate'
import {dressLeads,plugRadius} from '../src/props/lead'
import {reach,terminal} from '../src/props/power-layout'
import {powerAt} from '../src/props/power-recording'
import {localPoint} from '../src/props/rig'
import {baseplate,focus} from '../src/props/spotlight'
import {Sculpture} from '../src/viewport/sculpture'
import {replay} from './catalog-check'
import {footlights} from './catalog-spotlight'

beforeAll(()=>retainPalette())

it('turns the lens without a collapsed face or inverted normal at either pole',()=>{
  const glass=lensBlank(.061)
  const {position,normal}=glass.attributes
  const indices=glass.index!
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),n=new Vector3()
  let area=Infinity,alignment=1,axis=0
  for(let i=0;i<indices.count;i+=3){
    const j=indices.getX(i)
    a.fromBufferAttribute(position,j)
    b.fromBufferAttribute(position,indices.getX(i+1))
    c.fromBufferAttribute(position,indices.getX(i+2))
    if([a,b,c].some(v=>!v.x&&!v.z))axis++
    b.sub(a).cross(c.sub(a))
    area=Math.min(area,b.length())
    alignment=Math.min(alignment,b.normalize().dot(n.fromBufferAttribute(normal,j)))
  }
  expect(axis).toBe(224)
  expect(area).toBeGreaterThan(1e-10)
  expect(alignment).toBeGreaterThan(.999)
  glass.dispose()
})

it('clears the mast, crossbar and terminals for the entire sweep including both tilt limits',()=>{
  for(const length of [.061,.104,.144,.316]){
    const height=Math.max(.158,.034+length*.862)
    const p=part('spotlight','pin',[0,0,0],{length,height})
    const {d,side,heel,mast,post}=focus(p)
    const {front,rear}=baseplate(d)
    expect(rear+mast-.101*d).toBeGreaterThan(0)
    expect(front).toBeGreaterThan(.034)
    expect(post).toBeGreaterThan(.012+.039*d)
    expect(side-.029*d).toBeGreaterThan(.52*d)
    expect(placementProblem([p])).toBeUndefined()
    if(length>.15)expect(placementProblem([{...p,height:height-.00001}])).toMatch(/raise/i)
    // All rims fit inside this swept circle. The bridge and the mast
    // sit behind it, including at the most oblique intermediate aim.
    const clearance=Math.hypot(mast+.053*d,heel+.032*d-height)
    let gap=1
    const sections=bodies(p)[0].shapes.filter(s=>
      ['grille','back','head','shoulder','bezel','rim','lip','screws'].includes(s.tag??''))
    const {tilt}=focus(p)
    const rims=sections.flatMap(s=>[-1,1].map(side=>[
      (s.pos[0]*Math.cos(tilt)-(s.pos[1]-height)*Math.sin(tilt)+side*s.size[1]*.5)/d,s.size[0]*.5/d,
    ]))
    expect(sections).toHaveLength(8)
    for(let i=-146;i<=176;i++){
      const tilt=i*Math.PI/360
      for(const [x,r] of rims){
        const radius=Math.hypot(x,r)*d
        const lowest=height-d*(x*Math.sin(tilt)+r*Math.cos(tilt))
        gap=Math.min(gap,clearance-radius,lowest-.041)
      }
    }
    expect(gap).toBeGreaterThan(.0005)
  }
})

function supply(p:Part,slack:number,reverse:boolean,side=-1,width=.008){
  const cell=part('battery','supply',localPoint(p,[side*(p.length*.74+.145),0,reverse?.026:-.032]),{yaw:p.yaw})
  const parts=[p,cell]
  for(const i of [0,1]){
    const wire=part('lead','cable'+i,[0,0,0],{width,material:i?'rubber':'red',
      ends:[terminal(cell,i),terminal(p,reverse?1-i:i)]})
    if(reverse)wire.ends!.reverse()
    wire.length=Math.min(12,reach(wire,parts)!+slack)
    parts.push(wire)
  }
  return parts
}

// Signed distance to the manufactured stock in its own frame.
// The socket itself and its insulating boot intentionally interlock.
function stock(parts:Part[]){
  return parts.flatMap(p=>bodies(p).flatMap(b=>b.shapes.filter(s=>s.tag!=='terminal').map(s=>{
    const rot=new Quaternion(...b.rot)
    const pos=new Vector3(...s.pos).applyQuaternion(rot).add(new Vector3(...b.pos))
    if(s.rot)rot.multiply(new Quaternion(...s.rot))
    rot.invert()
    const point=new Vector3()
    return (at:Vector3)=>{
      const {x,y,z}=point.copy(at).sub(pos).applyQuaternion(rot)
      const round=s.type==='cylinder'
      const l=(round?Math.hypot(x,z):Math.abs(x))-s.size[0]*.5
      const w=round?-1:Math.abs(z)-s.size[2]*.5
      const h=Math.abs(y)-s.size[1]*.5
      return Math.hypot(Math.max(l,0),Math.max(w,0),Math.max(h,0))+Math.min(0,Math.max(l,w,h))
    }
  })))
}

it('routes both leads past the tilted lamp and its supply, including a full winding',()=>{
  let shortest=1,separation=1,error=0
  for(const length of [.061,.144,.316])for(const side of [-1,1])for(const reverse of [false,true]){
    const lamp=part('spotlight','pin',[0,0,0],{length,height:Math.max(.158,.034+length*.862),
      yaw:1.28+3.1*length,tune:{tilt:length===.144?reverse?55:62:side<0?88:-73}})
    for(const slack of [0,.01,.011,.026,.62,9.5,12]){
      const ps=supply(lamp,slack,reverse,side)
      const distance=stock(ps.slice(0,2))
      const leads=dressLeads(ps)
      const paths=ps.slice(2).map(p=>{
        const route=leads.get(p.id)!
        expect(route.pinned).toEqual([true,true])
        const pts=route.points.map(v=>new Vector3(...v))
        let actual=0
        for(let i=1;i<pts.length;i++)actual+=pts[i].distanceTo(pts[i-1])
        error=Math.max(error,Math.abs(actual-p.length))
        return pts.map((v,i)=>{
          const u=p.length*Math.min(i,pts.length-1-i)/(pts.length-1)
          const r=u<.0055?plugRadius:p.width*.5+.0011*Math.max(0,(.015-u)/.0122)
          for(const d of distance)shortest=Math.min(shortest,d(v)-r)
          return {v,r}
        })
      })
      // Only the two tails occupy the same space. Do not spend most
      // of the test comparing remote turns on opposite sides.
      const tails=paths.map(path=>path.length<320?path:[...path.slice(0,160),...path.slice(-160)])
      for(const a of tails[0])for(const b of tails[1])
        separation=Math.min(separation,a.v.distanceTo(b.v)-a.r-b.r)
    }
  }
  expect(shortest).toBeGreaterThan(0)
  expect(separation).toBeGreaterThan(.0006)
  expect(error).toBeLessThan(.00005)
},20000)

// The two runs may clear the hardware and each other while a turn
// still cuts into its own insulation. Measure the inside bend and
// compare non-neighbouring spans, including the transitions at each end.
function windingGap(path:Vector3[],diameter:number,length:number){
  const step=length/(path.length-1)
  const span=new Vector3(),move=new Vector3(),pt=new Vector3()
  let gap=1,radius=1
  for(let i=1;i<path.length-1;i++){
    const a=move.subVectors(path[i],path[i-1])
    const b=span.subVectors(path[i+1],path[i])
    const area=pt.crossVectors(a,b).length()
    if(area)radius=Math.min(radius,a.length()*b.length()*path[i-1].distanceTo(path[i+1])/(2*area))
  }
  for(let i=0;i<path.length;i++){
    const v=path[i]
    for(let j=0;j<path.length-1;j++){
      if(Math.abs(j-i)<Math.ceil(.018/step))continue
      const d=v.distanceTo(path[j])
      // A segment cannot get closer by more than its length.
      if(d>diameter+.004+step)continue
      span.subVectors(path[j+1],path[j])
      const u=move.subVectors(v,path[j]).dot(span)/span.lengthSq()
      pt.copy(path[j]).addScaledVector(span,Math.max(0,Math.min(1,u)))
      gap=Math.min(gap,pt.distanceTo(v)-diameter)
    }
  }
  return {gap,radius}
}

it('leaves room for the insulation at the first coil, the top return and the two bends at the supply',()=>{
  let inside=1,gap=1
  for(const [length,side,reverse,slack] of [
    [.316,1,1,.62],[.316,1,1,.7],[.316,-1,1,1.3],[.316,-1,1,4.1],
    [.061,1,1,.7],[.221,1,1,4.1],[.144,-1,0,1.92],[.316,1,0,12],
  ]){
    const pin=part('spotlight','pin',[0,0,0],{length,height:Math.max(.158,.034+length*.862),
      yaw:1.28+3.1*length,tune:{tilt:88}})
    const ps=supply(pin,slack,!!reverse,side)
    const leads=dressLeads(ps)
    for(const lead of ps.slice(2)){
      const path=leads.get(lead.id)!.points.map(q=>new Vector3(...q))
      const result=windingGap(path,lead.width,lead.length)
      gap=Math.min(gap,result.gap)
      inside=Math.min(inside,result.radius-lead.width*.5)
    }
  }
  expect(inside).toBeGreaterThan(.0004)
  expect(gap).toBeGreaterThan(.00002)
},20000)

it('keeps every beam in the render stream when the viewport runs out of shadow maps',()=>{
  const parts=Array.from({length:7},(_,i)=>part('spotlight','p'+i,[(i-3)*.22,0,0]))
  const take:Take={machine:machine('Rig',parts,1,'room'),duration:1,fps:60,hz:240,hits:[],
    samples:new Float32Array(),keys:[],computeMs:0,circuit:parts.map(({id},i)=>({
      id,rows:[0,0,0,0,1,1,1,8800,120,0,0,i<5?0:4500],
    }))}
  const model=new Sculpture()
  try{
    model.update(parts,[])
    const spots:SpotLight[]=[]
    model.root.traverse(n=>{if(n instanceof SpotLight)spots.push(n)})
    expect(spots).toHaveLength(7)
    for(const [time,n] of [[0,0],[.2,4],[.57,2],[0,0],[.2,4]]){
      model.sample(take,time)
      expect(spots.filter(s=>s.castShadow)).toHaveLength(n)
      expect(spots.every(s=>!s.castShadow||s.visible)).toBe(true)
    }
  }finally{model.dispose()}
  const samples:Float32Array[]=[]
  workshopMeshes(take,new Set(parts.map(p=>p.id)),[0,.2,.57,.2],(kind,data)=>{
    if(kind==='lights')samples.push(data as Float32Array)
  })
  expect(samples[1]).toEqual(samples[3])
  for(const i of parts.keys()){
    expect(samples[0][i*12+4]).toBe(0)
    expect(samples[1][i*12+4]).toBeGreaterThan(0)
    expect(samples[2][i*12+4]>0).toBe(i>=5)
  }
})

it('lights from either polarity, dims before cutoff and preserves independent sockets after a seek',async()=>{
  const doc=footlights()
  expect(placementProblem(doc.parts,undefined,doc.space)).toBeUndefined()
  expect(openMounts(doc)).toEqual([])
  const {scene,preview,take}=await replay(doc,t=>{
    for(const id of ['near','far']){
      const pin=doc.parts.find(p=>p.id===id)!
      expect(t.hits.find(h=>h.a===id)!.pos).toEqual(localPoint(pin,[0,pin.height,0]))
      expect(powerAt(t,id,0)).toBe(0)
      expect(powerAt(t,id,.1)).toBe(1)
      expect(powerAt(t,id,.5)).toBeCloseTo(.1871,4)
      expect(powerAt(t,id,13/24)).toBe(0)
    }
    expect(powerAt(t,'near',.1,1)).toBe(-powerAt(t,'far',.1,1))
    expect(t.hits.map(h=>h.a)).toEqual(['near','near-cell','far','far-cell','globe'])
    const notes=cues(t).filter(n=>n.signal==='spotlight'||n.signal==='disco')
    expect(notes).toHaveLength(3)
    for(const n of notes)expect(synthesize(n,48000).some(v=>Math.abs(v)>.001)).toBe(true)
  })
  expect(scene.contract).toBe('rg-scene/6')
  expect(scene.lights).toBe(2)
  const lamps=scene.objects.filter(o=>o.kind==='spotlight')
  expect(lamps).toHaveLength(2)
  for(const [i,lamp] of lamps.entries()){
    const sections=lamp.sections!
    expect(sections.every(s=>!s.flex)).toBe(true)
    expect(sections.map(s=>s.finish)).toEqual(expect.arrayContaining(['clear','satin','midnight','green','brass']))
    const emitters=sections.filter(s=>s.finish==='reflector')
    expect(emitters).toHaveLength(3)
    expect(emitters.every(s=>s.emitter?.[0]===i)).toBe(true)
  }
  const motion=scene.objects.find(o=>o.key==='globe:0')!.sections!
  expect(motion.some(s=>s.finish==='mirror'&&!s.flex)).toBe(true)
  const again=await simulate(doc)
  expect(again.hits).toEqual(preview.hits)
  expect(again.circuit).toEqual(take.circuit)
  expect(Buffer.from(again.solverSamples!.buffer).equals(Buffer.from(take.samples.buffer))).toBe(true)
},30000)
