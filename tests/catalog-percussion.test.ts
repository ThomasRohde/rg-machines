import {expect,it} from 'vitest'
import {Quaternion,Vector3} from 'three/webgpu'
import type {Part,Take} from '../src/model'
import {machine,part} from '../src/collection/tools'
import {placementProblem} from '../src/documents/placement'
import {nearestRail} from '../src/physics/percussion'
import {bodies} from '../src/physics/layout'
import {aspect,filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {cues,synthesize} from '../src/cinema/voices'
import {hoops,jingle,jingleTrack,lean,stations} from '../src/props/percussion'
import {jingleProfile,shaker} from '../src/art/percussion'
import {workshopMeshes} from '../renderer/mesh'
import {replay} from './catalog-check'
import {stockGap} from './catalog-contact'
import {movingGap,subdivide,watertight} from './catalog-solids'

const marble=(x:number,y:number,mass=.036,length=.024)=>part('marble','ball',[x,y,0],{length,mass,material:'red'})

function listen(t:Take,p:Part){
  const notes=t.hits.filter(h=>h.type==='signal'&&h.a===p.id)
  expect(notes.length).toBeGreaterThan(0)
  const cue=cues(t).find(c=>c.signal===p.kind)!
  expect(synthesize(cue,24000).some(x=>Math.abs(x)>.01)).toBe(true)
  return notes
}

it.each([60,440,2200])('holds the ball above a level snare head through its return at %s N/m',async rate=>{
  const soft=rate===60
  const p=part('snare','p',[0,0,0],soft?{material:'ivory',mass:.007,height:.044,tune:{rate}}:
    rate===2200?{mass:.0024,tune:{rate}}:{tune:{rate}})
  const ball=soft?marble(.027,.43,.074,.038):rate===2200?marble(-.032,.34,.041,.018):marble(0,.258)
  const {take}=await replay(machine('Press and release',[p,ball],2))
  const poses=subdivide(take,480,4),skin=bodies(p)[1]
  const {gap}=stockGap(poses,skin,ball)
  expect(gap).toBeGreaterThan(-.00004)
  expect(gap).toBeLessThan(.0002)
  let lo=1,hi=-1,tilt=0
  for(let i=0;i<poses.samples.length;i+=7*poses.keys.length){
    const y=poses.samples[i+1]/p.height-.98
    lo=Math.min(lo,y)
    hi=Math.max(hi,y)
    tilt=Math.max(tilt,Math.abs(poses.samples[i+3]),Math.abs(poses.samples[i+5]))
  }
  expect(tilt).toBeLessThan(1e-6)
  expect(lo).toBeGreaterThanOrEqual(-.264001)
  expect(hi).toBeLessThanOrEqual(.045001)
  if(soft)expect(lo).toBeCloseTo(-.264,5)
  else expect(hi).toBeGreaterThan(.005)
  for(const note of listen(take,p)){
    expect(note.b).toBe('ball')
    expect(take.hits.find(h=>h.t===note.t&&h.type==='impact')?.pos).toEqual(note.pos)
  }
})

function checkPlates(take:Take,p:Part){
  const at=jingleTrack(p,take),v=new Float32Array(2*stations)
  const {pin}=jingle(p),times=[14,15,12,18,16,24,30,45,54].map(i=>i/60)
  const frames:Float32Array[]=[]
  const layers=workshopMeshes(take,new Set([p.id]),times,(type,data)=>{
    if(type==='flex')frames.push(data as Float32Array)
  })
  const plate=layers.get(p.id+':0')!.find(s=>s.instances)!
  expect(plate.finish).toBe('brass')
  expect(plate.instances).toBe(stations*2)
  expect(frames).toHaveLength(times.length)
  const q=new Quaternion(),centre=new Vector3()
  let worst=0,opening=0
  for(const [j,t] of times.entries()){
    const k=Math.round(t*take.fps)*7
    centre.fromArray(take.samples,k)
    q.fromArray(take.samples,k+3)
    at(t,v)
    for(let i=0;i<stations;i++){
      const [x,,z]=pin(i)
      for(const a of [2*i,2*i+1]){
        const mount=new Vector3(x,v[a],z).applyQuaternion(q).add(centre)
        const rendered=new Vector3().fromArray(frames[j],12*a+9)
        worst=Math.max(worst,mount.distanceTo(rendered))
      }
      opening=Math.max(opening,v[2*i+1]-v[2*i])
    }
  }
  expect(worst).toBeLessThan(.000001)
  expect(opening).toBeGreaterThan(.0001)
}

it.each([1,13])('lets paired jingles split through the full %s mm stroke without crossing',async gap=>{
  const small=gap===1
  const p=part('tambourine','p',[0,.231,0],{material:'maple',length:small?.063:.315,
    height:small?.0725:.0145,mass:small?.0064:.64,tune:{gap}})
  watertight(hoops(p))
  const {pin,rail,radius,depth,shoulder}=jingle(p)
  expect(shoulder).toBeGreaterThan(0)
  expect(2*(rail+shoulder+depth)+.001*gap).toBeCloseTo(p.height,7)
  const {take}=await replay(machine('The lowest pin',[p],2),t=>checkPlates(t,p))
  const at=jingleTrack(p,take),v=new Float32Array(2*stations)
  let lo=1,hi=-1,contact=1,opening=0
  // Check all facing lips on both forward and reverse seeks.
  for(let i=1920;i>=0;i--){
    at(i/960,v)
    for(let j=0;j<stations;j++){
      const a=v[2*j],b=v[2*j+1]
      lo=Math.min(lo,a)
      hi=Math.max(hi,b)
      contact=Math.min(contact,b-a)
      opening=Math.max(opening,b-a)
    }
  }
  expect(contact).toBe(0)
  expect(lo).toBeCloseTo(-gap*.0005,7)
  expect(hi).toBeCloseTo(gap*.0005,7)
  expect(opening).toBeCloseTo(gap*.001,7)
  expect(new Vector3(...pin(0)).distanceTo(new Vector3(...pin(.5)))).toBeGreaterThan(radius+.0345*p.length)
  expect(listen(take,p)[0].t).toBeCloseTo(Math.sqrt(2*.231/9.81),2)
})

// Sample the marble in the turning plane of each sliding plate.
// Check the rolled lips as well as the deeper face near the spindle.
function plateClearance(take:Take,fine:Take,p:Part,ball:Part){
  const at=jingleTrack(p,take),v=new Float32Array(stations*2)
  const {pin,radius}=jingle(p),profile=jingleProfile(p)
  const a=fine.samples,n=fine.keys.length*7
  const b=fine.keys.indexOf(ball.id+':0')*7,j=fine.keys.indexOf(p.id+':0')*7
  const q=new Quaternion(),pos=new Vector3(),centre=new Vector3()
  let gap=1
  for(let i=0;i<a.length;i+=n){
    pos.fromArray(a,i+b).sub(centre.fromArray(a,i+j)).applyQuaternion(q.fromArray(a,i+j+3).invert())
    at(i/(n*fine.fps),v)
    for(let k=0;k<stations;k++){
      const [x0,,z0]=pin(k),rho=Math.hypot(pos.x-x0,pos.z-z0)
      if(rho>radius+ball.length)continue
      for(const sign of [-1,1]){
        const y=(pos.y-v[2*k+(sign>0?1:0)])*sign
        for(let m=1;m<profile.length;m++){
          const [x1,y1]=profile[m-1],[x2,y2]=profile[m],dx=x2-x1,dy=y2-y1
          const u=Math.max(0,Math.min(1,((rho-x1)*dx+(y-y1)*dy)/(dx*dx+dy*dy)))
          gap=Math.min(gap,Math.hypot(rho-x1-u*dx,y-y1-u*dy)-ball.length*.5)
        }
      }
    }
  }
  expect(gap).toBeGreaterThan(-.00006)
  const frame=stockGap(fine,bodies(p)[0],ball,s=>s.tag==='block'||s.tag==='spindle')
  expect(frame.gap).toBeGreaterThan(-.00005)
}

it('leaves the middle of the window open on both sides of the symmetry plane',()=>{
  const p=part('tambourine','p',[0,0,0],{height:.058})
  const {rail}=jingle(p),edge=Math.min(.007*p.length,rail*.15)
  for(const z of [-1e-8,0,1e-8]){
    const distance=Math.abs(nearestRail(z,p.height,rail,edge)-z)-edge
    expect(distance).toBeCloseTo(p.height/2-rail,7)
    expect(distance).toBeGreaterThan(.012)
  }
})

it('follows a marble off the rim after it strikes the jingles',async()=>{
  const p=part('tambourine','p',[0,0,0],{material:'maple',tune:{gap:13}})
  const ball=marble(.058,.383,.079,.031)
  const {take,preview}=await replay(machine('Over the edge',[p,ball],2))
  const fine=subdivide(take,480,4),gap=movingGap(fine,p,ball,hoops(p))
  expect(gap).toBeGreaterThan(-.00005)
  expect(gap).toBeLessThan(.0002)
  plateClearance(take,fine,p,ball)
  listen(take,p)
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  let margin=1
  for(let i=0;i<=fine.duration*fine.fps;i++){
    const j=(i*fine.keys.length+fine.keys.indexOf('ball:0'))*7
    const {x,y,scale}=project(plan.view(i/fine.fps),[fine.samples[j],fine.samples[j+1],fine.samples[j+2]],aspect)
    const r=scale*ball.length*.5
    margin=Math.min(margin,x-r/aspect,1-x-r/aspect,y-r,1-y-r)
  }
  expect(margin).toBeGreaterThan(.1)
})

it('seats a rocking tambourine on a rebounding snare',async()=>{
  const p=part('snare','p',[0,0,0],{length:.173,height:.079})
  const ring=part('tambourine','bells',[0,.0795,0],{length:.137,height:.026,mass:.039})
  const ball=marble(.054,.276,.052,.031)
  const {take}=await replay(machine('Backbeat',[p,ring,ball],2))
  const fine=subdivide(take,480,4),a=fine.samples
  plateClearance(take,fine,ring,ball)
  expect(movingGap(fine,ring,ball,hoops(ring))).toBeGreaterThan(-.00005)
  const q=new Quaternion(),v=new Vector3()
  let gap=1
  const r=ring.length*.512
  for(let j=7;j<a.length;j+=fine.keys.length*7){
    const skin=a[j-6]+p.height*.025
    q.fromArray(a,j+3)
    for(let i=0;i<144;i++){
      const th=i*Math.PI/72
      v.set(r*Math.cos(th),-ring.height*.5,r*Math.sin(th)).applyQuaternion(q)
      if(Math.hypot(a[j]+v.x,a[j+2]+v.z)<=p.length*.4495)gap=Math.min(gap,a[j+1]+v.y-skin)
    }
  }
  expect(gap).toBeGreaterThan(-.00009)
  expect(gap).toBeLessThan(.0001)
  expect(listen(take,ring)[0].t).toBeGreaterThan(listen(take,p)[0].t)
})

it.each([4,50])('carries the maraca grain inside the gourd at %s mm travel',async grain=>{
  const small=grain===4
  const p=part('maraca','p',[0,small?.223:.176,0],small?{length:.0815,mass:.0046,tune:{grain},yaw:-.632}:
    {material:'maple',tune:{grain},yaw:.206})
  const parts=small?[p]:[p,part('support','step',[.05,0,-.013],{length:.055,height:.068,width:.117})]
  const shell=shaker(p)
  watertight(shell)
  for(const paint of ['teal','sunflower','brass','maple','scarlet'] as const)expect(shell.finishes.has(paint)).toBe(true)
  expect(placementProblem(parts)).toBeUndefined()
  const {take}=await replay(machine('Fall and roll',parts,2))
  const spheres=bodies(p)[0].shapes.filter(s=>s.type==='sphere')
  const fine=subdivide(take,480,4)
  const q=new Quaternion(),v=new Vector3()
  let floor=1
  for(let i=0;i<fine.samples.length;i+=7){
    q.fromArray(fine.samples,i+3)
    for(const s of spheres){
      v.set(...s.pos).applyQuaternion(q)
      floor=Math.min(floor,fine.samples[i+1]+v.y-s.size[0]/2)
    }
  }
  expect(floor).toBeGreaterThan(-.00005)
  const gourd=spheres.find(s=>s.tag==='gourd')!
  for(const note of listen(take,p)){
    const i=Math.round(note.t*take.fps)*7
    v.set(...gourd.pos).applyQuaternion(q.fromArray(take.samples,i+3)).add(new Vector3().fromArray(take.samples,i))
    expect(v.distanceTo(new Vector3(...note.pos))).toBeLessThan(.00005)
  }
})

it('keeps a striking marble outside the turned maraca grip',async()=>{
  const p=part('maraca','p',[0,0,0],{tune:{grain:4}})
  const ball=marble(-.043,.3,.034,.033)
  const {take}=await replay(machine('Handle',[p,ball],2))
  const shell=shaker(p),v=new Vector3()
  const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),lean-Math.PI/2)
  for(let i=0;i<shell.vertices.length;i+=3)v.fromArray(shell.vertices,i).applyQuaternion(rotation).toArray(shell.vertices,i)
  const gap=movingGap(subdivide(take,240,4),p,ball,shell)
  expect(gap).toBeGreaterThan(-.00005)
  expect(gap).toBeLessThan(.0002)
})
