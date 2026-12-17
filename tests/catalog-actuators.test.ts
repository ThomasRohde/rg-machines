import {beforeAll,expect,it} from 'vitest'
import {Mesh,Quaternion,Vector3} from 'three/webgpu'
import {retainPalette} from '../src/art/materials'
import {aspect,filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {cues} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {power} from '../src/collection/power'
import type {Part,Take,V3} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {shaft} from '../src/props/gearing'
import {crankEye,motorBack,motorFront,reach,terminal,traveller} from '../src/props/power-layout'
import {powerAt,poweredFor} from '../src/props/power-recording'
import {localPoint,rollerEdge} from '../src/props/rig'
import {Sculpture} from '../src/viewport/sculpture'
import {workshopMeshes} from '../renderer/mesh'
import {transfer} from './catalog-actuators'
import {replay} from './catalog-check'

beforeAll(()=>retainPalette())

function bench(driver:Part,cell:Record<string,number>={},flip=false,extra:Part[]=[]){
  const source=part('battery','source',[-.27,0,0],{tune:{energy:8,...cell}})
  const parts=[driver,source,...extra]
  for(const i of [0,1]){
    const wire=part('lead','wire'+i,[0,0,.03],{material:i?'rubber':'red',
      ends:[terminal(source,i),terminal(driver,flip?1-i:i)]})
    wire.length=reach(wire,parts)!+.037
    parts.push(wire)
  }
  return machine('Bench',parts,2)
}

function track(take:Take,p:Part,i:number){
  const k=(i*take.keys.length+take.keys.indexOf(p.id+':0'))*7
  return {p:new Vector3().fromArray(take.samples,k),q:new Quaternion().fromArray(take.samples,k+3)}
}

it('tiles both faces of the dial once, with recessed pips, concentric journals and a supported crank eye',()=>{
  const rig=new Sculpture()
  try{
    for(const d of [.08,.149,.265]){
      const p=part('motor','wheel',[0,0,0],{length:d})
      rig.update([p],[])
      const wheel=rig.root.children.find(g=>g.userData.key==='wheel:0')!
      const a=new Vector3(),b=new Vector3(),c=new Vector3(),eye=new Vector3(...crankEye(p))
      let outer=0,sweep=0,front=0,back=0,tip=0,tail=0,pin=1
      wheel.traverseVisible(mesh=>{
        if(!(mesh instanceof Mesh))return
        const {index,attributes:{position}}=mesh.geometry
        const read=(v:Vector3,i:number)=>v.fromBufferAttribute(position,index?index.getX(i):i)
        const n=index?.count??position.count
        for(let i=0;i<n;i+=3){
          read(a,i);read(b,i+1);read(c,i+2)
          for(const v of [a,b,c]){
            const r=Math.hypot(v.x,v.y)
            if(v.z<=.05400001)outer=Math.max(outer,r)
            sweep=Math.max(sweep,r)
            tail=Math.min(tail,v.z)
            if(v.x*v.x+v.y*v.y<.0001)tip=Math.max(tip,v.z)
            pin=Math.min(pin,v.distanceTo(eye))
          }
          if(Math.abs(a.z-b.z)>1e-8||Math.abs(a.z-c.z)>1e-8)continue
          const area=Math.abs(b.sub(a).cross(c.sub(a)).z)*.5
          if(Math.abs(a.z-.054)<1e-8)front+=area
          if(Math.abs(a.z-.042)<1e-8)back+=area
        }
      })
      const circle=(r:number,n:number)=>n*.5*r*r*Math.sin(2*Math.PI/n)
      const area=circle(d*.482,144)-20*circle(d*.0074,24)
      expect(front).toBeCloseTo(area-circle(Math.min(.119*d,.0236),80)-3*circle(d*.014,24),7)
      expect(back).toBeCloseTo(area-circle(.0085,80)-4*circle(d*.014,24),7)
      expect(outer).toBeCloseTo(d*.5,7)
      expect(sweep).toBeCloseTo(Math.max(d*.5,.437*d+.006),7)
      expect(pin).toBeCloseTo(.0015,7)
      expect(tail).toBeCloseTo(-motorBack,7)
      expect(tip).toBeCloseTo(motorFront,7)
    }
  }finally{rig.dispose()}
})

it('keeps the shaft seated in the same socket across turns, yaw, polarity and backward seeks',async()=>{
  for(const front of [true,false]){
    const motor=part('motor','wheel',[0,0,0],{height:.208})
    const wheel=front?part('spur','gear',[.1,0,.16],{length:.098,height:.208,
      tune:{input:15,output:30},ends:[shaft(motor),null]}):
      part('flywheel','rim',[.23,0,0],{ends:[shaft(motor),null]})
    const doc=bench(motor,{},front,[wheel])
    const frame={...motor,yaw:front?.71:2.6}
    for(const p of doc.parts){
      p.pos=localPoint(frame,p.pos)
      p.yaw+=frame.yaw
    }
    const {take}=await replay(doc)
    const rig=new Sculpture()
    try{
      rig.update(doc.parts,[])
      const base=rig.root.children.find(g=>g.userData.key===wheel.id+':base')!
      const target=new Vector3(...localPoint(motor,[0,motor.height,
        front?motorFront+wheel.length*.024:-motorBack-wheel.length*.024]))
      let slip=0
      for(let i=take.fps*take.duration;i>=0;i--){
        rig.sample(take,i/take.fps)
        const rod=base.children.find(g=>g.visible&&g.scale.y<1&&g.scale.y>.02)!
        const end=new Vector3(0,-rod.scale.y*.5,0).applyQuaternion(rod.quaternion).add(rod.position)
        end.applyQuaternion(base.quaternion).add(base.position)
        slip=Math.max(slip,target.distanceTo(end))
      }
      expect(slip).toBeLessThan(.000003)
      expect(Math.sign(powerAt(take,motor.id,.01,1))).toBe(front?-1:1)
      expect(take.hits.some(h=>h.a===motor.id&&h.type==='signal')).toBe(true)
      expect(track(take,wheel,0).q.angleTo(track(take,wheel,60).q)).toBeGreaterThan(.1)
    }finally{rig.dispose()}
  }
},20000)

it('holds the armature on its guide and the spring on both shoulders even under a 12 V step',async()=>{
  for(const [length,mass,spring,force,ohms,volts,energy,yaw] of [
    [.08,.0048,220,18,3,12,1.25,0],[.08,.0048,5,18,3,12,3,0],
    [.152,.048,29,6.5,14,6,.76,Math.PI/2],[.24,.048,188,6.5,14,6,1.45,0],
    [.24,.48,5,.1,200,12,1.1,0],
  ]){
    const arm=part('solenoid','arm',[0,0,0],{length,mass,yaw,tune:{spring,force,ohms}})
    const {take}=await replay(bench(arm,{volts,energy},spring===188))
    const limit=traveller(arm)
    const stroke:number[]=[]
    let wander=0
    for(let i=0;i<=take.fps*take.duration;i++){
      const v=track(take,arm,i).p.applyAxisAngle(new Vector3(0,1,0),-yaw)
      stroke.push(v.x)
      wander=Math.max(wander,Math.hypot(v.y-.036,v.z+.012))
    }
    expect(wander).toBeLessThan(1e-6)
    expect(Math.min(...stroke)).toBeGreaterThan(-1e-6)
    const max=Math.max(...stroke),tick=stroke.findIndex(x=>x>.09*limit)
    const signal=take.hits.find(h=>h.a===arm.id&&h.type==='signal')
    if(force<1){
      expect(max).toBeGreaterThan(.001)
      expect(max).toBeLessThan(.002)
      expect(signal).toBeUndefined()
    }else{
      expect(signal!.t).toBe(tick/take.hz)
      const tip=localPoint(arm,[stroke[tick]+.467*length,.036,-.012])
      expect(new Vector3(...signal!.pos).distanceTo(new Vector3(...tip))).toBeLessThan(1e-6)
      expect(stroke.at(-1)).toBeCloseTo(0,6)
      if(spring===188)expect(max/limit).toBeCloseTo(.31,2)
      else expect(max).toBeCloseTo(limit,6)
      if(force===18)for(const x of stroke.slice(1,8))expect(x).toBeCloseTo(limit,6)
    }

    const rig=new Sculpture()
    try{
      rig.update(take.machine.parts,[])
      const base=rig.root.children.find(g=>g.userData.key==='arm:base')!
      const helix=base.children.find(g=>g instanceof Mesh&&!g.userData.rigid&&g.material.name==='steel') as Mesh
      for(const i of [stroke.indexOf(max),0,1,2,4,8,12,20,60,78,126,180,236,480]){
        rig.sample(take,i/take.fps)
        const a=helix.geometry.attributes.position
        const n=Math.round(length*63+1)
        let bore=1,min=1,end=-1
        for(let j=0;j<a.count;j++){
          bore=Math.min(bore,Math.hypot(a.getY(j)-.036,a.getZ(j)+.012))
          min=Math.min(min,a.getX(j))
          end=Math.max(end,a.getX(j))
        }
        expect(a.count).toBe(12*(n*36+1))
        expect((end-min)/n).toBeGreaterThan(.00175)
        expect(bore-.007).toBeGreaterThan(.003)
        expect(min-.2135*length).toBeLessThan(.00093)
        expect(min-.2135*length).toBeGreaterThan(0)
        expect(end-.399*length-stroke[i]).toBeGreaterThan(-.00052)
        expect(end-.399*length-stroke[i]).toBeLessThan(.00068)
      }
    }finally{rig.dispose()}
  }
},28000)

it('pushes a heavy marble with the rubber face without skipping through it',async()=>{
  for(const [mass,force,length,spring] of [[.0048,18,.08,5],[.048,6.5,.152,29],[.48,18,.24,220]]){
    const arm=part('solenoid','arm',[0,0,0],{mass,length,tune:{spring,force,ohms:3}})
    const ball=part('marble','ball',[length*.467+.039,0,-.012],{length:.064,mass:.19})
    const t=await simulate(bench(arm,{volts:12,energy:1.6},false,[ball]))
    const a=t.solverSamples!
    let min=1,distance=0
    for(let j=0;j<a.length;j+=14){
      const x=Math.abs(a[j+7]-a[j]-.433*length)-.034*length
      const r=Math.hypot(a[j+8]-.036,a[j+9]+.012)-.016
      min=Math.min(min,Math.hypot(Math.max(0,x),Math.max(0,r))-.032)
      distance=Math.max(distance,a[j+7]-a[7])
    }
    expect(min).toBeGreaterThan(-.000028)
    expect(min).toBeLessThan(.00008)
    expect(distance).toBeGreaterThan(.015)
    expect(t.hits.some(h=>h.type==='impact'&&[h.a,h.b].includes(arm.id)&&[h.a,h.b].includes(ball.id))).toBe(true)
  }
},15000)

it('suspends the moving diaphragm below an open grille and starts vibration on each electrical edge',async()=>{
  for(const pitch of [120,422,1280]){
    const sound=part('buzzer','voice',[0,0,0],{tune:{pitch}})
    const {take}=await replay(bench(sound,{energy:.68},pitch===422))
    const [note]=cues(take).filter(c=>c.signal==='buzzer')
    const on=1/take.hz,off=note.start+note.duration
    expect(note.start).toBe(on)
    expect(note.pitch*440).toBeCloseTo(pitch,6)
    expect(off).toBeLessThan(1.6)
    expect(Math.sign(powerAt(take,sound.id,on,2))).toBe(pitch===422?-1:1)
    const times=[on+.25/pitch,off,on+.75/pitch,0,on,on+1.25/pitch,on+.25/pitch]
    const flex:Float32Array[]=[]
    const layers=workshopMeshes(take,new Set([sound.id]),times,(kind,buf)=>{
      if(kind==='flex')flex.push(buf as Float32Array)
    }).get('voice:base')!.filter(s=>s.flex)
    for(const [i,t] of times.entries()){
      const layer=(finish:string)=>flex[i*layers.length+layers.findIndex(s=>s.finish===finish)]
      const disk=layer('brassRim'),rim=layer('rubber')
      const powered=t>=on&&t<off
      expect(layer('core').some(Boolean)).toBe(powered)
      expect(layer('persimmon').some(Boolean)).toBe(!powered)
      const range=(a:Float32Array)=>{
        let min=1,max=-1
        for(let j=1;j<a.length;j+=8){
          min=Math.min(min,a[j])
          max=Math.max(max,a[j])
        }
        return [min,max]
      }
      const [lower,upper]=range(disk),[fixed,moving]=range(rim)
      const y=.0425+[1,0,-1,0,0,1,1][i]*.00156
      expect(lower).toBeCloseTo(y-.00019,7)
      expect(upper).toBeCloseTo(y+.00081,7)
      expect(upper).toBeLessThan(.04727)
      expect(lower).toBeGreaterThan(.035)
      expect(fixed).toBeCloseTo(.0398,7)
      expect(moving).toBeCloseTo(y,7)
    }
    const row=take.circuit!.find(c=>c.id===sound.id)!
    row.rows=[0,0,0,0,27,42,5950,10000,28,39,4210,7725,65,0,0,0,95,42,5950,10000,119,0,0,0]
    const starts=cues(take).filter(c=>c.signal==='buzzer').map(c=>c.start)
    expect(starts).toEqual([27/take.hz,95/take.hz])
    for(const [n,age] of [[96,1],[27,0],[56,29],[95,0],[65,0],[96,1],[118,23]]){
      expect(poweredFor(take,sound.id,n/take.hz)).toBeCloseTo(age/take.hz,8)
    }
  }
},16000)

it('distinguishes a current from enough voltage for a tone or enough speed for a crank event',async()=>{
  const sound=part('buzzer','chime',[0,0,0],{tune:{ohms:3}})
  const doc=bench(sound,{volts:1.5})
  const pack=doc.parts[1],resistor=part('lamp','drop',[.233,0,0],{tune:{ohms:200}})
  doc.parts[3].ends![1]=terminal(resistor,1)
  doc.parts[3].length=.62
  doc.parts.push(resistor,part('lead','across',[0,0,0],{length:.26,ends:[terminal(sound,1),terminal(resistor,0)]}))
  const t=await simulate(doc)
  expect(powerAt(t,pack.id,1,3)).toBeLessThan(1)
  expect(powerAt(t,sound.id,1,2)).toBeGreaterThan(0)
  expect(powerAt(t,sound.id,1,2)).toBeLessThan(1.12)
  expect(powerAt(t,sound.id,1)).toBe(0)
  expect(cues(t).some(c=>c.signal==='buzzer')).toBe(false)
  const motor=part('motor','wheel',[0,0,0],{length:.265,height:.718,mass:1.19,tune:{ratio:90,brake:47,ohms:200}})
  const slow=await simulate(bench(motor,{volts:1.5,energy:.1}))
  expect(powerAt(slow,motor.id,.2,1)).toBeGreaterThan(0)
  expect(slow.hits.some(h=>h.a===motor.id&&h.type==='signal')).toBe(false)
  expect(track(slow,motor,120).q.angleTo(track(slow,motor,0).q)).toBeGreaterThan(.01)
})

it('shows the hand-off from the roller to the second circuit without driving the sound from a timer',async()=>{
  const {design,pusher,log,pad,sound,motor}=transfer()
  const {take,preview}=await replay(design)
  expect(take.keys).toEqual(['arm:0','log:0','plate:0','wheel:0'])
  const signals=take.hits.filter(h=>h.type==='signal').map(h=>[h.a,Math.round(h.t*take.hz)])
  expect(signals).toEqual([['start',1],['arm',22],['plate',148],['voice',148],['pack',148],['wheel',149]])
  const notes=cues(take)
  for(const signal of ['motor','solenoid','buzzer','pad'])expect(notes.some(c=>c.signal===signal)).toBe(true)
  const tone=notes.find(c=>c.signal==='buzzer')!
  expect(tone.start).toBe(148/240)
  expect(tone.pitch*440).toBeCloseTo(467,6)
  expect(powerAt(take,sound.id,tone.start+tone.duration)).toBe(0)
  expect(powerAt(take,sound.id,tone.start+tone.duration-1/240)).toBeGreaterThan(0)
  const {shots,view}=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  expect(shots.map(s=>s.label)).toEqual([pusher.name,pad.name,sound.name,motor.name,'The circuit'])
  const landing=take.hits.find(h=>h.type==='impact'&&[h.a,h.b].includes(pad.id))!
  const edge=rollerEdge(log.length,log.width)
  let worst=0,margin=1
  for(let i=0;i<=take.fps*take.duration;i++){
    const pose=track(take,log,i),t=i/take.fps
    const u=new Vector3(0,0,1).applyQuaternion(pose.q).y
    const tip=pose.p.y-Math.sqrt(1-u*u)*(log.length*.5-edge)-Math.abs(u)*(log.width*.5-edge)-edge
    if(t>=landing.t)worst=Math.max(worst,track(take,pad,i).p.y+.006-tip)
    if(t<shots[1].end){
      const {x,y,scale}=project(view(t),pose.p.toArray(),aspect)
      const r=log.length*.5*scale
      margin=Math.min(margin,x-r/aspect,y-r,1-x-r/aspect,1-y-r)
    }
  }
  expect(worst).toBeLessThan(.00008)
  expect(margin).toBeGreaterThan(.023)
  expect((await simulate(design)).solverSamples).toEqual(take.samples)
  const dead=await simulate(transfer(1.35,.44,.073,15,0).design)
  expect(dead.hits.some(h=>h.type==='signal'&&[pusher.id,pad.id,motor.id,sound.id].includes(h.a))).toBe(false)
  expect(cues(dead).some(c=>c.signal==='buzzer')).toBe(false)
},18000)

it('keeps the working end of the crank in the frame on a rotated hoist and on a standalone motor',async()=>{
  for(const single of [true,false]){
    const doc=single?bench(part('motor','wheel',[0,0,0])):power()
    const motor=doc.parts.find(p=>p.kind==='motor')!
    const frame={...motor,yaw:-Math.PI*.82,pos:[.023,0,.03] as V3}
    for(const p of doc.parts){
      p.pos=localPoint(frame,p.pos)
      p.yaw+=frame.yaw
    }
    const t=await simulate(doc)
    const {view,shots}=filmPlan(t,{speed:1,camera:'Director',scenery:true,muted:true})
    if(!single)expect(shots.map(s=>s.label)).toEqual(['Magnetic switch',motor.name,'Buzzer','The load','Lamp','The circuit'])
    else expect(shots.map(s=>s.label)).toEqual([motor.name])
    let margin=1
    for(const cut of shots.filter(s=>s.label===motor.name||s.label==='The load')){
      for(let i=Math.ceil(cut.t*t.fps);i<cut.end*t.fps;i++){
        const pose=track(t,motor,i)
        const crank=new Vector3(...crankEye(motor)).applyQuaternion(pose.q).add(pose.p)
        const top=localPoint(motor,[0,motor.height+motor.length*.5,.054])
        for(const target of [crank.toArray(),top]){
          const {x,y,scale}=project(view(i/t.fps),target,aspect)
          margin=scale>0?Math.min(margin,x,y,1-x,1-y):-1
        }
      }
    }
    expect(margin).toBeGreaterThan(.026)
  }
},16000)
