import {beforeAll,expect,it} from 'vitest'
import {Mesh,Raycaster,SpotLight,Vector3} from 'three/webgpu'
import {retainPalette} from '../src/art/materials'
import {directorTrack,interpolateView} from '../src/cinema/director'
import {project} from '../src/cinema/framing'
import {curtain} from '../src/collection/curtain'
import {machine,onTrack,part,platform} from '../src/collection/tools'
import type {V3,View} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {powerAt} from '../src/props/power-recording'
import {localPoint} from '../src/props/rig'
import {focus} from '../src/props/spotlight'
import {wick} from '../src/props/wish-layout'
import {Sculpture} from '../src/viewport/sculpture'
import {wireUp} from './catalog-scenery'
import {silverLining} from './catalog-spotlight'
import {openMounts,placementProblem} from '../src/documents/placement'
import {dressLeads,plugRadius} from '../src/props/lead'

beforeAll(()=>retainPalette())

function margin(view:View,p:V3,aspect:number,r=0){
  const {x,y,scale}=project(view,p,aspect)
  return scale<=0?-1:Math.min(x-r*scale/aspect,1-x-r*scale/aspect,y-r*scale,1-y-r*scale)
}

it('frames the rim from the lit side after the wide view and stays on the lens as the battery runs out',async()=>{
  for(const [length,height,degrees,yaw,energy] of [
    [.104,.288,26,.68,.6],[.316,.3065,88,.267,120],[.316,.3065,-73,0,120],[.061,2.54,85,0,120],
    [.144,.686,55,.84,120],[.061,.158,71,-.31,120],
  ]){
    const pin=part('spotlight','pin',[0,0,0],{length,height,yaw,tune:{tilt:degrees}})
    const cell=part('battery','supply',localPoint(pin,[-.74*length-.145,0,.026]),{yaw,tune:{energy}})
    const parts=[pin,cell]
    wireUp(parts,cell,pin)
    const take=await simulate(machine('Throw',parts,2,'room'))
    const {d,h,tilt}=focus(pin),u=Math.cos(tilt),v=-Math.sin(tilt)
    const eye=localPoint(pin,[u*.68*d,h+v*.68*d,0])
    const axis=new Vector3(u*Math.cos(yaw),v,-u*Math.sin(yaw))
    const rim=Array.from({length:24},(_,j)=>{
      const x=.47*Math.cos(j*Math.PI/12),z=.47*Math.sin(j*Math.PI/12)
      return localPoint(pin,[d*(.68*u-x*v),h+d*(.68*v+x*u),d*z])
    })
    for(const aspect of [16/9,1,9/16]){
      const cuts=directorTrack(take,aspect)
      expect(cuts.every(s=>s.label===pin.name)).toBe(true)
      if(energy<1){
        expect(cuts).toHaveLength(1)
        expect(powerAt(take,pin.id,.21)).toBeGreaterThan(0)
        expect(powerAt(take,pin.id,1)).toBe(0)
      }
      let visible=1,facing=1
      for(let i=0;i<240;i++){
        const s=i/120,cut=cuts.findLast(c=>c.t<=s)!
        const view=interpolateView(cut,cut,s)
        for(const p of rim)visible=Math.min(visible,margin(view,p,aspect))
        if(cut===cuts.at(-1)){
          const from=new Vector3(...view.eye).sub(new Vector3(...eye)).normalize()
          facing=Math.min(facing,from.dot(axis))
        }else visible=Math.min(visible,margin(view,localPoint(pin,[h*u/-v,0,0]),aspect))
      }
      expect(visible).toBeGreaterThan(.058)
      expect(facing).toBeGreaterThan(.065)
    }
  }
},20000)

it('keeps both sides of the bearing and the approaching marble through the cut to a glancing strike',async()=>{
  const p=part('disco','orb',[0,0,0],{tune:{speed:0,drag:.05}})
  const track=part('ramp','chute',[-.414,.305,.055],{profile:'straight',bend:0,length:.568,height:.177,width:.061})
  const ball=onTrack(track,'load',.032,.074)
  const t=await simulate(machine('Strike',[p,ball,track,platform('foot',[track.pos[0],0,track.pos[2]],
    track.length,.305,track.width)],2,'room'))
  const hit=t.hits.find(h=>h.type==='impact'&&[h.a,h.b].includes(p.id))!
  const k=t.keys.indexOf(ball.id+':0')
  for(const aspect of [16/9,1,9/16]){
    const shots=directorTrack(t,aspect)
    expect(shots.map(s=>s.label)).toEqual([ball.name,p.name])
    expect(shots[1].t).toBeLessThan(hit.t-.12)
    let visible=1
    for(let i=0;i<=t.hz*t.duration;i++){
      const s=i/t.hz,cut=shots.findLast(c=>c.t<=s)!
      const view=interpolateView(cut,cut,s)
      if(s<=hit.t+.1){
        const j=(i*t.keys.length+k)*7,a=t.solverSamples!
        visible=Math.min(visible,margin(view,[a[j],a[j+1],a[j+2]],aspect,ball.length*.5))
      }
      if(cut===shots[1])visible=Math.min(visible,
        margin(view,[0,p.height,0],aspect,p.length*.5),
        margin(view,[0,p.height+.67*p.length,0],aspect,p.length*.038))
    }
    expect(visible).toBeGreaterThan(.04)
  }
})

