import {beforeAll,expect,it} from 'vitest'
import {Mesh,Raycaster,Triangle,Vector3} from 'three/webgpu'
import {cordSides,divisions,routedDrape} from '../src/art/cable-curve'
import {retainPalette} from '../src/art/materials'
import {directorTrack,interpolateView} from '../src/cinema/director'
import {filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {cues,synthesize} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {openMounts,placementProblem} from '../src/documents/placement'
import type {Part,Take,V3} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {cable} from '../src/props/cables'
import {curtainStock,deckTip,fabric,fold,pleatSteps,shoeWidth,station} from '../src/props/curtain-layout'
import {localPoint} from '../src/props/rig'
import {pointAt,rotated} from '../src/props/skin'
import {Sculpture} from '../src/viewport/sculpture'
import {replay} from './catalog-check'
import {duet,marbleRun,wireUp} from './catalog-scenery'

beforeAll(()=>retainPalette())

const tau=2*Math.PI
const rates=[60,120,240,480,960]
const dense=(t:Take)=>t.solverSamples?{...t,samples:t.solverSamples,fps:t.hz}:t
const end=(t:Take)=>Math.round(t.fps*t.duration)
function frame(t:Take,id:string,i:number,body=0){
  const k=t.keys.indexOf(id+':'+body)
  if(k<0)throw Error(id)
  const j=(i*t.keys.length+k)*7,a=t.samples
  const p:V3=[a[j],a[j+1],a[j+2]]
  const r:[number,number,number,number]=[a[j+3],a[j+4],a[j+5],a[j+6]]
  return {p,r,at:(v:V3)=>pointAt(p,r,v),yaw:2*Math.atan2(r[1],r[3])}
}

it('sets the star, brass rings and all 24 minute marks flush with the support plane',()=>{
  const rig=new Sculpture()
  try{
    for(const length of [.142,.296,1.72])for(const height of [.0325,.1625]){
      const p=part('stage','show',[0,0,0],{length,height})
      rig.update([p],[])
      const top=.173*height,r=length*.5-Math.min(.009*length,.031*height)
      const table=rig.root.children.find(n=>n.userData.key==='show:0')!
      let area=0,back=0,highest=-1
      const a=new Vector3(),b=new Vector3(),c=new Vector3()
      for(const m of table.children)if(m instanceof Mesh){
        const {attributes:{position},index}=m.geometry
        const at=(i:number)=>index?index.getX(i):i
        for(let i=0;i<(index?.count??position.count);i+=3){
          a.fromBufferAttribute(position,at(i))
          b.fromBufferAttribute(position,at(i+1))
          c.fromBufferAttribute(position,at(i+2))
          highest=Math.max(highest,a.y,b.y,c.y)
          if([a,b,c].some(v=>Math.abs(v.y-top)>1e-8))continue
          const face=b.sub(a).cross(c.sub(a)).y*.5
          area+=Math.abs(face)
          back+=Math.max(0,-face)
        }
      }
      expect(highest).toBeCloseTo(top,7)
      expect(back).toBeLessThan(1e-10)
      expect(area).toBeCloseTo(96*r*r*Math.sin(tau/192),6)
    }
  }finally{rig.dispose()}
})

function spin(t:Take,stage:Part,load?:Part){
  let angle=0,previous=stage.yaw,drift=0,peak=0,axis=0
  for(let i=0;i<=end(t);i++){
    const {yaw,p,r}=frame(t,stage.id,i),d=yaw-previous
    const step=Math.atan2(Math.sin(d),Math.cos(d))
    angle+=step
    previous=yaw
    peak=Math.max(peak,Math.abs(step*t.fps/tau*60))
    axis=Math.max(axis,Math.hypot(p[0]-stage.pos[0],p[2]-stage.pos[2],p[1]-stage.pos[1]-.827*stage.height,r[0]*stage.length,r[2]*stage.length))
    if(load){
      const [x,,z]=frame(t,load.id,i).p
      const [u,,v]=load.pos,c=Math.cos(angle),s=Math.sin(angle)
      drift=Math.max(drift,Math.hypot(x-c*u-s*v,z-c*v+s*u))
    }
  }
  expect(axis).toBeLessThan(.000005)
  return {angle:angle/tau,peak,drift}
}

it('limits winding under an eccentric load and holds a dry foot without radial creep',async()=>{
  for(const hz of rates){
    const deck=part('stage','show',[0,0,0],{length:.612,height:.09,mass:.644,tune:{turns:.2,speed:73}})
    const cargo=part('weight','metal',[.22,.0901,.05],{length:.071,height:.091,mass:.64})
    const t=dense(await simulate(machine('Inertia',[deck,cargo],2,'room'),hz))
    const {angle,drift}=spin(t,deck,cargo)
    expect(angle).toBeCloseTo(.2,4)
    expect(drift).toBeLessThan(.0004)
    const p=part('stage','show',[0,0,0],{yaw:1.55,mass:.047,tune:{turns:2,speed:8}})
    const foot=part('weight','foot',[.083,.065,0],{length:.028,height:.036,mass:.18,yaw:1.299})
    const u=dense(await simulate(machine('Dry foot',[p,foot],2,'room'),hz))
    expect(spin(u,p,foot).drift).toBeLessThan(.000002)
  }
})

it('attains the speed in either direction and releases a tipping load',async()=>{
  for(const speed of [-12,0,12]){
    const p=part('stage','show',[0,0,0],{yaw:-1.55,tune:{speed}})
    const t=dense(await simulate(machine('Governor',[p],2)))
    const {angle,peak}=spin(t,p)
    expect(peak).toBeCloseTo(Math.abs(speed),2)
    expect(Math.abs(angle)>.01?Math.sign(angle):0).toBe(Math.sign(speed))
    expect(t.hits.filter(h=>h.type==='signal')).toHaveLength(speed?1:0)
  }
  const p=part('stage','show',[0,0,0],{yaw:1.55,mass:.047,tune:{turns:2,speed:73}})
  const tile=part('domino','foot',[.083,.065,0],{yaw:1.299,count:1})
  const t=dense(await simulate(machine('Tip',[p,tile],2,'room')))
  const [x,y,z]=frame(t,tile.id,end(t)).p
  expect(y).toBeLessThan(.02)
  expect(Math.hypot(x,z)).toBeGreaterThan(p.length*.5)
})

it('counts whole turns through repeated quaternion wraps and stays stopped for the rest of the minute',async()=>{
  for(const speed of [-73,73]){
    const p=part('stage','show',[0,0,0],{length:.142,height:.1625,yaw:-2.612,mass:.0364,tune:{turns:42,speed}})
    const preview=await simulate(machine('Full wind',[p],60,'room'))
    for(const t of [preview,dense(preview)]){
      const {angle,peak}=spin(t,p)
      expect(angle).toBeCloseTo(Math.sign(speed)*42,4)
      expect(peak).toBeCloseTo(Math.abs(speed),2)
      // Check yaw exactly. The free hinge also has nanometre-scale
      // transverse noise, independent of the motion about its axis.
      const k=40*t.fps,stop=frame(t,p.id,k)
      let yaw=0,rim=0
      for(let i=k;i<=end(t);i++){
        const f=frame(t,p.id,i)
        yaw=Math.max(yaw,Math.abs(f.yaw-stop.yaw))
        rim=Math.max(rim,p.length*Math.hypot(f.r[0]-stop.r[0],f.r[2]-stop.r[2]))
      }
      expect(yaw).toBe(0)
      expect(rim).toBeLessThan(1e-7)
    }
    expect(preview.hits.filter(h=>h.type==='signal')).toHaveLength(1)
  }
},30000)

// Every line between successive rings must advance with its centreline,
// even on the inside of a tight bend where the weight rolls onto its side.
function checkRings(t:Take,tie:Part){
  const rig=new Sculpture()
  try{
    rig.update(t.machine.parts,[])
    const line=rig.root.children.find(n=>n.userData.part===tie.id)!
    const strand=line.children.find(m=>m instanceof Mesh&&m.geometry.attributes.position.count===cordSides*(divisions+1)) as Mesh
    const points=strand.geometry.attributes.position
    const row=new Vector3(),last=new Vector3(),along=new Vector3(),a=new Vector3(),b=new Vector3()
    const [deck,load]=t.machine.parts
    const brass=rig.root.children.find(n=>n.userData.key===load.id+':0')!
    const inverse=brass.matrixWorld.clone()
    const forward=tie.ends![0]!.part===deck.id
    let advance=Infinity,error=0,gap=Infinity,extension=0
    for(let i=0;i<=end(t);i++){
      rig.sample(t,i/t.fps)
      let length=0
      rig.root.updateMatrixWorld(true)
      inverse.copy(brass.matrixWorld).invert()
      for(let j=0;j<=divisions;j++){
        const start=j*cordSides
        row.set(0,0,0)
        for(let k=0;k<cordSides;k++){
          row.add(a.fromBufferAttribute(points,start+k))
          a.applyMatrix4(strand.matrixWorld)
          gap=Math.min(gap,a.y,Math.max(Math.hypot(a.x,a.z)-deck.length/2,
            a.y-deck.height,.654*deck.height-a.y))
          a.applyMatrix4(inverse)
          const y=a.y-load.height/2,r=Math.hypot(a.x,a.z)
          gap=Math.min(gap,Math.max(r-load.length*.179,y,-load.height-y),
            Math.max(r-load.length*.5,y+.18*load.height,-load.height-y))
        }
        row.divideScalar(cordSides)
        if(j){
          length+=row.distanceTo(last)
          along.subVectors(row,last).normalize()
          for(let k=0;k<cordSides;k++){
            a.fromBufferAttribute(points,start+k)
            b.fromBufferAttribute(points,start+k-cordSides)
            advance=Math.min(advance,a.sub(b).dot(along))
          }
        }
        last.copy(row)
      }
      const f=frame(t,load.id,i)
      const eye=frame(t,deck.id,i).at(deckTip(deck)),cap=f.at([0,load.height/2,0])
      const path=cable(tie,forward?eye:cap,forward?cap:eye,0,t.machine.parts,[0,1,0],rotated([0,1,0],f.r))
      extension=Math.max(extension,path.length-tie.length)
      error=Math.max(error,Math.abs(length-Math.max(path.length,tie.length)))
    }
    expect(advance).toBeGreaterThan(0)
    expect(gap).toBeGreaterThan(-1e-7)
    expect(extension).toBeLessThan(.00045)
    expect(error).toBeLessThan(.000002)
    // The order of preview and production seeks must not change the bow.
    const lastPose=points.array.slice()
    rig.sample(t,0)
    rig.sample(t,t.duration)
    expect(points.array).toEqual(lastPose)
  }finally{rig.dispose()}
}

it('keeps distinct cross sections on a straight line above the stage eye',()=>{
  const eye=new Vector3(0,.1,0),tip=new Vector3(0,.1088,0),end=new Vector3(0,.28,0)
  const stage={centre:new Vector3(),height:.087,direction:1,width:.005,radius:.148}
  const path=routedDrape()([eye,tip,end],1,0,0,0,undefined,false,undefined,stage)
  expect(path).toHaveLength(divisions+1)
  expect(path[0].equals(eye)).toBe(true)
  expect(path.at(-1)!.equals(end)).toBe(true)
  expect(path.slice(1).every((v,i)=>v.y>path[i].y&&v.x===0&&v.z===0)).toBe(true)
})

it('lays the line over the rim when the weight tips under it, including an old in-surface eye',async()=>{
  const deck=part('stage','show',[0,0,0],{height:.087,tune:{turns:.59,speed:12}})
  const weight=part('weight','metal',[.097,0,.24],{height:.083,length:.048,mass:.051,friction:.25})
  const eye=deckTip(deck),cap:V3=[0,weight.height/2,0]
  for(const hz of rates){
    const tie=part('cord','silk',[0,0,0],{length:.292465,ends:[
      {part:deck.id,body:'0',local:[eye[0],eye[1]-(hz===120?.0058:0),0]},
      {part:weight.id,body:'0',local:cap},
    ]})
    const ps=[deck,weight,tie]
    const t=dense(await simulate(machine('Lip',ps,2,'room'),hz))
    if(hz===240)checkRings(t,tie)
    let max=0,wrap=0
    for(let i=0;i<=end(t);i++){
      const load=frame(t,weight.id,i)
      const a=frame(t,deck.id,i).at(eye),b=load.at(cap)
      const {length}=cable(tie,a,b,0,ps,[0,1,0],rotated([0,1,0],load.r))
      max=Math.max(max,length-tie.length)
      wrap=Math.max(wrap,length-new Vector3(...a).distanceTo(new Vector3(...b)))
    }
    expect(max).toBeLessThan(.00032)
    expect(wrap).toBeGreaterThan(.01)
  }
})

it('supports thin twine and full rope on a low or tall platter, including a reverse wind',async()=>{
  for(const [size,height,width,length,speed] of [
    [.142,.1625,.001,.258544,12],
    [.142,.0325,.016,.284642,-12],
    [.296,.087,.015,.327665,12],
    [.296,.087,.016,.331185,12],
  ]){
    const small=size===.142,turns=small?(speed<0?.34:.26):.59
    const deck=part('stage','show',[0,0,0],{length:size,height,tune:{turns,speed}})
    const load=small
      ?part('weight','metal',[.268,0,0],{height:.059,length:.048,mass:.08,friction:.25})
      :part('weight','metal',[.097,0,.24],{height:.083,length:.048,mass:.051,friction:.25})
    const tie=part('cord','silk',[0,0,0],{width,length,ends:[
      {part:deck.id,body:'0',local:deckTip(deck)},
      {part:load.id,body:'0',local:[0,load.height/2,0]},
    ]})
    if(speed<0)tie.ends!.reverse()
    const take=dense(await simulate(machine('Winding',[deck,load,tie],2,'room'),240))
    checkRings(take,tie)
  }
},20000)

// The close shot must retain the drop. During a reverse swing the
// wooden edge can hide the load even when framing leaves ample room.
function checkDeparture(preview:Take){
  const rig=new Sculpture(),ray=new Raycaster()
  const t=dense(preview)
  const [deck,load]=t.machine.parts
  try{
    rig.update(t.machine.parts,[])
    const solids:Mesh[]=[]
    for(const g of rig.root.children)if(g.userData.part===deck.id){
      g.traverseVisible(m=>{if(m instanceof Mesh)solids.push(m)})
    }
    const brass=rig.root.children.find(n=>n.userData.key===load.id+':0')!
    const point=new Vector3()
    const views=[16/9,1,9/16].map(aspect=>({aspect,shots:directorTrack(preview,aspect)}))
    for(const {shots,aspect} of views){
      expect(shots).toHaveLength(2)
      const cut=shots[1].t,p=frame(t,load.id,Math.round(cut*t.fps)).p
      expect(p[1]).toBeLessThan(deck.height)
      const [a,b]=shots.map(s=>project(interpolateView(s,s,cut),p,aspect))
      expect(Math.hypot(a.x-b.x,a.y-b.y)).toBeLessThan(.16)
    }
    let hidden=0,margin=1,size=1
    for(let i=0;i<=end(t);i++){
      const time=i/t.fps,p=frame(t,load.id,i).p
      rig.sample(t,time)
      rig.root.updateMatrixWorld(true)
      for(const {aspect,shots} of views){
        const shot=time<shots[1].t?shots[0]:shots[1]
        const view=interpolateView(shot,shot,time)
        const eye=new Vector3(...view.eye),delta=new Vector3(...p).sub(eye)
        ray.far=delta.length()-load.length/2
        ray.set(eye,delta.normalize())
        if(ray.intersectObjects(solids,false).length)hidden++
        const {x,y,scale}=project(view,p,aspect)
        const r=.5*scale*Math.hypot(load.length,load.height)
        if(shot===shots[0]&&aspect>1){
          // Include the rims in the silhouette as the cylinder tips.
          let lo=1,hi=0
          brass.traverseVisible(m=>{
            if(!(m instanceof Mesh))return
            const v=m.geometry.attributes.position
            for(let k=0;k<v.count;k+=17){
              point.fromBufferAttribute(v,k).applyMatrix4(m.matrixWorld)
              const q=project(view,[point.x,point.y,point.z],aspect)
              lo=Math.min(lo,q.y)
              hi=Math.max(hi,q.y)
            }
          })
          size=Math.min(size,hi-lo)
        }
        margin=Math.min(margin,x-r/aspect,1-x-r/aspect,y-r,1-y-r)
      }
    }
    expect(hidden).toBe(0)
    expect(margin).toBeGreaterThan(.04)
    expect(size).toBeGreaterThan(.11)
  }finally{rig.dispose()}
}

it('feeds the line off the stage with the weight, without catapulting it over the stud',async()=>{
  for(const [x,z,width,slack,speed] of [
    [.085,.027,.016,.009,14],
    [.013,-.089,.016,.027,72],
    [.113,.016,.008,.037,-73],
  ]){
    const deck=part('stage','show',[0,0,0],{height:.087,tune:{turns:2.1,speed}})
    const load=part('weight','metal',[x,deck.height,z],{height:.06,length:.048,mass:.051,friction:.25})
    const tie=part('cord','silk',[0,0,0],{width,height:width,length:.5,ends:[
      {part:deck.id,body:'0',local:deckTip(deck)},
      {part:load.id,body:'0',local:[0,load.height/2,0]},
    ]})
    const parts=[deck,load,tie],reverse=speed!==72
    if(reverse)tie.ends!.reverse()
    const foot:V3=[x,deck.height+load.height,z],tip:V3=[deckTip(deck)[0],deck.height+.0058,0]
    tie.length=cable(tie,reverse?foot:tip,reverse?tip:foot,0,parts).length+slack
    const preview=await simulate(machine('Overboard',parts,2,'room'),240)
    const t=dense(preview)
    checkRings(t,tie)
    let top=0
    for(let i=0;i<t.fps/5;i++)top=Math.max(top,frame(t,load.id,i).p[1])
    expect(top).toBeLessThan(deck.height+load.height/2+.002)
    if(Math.abs(speed)>70){
      expect(frame(t,load.id,end(t)).p[1]).toBeLessThan(deck.height)
      checkDeparture(preview)
    }
  }
},30000)

it('holds the whole winding path in frame when the return strand falls slack',async()=>{
  const deck=part('stage','show',[0,0,0],{height:.087,tune:{turns:.59,speed:-22}})
  const weight=part('weight','metal',[-.11,0,-.363],{height:.041,length:.048,mass:.051,friction:.25})
  const tie=part('cord','silk',[0,0,0],{length:.499275,material:'red',ends:[
    {part:weight.id,body:'0',local:[0,weight.height/2,0]},
    {part:deck.id,body:'0',local:deckTip(deck)},
  ]})
  const t=await simulate(machine('Wind',[deck,weight,tie],2,'room'))
  const shots=directorTrack(t,16/9)
  expect(shots).toHaveLength(1)
  const {frames,fov}=shots[0]
  expect(frames.every(f=>f.eye.every((x,j)=>Math.abs(x-frames[0].eye[j])<1e-8))).toBe(true)
  const rig=new Sculpture()
  try{
    rig.update(t.machine.parts,[])
    const line=rig.root.children.find(n=>n.userData.part===tie.id)!
    const v=new Vector3()
    let margin=1
    for(let i=0;i<=end(t);i+=4){
      rig.sample(t,i/t.fps)
      rig.root.updateMatrixWorld(true)
      line.traverseVisible(m=>{
        if(!(m instanceof Mesh))return
        const attr=m.geometry.attributes.position
        for(let j=0;j<attr.count;j++){
          v.fromBufferAttribute(attr,j).applyMatrix4(m.matrixWorld)
          const {x,y}=project({...frames[0],fov},v.toArray(),16/9)
          margin=Math.min(margin,x,y,1-x,1-y)
        }
      })
    }
    expect(margin).toBeGreaterThan(.065)
    expect(margin).toBeLessThan(.25)
  }finally{rig.dispose()}
})

it('preserves the developed length, hem and fixed edge of every fold while gathering',()=>{
  for(const [length,height] of [[.28,.186],[.28,2.412],[.538,.359],[2.9,.186],[2.9,2.412]]){
    const p=part('curtains','show',[0,0,0],{length,height})
    const spec=curtainStock(p)
    let change=0,slide=0,offset=0
    for(const side of [-1,1])for(let i=0;i<=32;i++){
      const travel=i*fold(p)/32
      const {vertices:v}=fabric(p,side,travel)
      const n=v.length-6
      let arclength=0
      for(let j=6;j<=n;j+=6){
        arclength+=Math.hypot(v[j]-v[j-6],v[j+2]-v[j-4])
        offset=Math.max(offset,Math.abs(v[j+2]),Math.abs(v[j+5]))
      }
      change=Math.max(change,Math.abs(arclength/spec.pleats-spec.length))
      slide=Math.max(slide,Math.abs(v[n]+side*(.041*length+travel-.468*length)))
    }
    expect(slide).toBeLessThan(1e-7)
    expect(change).toBeLessThan(.0000001)
    expect(offset).toBeLessThan(.011)
  }
})

for(const hz of rates)it(`keeps the yawed curtain runners inside their stops at ${hz} Hz in both polarities`,async()=>{
  for(const reverse of [true,false]){
    const p=part('curtains','show',[0,0,0],{yaw:-.34,mass:.0116,tune:{ohms:4,pull:28,brake:.01}})
    const cell=part('battery','mains',localPoint(p,[0,0,.233]),{yaw:p.yaw+Math.PI,tune:{volts:12,energy:90}})
    const parts=[p,cell]
    wireUp(parts,cell,p,reverse)
    const t=dense(await simulate(machine('Stops',parts,1,'room'),hz))
    let error=0
    for(const body of [0,1]){
      const side=body?1:-1
      for(let i=0;i<=end(t);i++){
        const [x,y,z]=frame(t,p.id,i,body).p,c=Math.cos(p.yaw),s=Math.sin(p.yaw)
        const travel=side*(x*c-z*s)-.041*p.length
        error=Math.max(error,Math.abs(x*s+z*c),Math.abs(y-.5*p.height),-travel,travel-fold(p))
        if(i===end(t))expect(travel).toBeCloseTo(reverse?0:fold(p),6)
      }
    }
    expect(error).toBeLessThan(.000001)
    expect(t.hits.filter(h=>h.a===p.id&&h.type==='signal')).toHaveLength(reverse?0:1)
  }
})

it('stops the descending marble from both sides, then lets it through the opening',async()=>{
  for(const side of [-1,1])for(const powered of [false,true]){
    const design=marbleRun(side,powered)
    expect(placementProblem(design.parts,undefined,design.space)).toBeUndefined()
    const [p,,ball]=design.parts,r=ball.length/2
    const t=dense(await simulate(design))
    const {vertices:v}=fabric(p,1,0)
    let furthest=-Infinity,into=0
    for(let i=0;i<=end(t);i++){
      const [x,y,z]=frame(t,ball.id,i).p
      furthest=Math.max(furthest,z*side)
      // Distance to the solid brass sill, then to the vertical
      // folds themselves. Check the segments, not only their ends.
      if(Math.abs(x)<.18)into=Math.max(into,r-Math.hypot(Math.max(0,y-.003),Math.max(0,Math.abs(z)-.004)))
      if(powered||Math.abs(z)>.035||y<.0245)continue
      for(let j=6;j<v.length;j+=6){
        const a=v[j-6]+.041*p.length,b=v[j-4]
        const u=v[j]-v[j-6],w=v[j+2]-b
        const s=Math.max(0,Math.min(1,((x-a)*u+(z-b)*w)/(u*u+w*w)))
        into=Math.max(into,r-Math.hypot(x-a-u*s,z-b-w*s))
      }
    }
    expect(into).toBeLessThan(.00005)
    if(powered)expect(furthest).toBeGreaterThan(.13)
    else{
      expect(furthest).toBeGreaterThan(-.027)
      expect(furthest).toBeLessThan(-.01)
      // Check the outgoing leg immediately after the first strike.
      const hits=t.hits.filter(h=>h.a===p.id&&h.b===ball.id&&h.type==='impact')
      const at=Math.round(hits[0].t*t.fps)
      expect(frame(t,ball.id,at+48).p[2]*side).toBeLessThan(frame(t,ball.id,at).p[2]*side-.01)
      expect(hits[0].pos[1]).toBeGreaterThan(.07)
    }
  }
})

it('resolves both edges of a tight gap without forcing a large ball into the floor',async()=>{
  // The brass sill is 3 mm high. A 13 mm marble fits even under the
  // low scallop. A 22 mm marble cannot clear the tallest one.
  for(const [side,d] of [[-1,.013],[1,.022],[-1,.025],[1,.034]]){
    const doc=marbleRun(side,false,.024,d)
    doc.duration=1
    const [p,,ball]=doc.parts,r=d*.5
    const t=dense(await simulate(doc))
    let far=-Infinity,into=0
    const tri=new Triangle(),q=new Vector3()
    for(let i=0;i<=end(t);i++){
      const [x,y,z]=frame(t,ball.id,i).p
      far=Math.max(far,z*side)
      if(Math.abs(z)>.055)continue
      into=Math.max(into,r-y,r-Math.hypot(Math.max(0,y-.003),Math.max(0,Math.abs(z)-.004)))
      const [a,b,c]=frame(t,p.id,i,1).p
      const {vertices:v}=fabric(p,1,a-.041*p.length)
      const point=new Vector3(x-a,y-b,z-c)
      for(let j=6;j<v.length;j+=6){
        if(v[j-6]>point.x+r||v[j]<point.x-r)continue
        tri.a.fromArray(v,j-6)
        tri.b.fromArray(v,j)
        tri.c.fromArray(v,j-3)
        into=Math.max(into,r-tri.closestPointToPoint(point,q).distanceTo(point))
        tri.a.fromArray(v,j+3)
        into=Math.max(into,r-tri.closestPointToPoint(point,q).distanceTo(point))
      }
    }
    expect(into).toBeLessThan(.00005)
    if(d===.013)expect(far).toBeGreaterThan(.02)
    else expect(far).toBeLessThan(0)
  }
  const doc=marbleRun(-1,true,.024)
  const t=dense(await simulate(doc))
  const strike=t.hits.find(h=>h.a==='show'&&h.b==='ball'&&h.type==='impact')!
  expect(strike.pos[1]).toBeCloseTo(.003,4)
  expect(frame(t,'ball',end(t)).p[2]).toBeLessThan(-.2)
},30000)

it('fits even a tall or very wide frame when a wall limits the viewing distance',async()=>{
  for(const [length,height] of [[.28,.186],[.28,2.412],[.538,.359],[2.9,.186],[2.9,2.412]]){
    const p=part('curtains','show',[0,0,0],{length,height})
    const t=await simulate(machine('Frame',[p],1,'room'))
    const width=Math.max(length/2,station(p)+shoeWidth(p)/2)
    const top=height+.0155+2.481*Math.min(.019,.028*length,.059*height)
    for(const yaw of [0,Math.PI/2,Math.PI/3,-.4,-1.7,-2.16,-2.72,Math.PI]){
      const screen={...p,yaw}
      const take={...t,machine:{...t.machine,parts:[screen]}}
      for(const aspect of [16/9,1,9/16]){
        const {frames,fov}=directorTrack(take,aspect)[0]
        const view={...frames[0],fov}
        let margin=1
        for(const x of [-1,1])for(const point of [
          [x*station(p),top,-.042],[x*width,0,-.0665],[x*width,0,.0565],
          [x*length/2,height+.0155,-.078],[x*length/2,height+.0155,.068],
        ] satisfies V3[]){
          const q=project(view,localPoint(screen,point),aspect)
          margin=Math.min(margin,q.x,q.y,1-q.x,1-q.y)
        }
        expect(margin).toBeGreaterThan(.043)
        expect(view.eye[2]).toBeLessThan(3.43)
      }
    }
  }
})

function checkSightline(preview:Take,post=false){
  // The lens is planned on the preview. Test it against what the
  // workers actually see at the solver resolution, including folds.
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  const t=dense(preview),rig=new Sculpture(),ray=new Raycaster()
  // Keep the eye on one side of the ramp without an abrupt pan
  // between keys. Test motion within shots, leaving the cuts alone.
  for(const {frames} of plan.shots){
    let before:Vector3|undefined,swing=0
    for(const {eye,target} of frames){
      const look=new Vector3(...target).sub(new Vector3(...eye))
      if(before)swing=Math.max(swing,before.angleTo(look))
      before=look
    }
    expect(swing).toBeLessThan(.18)
  }
  const ball=t.machine.parts.find(p=>p.id==='ball')!
  try{
    rig.update(t.machine.parts,[])
    const solids:Mesh[]=[]
    for(const g of rig.root.children)if(g.userData.key!=='ball:0'){
      g.traverseVisible(m=>{if(m instanceof Mesh)solids.push(m)})
    }
    let margin=1,hidden=0
    for(let i=0;i<=end(t);i+=Math.max(1,Math.round(t.fps/60))){
      const time=i/t.fps,lens=plan.view(time),p=frame(t,ball.id,i).p
      const {x,y,scale}=project(lens,p,16/9)
      const r=scale*.5*ball.length
      margin=Math.min(margin,x-r*9/16,1-x-r*9/16,y-r,1-y-r)
      rig.sample(t,time)
      rig.root.updateMatrixWorld(true)
      const eye=new Vector3(...lens.eye),delta=new Vector3(...p).sub(eye)
      ray.far=delta.length()-ball.length*.5
      ray.set(eye,delta.normalize())
      if(ray.intersectObjects(solids,false).length)hidden++
      if(post&&time>=1.55){
        // The socket on the far foot can hide the edge of a rebounding
        // ball even while its centre is still in view.
        const lateral=new Vector3(delta.z,0,-delta.x).normalize()
        for(const a of [-.39,.39]){
          const v=new Vector3(...p).sub(eye).addScaledVector(lateral,a*ball.length)
          ray.far=v.length()-ball.length*.31
          ray.set(eye,v.normalize())
          if(ray.intersectObjects(solids,false).length)hidden++
        }
      }
    }
    expect(hidden).toBe(0)
    expect(margin).toBeGreaterThan(.04)
  }finally{rig.dispose()}
}

it('keeps the rolling subject in sight through a passage or rebound on either face',async()=>{
  for(const side of [-1,1])for(const powered of [false,true]){
    checkSightline(await simulate(marbleRun(side,powered)))
  }
  const glance=marbleRun(1,true,.09,.037,-.173)
  glance.parts[0].tune!.pull=2.1
  const side=await simulate(glance)
  expect(frame(side,'ball',end(side)).p[0]).toBeGreaterThan(.15)
  checkSightline(side,true)
  for(const d of [.013,.022]){
    const doc=marbleRun(-1,false,.024,d)
    doc.duration=1
    const t=await simulate(doc)
    expect(directorTrack(t,16/9)).toHaveLength(2)
    checkSightline(t)
  }
},30000)

function checkCloth(t:Take,p:Part){
  const rig=new Sculpture()
  try{
    rig.update(t.machine.parts,[])
    for(const body of [0,1]){
      const group=rig.root.children.find(n=>n.userData.key===p.id+':'+body)!
      const cloth:Mesh[]=[]
      group.traverseVisible(m=>{if(m instanceof Mesh&&m.userData.affine&&m.material.name==='velvet')cloth.push(m)})
      expect(cloth).toHaveLength(1)
      const m=cloth[0],attr=m.geometry.attributes.position
      const rows=new Map<number,Vector3>(),side=body?1:-1
      for(let j=0;j<attr.count;j++){
        const v=new Vector3().fromBufferAttribute(attr,j)
        if(v.y>.499*p.height-.034)rows.set(v.x,v)
      }
      const top=[...rows.values()].sort((a,b)=>side*(a.x-b.x))
      expect(top).toHaveLength(curtainStock(p).pleats*pleatSteps+1)
      let error=0
      for(const i of [0,47,146,238,end(t),47,0]){
        rig.sample(t,i/t.fps)
        rig.root.updateMatrixWorld(true)
        const f=frame(t,p.id,i,body)
        const travel=side*((f.p[0]-p.pos[0])*Math.cos(p.yaw)-(f.p[2]-p.pos[2])*Math.sin(p.yaw))-.041*p.length
        const {vertices:v}=fabric(p,side,travel)
        for(let j=0;j<top.length;j++){
          const a=top[j].clone().applyMatrix4(m.matrixWorld)
          const b=f.at([v[6*j],v[6*j+1],v[6*j+2]])
          error=Math.max(error,a.distanceTo(new Vector3(...b)))
        }
      }
      expect(error).toBeLessThan(1e-7)
    }
  }finally{rig.dispose()}
}

it('replays the whole number, both bars, affine cloth and the two unfastened performers',async()=>{
  const doc=duet()
  expect(placementProblem(doc.parts,undefined,doc.space)).toBeUndefined()
  expect(openMounts(doc)).toEqual([])
  const {scene,take,preview}=await replay(doc,t=>{
    const notes=cues(t)
    expect(notes.filter(n=>n.signal==='musicbox')).toHaveLength(17)
    for(const kind of ['stage','curtains']){
      const marks=notes.filter(n=>n.signal===kind)
      expect(marks).toHaveLength(1)
      expect(synthesize(marks[0],48000).some(x=>x!==0)).toBe(true)
    }
    expect(t.keys).toEqual(['velvet:0','velvet:1','show:0','score:0','score:1','puck:0','pip:0'])
  })
  const [,screen,stage]=doc.parts
  checkCloth(take,screen)
  expect(spin(take,stage).angle).toBeCloseTo(1,3)
  for(const key of ['velvet:0','velvet:1']){
    const cloth=scene.objects.find(o=>o.key===key)!.sections!.filter(s=>s.flex)
    expect(cloth.map(s=>s.finish).sort()).toEqual(['bronze','steel','sunflower','velvet'])
    expect(cloth.every(s=>s.instances===1)).toBe(true)
  }
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  const [,turn,music,wide]=plan.shots
  expect(plan.shots.map(s=>s.label)).toEqual(['Theatre curtains','Revolving stage','The comb','Curtain call'])
  expect(turn.t).toBeGreaterThan(.9)
  expect(take.hits.some(h=>h.a==='score'&&h.t===music.end)).toBe(true)
  let margin=1,separation=1
  for(let i=0;i<=end(take);i++){
    const t=i/take.fps
    if(t<turn.t||t>=music.t&&t<wide.t)continue
    const lens=plan.view(t)
    const birds=doc.parts.slice(-2).map(p=>{
      const f=frame(take,p.id,i)
      const {x,y,scale}=project(lens,f.at([0,.23*p.length,0]),16/9)
      const r=scale*.711*p.length
      margin=Math.min(margin,x-r*9/16,1-x-r*9/16,y-r,1-y-r)
      // Both wings fit inside a radius of 0.575 diameters.
      const wings=project(lens,f.at([0,.119*p.length,0]),16/9)
      return {x:wings.x,r:wings.scale*.575*p.length*9/16}
    })
    if(t>take.duration-.51){
      const [a,b]=birds
      separation=Math.min(separation,Math.abs(b.x-a.x)-a.r-b.r)
    }
  }
  expect(margin).toBeGreaterThan(.012)
  expect(separation).toBeGreaterThan(.012)
},30000)

it('waits for the actual opening and never cuts through a stalled curtain',async()=>{
  const doc=duet()
  doc.parts[0].tune!.enabled=0
  const t=await simulate(doc)
  expect(t.hits.some(h=>h.a==='velvet')).toBe(false)
  const plan=filmPlan(t,{speed:1,camera:'Director',scenery:true,muted:true})
  expect(plan.shots.map(s=>s.label)).toEqual(['Theatre curtains'])
  expect(plan.shots[0].end).toBe(t.duration)
})
