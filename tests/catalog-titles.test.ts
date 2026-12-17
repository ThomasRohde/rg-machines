import {beforeAll,expect,it} from 'vitest'
import {Mesh,Vector3} from 'three/webgpu'
import {cordSides,divisions} from '../src/art/cable-curve'
import {retainPalette} from '../src/art/materials'
import {directorTrack,interpolateView} from '../src/cinema/director'
import {project} from '../src/cinema/framing'
import {cues,synthesize} from '../src/cinema/voices'
import {machine,part} from '../src/collection/tools'
import {openMounts,placementProblem,translate} from '../src/documents/placement'
import type {Part,Take,V3} from '../src/model'
import {bodies} from '../src/physics/layout'
import {simulate} from '../src/physics/simulate'
import {span} from '../src/props/anchors'
import {cable,mountedEye} from '../src/props/cables'
import {cards,clapperStock,deckAngle,grip,showY,signStock} from '../src/props/curtain-layout'
import {dressLeads} from '../src/props/lead'
import {localPoint} from '../src/props/rig'
import {pointAt,rotated} from '../src/props/skin'
import {Sculpture} from '../src/viewport/sculpture'
import {replay} from './catalog-check'
import {wireUp} from './catalog-scenery'
import {atTheEdge,opening} from './catalog-titles'

beforeAll(()=>retainPalette())

const rates=[60,120,240,480,960]
const dense=(t:Take)=>t.solverSamples?{...t,samples:t.solverSamples,fps:t.hz}:t
const end=(t:Take)=>Math.round(t.fps*t.duration)
function frame(t:Take,id:string,i:number,body=0){
  const k=t.keys.indexOf(id+':'+body)
  if(k<0)throw Error(id)
  const j=(i*t.keys.length+k)*7,a=t.samples
  const p:V3=[a[j],a[j+1],a[j+2]]
  const r:[number,number,number,number]=[a[j+3],a[j+4],a[j+5],a[j+6]]
  return {p,r,at:(v:V3)=>pointAt(p,r,v)}
}

function sweep(t:Take,p:Part,body=0){
  const pivot=bodies(p).find(b=>b.key===p.id+':'+body)!.pos
  const c=Math.cos(p.yaw*.5),s=Math.sin(p.yaw*.5),sign=p.kind==='sign'
  const a:number[]=[]
  let drift=0,tilt=0
  for(let i=0;i<=end(t);i++){
    const {p:[x,y,z],r}=frame(t,p.id,i,body)
    const [u,v,w,h]=r
    drift=Math.max(drift,Math.hypot(x-pivot[0],y-pivot[1],z-pivot[2]))
    tilt=Math.max(tilt,Math.hypot(v*c-h*s,sign?u*s+w*c:u*c-w*s))
    const turn=sign?2*Math.atan2(u*c-w*s,v*s+h*c):deckAngle(...r,p.yaw)
    a.push(1+Math.atan2(Math.sin(turn-1),Math.cos(turn-1)))
  }
  expect(drift).toBeLessThan(2e-7)
  expect(tilt).toBeLessThan(2e-7)
  expect(Math.min(...a)).toBeGreaterThan(-1e-6)
  expect(Math.max(...a)).toBeLessThan((sign?1:.465)*Math.PI+1e-6)
  return a
}

it('keeps the pin fixed at both inertia limits and snaps only on arrival',async()=>{
  for(const hz of rates)for(const [length,height,mass,raise,spring] of [
    [.087,.0605,.0038,0,1.9],[.087,.3025,.0038,72,1.9],[.087,.0605,.0038,.01,1.9],
    [.435,.3025,.38,79,0],[.087,.0605,.0038,1,0],
  ]){
    const p=part('clapper','slate',[0,0,0],{length,height,mass,yaw:-2.75,tune:{raise,spring}})
    const t=dense(await simulate(machine('Slate',[p],1),hz))
    const a=sweep(t,p)
    expect(a[0]).toBeCloseTo(raise*Math.PI/180,5)
    expect(a.at(-1)).toBeCloseTo(0,5)
    expect(a.every((x,j)=>!j||x<=a[j-1]+1e-6)).toBe(true)
    const clicks=cues(t).filter(n=>n.signal==='clapper')
    expect(clicks).toHaveLength(raise?1:0)
    if(raise){
      const stop=a.findIndex(v=>v<.000011)/t.fps
      expect(Math.abs(clicks[0].start-stop)).toBeLessThan(1/t.fps+1e-6)
    }
  }
},20000)

