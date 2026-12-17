import {expect,it} from 'vitest'
import {Quaternion,Vector3} from 'three/webgpu'
import {part,machine} from '../src/collection/tools'
import {connection,overlap,placementProblem,seatedAtStart} from '../src/documents/placement'
import {gust} from '../src/collection/wind'
import type {Part,Take,V3} from '../src/model'
import {bodies} from '../src/physics/layout'
import {simulate} from '../src/physics/simulate'
import {cues,synthesize} from '../src/cinema/voices'
import {aspect,filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {trackedFocus} from '../src/cinema/timeline'
import {canopy,celluloid,dart,inflation,shrouds} from '../src/props/flight'
import {balloonVolume,liftEye} from '../src/props/wind-layout'
import {eyelets} from '../src/props/anchors'
import {replay} from './catalog-check'
import {poses} from './catalog-rigging'
import {subdivide,watertight} from './catalog-solids'

const origin:V3=[0,0,0]
const value=(t:Take,id:string,j:number,axis=1)=>t.samples[7*(j*t.keys.length+t.keys.indexOf(id+':0'))+axis]
const dense=(t:Take)=>({...t,samples:t.solverSamples!,fps:t.hz,solverSamples:undefined})
function inFrame(preview:Take,take:Take,...parts:Part[]){
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:true})
  let margin=1
  for(const p of parts){
    const body=take.keys.indexOf(p.id+':0')
    for(let i=0;i<take.duration*take.fps;i++){
      const t=i/take.fps
      const f=trackedFocus(take,p,body,t)
      const {x,y,scale}=project(plan.view(t),f.p,aspect)
      const r=f.radius*scale
      margin=Math.min(margin,x-r/aspect,1-x-r/aspect,y-r,1-y-r)
    }
  }
  expect(margin).toBeGreaterThan(.04)
}

const heard=(t:Take,p:Part)=>{
  const sound=cues(t).find(c=>c.signal===p.kind)
  expect(sound).toBeDefined()
  expect(synthesize(sound!,24000).some(x=>Math.abs(x)>.01)).toBe(true)
}

it('prints the seam and badge without embossing the rolling surface',()=>{
  for(const length of [.02,.04,.1]){
    const p=part('pingpong','ball',origin,{length,material:length===.04?'red':'ivory'})
    const s=celluloid(p),v=s.vertices,t=s.indices
    watertight(s)
    expect(s.finishes.has(p.material==='red'?'sailcloth':'ink')).toBe(true)
    const a=new Vector3(),b=new Vector3(),c=new Vector3()
    let radial=0,facing=Infinity
    for(let i=0;i<t.length;i+=3){
      a.fromArray(v,t[i]*3)
      b.fromArray(v,t[i+1]*3)
      c.fromArray(v,t[i+2]*3)
      for(const pt of [a,b,c])radial=Math.max(radial,Math.abs(pt.length()-length/2))
      facing=Math.min(facing,b.sub(a).cross(c.sub(a)).normalize().dot(a.normalize()))
    }
    expect(radial).toBeLessThan(1e-12)
    expect(facing).toBeGreaterThan(.98)
  }
})

it('launches, trims and lands on the actual keel and wing corners at all four aspect ratios',async()=>{
  let deepest=0
  for(const length of [.082,.41])for(const width of [.068,.34]){
    const p=part('glider','dart',[-1.42,.51,0],{length,width})
    const {s}=dart(p)
    watertight(s)
    const vertices=Array.from({length:s.vertices.length/3},(_,i)=>new Vector3().fromArray(s.vertices,i*3))
    expect(Math.max(...vertices.map(pt=>pt.z))).toBeCloseTo(width/2,10)
    for(const mass of [.00043,.043])for(const trim of [-9,24]){
      const design=machine('Throw',[{...p,mass,tune:{start:5.4,trim}}],2,'room')
      const take=subdivide(dense(await simulate(design)),480,4)
      const normal=new Vector3(),r=new Quaternion()
      for(let j=0;j<take.samples.length;j+=7){
        const y=take.samples[j+1]
        if(y>length+width)continue
        normal.set(0,1,0).applyQuaternion(r.fromArray(take.samples,j+3).invert())
        for(const v of vertices)deepest=Math.min(deepest,y+v.dot(normal))
      }
    }
  }
  expect(deepest).toBeGreaterThan(-.00004)
})

it('replays the paper flight, including the first brass contact and the skid',async()=>{
  const p=part('glider','p',[-1.28,.713,0],{tune:{start:2.79,trim:9}})
  const bar=part('chime','note',[1.147,0,0],{length:.212,width:.264})
  const {take,preview}=await replay(machine('Arrival',[p,bar],2,'room'))
  inFrame(preview,take,p)
  const hit=take.hits.find(h=>h.type==='chime'&&h.a===p.id&&h.b===bar.id)!
  expect(hit.t).toBeCloseTo(.825,2)
  expect(value(take,p.id,480,0)).toBeGreaterThan(2)
  heard(take,p)
})

