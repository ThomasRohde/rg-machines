import {expect,it} from 'vitest'
import {Vector3} from 'three/webgpu'
import type {Part,Take,V3} from '../src/model'
import {machine,part} from '../src/collection/tools'
import {cues} from '../src/cinema/voices'
import {trackedFocus} from '../src/cinema/timeline'
import {bodies} from '../src/physics/layout'
import {pipe,reedAngle,reedLength,reedPoint,sailSkin} from '../src/props/draught'
import {sailDims,sailRadius,tyreOffset} from '../src/props/wind-layout'
import {eyelets,span} from '../src/props/anchors'
import {gust} from '../src/collection/wind'
import {cable} from '../src/props/cables'
import {haulLine} from '../src/art/cable-curve'
import {filmPoses} from '../src/documents/format'
import {simulate} from '../src/physics/simulate'
import {replay} from './catalog-check'
import {travel} from './catalog-hinges'
import {poses} from './catalog-rigging'
import {subdivide,watertight} from './catalog-solids'
import {tableBoard,tableBench} from '../src/physics/surfaces'

const origin:V3=[0,0,0]
const fan=()=>part('fan','wind',[-.27,0,0],{height:.137,length:.199})

it('has three through holes, an open bell, an inlet and a free reed with a fixed heel',()=>{
  for(const length of [.052,.074,.104,.26]){
    const p=part('whistle','pipe',origin,{length})
    const skin=pipe(p)
    watertight(skin)
    // The main bore and four pierced walls give five handles.
    expect(skin.vertices.length/3-skin.indices.length/6).toBe(2-2*5)
    const w=p.width
    for(const k of [-.64,0,.64,reedAngle(p,.01),reedAngle(p,.03)]){
      const theta=Math.sign(k)*Math.min(Math.abs(k),.197*w/reedLength(p))
      let a=new Vector3(...reedPoint(p,theta,0)),arc=0
      expect(a.x).toBe(-length*.467)
      expect(a.y).toBe(p.height+.191*w)
      for(let j=1;j<=32;j++){
        const b=new Vector3(...reedPoint(p,theta,j/32))
        arc+=a.distanceTo(b)
        expect(b.x).toBeLessThan(-.321*length)
        expect(b.y).toBeGreaterThan(p.height+.015*w)
        a=b
      }
      expect(arc/reedLength(p)).toBeCloseTo(1,4)
    }
  }
})

it('reconstructs the flexing tongue on a seek and keeps it still below the breath threshold',async()=>{
  for(const threshold of [1.55,12]){
    const p=part('whistle','pipe',origin,{length:.074,material:'steel',tune:{threshold}})
    const {take,moving,flex}=await replay(machine('Reed',[fan(),p],2))
    expect(moving).toHaveLength(1)
    expect(moving[0].finish).toBe('brassRim')
    expect([...flex[0]]).toEqual([...flex[3]])
    expect(flex[1].some((v,i)=>i%8===1&&Math.abs(v-flex[2][i])>1e-7)).toBe(threshold<2)
    expect(cues(take).some(c=>c.signal==='whistle')).toBe(threshold<2)
    expect(trackedFocus(take,p,-1,.3).p[1]).toBe(p.height)
  }
})

it('clears the jambs, bearings and neighbours for the continuous louvre sweep',()=>{
  for(const length of [.0945,.4725])for(const height of [.097,.485]){
    const p=part('shutter','p',origin,{length,height})
    const [frame,...leaves]=bodies(p)
    expect(leaves).toHaveLength(4)
    const [w,l,z]=leaves[0].shapes[0].size
    const radius=Math.hypot(w,z)*.5
    expect(2*radius).toBeLessThan(length*.25)
    expect(.375*length+radius).toBeLessThan((.527-.0535*.5)*length)
    expect((height-l)*.5).toBeGreaterThan(height*(.062+.0022))
    const [leg,shoe,sill]=frame.shapes
    expect(leg.pos[1]-leg.size[1]/2).toBeCloseTo(shoe.size[1],9)
    expect(sill.size[2]/2).toBeCloseTo(Math.abs(shoe.pos[2])-shoe.size[2]/2,9)
  }
})

it('opens all four blades to the requested angle and keeps the shutter centred in Watch',async()=>{
  const p=part('shutter','gate',origin,{mass:.0006,tune:{opening:152,spring:12},material:'red'})
  const {take}=await replay(machine('Return spring',[fan(),p],2))
  for(let i=0;i<4;i++){
    const {last,drift,hi}=travel(take,p.id,i)
    expect(drift).toBeLessThan(.000001)
    expect(hi).toBeLessThan(2.669)
    expect(last).toBeCloseTo(152*Math.PI/180,4)
    expect(trackedFocus(take,p,take.keys.indexOf(p.id+':'+i),.24).p[2]).toBe(0)
  }
  expect(take.hits.filter(h=>h.a===p.id&&h.type==='signal')).toHaveLength(1)
})