it('does not clap through a marble, even at the minimum blade height',async()=>{
  for(const hz of rates)for(const [length,mass,spring] of [[.174,.038,.035],[.435,.38,1],[.087,.0038,1.9]]){
    const p=part('clapper','slate',[0,0,0],{yaw:.41,height:.0605,length,mass,tune:{raise:72,spring}})
    const {lip,span}=clapperStock(p)
    const ball=part('marble','ball',localPoint(p,[length*.287,p.height-lip+.0001,0]),{length:.024})
    const t=dense(await simulate(machine('Blocked',[p,ball],1),hz))
    const angles=sweep(t,p)
    expect(t.hits.some(h=>h.a===p.id&&h.type==='signal')).toBe(false)
    expect(cues(t).filter(n=>n.signal==='clapper')).toEqual([])
    expect(Math.min(...angles)).toBeGreaterThan(.048)
    let gap=Infinity
    for(let i=0;i<=end(t);i++){
      const blade=frame(t,p.id,i),[x,y,z]=frame(t,ball.id,i).p
      const [u,v,w,h]=blade.r,[a,b,c]=blade.p
      const [m,n,q]=rotated([x-a,y-b,z-c],[-u,-v,-w,h])
      gap=Math.min(gap,Math.hypot(Math.max(-m,0,m-span),Math.max(0,Math.abs(n)-lip),
        Math.max(0,Math.abs(q)-.0105))-ball.length*.5)
    }
    expect(gap).toBeGreaterThan(-.00004)
    expect(gap).toBeLessThan(.0001)
  }
},20000)

function bank(p:Part,energy=120,reverse=false,front=false){
  const cell=part('battery','mains',localPoint(p,front?[.02,0,.18]:[-p.length*.58-.125,0,.026]),
    {yaw:p.yaw+(front?Math.PI:0),tune:{energy}})
  const parts=[p,cell]
  wireUp(parts,cell,p,reverse)
  return machine('Flaps',parts,2,'room')
}

it('keeps both jumpers clear of the entire flap sweep and each other',()=>{
  for(const front of [true,false])for(const yaw of [-1.43,0,Math.PI]){
    const p=part('sign','type',[0,0,0],{yaw})
    const {parts}=bank(p,120,false,front)
    const leads=dressLeads(parts)
    const {r,width,x}=signStock(p)
    const [a,b]=parts.slice(2)
    const route=(l:Part)=>leads.get(l.id)!.points
    let gap=1
    for(const l of [a,b]){
      let length=0
      const line=route(l)
      for(const [j,[u,v,w]] of line.entries()){
        const c=Math.cos(yaw),s=Math.sin(yaw)
        const z=s*u+c*w,y=v-showY(p)
        const edge=Math.max(0,Math.abs(c*u-s*w)-x(6)-width*.5)
        gap=Math.min(gap,Math.hypot(edge,Math.max(0,Math.hypot(y,Math.max(z,0))-r),Math.min(0,z))-l.width*.5)
        if(j)length+=Math.hypot(u-line[j-1][0],v-line[j-1][1],w-line[j-1][2])
      }
      expect(length).toBeCloseTo(l.length,4)
    }
    expect(gap).toBeGreaterThan(.015)
    let between=1
    for(const [x,y,z] of route(a))for(const [u,v,w] of route(b))
      between=Math.min(between,Math.hypot(x-u,y-v,z-w)-.5*(a.width+b.width))
    expect(between).toBeGreaterThan(.0005)
  }
})

