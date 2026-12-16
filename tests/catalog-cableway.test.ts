import {beforeAll,expect,it} from 'vitest'
import {Mesh,Vector3} from 'three/webgpu'
import {retainPalette} from '../src/art/materials'
import {filmPlan} from '../src/cinema/filmPlan'
import {cues,sourceAt,synthesize} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {machineFrom} from '../src/documents/format'
import {placementProblem} from '../src/documents/placement'
import type {Part,Take,V3} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {eyelets,span} from '../src/props/anchors'
import {cable,mountedEye} from '../src/props/cables'
import {cableRadius,cableway,curtainLayout,fallOf,gantry,liftFloor,liftPitch,liftRope,towRing,travel} from '../src/props/curtain-layout'
import {localPoint} from '../src/props/rig'
import {wheel} from '../src/props/wire-layout'
import {Sculpture} from '../src/viewport/sculpture'
import {nightMail} from './catalog-cableway'
import {replay} from './catalog-check'

beforeAll(()=>retainPalette())

function at(take:Take,key:string,i:number){
  const k=take.keys.indexOf(key)
  if(k<0)throw Error(key)
  return new Vector3().fromArray(take.samples,(i*take.keys.length+k)*7)
}
const frames=(take:Take)=>take.samples.length/(take.keys.length*7)
const dense=(take:Take)=>take.solverSamples?{...take,fps:take.hz,samples:take.solverSamples}:take
const signal=(take:Take,p:Part)=>take.hits.find(h=>h.type==='signal'&&h.a===p.id)?.t

it('mates both rubber stops with the sloping yoke, not the car or the wheel rims',()=>{
  for(const width of [.073,.156,.328])for(const length of [.342,1.135,4.85]){
    for(const fall of [20,Math.min(length*.93*1000,2140)]){
      const car=part('trolley','car',[.13,.02,-.3],{width,length,height:.086,tune:{fall}})
      const {shoulder,slant,end,z,at,level,r,barrel,buffer,yokeZ}=cableway(car)
      const c=Math.cos(slant),s=Math.sin(slant)
      const rollers=curtainLayout(car)[1].shapes.filter(sh=>sh.tag==='roller')
      expect(rollers).toHaveLength(2)
      for(const sign of [-1,1]){
        const x=sign*length*.5,y=car.height+(sign===1?0:fallOf(car))
        const b=buffer(sign),tip=b.point(b.length)
        expect(tip[0]).toBeCloseTo(x+sign*c*barrel*.5,9)
        expect(tip[1]).toBeCloseTo(y+level+sign*s*barrel*.5,9)
        expect(tip[2]).toBe(yokeZ)
        expect(b.length).toBeGreaterThan(width*.17)
        expect(at(end*sign)).toBeGreaterThan(.048)
        for(const [i,w] of rollers.entries()){
          const [dx,dy,dz]=w.pos
          expect((y+dy-at(x+dx))*c).toBeCloseTo(r+cableRadius,10)
          expect(dz).toBe(z)
          expect(dy).toBe(shoulder(i?1:-1))
          expect((end-Math.abs(x+dx))/c).toBeGreaterThan(r+.035)
        }
      }
    }
  }
})

it('remaps the old named car eye only, without modifying an authored attachment or the take',()=>{
  const {parts:[p]}=nightMail()
  const e=eyelets(p)[0].eye,old={...e,local:[p.width*.615,p.width*.236,0] as V3}
  const custom={...old,local:[old.local[0],old.local[1],.001] as V3}
  expect(e.local).toEqual(towRing(p).eye)
  expect(mountedEye(p,old)).toEqual(e.local)
  expect(old.local[0]).toBeLessThan(e.local[0]-.008)
  expect(mountedEye(p,custom)).toEqual(custom.local)
})

it('holds light loads and releases the parking brake on a heavier one at both step limits',async()=>{
  for(const hz of [60,240,960])for(const mass of [.048,.093]){
    const p=part('trolley','car',[.08,0,-.17],{yaw:1.04,tune:{load:72}})
    const start:V3=[-p.length*.5,p.height+fallOf(p),0]
    const q=part('weight','parcel',localPoint(p,[start[0],start[1]+.0048,0]),
      {length:.038,height:.044,width:.04,mass})
    const t=dense(await simulate(machine('Latch',[p,q],1,'room'),hz))
    const distance=at(t,'car:0',frames(t)-1).distanceTo(new Vector3(...localPoint(p,start)))
    if(mass<.072){
      expect(distance).toBeLessThan(.0005)
      expect(signal(t,p)).toBeUndefined()
    }else{
      expect(distance).toBeGreaterThan(.045)
      expect(signal(t,p)).toBeDefined()
    }
  }
})

