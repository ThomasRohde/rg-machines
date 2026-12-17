import {expect,it} from 'vitest'
import {Quaternion,Triangle,Vector3} from 'three/webgpu'
import {machine,onTrack,part,platform} from '../src/collection/tools'
import {placementProblem} from '../src/documents/placement'
import type {Part,Take} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {bedding,bracket,mirrorSkin} from '../src/props/mirrors'
import {localPoint} from '../src/props/rig'
import {replay} from './catalog-check'

function panes(p:Part){
  const {vertices,indices}=mirrorSkin(p)
  const points=Array.from({length:vertices.length/3},(_,i)=>new Vector3().fromArray(vertices,i*3))
  const facets=Array.from({length:indices.length/3},(_,i)=>
    new Triangle(points[indices[3*i]],points[indices[3*i+1]],points[indices[3*i+2]]))
  return {points,facets}
}

it('seats every flat mirror in the bed and leaves grout across staggered seams and around the bosses',()=>{
  const polar=(p:Vector3)=>Math.atan2(p.y,Math.hypot(p.x,p.z))
  for(const length of [.081,.146,.263,.662]){
    const height=Math.max(.127,length*.51+.018)
    const p=part('disco','globe',[0,0,0],{length,height})
    expect(placementProblem([p])).toBeUndefined()
    if(length>.2)expect(placementProblem([{...p,height:height-.00001}])).toMatch(/raise/i)
    const {d,z,post}=bracket(p)
    expect(-z-post-d*.5).toBeGreaterThan(.003)
    expect(height-.5035*d-.018).toBeGreaterThan(.0005)
    expect((.5155-.512)*d).toBeGreaterThan(.00025)
    const {points,facets}=panes(p)
    expect(facets).toHaveLength(695*18)
    const rows:{y:number,south:number,north:number,tiles:Vector3[][]}[]=[]
    const n=new Vector3()
    let plane=0,front=1,back=1,cap=1,slit=1,alignment=1,area=1
    for(const f of facets)area=Math.min(area,f.getArea())
    for(let i=0;i<points.length;i+=12){
      const k=i/12*18
      const depth=facets[k].getNormal(n).dot(points[i])
      alignment=Math.min(alignment,n.dot(facets[k+1].getNormal(new Vector3())))
      front=Math.min(front,depth-bedding(p))
      for(let j=0;j<4;j++){
        plane=Math.max(plane,Math.abs(n.dot(points[i+j])-depth))
        const buried=points[i+j+8]
        back=Math.min(back,bedding(p)-buried.length())
        cap=Math.min(cap,Math.hypot(buried.x,buried.z)-.0744*d)
      }
      // Latitude is extreme at the corners or the midpoint of a chord.
      const [a,b,c,e]=points.slice(i+4,i+8)
      const south=Math.min(polar(a),polar(a.clone().add(b)))
      const north=Math.max(polar(c),polar(c.clone().add(e)))
      if(rows.at(-1)?.y!==a.y)rows.push({y:a.y,south,north,tiles:[]})
      const row=rows.at(-1)!
      row.south=Math.min(row.south,south)
      row.north=Math.max(row.north,north)
      row.tiles.push([a,b,c,e])
    }
    expect(rows).toHaveLength(21)
    for(const [i,row] of rows.entries()){
      if(i)slit=Math.min(slit,(row.south-rows[i-1].north)*d*.5)
      for(const [j,[,b,c]] of row.tiles.entries()){
        const next=row.tiles[(j+1)%row.tiles.length]
        slit=Math.min(slit,b.distanceTo(next[0]),c.distanceTo(next[3]))
      }
    }
    expect(area).toBeGreaterThan(1e-10)
    expect(plane).toBeLessThan(5e-8)
    expect(alignment).toBeGreaterThan(.999999)
    expect(slit).toBeGreaterThan(.00015)
    expect(front).toBeGreaterThan(.0003)
    expect(back).toBeGreaterThan(.00015)
    expect(cap).toBeGreaterThan(.00025)
  }
})

function turn(t:Take,id='globe'){
  const pos=7*t.keys.indexOf(id+':0')
  expect(pos).toBeGreaterThanOrEqual(0)
  return (i:number)=>{
    const at=i*t.keys.length*7+pos
    return 2*Math.atan2(t.samples[at+4],t.samples[at+6])
  }
}
const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))