it('only releases the next pawl after a quarter turn and clicks on each physical stop',async()=>{
  for(const hz of rates)for(const yaw of [-1.43,Math.PI]){
    const p=part('sign','type',[0,0,0],{yaw,length:.28,height:.125,mass:.0013,tune:{speed:28,ohms:4}})
    const doc=bank(p)
    const t=dense(await simulate(doc,hz))
    expect(t.hits.filter(h=>h.a===p.id||h.b===p.id).map(h=>h.type)).toEqual(['signal'])
    const clicks=cues(t).filter(n=>n.signal==='sign')
    expect(clicks).toHaveLength(cards)
    let prev=0
    for(let i=0;i<cards;i++){
      const a=sweep(t,p,i)
      expect(a[0]).toBeCloseTo(0,5)
      expect(a.at(-1)).toBeCloseTo(Math.PI,5)
      expect(a.every((x,j)=>!j||x>=a[j-1]-1e-6)).toBe(true)
      expect(a.findIndex(v=>v>.001)).toBeGreaterThanOrEqual(prev)
      prev=a.findIndex(v=>v>=Math.PI*.5)
      const stop=a.findIndex(v=>v>=Math.PI-.009)
      expect(clicks[i].start).toBeCloseTo(stop/t.fps,6)
    }
  }
},20000)

it('distinguishes reverse polarity, exhausted cells and two physical obstructions',async()=>{
  for(const [mode,count] of [['reverse',0],['empty',3],['first',0],['fourth',6]] as const){
    const stop=mode==='first'||mode==='fourth'
    const p=part('sign','type',[0,0,0],stop?{tune:{speed:18}}:{})
    const doc=bank(p,mode==='empty'?.21:120,mode==='reverse')
    if(stop){
      const first=mode==='first'
      const {x,r}=signStock(p)
      doc.parts.push(part('support','stop',[x(first?0:3),.012,first?.034:.0157],
        {length:.014,width:.018,height:showY(p)+(first?.01:-r*.734)-.012}))
    }
    expect(placementProblem(doc.parts,undefined,doc.space)).toBeUndefined()
    expect(openMounts(doc)).toEqual([])
    if(stop){
      const shoe=doc.parts.at(-1)!
      for(const delta of [[0,.001,0],[0,0,.24]] satisfies V3[]){
        const parts=[p,...translate([shoe],delta)]
        expect(openMounts({...doc,parts}).map(q=>q.id)).toEqual([shoe.id])
      }
      const parts=translate([p,shoe],[0,.046,0])
      expect(openMounts({...doc,parts})).toEqual(parts)
    }
    const t=dense(await simulate(doc))
    expect(t.hits.some(h=>h.a===p.id&&h.type==='signal')).toBe(false)
    expect(cues(t).filter(n=>n.signal==='sign')).toHaveLength(count)
    if(stop){
      const a=sweep(t,p,mode==='first'?0:3)
      expect(a.at(-1)).toBeGreaterThan(1.1)
      expect(a.at(-1)).toBeLessThan(mode==='first'?Math.PI/2:2.55)
    }
    if(mode==='reverse')expect(Math.max(...sweep(t,p))).toBeLessThan(1e-6)
  }
})