it('preserves the fill volume and the position of the knot on a free and a tethered balloon',async()=>{
  for(const length of [.0735,.147,.3675]){
    const p=part('balloon','p',origin,{length})
    const skin=inflation(p)
    watertight(skin)
    const v=skin.vertices,t=skin.indices
    let amount=0
    const a=new Vector3(),b=new Vector3(),c=new Vector3()
    for(let i=0;i<t.length;i+=3)
      amount+=a.fromArray(v,t[i]*3).dot(b.fromArray(v,t[i+1]*3).cross(c.fromArray(v,t[i+2]*3)))/6
    expect(Math.abs(amount/balloonVolume(p)-1)).toBeLessThan(.002)
    expect(Math.min(...v.filter((_,i)=>i%3===1))).toBeCloseTo(-length*.572,9)
  }
  const p=part('balloon','p',[0,.22,0]),pin=part('weight','pin',origin)
  const knot=eyelets(p).find(e=>e.label==='Knot')!.eye
  const cord=part('cord','twine',origin,{length:.192,width:.0022,
    ends:[{part:pin.id,body:'0',local:[0,.018,0]},knot]})
  const fan=part('fan','wind',[-.324,0,0],{height:.295,length:.168,tune:{speed:490,energy:.204}})
  const {take,preview}=await replay(machine('The anchor',[p,pin,cord,fan],2))
  inFrame(preview,take,p,pin)
  let stretch=0,tilt=0
  for(let i=0;i<=480;i++){
    const {eye}=poses(take,cord,i),a=eye(cord.ends![0]!),b=eye(knot)
    stretch=Math.max(stretch,b.end.distanceTo(a.end)-cord.length)
    tilt=Math.max(tilt,b.up.angleTo(b.end.sub(a.end)))
  }
  expect(stretch).toBeLessThan(.0002)
  expect(tilt).toBeLessThan(.15)
  expect(value(take,p.id,180,0)).toBeGreaterThan(.17)
  const free=await replay(machine('Ballast',[part('balloon','p',origin),
    part('balloon','other',[.22,.575,0],{material:'ivory',tune:{density:1.9}})],2))
  expect(value(free.take,'p',480)).toBeGreaterThan(1.7)
  expect(value(free.take,'other',480)).toBeLessThan(.087)
  heard(free.take,p)
})

it('offers the same seats and guide handoffs to a hollow ball without imposing a solid mass',async()=>{
  const shell=part('pingpong','ball',origin)
  for(const kind of ['ramp','bank','loop','halfpipe','spiral'] as const){
    const target=part(kind,'stock',origin,{yaw:.742})
    const {part:p}=connection(shell,target,true)!
    expect(seatedAtStart(p,target)).toBe(true)
    expect(p.mass).toBeCloseTo(shell.mass*(p.length/shell.length)**2,9)
    expect(placementProblem([target,p])).toBeUndefined()
  }
  const track=part('pegboard','guide',[0,.57,0])
  const p=connection({...shell,length:.032},track)!.part
  const t=await simulate(machine('Slalom',[track,p],3,'room'))
  const exit=t.hits.find(h=>h.type==='signal'&&h.a===track.id&&h.b===p.id)
  expect(exit?.t).toBeGreaterThan(.45)
  expect(value(t,'ball',180)).toBeLessThan(.2)
})

it('rebounds from a moving trampoline',async()=>{
  const ball=part('pingpong','p',[0,.52,0],{material:'red',length:.048})
  const net=part('trampoline','net',origin,{material:'maple'})
  const {take}=await replay(machine('Rally',[ball,net],2))
  const gap=[]
  for(let i=0;i<=480;i++)
    gap.push(value(take,'p',i)-ball.length*.5-value(take,'net',i)-net.length*.013)
  expect(Math.min(...gap)).toBeGreaterThan(-.00006)
  expect(Math.max(...gap.slice(82,147))).toBeGreaterThan(.088)
  expect(take.hits.filter(h=>h.b==='net'&&h.type==='impact').length).toBeGreaterThan(3)
})

it('rolls from a fan to the tone bar',async()=>{
  const p=part('pingpong','p',origin)
  const fan=part('fan','wind',[-.242,0,0],{height:.109,length:.168,tune:{speed:1370}})
  const bar=part('chime','note',[.39,0,0])
  const run=await replay(machine('Wind tunnel',[p,fan,bar],2))
  heard(run.take,p)
  expect(run.take.hits.some(h=>h.type==='roll'&&h.a===p.id)).toBe(true)
  expect(run.take.hits.some(h=>h.type==='chime'&&h.b===bar.id)).toBe(true)
})

