import {beforeAll,expect,it} from 'vitest'
import {Mesh,Vector3} from 'three/webgpu'
import {retainPalette} from '../src/art/materials'
import {aspect,filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {blocked,obstacles} from '../src/cinema/visibility'
import {cues,synthesize} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {machineFrom} from '../src/documents/format'
import {placementProblem} from '../src/documents/placement'
import type {Part,Take,V3} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {eyelets,pointAt,span} from '../src/props/anchors'
import {cable,mountedEye} from '../src/props/cables'
import {catchArm,catchTravel,curtainLayout,deckAngle,deckTip} from '../src/props/curtain-layout'
import {localPoint} from '../src/props/rig'
import {blockShank,cordRadius,returnHeight,wheel} from '../src/props/wire-layout'
import {Sculpture} from '../src/viewport/sculpture'
import {replay} from './catalog-check'
import {crossingRun,raisedSpan} from './catalog-crossings'

beforeAll(()=>retainPalette())

function frame(t:Take,p:Part,i:number){
  const k=t.keys.indexOf(p.id+':0')
  if(k<0)throw Error(p.id)
  const j=(i*t.keys.length+k)*7,a=t.samples
  const at=(v:V3):V3=>pointAt([a[j],a[j+1],a[j+2]],[a[j+3],a[j+4],a[j+5],a[j+6]],v)
  return {x:a[j],y:a[j+1],z:a[j+2],a:deckAngle(a[j+3],a[j+4],a[j+5],a[j+6],p.yaw),at}
}

const dense=(t:Take)=>t.solverSamples?{...t,samples:t.solverSamples,fps:t.hz}:t
const end=(t:Take)=>Math.round(t.fps*t.duration)
const cue=(t:Take,p:Part)=>t.hits.find(h=>h.type==='signal'&&h.a===p.id)?.t

function checkAxle(t:Take,p:Part){
  const [,b]=curtainLayout(p)
  const [lo,hi]=b.hinge!.limits!
  const [x,y,z]=b.pos
  let drift=0,over=0,stop=-1
  for(let i=0;i<=end(t);i++){
    const u=frame(t,p,i)
    const tip=u.at([p.length,0,0])
    const target=localPoint(p,[(Math.cos(u.a)-.5)*p.length,p.height+Math.sin(u.a)*p.length,0])
    drift=Math.max(drift,Math.hypot(u.x-x,u.y-y,u.z-z),Math.hypot(tip[0]-target[0],tip[1]-target[1],tip[2]-target[2]))
    over=Math.max(over,u.a-hi,lo-u.a)
    if(stop<0&&(p.kind==='trapdoor'?u.a<-.296:p.tune!.raise>0&&u.a<=.00001))stop=i
  }
  expect(drift).toBeLessThan(.000001)
  expect(over).toBeLessThan(.000001)
  if(t.hz===t.fps&&stop>=0)expect(cue(t,p)).toBeCloseTo(stop/t.fps,8)
}

it('keeps both deck faces continuous through the stars, inlays and flush screw slots',()=>{
  const rig=new Sculpture()
  try{
    for(const material of ['ivory','red'] as const)for(const d of [.076,.152,.38])for(const w of [.057,.285]){
      const p=part('trapdoor','hatch',[0,0,0],{length:d,width:w,height:d+.028,material})
      rig.update([p],[])
      const leaf=rig.root.children.find(g=>g.userData.key==='hatch:0')!
      const a=new Vector3(),b=new Vector3(),c=new Vector3()
      for(const side of [-1,1]){
        // The rounded return starts 0.56 mm in. Only the flat
        // centre, without the D-shaped knuckle, is decorated.
        const r=.00056,start=.00758
        let area=0,back=0
        for(const m of leaf.children)if(m instanceof Mesh){
          const {attributes:{position},index}=m.geometry
          const at=(i:number)=>index?index.getX(i):i
          for(let i=0;i<(index?.count??position.count);i+=3){
            a.fromBufferAttribute(position,at(i))
            b.fromBufferAttribute(position,at(i+1))
            c.fromBufferAttribute(position,at(i+2))
            if([a,b,c].some(v=>Math.abs(v.y-.006*side)>1e-8||v.x<start+r-1e-7||
              v.x>d-r+1e-7||Math.abs(v.z)>w*.5-r+1e-7))continue
            const face=b.sub(a).cross(c.sub(a)).y*side*.5
            area+=Math.abs(face)
            back+=Math.max(0,-face)
          }
        }
        expect(back).toBeLessThan(1e-10)
        expect(area).toBeCloseTo((d-start-2*r)*(w-2*r),7)
      }
    }
  }finally{rig.dispose()}
})

it('lands on the pads without drifting through a stop, including a 12 ms closure',async()=>{
  for(const hz of [60,120,240,480,960])for(const large of [false,true]){
    const p=part('drawbridge','span',[-.327,.103,.921],{length:large?.705:.141,height:large?.355:.071,
      width:large?.26:.052,yaw:-.89,mass:large?1.27:.0127,tune:{raise:81,drag:1,spring:large?0:1.9}})
    const t=dense(await simulate(machine('Touch down',[p],1,'room'),hz))
    checkAxle(t,p)
    expect(cue(t,p)).toBeLessThan(large?.8:.018)
    expect(t.hits).toHaveLength(1)
    expect(Math.abs(frame(t,p,end(t)).a)).toBeLessThan(.00001)
  }
})

it('respects the maximum hinge brake on the lightest short span at every rate',async()=>{
  const p=part('drawbridge','span',[0,0,0],{length:.141,height:.189,width:.218,mass:.0127,
    yaw:.791,tune:{raise:32,spring:0,drag:840}})
  for(const hz of [60,120,240,480,960]){
    const t=dense(await simulate(machine('Viscous',[p],2,'room'),hz))
    const degrees=frame(t,p,end(t)).a*180/Math.PI
    expect(degrees).toBeGreaterThan(30.94)
    expect(degrees).toBeLessThan(31.04)
    expect(t.hits).toHaveLength(0)
  }
})

function weigh(far:boolean,marble=false){
  const rig=part('trapdoor','rig',[.04,0,-.013],{width:.103,yaw:.493,
    ...(marble?{length:.205,height:.228,mass:.041,tune:{trip:112}}:{length:.271,height:.337,mass:.072,tune:{trip:238}})})
  const arm=marble?(far?.73:.242):(far?.808:.55)
  const foot=localPoint(rig,[(arm-.5)*rig.length,rig.height+.006,0])
  const cargo=marble?part('marble','cargo',foot,{length:.049,mass:.104}):
    part('weight','cargo',foot,{length:.044,height:.045,mass:.178})
  return machine('A lever',[rig,cargo],1,'room')
}

it('rates the trip by torque and holds a balanced load without false impacts',async()=>{
  for(const marble of [false,true])for(const far of [false,true]){
    const m=weigh(far,marble)
    const [p]=m.parts
    expect(placementProblem(m.parts,undefined,m.space)).toBeUndefined()
    for(const hz of [60,240,960]){
      const t=dense(await simulate(m,hz))
      checkAxle(t,p)
      expect(t.hits.some(h=>h.t<.06)).toBe(false)
      if(far){
        expect(cue(t,p)).toBeLessThan(.2)
        expect(frame(t,p,end(t)).a).toBeLessThan(-1.48)
      }else{
        expect(t.hits).toHaveLength(0)
        expect(Math.abs(frame(t,p,end(t)).a)).toBeLessThan(.0001)
      }
    }
  }
})

it('slides both rollers against the moving underside and resets them on reverse seeks, even without events',async()=>{
  const rig=new Sculpture()
  try{
    const m=weigh(true)
    const t={...dense(await simulate(m)),hits:[]}
    const [p]=m.parts,arm=catchArm(p)
    rig.update(m.parts,[])
    const base=rig.root.children.find(g=>g.userData.key==='rig:base')!
    const pins=base.children.filter(g=>g.children.some(o=>o.userData.affine))
    expect(pins).toHaveLength(2)
    let mid=false
    const order=[end(t),0,1,7,30,4,...Array.from({length:39},(_,i)=>38-i)]
    for(const i of order){
      rig.sample(t,i/t.fps)
      const angle=frame(t,p,i).a
      const u=Math.min(1,Math.max(0,-arm*Math.sin(angle)/catchTravel))
      if(u>.02&&u<.98)mid=true
      for(const [j,g] of pins.entries()){
        const {x,y,z}=g.position
        expect(x).toBeCloseTo(arm-p.length*.5,8)
        expect(z).toBeCloseTo((2*j-1)*(p.width*.5-.0053+.0078*u),8)
        if(u<1)expect(-(y-p.height)*Math.cos(angle)+arm*Math.sin(angle)).toBeCloseTo(.0096,7)
        else expect(Math.abs(z)).toBeGreaterThan(p.width*.5+.0024)
      }
    }
    expect(mid).toBe(true)
  }finally{rig.dispose()}
})

it('keeps the falling marble above the bridge, follows the opening hatch and lands on the table',async()=>{
  for(const door of [false,true]){
    const p=door?part('trapdoor','deck',[.04,0,-.013],{length:.152,width:.13,height:.31,
      yaw:-.698,mass:.037,tune:{trip:38}}):part('drawbridge','deck',[.04,0,-.013],
      {length:.45,width:.122,height:.24,yaw:-.246,tune:{raise:2,drag:24}})
    const h=door?.381:.59+.0005+.4*p.length*Math.tan(Math.PI/90)
    const foot=localPoint(p,[(door?.039:-.1)*p.length,p.height+.006+h+.0246,0])
    const ball=part('marble','ball',foot,{length:.049,mass:door?.128:.157})
    const m=machine('Descent',[p,ball],1,'room')
    expect(placementProblem(m.parts,undefined,m.space)).toBeUndefined()
    for(const hz of [60,240,960]){
      const t=dense(await simulate(m,hz))
      checkAxle(t,p)
      expect(cue(t,p)).toBeDefined()
      expect(t.hits.some(h=>h.type==='impact'&&[h.a,h.b].includes(p.id))).toBe(true)
      let floor=1,clear=1
      for(let i=0;i<=end(t);i++){
        const a=frame(t,p,i),b=frame(t,ball,i)
        const x=(b.x-a.x)*Math.cos(p.yaw)-(b.z-a.z)*Math.sin(p.yaw),y=b.y-a.y
        const u=x*Math.cos(a.a)+y*Math.sin(a.a)
        const gap=y*Math.cos(a.a)-x*Math.sin(a.a)-ball.length*.5-.006
        if(u>0&&u<p.length)clear=Math.min(clear,gap)
        floor=Math.min(floor,b.y-ball.length*.5)
      }
      expect(clear).toBeGreaterThan(-.00003)
      expect(floor).toBeGreaterThan(-.00003)
      if(door)expect(floor).toBeLessThan(.0001)
      else expect(floor).toBeGreaterThan(p.height+.0059)
    }
  }
})

it('takes up slack and lifts or brakes the bridge at the screwed-in tip, including earlier anchors',async()=>{
  for(const raise of [0,50]){
    const p=part('drawbridge','rig',[.04,0,-.013],{height:.162,width:.103,mass:.127,tune:{raise,spring:.048,drag:74}})
    const tip=eyelets(p).find(e=>e.label==='Tip')!.eye
    const old={...tip,local:[p.length,.006,0] as V3}
    const other={...tip,local:[p.length*.61,-.006,.002] as V3}
    expect(tip.local).toEqual(deckTip(p))
    expect(mountedEye(p,old)).toEqual(tip.local)
    expect(mountedEye(p,other)).toEqual(other.local)
    const head=part('pulley','line',[.258,0,-.013],{height:.592,width:.108})
    const cargo=part('weight','cargo',[.258+wheel(head),.482-.049,-.013],{length:.044,height:.049,mass:raise?.043:.146})
    const hook:V3=[0,cargo.height*.5,0]
    head.ends=[raise?old:tip,{part:cargo.id,body:'0',local:hook}]
    const m=machine('Tip',[p,cargo,head],2,'room')
    head.length=cable(head,...span(head,m.parts)).length+(raise?.005:.003)
    expect(placementProblem(m.parts,undefined,m.space)).toBeUndefined()
    const rig=new Sculpture()
    try{
      rig.update([p],[])
      const leaf=rig.root.children.find(g=>g.userData.key==='rig:0')!
      const n=leaf.children.length
      for(const parts of [m.parts,[p],m.parts]){
        rig.update(parts,[])
        expect(leaf.children).toHaveLength(n+Number(parts.length>1))
      }
    }finally{rig.dispose()}
    const ring:V3[]=[]
    // Sample the actual turned shoulder and knob against both rims,
    // independently of the contact constraints and collision stock.
    for(const [r,h] of [[.5,.281],[.491,.301],[.478,.31],[.179,.445],[.146,.491]]){
      for(let j=0;j<64;j++){
        const a=j*Math.PI/32
        ring.push([r*cargo.length*Math.cos(a),h*cargo.height,r*cargo.length*Math.sin(a)])
      }
    }
    for(const hz of [60,240,960]){
      const t=dense(await simulate(m,hz))
      checkAxle(t,p)
      let excess=0,peak=0,clear=1
      for(let i=0;i<=end(t);i++){
        const a=frame(t,p,i),b=frame(t,cargo,i)
        const path=cable(head,a.at(tip.local),b.at(hook),0,m.parts)
        excess=Math.max(excess,path.length-head.length)
        peak=Math.max(peak,a.a)
        if(raise)for(const v of ring){
          const [x,y,z]=b.at(v)
          const axial=Math.abs(z-head.pos[2])
          const radial=Math.hypot(x-head.pos[0],y-head.height)
          clear=Math.min(clear,Math.max(radial-head.width*.5,1.32*cordRadius(head)-axial,axial-.129*head.width))
        }
      }
      expect(excess).toBeLessThan(.000251)
      expect(clear).toBeGreaterThan(-.00004)
      if(raise){
        expect(clear).toBeLessThan(.001)
        expect(frame(t,p,end(t)).a).toBeCloseTo(.27,2)
      }else expect(peak).toBeGreaterThan(.8)
    }
  }
})

// The same file can be sought backwards by either worker. The block,
// clevis and rim must all arrive at the recorded moving eye together.
function checkBlock({take,flex,moving}:Awaited<ReturnType<typeof replay>>,head:Part){
  const link=head.ends![1]!
  const load=take.machine.parts.find(p=>p.id===link.part)!
  const shank=blockShank(head,load)
  const wheels=moving.filter(s=>s.instances===1)
  for(const [sample,index] of [[1,0],[2,end(take)]]){
    const foot=frame(take,load,index).at(mountedEye(load,link))
    const [x,y,z]=foot
    const h=y+returnHeight(head)+shank
    const layer=(s:typeof moving[number])=>flex[moving.length*sample+moving.indexOf(s)]
    const distance=(s:typeof moving[number],height:number)=>{
      const m=layer(s)
      return Math.hypot(m[9]-x,m[10]-height,m[11]-z)
    }
    const block=wheels.filter(s=>distance(s,h)<1e-6)
    expect(block.map(s=>s.finish)).toEqual(expect.arrayContaining(['brassRim','satin','bronze']))
    expect(block.filter(s=>s.finish==='satin').length).toBeGreaterThan(1)
    const pin=wheels.filter(s=>distance(s,y)<1e-6)
    expect(pin.map(s=>s.finish).sort()).toEqual(shank?['bronze','satin']:[])
    if(shank){
      const stem=layer(pin.find(s=>s.finish==='satin')!)
      expect(stem[4]*.01).toBeCloseTo(shank,6)
    }else expect(wheels.filter(s=>layer(s).every(x=>x===0))).toHaveLength(2)
  }
}

function checkHoist(preview:Take,take:Take,p:Part,head:Part,load?:Part){
  const {view,shots}=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  expect(shots.map(s=>s.label)).toEqual([head.name,p.name,'Rigging'])
  const mount=head.ends?.[1]
  const shaft=localPoint(head,[0,head.height,0])
  let margin=1,scale=Infinity
  for(let i=0;i<=end(take);i++){
    const t=i/take.fps,cam=view(t)
    const close=t<shots[1].t,wide=t>=shots[2].t
    const clear=(centre:V3,r=0)=>{
      const q=project(cam,centre,aspect)
      const d=q.scale*r
      margin=Math.min(margin,q.x-d/aspect,1-q.x-d/aspect,q.y-d,1-q.y-d)
      return q.scale
    }
    const deck=frame(take,p,i)
    if(!close){
      for(const x of [0,p.length])for(const side of [-.5,.5])
        clear(deck.at([x,0,side*p.width]),.006)
    }
    if(wide||close&&!load)clear(shaft,head.width*.5)
    if(wide)clear(p.pos)
    if(load&&(wide||close||mount?.part===p.id)){
      const w=frame(take,load,i)
      clear([w.x,w.y,w.z],Math.hypot(load.height,load.length)*.5)
      if(mount&&(wide||close===(mount.part===load.id))){
        const owner=mount.part===load.id?load:p
        const v=(owner===load?w:deck).at(mount.local)
        v[1]+=returnHeight(head)+blockShank(head,owner)
        clear(v,.5*head.width)
      }
    }
    if(close)scale=Math.min(scale,project(cam,cam.target,aspect).scale)
  }
  expect(margin).toBeGreaterThan(.028)
  expect(scale).toBeGreaterThan(2.5)
}

it('winds a drawbridge up from its seat and hoists the same stud on a travelling block',async()=>{
  for(const kind of ['drum','tackle'] as const){
    const drum=kind==='drum'
    const {design,p,head,cargo,tip,hook}=raisedSpan(kind)
    const {parts}=design,r=wheel(head)
    expect(placementProblem(parts,undefined,design.space)).toBeUndefined()
    const film=await replay(design)
    const {take,preview}=film
    if(!drum)checkBlock(film,head)
    checkHoist(preview,take,p,head,drum?undefined:cargo)
    checkAxle(take,p)
    expect(cue(take,head)).toBeDefined()
    let spin=0,excess=0
    for(let i=0;i<=end(take);i++){
      const leaf=frame(take,p,i).at(tip.local)
      if(drum){
        const delta=frame(take,head,i).a-spin
        spin+=Math.atan2(Math.sin(delta),Math.cos(delta))
      }
      const a=drum?leaf:frame(take,cargo,i).at(hook.local)
      excess=Math.max(excess,cable(head,a,leaf,spin,parts).length-head.length-spin*r)
    }
    expect(excess).toBeLessThan(.000251)
    expect(frame(take,p,end(take)).a).toBeCloseTo(drum?.863:.963,2)
    if(drum)expect(spin).toBeLessThan(-5)
  }
})

it('carries a fully swivelling weight on either side, the centre and the base without striking its own block',async()=>{
  for(const {eye,label} of eyelets(part('weight','cargo',[0,0,0],{length:.044,height:.049}))){
    const p=part('drawbridge','rig',[0,0,0],{height:.16,width:.103,mass:.127,tune:{raise:0,spring:.048,drag:74}})
    const head=part('tackle','line',[0,0,0],{height:1.04,width:label==='Bottom'?.032:.102})
    const r=wheel(head),x=deckTip(p)[0]-p.length*.5
    head.pos[0]=x+r
    const cargo=part('weight','cargo',[x+3*r,.744,0],{length:.044,height:.049,mass:.235})
    const tip=eyelets(p)[0].eye
    head.ends=[tip,eye]
    const parts=[p,head,cargo]
    // Preserve the line cut for a centre mount, including the slack
    // left by the two shorter strands of the fitted moving block.
    head.length=cable(head,...span(head,parts)).length+.01
    const m=machine('Lever arm',parts,2,'room')
    expect(placementProblem(parts,undefined,m.space)).toBeUndefined()
    const film=await replay(m)
    const {take,scene,preview}=film
    checkBlock(film,head)
    checkHoist(preview,take,p,head,cargo)
    const sections=scene.objects.find(o=>o.key==='line:base')!.sections!
    expect(sections.filter(s=>s.instances===1).length).toBeGreaterThan(6)
    expect(take.machine.parts[1].ends).toEqual(head.ends)
    expect(take.hits.filter(h=>h.type==='impact'&&[h.a,h.b].includes(head.id))).toHaveLength(0)
    const shank=blockShank(head,cargo)
    expect(shank>0).toBe(label!=='Top')
    let excess=0,margin=1
    for(let i=0;i<=end(take);i++){
      const a=frame(take,p,i).at(tip.local),load=frame(take,cargo,i)
      const b=load.at(eye.local)
      const path=cable(head,a,b,0,parts)
      excess=Math.max(excess,path.length-head.length)
      const axle=b[1]+shank+returnHeight(head)
      const up=load.at([0,1,0])[1]-load.y
      const top=load.y+.5*(Math.abs(up)*cargo.height+Math.sqrt(Math.max(0,1-up*up))*cargo.length)
      margin=Math.min(margin,axle-head.width*.5-top)
    }
    expect(margin,label).toBeGreaterThan(.001)
    expect(excess,label).toBeLessThan(.000251)
    expect(frame(take,p,end(take)).a,label).toBeGreaterThan(.8)
  }
},20000)

it('preserves both signals, rolls and bell strikes, moving catches and an unobstructed view through both formats',async()=>{
  const design=crossingRun()
  expect(placementProblem(design.parts,undefined,design.space)).toBeUndefined()
  const {preview,take,scene}=await replay(design,t=>{
    const ids=(type:string)=>t.hits.filter(h=>h.type===type).map(h=>h.a)
    expect(ids('signal')).toEqual(['span','hatch'])
    expect(ids('roll')).toEqual(expect.arrayContaining(['span','hatch']))
    expect(ids('bell')).toEqual(['bell','echo'])
    const sounds=cues(t).filter(c=>c.signal)
    expect(sounds.map(c=>c.signal)).toEqual(['drawbridge','trapdoor'])
    for(const sound of sounds){
      const samples=synthesize(sound,24000)
      expect(samples.every(Number.isFinite)).toBe(true)
      expect(samples.some(x=>Math.abs(x)>.01)).toBe(true)
    }
  })
  const again=await simulate(machineFrom(design))
  expect(Buffer.from(again.solverSamples!.buffer).equals(Buffer.from(preview.solverSamples!.buffer))).toBe(true)
  expect(again.hits).toEqual(preview.hits)
  const sections=scene.objects.find(o=>o.key==='hatch:base')!.sections!
  for(const finish of ['green','scarlet']){
    expect(sections.filter(s=>s.instances===1&&s.finish===finish)).toHaveLength(2)
  }
  const {view,shots}=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  expect(shots.map(s=>s.label)).toEqual(['Drawbridge','Marble','Trapdoor','Bell'])
  const boxes=obstacles(take)
  const ball=take.machine.parts.find(p=>p.id==='ball')!
  let margin=1
  for(let i=0;i<=end(take);i++){
    const camera=view(i/take.fps),b=frame(take,ball,i)
    const centre:V3=[b.x,b.y,b.z]
    const {x,y,scale}=project(camera,centre,aspect)
    const r=ball.length*.5*scale
    margin=Math.min(margin,x-r/aspect,1-x-r/aspect,y-r,1-y-r)
    if(blocked(boxes,centre,camera.eye,ball.id))throw Error('Marble hidden at frame '+i)
  }
  expect(margin).toBeGreaterThan(.03)
})