it('seats the card faces and both rails across the full dimensional range',()=>{
  const rig=new Sculpture()
  try{
    const v=new Vector3()
    for(const length of [.28,1.58])for(const height of [.125,1.21]){
      const p=part('sign','type',[0,0,0],{length,height,message:'A8-?Q07'})
      const {half,width,axle,gap,lip,r,slot,pitch,shoulder}=signStock(p)
      rig.update([p],[])
      expect(slot).toBeGreaterThan(axle)
      expect(lip).toBeGreaterThan(half)
      expect(gap).toBeLessThan(axle)
      expect(width*.5+shoulder).toBeLessThan(pitch*.5)
      expect(Math.hypot(r,half)).toBeLessThan(1.014*r)
      for(let j=0;j<cards;j++){
        const card=rig.root.children.find(n=>n.userData.key==='type:'+j)!
        let bad=0,front=0,reverse=0
        for(const m of card.children)if(m instanceof Mesh){
          const a=m.geometry.attributes.position
          const white=m.material.name==='warmWhite',gold=m.material.name==='sunflower'
          for(let i=0;i<a.count;i++){
            const {x,y,z}=v.fromBufferAttribute(a,i)
            if(white||gold){
              bad=Math.max(bad,Math.abs(z-(gold?half:-half)),Math.abs(x)-width*.5,gap-y,y-r)
              if(gold)front++
              else reverse++
            }
            // The spindle enters its bearing. The board turns inboard
            // of the stiles, with daylight behind its finished faces.
            if(Math.hypot(y,z)>axle+1e-7)
              bad=Math.max(bad,Math.abs(x)-width*.5,Math.abs(z)-half,gap-y,y-r)
          }
        }
        expect(front).toBeGreaterThan(0)
        expect(reverse).toBeGreaterThan(0)
        expect(bad).toBeLessThan(1e-7)
      }
    }
    for(const length of [.087,.435])for(const height of [.0605,.3025]){
      const p=part('clapper','slate',[0,0,0],{length,height})
      const {lip,span,heel}=clapperStock(p)
      rig.update([p],[])
      const blade=rig.root.children.find(n=>n.userData.key==='slate:0')!
      let gap=1,end=-1,side=0
      for(const m of blade.children)if(m instanceof Mesh){
        const a=m.geometry.attributes.position
        for(let i=0;i<a.count;i++){
          const {x,y,z}=v.fromBufferAttribute(a,i)
          // For x>=0 the lower corner is lowest at closure. Behind the
          // hinge the whole round heel must fit above the bottom rail.
          // Transformed Float32 bevels can put the flat end a few
          // nanometres either side of the zero plane.
          gap=Math.min(gap,x>=-1e-8?y+lip:heel-Math.hypot(x,y))
          end=Math.max(end,x)
          side=Math.max(side,Math.abs(z))
        }
      }
      expect(gap).toBeCloseTo(0,6)
      expect(end).toBeCloseTo(span,6)
      expect(side).toBeCloseTo(.0105,6)
      expect(heel).toBeLessThan(lip)
    }
  }finally{rig.dispose()}
})