it('closes the fabric return even at zero vent and keeps twelve separate tie-downs',()=>{
  for(const [length,height] of [[.0935,.3725],[.4675,.0745]])for(const vent of [0,4,36,90]){
    const p=part('parachute','p',origin,{length,height,tune:{vent}})
    const s=canopy(p)
    watertight(s)
    expect(s.vertices.length/3-s.indices.length/6).toBe(vent?0:2)
    const shape=bodies(p)[0].shapes
    const lines=shrouds(p)
    const ropes=shape.filter(o=>o.tag==='shroud')
    const stays=shape.filter(o=>o.tag==='stay')
    expect(ropes).toHaveLength(12)
    expect(stays).toHaveLength(12)
    for(const [i,{hem,peg,lug,head,boss}] of lines.entries()){
      for(const [a,b,rod] of [[peg,hem,ropes[i]],[head,boss,stays[i]]] as const){
        const end=(y:number)=>new Vector3(0,y,0).applyQuaternion(new Quaternion(...rod.rot!)).add(new Vector3(...rod.pos))
        expect(end(rod.size[1]*.5).distanceTo(new Vector3(...b))).toBeLessThan(1e-10)
        expect(end(-rod.size[1]*.5).distanceTo(new Vector3(...a))).toBeLessThan(1e-10)
      }
      expect(peg[1]).toBe(p.width)
      expect(new Vector3(...peg).distanceTo(new Vector3(...lines[(i+1)%12].peg))).toBeGreaterThan(2*lug)
    }
    const bar=shape.find(o=>o.tag==='handle')!
    expect(bar.pos[1]-bar.size[1]*.5-liftEye(p)).toBeCloseTo(p.length*.0375,9)
  }
})

it('lets the editor seat a ball in the aperture and outside a swept wing',()=>{
  const silk=part('parachute','silk',origin,{tune:{vent:64}})
  const ball=part('pingpong','ball',[.049,.17,.013],{length:.02})
  expect(placementProblem([silk,ball])).toBeUndefined()
  expect(overlap(ball,{...silk,tune:{vent:0}})).toBe(true)
  const plane=part('glider','dart',origin)
  const ahead=part('pingpong','pair',[.06,.014,.052],{length:.02})
  expect(overlap(plane,ahead)).toBe(false)
  expect(overlap({...ahead,pos:[-.042,.014,.052]},plane)).toBe(true)
})

it('admits a ball through the vent but bounces it off the same patch of closed silk',async()=>{
  for(const vent of [0,64]){
    const p=part('parachute','p',origin,{mass:.046,tune:{vent}})
    const ball=part('pingpong','ball',[.049,.32,.013],{length:.02})
    const t=dense(await simulate(machine('Silk',[p,ball],2)))
    const hit=t.hits.find(h=>h.type==='impact'&&[h.a,h.b].includes(p.id))
    if(vent){
      expect(value(t,'ball',46)).toBeLessThan(.16)
      expect(value(t,'ball',62)).toBeLessThan(.015)
      if(hit)expect(hit.t).toBeGreaterThan(.24)
    }else{
      expect(value(t,'ball',46)).toBeGreaterThan(.2)
      expect(hit!.t).toBeCloseTo(.167,2)
    }
  }
})

it('holds the canopy clear of the latch shelf and follows the parcel down to the bar',async()=>{
  const {take,preview}=await replay(gust())
  const chute=take.machine.parts.find(p=>p.kind==='parachute')!
  const shelf=take.machine.parts.find(p=>p.id==='cap')!
  const drop=take.hits.find(h=>h.type==='signal'&&h.a===chute.id)!
  const landing=take.hits.find(h=>h.type==='chime'&&h.a===chute.id)!
  expect(landing.t).toBeGreaterThan(drop.t)
  heard(take,chute)
  const key=take.keys.indexOf(chute.id+':0')
  const s=canopy(chute),margin=shelf.pos[0]-shelf.length/2
  const samples=Array.from({length:s.vertices.length/3},(_,i)=>new Vector3().fromArray(s.vertices,i*3))
  const world=new Vector3()
  let gap=1
  for(let i=0;i<=Math.ceil((drop.t+.046)*take.fps);i++){
    const {position,rotation}=poses(take,{...chute,pos:origin},i).at('chute:0')
    for(const v of samples){
      world.copy(v).applyQuaternion(rotation).add(position)
      if(world.x>=margin)gap=Math.min(gap,shelf.pos[1]-world.y)
    }
  }
  expect(gap).toBeGreaterThan(.001)
  for(const t of [preview,take])for(let i=0;i<=Math.round(t.duration*t.fps);i+=7){
    const focus=trackedFocus(t,chute,key,i/t.fps)
    const {position,rotation}=poses(t,{...chute,pos:origin},i).at('chute:0')
    const centre=new Vector3(0,chute.height*.5+.21*chute.length,0).applyQuaternion(rotation).add(position)
    expect(new Vector3(...focus.p).distanceTo(centre)).toBeLessThan(1e-7)
  }
},15000)
