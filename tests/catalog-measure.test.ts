import { expect,it } from 'vitest'
import { Vector3 } from 'three/webgpu'
import type { Part,Take } from '../src/model'
import { machine,part } from '../src/collection/tools'
import { placementProblem } from '../src/documents/placement'
import { bodies } from '../src/physics/layout'
import { carriage,dialStop,dialTurn,dialY,peakForce,ringHeight,swivelRadius,tapeLink,tapeStock } from '../src/props/wire-layout'
import { eyelets } from '../src/props/anchors'
import { towLine } from '../src/art/cable-curve'
import { direct } from '../src/cinema/director'
import { project } from '../src/cinema/framing'
import { Sculpture } from '../src/viewport/sculpture'
import { replay } from './catalog-check'
import { poses } from './catalog-rigging'

function attach(p:Part,w:Part,length:number){
  const at=(p:Part,label:string)=>eyelets(p).find(x=>x.label===label)!.eye
  return part('cord','c',[0,.21,0],{width:.0027,material:'red',length,
    ends:[at(p,p.kind==='measure'?'Tab':'Hook'),at(w,'Top')]})
}

function stroke(t:Take,p:Part){
  const scale=p.kind==='springscale'
  let drift=0
  const path=Array.from({length:Math.round(t.fps*t.duration)+1},(_,i)=>{
    const {position:v,rotation:q}=poses(t,p,i).at(p.id+':0')
    drift=Math.max(drift,Math.hypot(scale?v.x:v.y-p.height*.259,v.z,q.x,q.y,q.z))
    return scale?v.y:v.x
  })
  expect(drift).toBeLessThan(1e-7)
  return path
}

it.each([false,true])('runs the tab to the mouth without entering the case, wide = %s',async wide=>{
  const p=part('measure','p',[0,0,0],wide?{height:.029,width:.095,length:.242,
    mass:.0026,material:'brass',yaw:.34,tune:{pull:4}}:{})
  const {take,moving,flex}=await replay(machine('Returns',[p],2))
  const xs=stroke(take,p)
  const {depth,outlet}=tapeStock(p)
  expect(Math.min(...xs)-depth*.5-outlet).toBeGreaterThan(.005*p.height)
  expect(Math.max(...xs)).toBeCloseTo(carriage(p)+p.length,6)
  expect(xs.at(-1)).toBeCloseTo(carriage(p),6)
  expect(take.hits.filter(e=>e.type==='signal').map(e=>e.a)).toEqual([p.id])
  expect(moving.length).toBeGreaterThan(0)
  expect(flex.some((buf,i)=>i<moving.length&&!buf.every((n,j)=>n===flex[i+moving.length][j]))).toBe(true)
})

it('clears a raised block with the ribbon and comes to rest with the tab against the wood',async()=>{
  const p=part('measure','p',[0,0,0])
  const d=part('support','d',[.133,0,0],{length:.04,height:.03,width:.064})
  const {take}=await replay(machine('Stop',[p,d],2))
  const {depth,slot,thick}=tapeStock(p)
  const gap=stroke(take,p).map(x=>x-depth/2-d.pos[0]-d.length/2)
  expect(slot-thick/2-d.height).toBeGreaterThan(.003)
  expect(Math.min(...gap)).toBeGreaterThan(-.000042)
  expect(gap.at(-1)).toBeLessThan(.0001)
  expect(take.hits.map(e=>e.type)).toEqual(['impact'])
})

it('turns a falling marble on the moving blade before it reaches the rolled edge',async()=>{
  const p=part('measure','p',[0,0,0],{length:.281,height:.062,width:.082,tune:{pull:.013},mass:.072})
  const ball=part('marble','ball',[.176,.154,0],{length:.028,mass:.08})
  const {take:t}=await replay(machine('Ribbon',[p,ball],2))
  const {depth,slot,thick,blade,outlet,lip}=tapeStock(p)
  let edge=Infinity
  const gaps=stroke(t,p).map((tip,i)=>{
    const {position:v}=poses(t,p,i).at('ball:0')
    edge=Math.min(edge,Math.hypot(Math.max(0,tip-v.x-depth/2+lip),
      Math.max(0,v.y-p.height*.687+lip))-ball.length/2-lip)
    const d=[Math.max(v.x-tip+depth/2,outlet-v.x),Math.abs(v.y-slot)-thick/2,Math.abs(v.z)-blade/2]
    return Math.min(0,Math.max(...d))+Math.hypot(...d.map(x=>Math.max(0,x)))-ball.length/2
  })
  expect(t.hits[0].type).toBe('impact')
  expect(Math.min(...gaps)).toBeGreaterThan(-.000042)
  expect(Math.min(...gaps.slice(30,40))).toBeLessThan(.0001)
  expect(gaps[45]).toBeGreaterThan(.003)
  expect(edge).toBeGreaterThan(-.000042)
  expect(edge).toBeLessThan(.0001)
  expect(poses(t,p,t.fps).at('ball:0').position.x).toBeLessThan(.156)
  expect(t.hits.some(e=>e.type==='roll'&&e.t<1)).toBe(true)
  expect(stroke(t,p).at(-1)).toBeLessThan(.09)
})