it('keeps descending marbles on both decks at 60 through 960 Hz, with no slide overrun or cable stretch',async()=>{
  for(const car of [false,true])for(const hz of [60,120,240,480,960]){
    const p=car?part('trolley','rig',[0,0,0],{yaw:-.159,length:1.336,height:.492,width:.176,tune:{load:27,fall:563}}):
      part('lift','rig',[0,0,0],{height:.62,tune:{weight:127,brake:.35}})
    const start=car?p.height+fallOf(p):liftFloor(p),deck=car?.0045:.009
    const cargo=part('marble','cargo',localPoint(p,[car?-p.length*.5:0,start+deck+.0003+(car?.32:.59),0]),
      {length:.051,mass:car?.137:.169})
    const t=dense(await simulate(machine('Change of direction',[p,cargo],2,'room'),hz))
    const a=at(t,'rig:0',0)
    let gap=1,over=0,stretch=0,when=0
    for(let i=0;i<frames(t);i++){
      const b=at(t,'rig:0',i),q=at(t,'cargo:0',i)
      const d=a.distanceTo(b)
      gap=Math.min(gap,q.y-b.y-deck-cargo.length*.5)
      if(!when&&d>(car?Math.min(travel(p)*.052,.036):.018))when=i/t.fps
      if(car)over=Math.max(over,d-travel(p),b.y-start,p.height-b.y)
      else{
        const y=at(t,'rig:1',i).y
        over=Math.max(over,b.y-p.height-.027,.027-b.y,.052-y,y-p.height-.052)
        stretch=Math.max(stretch,p.height+.079-y-b.y)
      }
    }
    expect(gap).toBeGreaterThan(-.00003)
    expect(gap).toBeLessThan(.00005)
    expect(over).toBeLessThan(.000001)
    expect(stretch).toBeLessThan(.000001)
    expect(Math.abs(signal(t,p)!-when)).toBeLessThan(t.fps===hz?.000001:1/t.fps)
  }
})

it('takes up surplus in a smooth return run clear of the head, keeping both terminals seated',async()=>{
  const rig=new Sculpture()
  try{
    const car=part('lift','rig',[.238,0,-.198],{yaw:.855,height:.62,mass:.093,
      tune:{weight:144,brake:18,start:34}})
    const drop=part('weight','cargo',localPoint(car,[.0154,liftFloor(car)+.009+2.38,.008]),
      {yaw:-.541,length:.037,height:.044,width:.046,mass:.12})
    const t=dense(await simulate(machine('Slack',[car,drop],2,'room')))
    rig.update(t.machine.parts,[])
    const base=rig.root.children.find(g=>g.userData.key==='rig:base')!
    const rope=base.children.find(o=>o instanceof Mesh&&o.geometry.attributes.position.count===12*193) as Mesh
    const wheel=base.children.find(o=>o.children.some(m=>m.userData.affine))!
    const {front,back,axle,beam,z}=gantry(car)
    const v=new Vector3()
    const ring=(i:number)=>{
      const centre=new Vector3()
      for(let j=0;j<12;j++)centre.add(v.fromBufferAttribute(rope.geometry.attributes.position,i*12+j))
      return centre.divideScalar(12)
    }
    const arc=192*liftPitch*Math.sin(Math.PI/192)
    let most=0,deviation=0,worst=0,rim=0,clear=1
    for(let i=0;i<frames(t);i++){
      rig.sample(t,i/t.fps)
      const floor=at(t,'rig:0',i).y,block=at(t,'rig:1',i).y
      expect(wheel.rotation.x*liftPitch).toBeCloseTo(liftFloor(car)-floor,7)
      const excess=floor+block-car.height-.079
      most=Math.max(most,excess)
      let sum=0,a=ring(0)
      deviation=Math.max(deviation,a.distanceTo(new Vector3(0,floor+.057,front)))
      for(let k=1;k<=192;k++){
        const b=ring(k)
        sum+=a.distanceTo(b)
        if(k>=48&&k<=144)rim=Math.max(rim,Math.abs(Math.hypot(b.y-beam,b.z-axle)-liftPitch))
        if(k>144){
          const u=Math.max(0,Math.abs(b.y-beam)-.011)
          const d=Math.max(0,Math.abs(b.z-(z-.1185))-.0095)
          clear=Math.min(clear,Math.hypot(u,d))
        }
        if(k===145||k===192)deviation=Math.max(deviation,Math.abs(a.z-b.z))
        a=b
      }
      deviation=Math.max(deviation,a.distanceTo(new Vector3(0,block+.033,back)))
      worst=Math.max(worst,Math.abs(sum-(beam*2-car.height-.079-.057-.033+arc)))
    }
    expect(most).toBeGreaterThan(.13)
    expect(clear).toBeGreaterThan(liftRope+.0005)
    expect(rim).toBeLessThan(1e-7)
    expect(deviation).toBeLessThan(1e-7)
    expect(worst).toBeLessThan(.000002)
  }finally{rig.dispose()}
})