it('uncovers the wick with the velvet and shows the ice strike, flame and smoke in one take',async()=>{
  const doc=curtain(),take=await simulate(doc)
  const get=(id:string)=>doc.parts.find(p=>p.id===id)!
  const wax=get('candle'),tip=localPoint(wax,wick(wax))
  const strike=take.hits.find(h=>h.a==='ice'&&h.b==='pump')!
  const puff=take.hits.find(h=>h.a===wax.id&&h.type==='signal')!
  const model=new Sculpture()
  try{
    model.update(doc.parts,[])
    const lights:SpotLight[]=[]
    model.root.traverse(n=>{if(n instanceof SpotLight)lights.push(n)})
    expect(lights).toHaveLength(1)
    const [lamp]=lights
    for(const [t,screen] of [[11,false],[8,true],[12,false],[10.61,true],[10.75,false]] as const){
      model.sample(take,t)
      model.root.updateMatrixWorld(true)
      const origin=lamp.getWorldPosition(new Vector3())
      const axis=lamp.target.getWorldPosition(new Vector3()).sub(origin)
      const direction=new Vector3(...tip).sub(origin)
      expect(lamp.visible&&lamp.castShadow).toBe(true)
      expect(direction.angleTo(axis)).toBeLessThan(lamp.angle*.04)
      expect(direction.length()).toBeLessThan(lamp.distance)
      const objects:Mesh[]=[],ids=new Map<Mesh,string>()
      for(const root of model.root.children){
        if(['candle','spot'].includes(root.userData.part))continue
        root.traverseVisible(n=>{
          if(n instanceof Mesh){objects.push(n);ids.set(n,root.userData.part)}
        })
      }
      const far=direction.length()
      const ray=new Raycaster(origin,direction.normalize(),0,far)
      const first=ray.intersectObjects(objects,false)[0]
      if(screen)expect(ids.get(first.object as Mesh)).toBe('velvet')
      else expect(first).toBeUndefined()
    }
  }finally{model.dispose()}
  for(const aspect of [16/9,1,9/16]){
    const cut=directorTrack(take,aspect).at(-1)!
    expect(cut.label).toBe(wax.name)
    expect(cut.t).toBeLessThan(strike.t-.14)
    expect(cut.end).toBe(take.duration)
    let visible=1
    for(let i=Math.ceil(cut.t*take.hz);i<=take.duration*take.hz;i++){
      const s=i/take.hz,age=s-puff.t
      const view=interpolateView(cut,cut,s)
      const smoke=Math.max(0,age-.077)
      const height=Math.max(.023,Math.min(1,smoke*2.8)*.092+.079*Math.max(0,smoke-.55))
      visible=Math.min(visible,margin(view,wax.pos,aspect),margin(view,tip,aspect),
        margin(view,[tip[0],tip[1]+height,tip[2]],aspect))
      if(age<=.09)visible=Math.min(visible,margin(view,strike.pos,aspect,.018))
    }
    expect(visible).toBeGreaterThan(.022)
  }
},60000)

it('follows a marble from the mirrors to the pad, then shows the illuminated lens and spinning glass',async()=>{
  const doc=silverLining()
  expect(placementProblem(doc.parts)).toBeUndefined()
  expect(openMounts(doc)).toEqual([])
  const t=await simulate(doc)
  const [orb,ball,,,pad,bulb,,lens]=doc.parts
  const hits=t.hits.filter(h=>h.type==='signal')
  expect(hits.map(h=>h.a)).toEqual([orb.id,pad.id,bulb.id,'mains',lens.id])
  const on=hits[1].t
  expect(hits.slice(1).every(h=>h.t===on)).toBe(true)
  expect(on).toBeCloseTo(1,2)
  for(const p of [lens,bulb]){
    expect(powerAt(t,p.id,on-1/t.hz)).toBe(0)
    expect(powerAt(t,p.id,t.duration)).toBeGreaterThan(.94)
  }
  const k=t.keys.indexOf(ball.id+':0')
  const path=Array.from({length:Math.round(t.duration*t.hz)+1},(_,i)=>{
    const j=(i*t.keys.length+k)*7,a=t.solverSamples!
    return [a[j],a[j+1],a[j+2]] as V3
  })
  let gap=1
  const v=new Vector3()
  for(const route of dressLeads(doc.parts).values())for(const p of route.points){
    v.fromArray(p)
    for(const [x,y,z] of path)
      gap=Math.min(gap,Math.hypot(x-v.x,y-v.y,z-v.z)-ball.length*.5-plugRadius)
  }
  expect(gap).toBeGreaterThan(.008)
  const {h,d,tilt}=focus(lens)
  const face=localPoint(lens,[d*.68*Math.cos(tilt),h-d*.68*Math.sin(tilt),0])
  for(const aspect of [16/9,1,9/16]){
    const shots=directorTrack(t,aspect)
    expect(shots.map(s=>s.label)).toEqual([ball.name,orb.name,pad.name,lens.name,orb.name])
    let clearance=1
    for(const [i,p] of path.entries()){
      const time=i/t.hz,shot=shots.findLast(s=>s.t<=time)!
      const view=interpolateView(shot,shot,time)
      if(time<=on+.1)clearance=Math.min(clearance,margin(view,p,aspect,ball.length*.5))
      if(shot.label===orb.name)
        clearance=Math.min(clearance,margin(view,localPoint(orb,[0,orb.height,0]),aspect,orb.length*.5))
      if(shot.label===pad.name)
        clearance=Math.min(clearance,margin(view,localPoint(bulb,[0,bulb.height-.029,-.01]),aspect,.031))
      if(shot.label===lens.name)clearance=Math.min(clearance,margin(view,face,aspect,.41*d))
    }
    expect(clearance).toBeGreaterThan(.015)
  }
},20000)