it('routes the returning lanyard outside the overturned load, tab and floor at each solver tick',async()=>{
  const p=part('measure','p',[0,0,0],{height:.082,length:.222,tune:{pull:1.04},material:'brass'})
  const w=part('weight','w',[.404,0,0],{height:.032,length:.035,mass:.055})
  const c=attach(p,w,.13526515815660792)
  const {take:t}=await replay(machine('Tow',[p,w,c],2))
  const line=towLine(),r=c.width*.5,floor=r-c.pos[1],axis=new Vector3(1,0,0)
  const stock=bodies(w)[0].shapes
  const crimp=swivelRadius(c)
  let clear=1,stretch=0,tilt=1
  const v=new Vector3(),q=new Vector3()
  for(let i=0;i<=t.duration*t.fps;i++){
    const {eye}=poses(t,c,i)
    const {end:a}=eye(c.ends![0]!),{end:b,up}=eye(c.ends![1]!)
    const path=line(a,b,Math.max(0,c.length-a.distanceTo(b)),floor,axis,up,w.height,w.length,r)
    tilt=Math.min(tilt,up.y)
    let length=0
    for(let j=1;j<path.length;j++){
      length+=path[j].distanceTo(path[j-1])
      for(let k=0;k<4;k++){
        v.lerpVectors(path[j],path[j-1],k/4)
        clear=Math.min(clear,v.y-floor)
        // The spherical crimps intentionally enclose both cut ends.
        if(v.distanceTo(a)>crimp)clear=Math.min(clear,v.x-a.x-r)
        q.subVectors(v,b)
        if(q.length()<=crimp)continue
        const height=q.dot(up),radial=q.addScaledVector(up,-height).length()
        for(const s of stock){
          const x=radial-s.size[0]/2,y=Math.abs(height+w.height/2-s.pos[1])-s.size[1]/2
          clear=Math.min(clear,Math.hypot(Math.max(0,x),Math.max(0,y))+Math.min(0,Math.max(x,y))-r)
        }
      }
    }
    stretch=Math.max(stretch,length-c.length)
  }
  expect(tilt).toBeLessThan(.1)
  expect(stretch).toBeLessThan(.0015)
  expect(clear).toBeGreaterThan(-.000005)
})

it('accepts a pin through the hanging eye and blocks larger or off-centre fittings',()=>{
  for(const [length,height]of [[.032,.095],[.064,.19],[.16,.475]])for(const yaw of [0,.376,Math.PI*.5]){
    const p=part('springscale','p',[.021,.17,.036],{length,height,yaw})
    const bore=length*.074
    const centre=p.pos[1]+dialY(p)+.638*length
    const pin=(w:number,dy=0)=>part('support','shaft',[p.pos[0],centre-w/2+dy,p.pos[2]],{
      length:w,height:w,width:.06,yaw,
    })
    expect(placementProblem([p,pin(1.19*bore)])).toBeUndefined()
    expect(placementProblem([p,pin(1.93*bore)])).toContain('overlaps')
    expect(placementProblem([p,pin(bore,.93*bore)])).toContain('overlaps')
    expect(placementProblem([p,pin(bore,-1.62*bore)])).toContain('overlaps')
  }
})

it.each([.016,.017,.019,.02,.022])('catches a %s m marble on the inside of the hanging eye during playback',async length=>{
  const p=part('springscale','p',[0,0,0],{length:.16,height:.475,yaw:.61})
  const centre=dialY(p)+.638*p.length
  const ball=part('marble','ball',[0,centre-length*.5,0],{length,mass:.009,bounce:0})
  expect(placementProblem([p,ball])).toBeUndefined()
  const {take:t}=await replay(machine('Through the eye',[p,ball],1))
  const free=.074*p.length-ball.length*.5
  const offsets=Array.from({length:t.fps+1},(_,i)=>{
    const {position:v}=poses(t,p,i).at('ball:0')
    return centre-v.y
  })
  expect(offsets[0]).toBeCloseTo(0,6)
  expect(Math.max(...offsets)).toBeLessThan(free+.00004)
  expect(offsets.at(-1)).toBeCloseTo(free,4)
  expect(t.hits.some(h=>h.type==='impact'&&[h.a,h.b].includes(p.id))).toBe(true)
})