it('preserves both moving frames through export, with real cargo, the pulley, all signals and arbitrary seeks',async()=>{
  const design=nightMail()
  expect(placementProblem(design.parts,undefined,design.space)).toBeUndefined()
  const {preview,take,scene}=await replay(design,t=>{
    const [car,parcel,lift,head,post]=t.machine.parts
    const [eye,stud]=[car,lift].map(p=>new Vector3(...eyelets(p)[0].eye.local))
    expect(t.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['car','head','lift'])
    expect(t.hits.filter(h=>h.type==='impact')).toHaveLength(8)
    let stretch=0,gap=0,slack=0,peak=0
    for(let i=0;i<frames(t);i++){
      const a=at(t,'car:0',i),b=at(t,'lift:0',i),ball=at(t,'parcel:0',i),load=at(t,'post:0',i)
      gap=Math.min(gap,ball.y-a.y-.0045-parcel.length*.5,load.y-b.y-.009-post.height*.5)
      const x=a.add(eye).toArray()
      const y=b.add(stud).toArray()
      const excess=cable(head,x,y).length-head.length
      stretch=Math.max(stretch,excess)
      slack=Math.max(slack,-excess)
      peak=Math.max(peak,y[1]-.009)
    }
    expect(peak).toBeGreaterThan(.36)
    expect(slack).toBeCloseTo(.009,5)
    expect(stretch).toBeLessThan(.000251)
    expect(gap).toBeGreaterThan(-.00004)
    const end=frames(t)-1
    expect(at(t,'car:0',0).distanceTo(at(t,'car:0',end))).toBeCloseTo(travel(car),6)
    expect(at(t,'parcel:0',end).x-at(t,'car:0',end).x).toBeGreaterThan(.05)
    expect(at(t,'lift:0',end).y).toBeCloseTo(.361,3)
  })
  const again=await simulate(machineFrom(design))
  expect(Buffer.from(again.solverSamples!.buffer).equals(Buffer.from(preview.solverSamples!.buffer))).toBe(true)
  expect(again.hits).toEqual(preview.hits)
  const {shots}=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  expect(shots.map(s=>s.label)).toEqual(['Zip-line trolley','Pulley','Counterweighted lift','Arrival'])
  const finishes=(key:string)=>scene.objects.find(o=>o.key===key)!.sections!
  for(const key of ['car:0','lift:base']){
    const rims=finishes(key).filter(s=>s.instances===1)
    expect(rims.map(r=>r.finish)).toEqual(expect.arrayContaining(['green','spunGold','bronze','scarlet']))
    expect(rims.filter(r=>r.finish==='scarlet')).toHaveLength(key==='car:0'?2:1)
  }
  expect(finishes('lift:base').some(s=>s.finish==='cord'&&s.flex&&!s.instances)).toBe(true)
  for(const t of [preview,take]){
    const ride=cues(t).filter(c=>c.ride)
    for(const [kind,id] of [['trolley','car'],['lift','lift']] as const){
      const sounds=ride.filter(c=>c.signal===kind)
      expect(sounds).toHaveLength(2)
      const [a,b]=sounds
      expect(a.start).toBeCloseTo(signal(t,t.machine.parts.find(p=>p.id===id)!)!,7)
      expect(a.start+a.duration).toBeCloseTo(b.start,7)
      expect(b.start+b.duration).toBeLessThan(3.6)
      const {rates,rate,offset}=b.ride!
      const during=(u:number,v:number)=>rates.slice(Math.ceil((u-b.start)*rate+offset),Math.floor((v-b.start)*rate+offset))
      expect(during(3.12,3.32).every(v=>v===0)).toBe(true)
      // The final knock of the marble against the cheek lightly
      // rocks both cars. At 60 Hz this is shorter than one sample.
      if(t.fps===240)expect(during(3.39,3.46).some(v=>v>0)).toBe(true)
      expect(sourceAt(a,1)).toEqual(at(t,id+':0',t.fps).toArray())
      const audio=synthesize(b,48000)
      expect(audio.every(Number.isFinite)).toBe(true)
      expect(audio.some(v=>Math.abs(v)>.001)).toBe(true)
      expect(audio.slice(-480).every(x=>Math.abs(x)<.00001)).toBe(true)
    }
  }
})