// Inspect the swept surface, including starts from rest and the last
// rings before both clamps. Only the crimp itself enters the socket.
function checkTie(t:Take){
  const rig=new Sculpture()
  try{
    const parts=t.machine.parts,[deck,load,line]=parts
    const front=line.ends![0]!.part===deck.id
    const tip=mountedEye(deck,line.ends![front?0:1]!,parts)
    expect(Math.abs(tip[2])).toBeCloseTo(.0229,7)
    rig.update(parts,[])
    const stock=rig.root.children.find(n=>n.userData.key===load.id+':0')!
    const group=rig.root.children.find(n=>n.userData.part===line.id)!
    const mesh=group.children.find(n=>n instanceof Mesh&&
      n.geometry.attributes.position.count===cordSides*(divisions+1)) as Mesh
    const a=mesh.geometry.attributes.position
    const inv=stock.matrixWorld.clone(),v=new Vector3(),row=v.clone(),last=v.clone(),w=v.clone(),axis=v.clone()
    let gap=1,error=0,advance=1,miss=0
    for(let i=0;i<=end(t);i++){
      rig.sample(t,i/t.fps)
      rig.root.updateMatrixWorld(true)
      inv.copy(stock.matrixWorld).invert()
      const grip=frame(t,deck.id,i).at(tip),b=frame(t,load.id,i)
      const eye=b.at([0,.5*load.height,0])
      const [from,to]=front?[grip,eye]:[eye,grip]
      const path=cable(line,from,to,0,parts,undefined,rotated([0,1,0],b.r))
      let length=0
      for(let j=0;j<=divisions;j++){
        row.set(0,0,0)
        const offset=j*cordSides
        for(let k=0;k<cordSides;k++){
          row.add(v.fromBufferAttribute(a,offset+k))
          v.applyMatrix4(mesh.matrixWorld).applyMatrix4(inv)
          const {x,y,z}=v,h=Math.abs(y)-load.height*.5
          if(load.kind==='magnet'){
            gap=Math.min(gap,Math.max(h,Math.abs(x)-load.length*.5,Math.abs(z)-load.width*.5))
          }else{
            const r=Math.hypot(x,z)
            gap=Math.min(gap,Math.max(r-load.length*.179,h),
              Math.max(r-load.length*.5,y-.32*load.height,-y-.5*load.height))
          }
        }
        row.divideScalar(cordSides)
        if(j===0||j===divisions)
          miss=Math.max(miss,v.copy(row).applyMatrix4(mesh.matrixWorld).distanceTo(w.set(...(j?to:from))))
        if(j){
          axis.subVectors(row,last).normalize()
          length+=last.distanceTo(row)
          for(let k=0;k<cordSides;k++){
            v.fromBufferAttribute(a,offset+k)
            w.fromBufferAttribute(a,offset+k-cordSides)
            advance=Math.min(advance,v.sub(w).dot(axis))
          }
        }
        last.copy(row)
      }
      error=Math.max(error,Math.abs(length-Math.max(path.length,line.length)))
    }
    expect(gap).toBeGreaterThan(-1e-7)
    expect(advance).toBeGreaterThan(0)
    expect(error).toBeLessThan(.000002)
    expect(miss).toBeLessThan(1e-7)
  }finally{rig.dispose()}
}

it('routes slack above the brass knob in either order and picks a stable side for the grip',async()=>{
  for(const [width,side] of [[.001,1],[.0039,1],[.016,-1]]){
    const p=part('clapper','slate',[0,0,0],{yaw:.71,length:.225,height:.146,mass:.052,
      tune:{raise:69,spring:.043}})
    const weight=part('weight','weight',localPoint(p,[-.115,.0001,.105*side]),
      {length:.04,height:.048,mass:.127})
    const line=part('cord','thread',[0,0,0],{width,material:'red',ends:[
      {part:p.id,body:'0',local:grip(p)},{part:weight.id,body:'0',local:[0,.024,0]},
    ]})
    const parts=[p,weight,line]
    const end=line.ends![0]!
    if(side<0)line.ends!.reverse()
    expect(mountedEye(p,end,parts)[2]).toBeCloseTo(.0229*side)
    line.length=cable(line,...span(line,parts),0,parts).length+.017
    const t=dense(await simulate(machine('Grip',parts,.8,'room')))
    checkTie(t)
    expect(end.local).toEqual(grip(p))
  }
},20000)

it('accepts a sign behind the old workbench and a slate on the last floorboard',async()=>{
  const doc=atTheEdge()
  expect(placementProblem(doc.parts,undefined,doc.space)).toBeUndefined()
  const {scene}=await replay(doc)
  expect(scene.gallery).toBeDefined()
  expect(scene.keys).toHaveLength(8)
})