it.each(['tare','100 g','overload','stiff'])('indexes the same dial from the recorded hook after a seek, %s',async mode=>{
  const stiff=mode==='stiff',heavy=mode==='overload'
  const p=part('springscale','p',[0,stiff?.249:.274,0],stiff
    ? {height:.095,length:.047,material:'red',mass:.0025,tune:{rate:3000}}
    : heavy?{material:'red',height:.212,length:.103,yaw:-.31,tune:{rate:16}}:{})
  const w=part('weight','w',heavy?[.022,.168,.017]:[0,stiff?.134:.168,0],{mass:heavy?.266:stiff?.116:.1})
  const c=attach(p,w,stiff?.135:heavy?.1967377984476287:.14733)
  const parts=mode==='tare'?[p]:[p,w,c]
  const {take:t}=await replay(machine('Tension',parts,2))
  const ys=stroke(t,p)
  const readings=ys.map(y=>(ringHeight(p)-y)*peakForce(p)/(.304*p.height))
  expect(Math.min(...ys)+.447*p.height).toBeGreaterThan(dialStop(p))
  expect(Math.max(...ys)+.114*p.length).toBeLessThan(dialStop(p))
  expect(Math.min(...readings)).toBeGreaterThan(-.00001)
  expect(Math.max(...readings)).toBeLessThan(peakForce(p)+.00001)
  if(mode==='tare'){
    expect(t.hits).toHaveLength(0)
    expect(Math.max(...readings)).toBeCloseTo(0,5)
  }else{
    expect(t.hits.filter(h=>h.type==='signal').map(h=>h.a)).toEqual(['c','p'])
    if(mode==='100 g')expect(readings.at(-1)).toBeCloseTo(.981,2)
    else expect(Math.max(...readings)).toBeCloseTo(peakForce(p),5)
  }
  const sculpture=new Sculpture()
  try{
    sculpture.update(parts,[])
    const base=sculpture.root.children.find(n=>n.userData.key==='p:base')!
    const hand=base.children.find(n=>n.position.y===dialY(p)&&n.position.z===p.length*.211)!
    for(const i of [ys.length-1,0,readings.indexOf(Math.max(...readings)),0]){
      sculpture.sample(t,i/t.fps)
      expect(hand.rotation.z).toBeCloseTo(dialTurn(p,ys[i]),6)
      expect(hand.rotation.z).toBeCloseTo(Math.PI*(.75-1.5*readings[i]/peakForce(p)),5)
    }
  }finally{sculpture.dispose()}
})

it('balances the horizontal pull and vertical gauge through an oblique line',async()=>{
  const p=part('measure','p',[0,0,0],{length:.227,height:.072,width:.053,tune:{pull:.84},mass:.039})
  const q=part('springscale','q',[.363,.1,0],{height:.208,length:.097,mass:.026,tune:{rate:33}})
  const c=part('cord','c',[0,.092,0],{length:.197,width:.0027,material:'red',ends:[
    eyelets(p).find(x=>x.label==='Tab')!.eye,eyelets(q).find(x=>x.label==='Hook')!.eye]})
  const {take:t,preview}=await replay(machine('Tension test',[p,q,c],2))
  const ys=stroke(t,q)
  let stretch=0
  for(let i=0;i<ys.length;i++){
    const {eye}=poses(t,c,i)
    const span=eye(c.ends![1]!).end.sub(eye(c.ends![0]!).end)
    stretch=Math.max(stretch,span.length()-c.length)
    if(i===ys.length-1){
      const reading=(ringHeight(q)-ys[i])*q.tune!.rate
      expect(reading).toBeCloseTo(p.tune!.pull*span.y/span.x,3)
      expect(reading).toBeCloseTo(.851,3)
    }
  }
  expect(stretch).toBeLessThan(.000125)
  for(const time of [0,.5,1,1.5,2]){
    const view=direct(preview,time,16/9)
    for(const [x,y] of [[-.55*p.height,0],[q.pos[0],q.pos[1]+q.height+.24*q.length]]){
      const f=project(view,[x,y,0],16/9)
      expect(Math.min(f.x,f.y,1-f.x,1-f.y)).toBeGreaterThan(.03)
    }
  }
})

it('recognises either order of the tow eyes and leaves the fixed cassette alone',()=>{
  const p=part('measure','p',[0,0,0])
  const w=part('weight','w',[.35,0,0])
  const c=attach(p,w,.16)
  const parts=new Map([[p.id,p],[w.id,w]])
  expect(tapeLink(c,parts)).toBe(true)
  c.ends!.reverse()
  expect(tapeLink(c,parts)).toBe(true)
  c.ends![1]=eyelets(p).find(x=>x.eye.body==='base')!.eye
  expect(tapeLink(c,parts)).toBe(false)
})