it('winds a real drum onto the lift and seats the travelling block of a tackle on the deck',async()=>{
  for(const kind of ['drum','tackle'] as const){
    const drum=kind==='drum'
    const [car,ball,lift]=nightMail().parts
    const head=part(kind,'line',[.256,0,0],{width:.196,height:1.824})
    car.tune!.brake=3.14
    if(drum){
      lift.pos=[0,0,0];lift.height=.723;lift.yaw=Math.PI
      lift.mass=.15;lift.tune!.brake=3.14;lift.tune!.weight=101
      head.height=1.293;head.pos[0]=wheel(head);head.tune!.wind=1.05
      head.ends=[eyelets(lift)[0].eye,null]
    }else{
      lift.pos[0]=head.pos[0]+2*wheel(head)
      head.ends=[eyelets(car)[0].eye,eyelets(lift)[0].eye]
    }
    const parts=drum?[lift,head]:[car,ball,lift,head]
    head.length=cable(head,...span(head,parts)).length+.009
    const {take}=await replay(machine('Rigging',parts,3.8,'room'))
    expect(signal(take,lift)).toBeDefined()
    expect(signal(take,head)).toBeDefined()
    let extension=0,spin=0,peak=0
    for(let i=0;i<frames(take);i++){
      const load=at(take,'lift:0',i)
      peak=Math.max(peak,load.y-.027)
      const end=load.add(new Vector3(0,.009,0)).toArray()
      if(drum){
        const j=(i*take.keys.length+take.keys.indexOf('line:0'))*7
        const delta=2*Math.atan2(take.samples[j+5],take.samples[j+6])-spin
        spin+=Math.atan2(Math.sin(delta),Math.cos(delta))
      }
      const a=drum?end:at(take,'car:0',i).add(new Vector3(...towRing(car).eye)).toArray()
      extension=Math.max(extension,cable(head,a,end,spin).length-head.length-spin*wheel(head))
    }
    expect(extension).toBeLessThan(.000252)
    if(drum){
      expect(peak).toBeCloseTo(.221,2)
      expect(spin).toBeLessThan(-2.6)
      continue
    }
    expect(peak).toBeCloseTo(.173,2)
    const rig=new Sculpture()
    try{
      rig.update(parts,[])
      for(const i of [87,675,296,0,890]){
        rig.sample(take,i/take.fps)
        rig.root.updateMatrixWorld(true)
        const deck=at(take,'lift:0',i).y+.009
        let min=1,side=1
        const v=new Vector3()
        rig.root.children.find(o=>o.userData.key==='line:base')!.traverseVisible(m=>{
          if(!(m instanceof Mesh)||m.userData.rigid)return
          const a=m.geometry.attributes.position
          for(let j=0;j<a.count;j++){
            v.fromBufferAttribute(a,j).applyMatrix4(m.matrixWorld)
            min=Math.min(min,v.y-deck)
            if(Math.abs(v.z)>.02)side=Math.min(side,v.y-deck)
          }
        })
        expect(min).toBeCloseTo(0,6)
        expect(side).toBeGreaterThan(.003)
      }
    }finally{rig.dispose()}
  }
})

it('arrests a heavy car when the scale bottoms, preserving the short recoil after the stop',async()=>{
  for(const hz of [60,240]){
    const [car,ball]=nightMail().parts
    car.tune!.brake=.01
    ball.mass=.517
    const meter=part('springscale','meter',[.141,1.412,0],{length:.109,height:.382,tune:{rate:86}})
    const line=part('cord','line',[-.232,.79,0],{width:.004,material:'red',
      ends:[eyelets(car)[0].eye,eyelets(meter)[0].eye]})
    const parts=[car,ball,meter,line]
    line.length=cable(line,...span(line,parts)).length+.136
    const t=dense(await simulate(machine('Full scale',parts,1.5,'room'),hz))
    let max=0,hook=0,recoil=0,x=-1
    for(let i=0;i<frames(t);i++){
      const a=at(t,'car:0',i).add(new Vector3(...towRing(car).eye))
      const b=at(t,'meter:0',i)
      max=Math.max(max,a.distanceTo(b)-line.length)
      hook=Math.max(hook,at(t,'meter:0',0).y-b.y)
      x=Math.max(x,a.x)
      recoil=Math.max(recoil,x-a.x)
    }
    expect(hook).toBeCloseTo(meter.height*.304,6)
    expect(max).toBeLessThan(.000254)
    expect(recoil).toBeGreaterThan(.001)
    expect(signal(t,meter)).toBeDefined()
  }
})