it('preserves hand winding at every step size and signals only on crossing the travel threshold',async()=>{
  const parts=[
    part('disco','hand',[-1,0,0],{yaw:.74,tune:{speed:178,drag:0}}),
    part('disco','return',[0,0,0],{yaw:-.32,tune:{speed:-41}}),
    part('disco','brake',[1,0,0],{length:.081,height:.127,mass:.0146,tune:{speed:-178,drag:34}}),
    part('disco','still',[1.5,0,0],{tune:{speed:0}}),
  ]
  for(const hz of [60,120,240,480,960]){
    const t=await simulate(machine('Windings',parts,2,'room'),hz)
    for(const p of parts){
      const at=turn(t,p.id),w=p.tune!.speed*Math.PI/30
      const drag=p.tune!.drag*.001/(p.mass*p.length**2*.1)
      const target=(s:number)=>w*(drag?-Math.expm1(-s*drag)/drag:s)
      let error=0,distance=0
      for(let i=0;i<=t.duration*t.fps;i++){
        if(i)distance+=angle(at(i)-at(i-1))
        error=Math.max(error,Math.abs(distance-target(i/t.fps)))
      }
      expect(error).toBeLessThan(.000001)
      const cues=t.hits.filter(h=>h.a===p.id&&h.type==='signal')
      const first=Array.from({length:t.duration*hz},(_,i)=>(i+1)/hz)
        .find(s=>Math.abs(target(s))>=.014*2*Math.PI)
      if(first===undefined)expect(cues).toHaveLength(0)
      else{
        expect(cues).toHaveLength(1)
        expect(cues[0].t).toBeCloseTo(first,10)
        expect(cues[0].pos[1]).toBeCloseTo(p.height,6)
      }
    }
  }
},20000)

// Work in the spinning body's coordinate system, and include positions
// interpolated between successive recorded poses. A smooth sphere would
// report false penetrations in the channels between the cut facets.
function closest(t:Take){
  const [p,load]=t.machine.parts
  const {facets}=panes(p)
  expect(t.keys).toEqual(['globe:0','ball:0'])
  const q=new Quaternion(),next=new Quaternion(),local=new Vector3()
  const v=new Vector3(),out=new Vector3()
  const hit=t.hits.find(h=>h.type==='impact'&&[h.a,h.b].includes(p.id))!
  const start=Math.floor(hit.t*t.fps)-4
  let minimum=1
  for(let i=0;i<8*12;i++){
    const j=(start+Math.floor(i/12))*14,u=(i%12)/12
    local.fromArray(t.samples,j+7).lerp(v.fromArray(t.samples,j+21),u).sub(v.fromArray(t.samples,j))
    local.applyQuaternion(q.fromArray(t.samples,j+3).slerp(next.fromArray(t.samples,j+17),u).invert())
    if(local.length()>(p.length+load.length)*.5+.002)continue
    let dist=local.length()-bedding(p)
    for(const f of facets)dist=Math.min(dist,f.closestPointToPoint(local,out).distanceTo(local))
    minimum=Math.min(minimum,dist-load.length*.5)
  }
  return minimum
}

it('records a glancing strike on the bevels, including its impulse and the resulting change of spin',async()=>{
  const p=part('disco','globe',[0,0,0],{yaw:.427,material:'steel',tune:{speed:157,drag:.05}})
  const r=p.length*.5
  const ball=part('marble','ball',localPoint(p,[r*.617,p.height+r*1.974,r*.35]),{length:.032,mass:.074})
  const doc=machine('Glancing blow',[p,ball],2,'room')
  const {scene,take}=await replay(doc)
  const hit=take.hits.find(h=>h.type==='impact'&&[h.a,h.b].includes(p.id))!
  expect(hit.impulse).toBeGreaterThan(.08)
  const at=turn(take)
  const speed=(i:number)=>angle(at(i)-at(i-1))*take.fps
  expect(speed(26)-speed(40)).toBeGreaterThan(1.9)
  const gap=closest(take)
  expect(gap).toBeGreaterThan(-.00003)
  expect(gap).toBeLessThan(.0004)
  const rotor=scene.objects.find(o=>o.key==='globe:0')!
  expect(rotor.sections!.every(s=>!s.flex)).toBe(true)
  expect(rotor.sections!.find(s=>s.finish==='mirror')!.triangles).toBe(695*18)
  const again=await simulate(doc)
  expect(again.hits).toEqual(take.hits)
  expect(Buffer.from(again.solverSamples!.buffer).equals(Buffer.from(take.samples.buffer))).toBe(true)
},20000)

it('lets a marble start the axle from either side or reverse an opposing hand start',async()=>{
  for(const [z,speed] of [[.055,0],[-.055,0],[.055,-27]]){
    const p=part('disco','globe',[0,0,0],{tune:{speed,drag:.05}})
    const track=part('ramp','chute',[-.414,.305,z],{profile:'straight',bend:0,length:.568,height:.177,width:.061})
    const t=await simulate(machine('Backspin',[p,onTrack(track,'ball',.032,.074),track,
      platform('trestle',[-.414,0,z],.568,.305,.061)],2,'room'))
    const hit=t.hits.find(h=>h.type==='impact'&&[h.a,h.b].includes(p.id))!
    const signal=t.hits.find(h=>h.a===p.id&&h.type==='signal')!
    expect(hit.t).toBeGreaterThan(.7)
    expect(hit.t).toBeLessThan(.8)
    expect(signal.t<hit.t).toBe(speed!==0)
    const at=turn(t)
    expect(Math.sign(angle(at(39)-at(36)))).toBe(Math.sign(speed))
    expect(Math.sign(angle(at(67)-at(64)))).toBe(Math.sign(z))
  }
},20000)