it('keeps the letters facing the lens and the clapper in view throughout the move',async()=>{
  for(const aspect of [16/9,1,9/16]){
    for(const yaw of [Math.PI,-2.91,1.57]){
      const p=part('sign','type',[0,0,0],{length:1.58,height:1.21,yaw})
      const t=await simulate(machine('Broadside',[p],1))
      const [shot]=directorTrack(t,aspect)
      const view=interpolateView(shot,shot,0)
      const [x,y,z]=view.eye.map((v,i)=>v-view.target[i])
      expect((Math.sin(yaw)*x+Math.cos(yaw)*z)/Math.hypot(x,y,z)).toBeGreaterThan(.97)
      const {r}=signStock(p)
      let gap=1
      for(const s of [-1,1])for(const u of [-1,1])for(const point of [
        [.5*p.length*s,showY(p)+1.092*r*u,.005],[.443*p.length*s,showY(p),r],
      ] satisfies V3[]){
        const v=project(view,localPoint(p,point),aspect)
        gap=Math.min(gap,v.x,v.y,1-v.x,1-v.y)
      }
      expect(gap).toBeGreaterThan(.06)
    }
    for(const rear of [false,true]){
      const p=part('clapper','slate',rear?[-2.932,0,-1.899]:[0,0,0],
        {yaw:rear?-2.38:0,length:.435,height:rear?.3025:.0605,tune:{raise:79}})
      const t=await simulate(machine('Tail slate',[p],2,'room'))
      const [shot]=directorTrack(t,aspect)
      let gap=1
      for(let i=0;i<=end(t);i++){
        const view=interpolateView(shot,shot,i/t.fps)
        if(rear)expect(view.eye[2]).toBeLessThan(-2.35)
        const {span,lip}=clapperStock(p)
        for(const s of [-1,1])for(const q of [frame(t,p.id,i).at([span,s*lip,.0105]),
          localPoint(p,[s*p.length*.5,0,.027]),localPoint(p,[s*p.length*.5,p.height,.012])]){
          const v=project(view,q,aspect)
          gap=Math.min(gap,v.x,v.y,1-v.x,1-v.y)
        }
      }
      expect(gap).toBeGreaterThan(.04)
      if(!rear)expect(shot.frames.at(-1)!.target[1]).toBeLessThan(.05)
    }
  }
},20000)

it('tows a magnet, closes the reed and reveals ACTION! in both interchange paths',async()=>{
  const doc=opening()
  expect(placementProblem(doc.parts,undefined,doc.space)).toBeUndefined()
  expect(openMounts(doc)).toEqual([])
  const {scene,take,preview}=await replay(doc,t=>{
    expect(t.hits.map(h=>h.a)).toEqual(['thread','relay','mains','slate','banner'])
    expect(t.keys).toEqual(['slate:0','bar:0',...Array.from({length:7},(_,i)=>'banner:'+i)])
    const notes=cues(t)
    for(const [signal,n] of [['clapper',1],['sign',7]] as const){
      const sounds=notes.filter(x=>x.signal===signal)
      expect(sounds).toHaveLength(n)
      expect(sounds.every(x=>synthesize(x,48000).some(y=>y!==0))).toBe(true)
    }
  })
  checkTie(take)
  const again=await simulate(doc)
  expect(again.hits).toEqual(preview.hits)
  expect(Buffer.from(again.samples.buffer).equals(Buffer.from(preview.samples.buffer))).toBe(true)
  expect(frame(take,'bar',end(take)).p[0]-doc.parts[1].pos[0]).toBeGreaterThan(.049)
  const [first,second]=directorTrack(preview,16/9)
  expect(first.label).toBe('Clapperboard')
  expect(second.label).toBe('Split-flap sign')
  expect(first.end).toBeGreaterThan(take.hits[3].t)
  expect(second.t).toBeLessThan(cues(take).find(n=>n.signal==='sign')!.start)
  for(const o of scene.objects.filter(o=>o.kind==='sign'&&o.index!==undefined)){
    const finishes=o.sections!.map(s=>s.finish)
    expect(finishes).toContain('sunflower')
    expect(finishes).toContain('midnight')
    expect(o.sections!.some(s=>s.flex)).toBe(false)
  }
  const stick=scene.objects.find(o=>o.key==='slate:0')!.sections!
  expect(stick.map(s=>s.finish)).toEqual(expect.arrayContaining(['brass','steel','warmWhite','soot']))
  expect(stick.some(s=>s.flex)).toBe(false)
},30000)