it('directs the jet through the actual louvre and signals when any free blade opens',async()=>{
  for(const stop of [0,2]){
    // A block on the lower rail holds just one vane closed. The fan
    // and the mouthpiece are aligned with the third aperture.
    const z=.0295,wind=fan()
    wind.pos[2]=z
    const gate=part('shutter','gate',origin,{height:.253,length:.236,tune:{opening:90}})
    const block=part('support','stop',[.0115,.253*.062,(stop-1.5)*.059+.02],{length:.013,width:.016,height:.049})
    const pipe=part('whistle','pipe',[.151,0,z],{height:.137})
    const {take}=await replay(machine('Chock',[wind,gate,block,pipe],2))
    expect(travel(take,'gate',stop).hi).toBeLessThan(.069)
    expect(travel(take,'gate',1).last).toBeCloseTo(Math.PI/2,4)
    const signals=take.hits.filter(h=>h.type==='signal').map(h=>h.a)
    expect(signals).toEqual(stop===0?['wind','gate','pipe']:['wind','gate'])
  }
})

it('keeps canvas joined to both yards and clear of the mast from fully stowed to full sail',()=>{
  for(const [length,height,width] of [[.415,.328,.056],[.083,.47,.28]])for(const area of [0,1,44,100]){
    const p=part('sailcart','p',origin,{length,height,width,tune:{area}})
    const {x,bottom,top,radius,yard}=sailDims(p),skin=sailSkin(p)
    watertight(skin)
    const v=skin.vertices
    let minX=Infinity,minY=Infinity,maxY=-Infinity,maxZ=0,low=Infinity,high=Infinity
    for(let i=0;i<v.length;i+=3){
      minX=Math.min(minX,v[i])
      minY=Math.min(minY,v[i+1])
      maxY=Math.max(maxY,v[i+1])
      maxZ=Math.max(maxZ,Math.abs(v[i+2]))
      low=Math.min(low,Math.hypot(v[i]-x,v[i+1]-bottom))
      high=Math.min(high,Math.hypot(v[i]-x,v[i+1]-top))
    }
    expect(minX).toBeGreaterThan(length*.021)
    expect(minY).toBeCloseTo(bottom,8)
    expect(maxY).toBeCloseTo(top,8)
    expect(maxZ).toBeLessThan(yard*.5)
    expect(Math.max(low,high)).toBeLessThan(radius)
    const stud=bodies(p)[0].shapes.find(s=>s.tag==='tow')
    const tow=eyelets(p).find(e=>e.label==='Tow point')!.eye
    expect(tow.local).toEqual(stud!.pos)
    expect(tow.body).toBe('0')
  }
})

function seating(t:Take,p:Part){
  const r=sailRadius(p)
  const up=new Vector3(0,1,0),origin=new Vector3(...p.pos)
  let gap=Infinity,drift=0,motion=0
  for(let i=0;i<=Math.round(t.fps*t.duration);i++){
    const {at}=poses(t,p,i),frame=at(p.id+':0')
    motion=Math.max(motion,Math.hypot(frame.position.x,frame.position.z))
    for(const z of [-1,1]){
      const axle=at(p.id+(z<0?':1':':2'))
      const target=new Vector3(z*p.length*.337,r,0).applyQuaternion(frame.rotation).add(frame.position)
      drift=Math.max(drift,axle.position.distanceTo(target))
      const axis=new Vector3(0,0,1).applyQuaternion(axle.rotation)
      for(const side of [-1,1]){
        const v=axle.position.clone().addScaledVector(axis,side*tyreOffset(p)).applyAxisAngle(up,p.yaw).add(origin)
        for(const box of [tableBoard,tableBench]){
          const nearest=box.pos.map((x,j)=>Math.max(0,Math.abs(v.getComponent(j)-x)-box.size[j]/2))
          gap=Math.min(gap,Math.hypot(...nearest)-r)
        }
      }
    }
  }
  return {gap,drift,motion}
}

it('keeps a loaded cart level and quiet at rest, and registers a landing on both axles',async()=>{
  for(const release of [0,.0924]){
    const p=part('sailcart','p',[0,release,0],{yaw:-.48})
    const {take}=await replay(machine('Loaded tread',[p],2))
    expect(take.keys).toEqual(['p:0','p:1','p:2'])
    const {motion,drift,gap}=seating(take,p)
    expect(motion).toBeLessThan(.00004)
    expect(drift).toBeLessThan(.00003)
    expect(gap).toBeGreaterThan(-.00004)
    expect(take.hits.filter(h=>h.type==='impact')).toHaveLength(release?2:0)
  }
})

it('follows the moving deck from either wheel track, including its pitch over a step',async()=>{
  const p=part('sailcart','p',[-.037,0,0])
  const {take}=await replay(machine('Leeward',[fan(),p],2))
  const {motion,drift,gap}=seating(subdivide(take,2*take.fps,8),p)
  expect(gap).toBeGreaterThan(-.00005)
  expect(motion).toBeGreaterThan(.8)
  expect(drift).toBeLessThan(.00005)
  const focus=trackedFocus(take,p,take.keys.indexOf('p:0'),1.4)
  expect(trackedFocus(take,p,take.keys.indexOf('p:2'),1.4)).toEqual(focus)
  expect(cues(take).map(v=>v.signal)).toContain('sailcart')
})

it('slides the tow line across the shelf lip and past the tyre at every solver step',async()=>{
  const take=filmPoses(await simulate(gust()))
  const parts=take.machine.parts,get=(id:string)=>parts.find(p=>p.id===id)!
  const cord=get('pull'),cart=get('sail'),shelf=get('cap'),deck=bodies(cart)[0].shapes[0]
  const line=haulLine(),r=cord.width/2
  let stretch=0,lengthError=0,deckGap=Infinity,tyreGap=Infinity,lip=Infinity
  const corner=Math.min(cart.length*.012,cart.width*.045)
  const shelfCorner=shelf.height*.11
  const local=new Vector3(),v=new Vector3(),centre=new Vector3(...deck.pos)
  const tyre=tyreOffset(cart)
  for(let i=0;i<=Math.round(take.fps*take.duration);i++){
    const {at,eye}=poses(take,{...cart,pos:origin,yaw:0},i)
    const deckBody=at(cart.id+':0')
    const forward=new Vector3(1,0,0).applyQuaternion(deckBody.rotation)
    const inv=deckBody.rotation.invert()
    const [a,b]=cord.ends!.map(e=>eye(e!).end)
    const route=cable(cord,a.toArray(),b.toArray(),0,parts)
    if(!route.via)throw Error('Missing support at step '+i)
    const path=line(a,b,Math.max(0,cord.length-route.length),r,forward,new Vector3(...route.via))
    stretch=Math.max(stretch,route.length-cord.length)
    let len=0
    const wheels=[1,2].flatMap(j=>{
      const axle=at(cart.id+':'+j)
      return [-1,1].map(s=>new Vector3(0,0,s*tyre).applyQuaternion(axle.rotation).add(axle.position))
    })
    for(let j=1;j<path.length;j++){
      len+=path[j].distanceTo(path[j-1])
      if(j>11&&j<43)continue
      for(let k=0;k<=8;k++){
        v.lerpVectors(path[j-1],path[j],k/8)
        if(j>=43){
          const z=Math.max(0,Math.abs(v.z-shelf.pos[2])-shelf.width*.5+shelfCorner)
          const y=Math.max(0,Math.abs(v.y-shelf.pos[1]-shelf.height*.5)-shelf.height*.5+shelfCorner)
          lip=Math.min(lip,Math.hypot(y,z)-shelfCorner-r)
          continue
        }
        local.subVectors(v,deckBody.position).applyQuaternion(inv).sub(centre)
        const x=Math.max(0,Math.abs(local.x)-deck.size[0]*.5+corner)
        const y=Math.max(0,Math.abs(local.y)-deck.size[1]*.5+corner)
        deckGap=Math.min(deckGap,Math.hypot(x,y)-corner-r)
        for(const hub of wheels)tyreGap=Math.min(tyreGap,hub.distanceTo(v)-sailRadius(cart)-r)
      }
    }
    lengthError=Math.max(lengthError,Math.abs(len-Math.max(route.length,cord.length)))
  }
  expect(lengthError).toBeLessThan(.000001)
  expect(stretch).toBeLessThan(.00031)
  expect(deckGap).toBeGreaterThan(.00032)
  expect(tyreGap).toBeGreaterThan(.015)
  expect(lip).toBeGreaterThan(-.00001)
  expect(lip).toBeLessThan(.0001)
})

it('preserves the tow route when the eyes are reversed and when the support is rotated',()=>{
  const parts=gust().parts,cord=parts.find(p=>p.kind==='cord')!
  const [a,b]=span(cord,parts)
  const forward=cable(cord,a,b,0,parts)
  const reverse=cable({...cord,ends:[cord.ends![1],cord.ends![0]]},b,a,0,parts)
  expect(reverse).toEqual({...forward,a:forward.b,b:forward.a})
  const yaw=.73,rotate=(v:V3):V3=>new Vector3(...v).applyAxisAngle(new Vector3(0,1,0),yaw).toArray()
  const rotated=parts.map(p=>({...p,pos:rotate(p.pos),yaw:p.yaw+yaw}))
  const after=cable(cord,rotate(a),rotate(b),0,rotated)
  expect(after.length).toBeCloseTo(forward.length,9)
  expect(new Vector3(...rotate(forward.via!)).distanceTo(new Vector3(...after.via!))).toBeLessThan(1e-8)
})
