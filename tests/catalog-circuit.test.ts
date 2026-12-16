import {beforeAll,expect,it} from 'vitest'
import {Mesh,Vector3} from 'three/webgpu'
import type {Part,V3} from '../src/model'
import {retainPalette} from '../src/art/materials'
import {cellSleeve,envelope} from '../src/art/circuit'
import {filmPlan} from '../src/cinema/filmPlan'
import {timeline} from '../src/cinema/timeline'
import {machine,part} from '../src/collection/tools'
import {simulate} from '../src/physics/simulate'
import {dressLeads,plugPitch,plugRadius} from '../src/props/lead'
import {padStroke,post,reach,terminal} from '../src/props/power-layout'
import {powerAt} from '../src/props/power-recording'
import {localPoint} from '../src/props/rig'
import {Sculpture} from '../src/viewport/sculpture'
import {workshopMeshes} from '../renderer/mesh'
import {replay} from './catalog-check'
import {nightlight} from './catalog-circuit'

beforeAll(()=>retainPalette())

function length(points:V3[]){
  const a=new Vector3(),b=new Vector3()
  return points.slice(1).reduce((sum,q,i)=>sum+a.fromArray(q).distanceTo(b.fromArray(points[i])),0)
}

it('keeps charged, dim and spent frames bound to one winding through export and reverse seeks',async()=>{
  const {design,pad,lamp,leads,battery,weight}=nightlight()
  const {scene,preview,take}=await replay(design)
  expect(scene.contract).toBe('rg-scene/5')
  expect(scene.lights).toBe(1)
  expect(take.keys).toEqual([pad.id+':0',weight.id+':0'])
  const ticks=take.circuit!.find(c=>c.id===lamp.id)!.rows
  const on=ticks[4]/take.hz,out=ticks.at(-4)!/take.hz
  const signal=take.hits.filter(h=>h.type==='signal')
  expect(signal.map(h=>h.a)).toEqual([battery.id,lamp.id,pad.id])
  expect(signal.every(h=>h.t===on)).toBe(true)
  expect(on).toBeGreaterThan(take.hits[0].t)
  expect(out).toBeGreaterThan(3)
  expect(powerAt(take,leads[0].id,on,1)).toBeGreaterThan(0)
  expect(powerAt(take,leads[2].id,on,1)).toBeLessThan(0)
  expect(powerAt(take,pad.id,out)).toBe(1)
  expect(powerAt(take,battery.id,out)).toBe(0)
  const shots=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false}).shots
  expect(shots.map(s=>s.label)).toEqual([weight.name,pad.name,lamp.name,battery.name,lamp.name])
  expect(shots.findLast(s=>s.t<=on)?.label).toBe(pad.name)
  expect(shots.findLast(s=>s.t<=out)?.label).toBe(lamp.name)
  const lights:Float32Array[]=[],flex:Float32Array[]=[]
  const times=[out,on-1e-5,on,1.9,out-1e-5,0,on]
  const parts=workshopMeshes(take,new Set(design.parts.map(p=>p.id)),times,(kind,data)=>{
    if(kind==='lights')lights.push(data as Float32Array)
    if(kind==='flex')flex.push(data as Float32Array)
  })
  const sections=(p:Part)=>parts.get(p.id+':base')!
  const winding=sections(lamp).filter(s=>s.emitter)
  expect(winding).toHaveLength(1)
  expect(winding[0]).toMatchObject({finish:'filament',emitter:[0,282],flex:false})
  expect(winding[0].triangles).toBeGreaterThan(4000)
  for(const p of leads){
    const layers=sections(p)
    expect(layers.filter(s=>s.flex)).toHaveLength(1)
    expect(layers.find(s=>s.flex)?.finish).toBe('flame')
    expect(layers.filter(s=>s.finish==='brassRim'&&!s.flex)).toHaveLength(2)
  }
  expect(lights.map(v=>v[4]>0)).toEqual([false,false,true,true,true,false,true])
  expect(lights[2]).toEqual(lights.at(-1))
  expect(lights[2][4]).toBeCloseTo(.052*powerAt(take,lamp.id,on),7)
  expect(lights[2][1]).toBeCloseTo(lamp.height-.0263,7)
  expect(lights[2][2]).toBeCloseTo(-.01,7)
  const bars=sections(battery).filter(s=>s.flex)
  expect(bars).toHaveLength(6)
  const shown=times.map((_,i)=>flex.slice(i*flex.length/times.length,i*flex.length/times.length+6)
    .filter(row=>row.some(Boolean)).length)
  expect(shown).toEqual(times.map(t=>Math.ceil(6*powerAt(take,battery.id,t))))
},15000)

it('tiles the polarity and stripes over the sleeve exactly once in both cell directions',()=>{
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3()
  for(const d of [.08,.128,.24])for(const direction of [-1,1]){
    let area=0,minArea=Infinity,radialError=0
    const layers=cellSleeve(d,direction)
    expect(layers.get('ivory')!.points.length).toBeGreaterThan(300)
    for(const {points,normals} of layers.values()){
      for(let i=0;i<points.length;i+=9){
        a.fromArray(points,i)
        b.fromArray(points,i+3).sub(a)
        c.fromArray(points,i+6).sub(a)
        normal.fromArray(normals,i)
        radialError=Math.max(radialError,Math.abs(Math.hypot(a.x,a.z)-.00845))
        const cross=b.cross(c)
        minArea=Math.min(minArea,cross.dot(normal))
        area+=cross.length()*.5
      }
    }
    expect(radialError).toBeLessThan(1e-10)
    expect(minArea).toBeGreaterThan(0)
    expect(area).toBeCloseTo(88*2*.00845*Math.sin(Math.PI/88)*.738*d,11)
  }
})

it('keeps the hollow bulb seated on the crimp and the winding inside the inner crown',()=>{
  for(const h of [.094,.113,.246]){
    const wall=envelope(h)
    expect(wall[0]).toEqual(wall.at(-1))
    expect(wall[0][1]).toBeCloseTo(h-.0638,8)
    expect(Math.max(...wall.map(([,y])=>y))).toBeCloseTo(h,8)
    const middle=(wall.length-1)/2
    for(let i=0;i<37;i++){
      const [x,y]=wall[middle-1-i],[u,v]=wall[middle+i]
      expect(Math.hypot(x-u,y-v)).toBeCloseTo(.00078,9)
      if(Math.abs(v-h+.0263)<.004)expect(u).toBeGreaterThan(.009307)
    }
  }
})

it('keeps spring ends on the moving key and shows opposite travel on the live and return leads',async()=>{
  const {design,pad,leads}=nightlight()
  const t=await simulate(design)
  const sculpture=new Sculpture()
  try{
    sculpture.update(design.parts,[])
    const base=(part:Part)=>sculpture.root.children.find(g=>g.userData.key===part.id+':base')!
    const key=sculpture.root.children.find(g=>g.userData.key===pad.id+':0')!
    const springs=base(pad).children.filter((m):m is Mesh=>m instanceof Mesh&&!m.userData.rigid)
    expect(springs).toHaveLength(2)
    for(const frame of [0,72,74,75,76,77,80,105,780,76]){
      sculpture.sample(t,frame/t.hz)
      for(const m of springs){
        const position=m.geometry.getAttribute('position')
        const end=(start:number)=>{
          let y=0
          for(let i=0;i<9;i++)y+=position.getY(start+i)
          return y/9
        }
        expect(end(0)).toBeCloseTo(.01443,8)
        expect(end(position.count-9)).toBeCloseTo(key.position.y-.006635,8)
      }
    }
    const tracers=leads.map(lead=>base(lead).children.find(o=>o.children.some(m=>m.userData.effect))!)
    const positions=(s:number)=>{
      sculpture.sample(t,s)
      return tracers.map(o=>o.visible?o.getWorldPosition(new Vector3()).x:undefined)
    }
    expect(positions(.31)).toEqual([undefined,undefined,undefined])
    const a=positions(.4),b=positions(.55)
    expect(b[0]).toBeGreaterThan(a[0]!)
    expect(b[1]).toBeGreaterThan(a[1]!)
    expect(b[2]).toBeLessThan(a[2]!)
    expect(positions(3.4)).toEqual([undefined,undefined,undefined])
    expect(positions(.4)).toEqual(a)
  }finally{sculpture.dispose()}
})

it('has stable trip loads and physical stops even with the lightest key on the strongest spring',async()=>{
  for(const [mass,press,hz] of [[.0028,550,60],[.0028,550,240],[.28,2,240],[.028,42,120]]){
    for(const ratio of [0,.9,1.1,2.1]){
      const key=part('pad','key',[0,0,0],{yaw:.031,mass,tune:{press}})
      const parts=[key]
      if(ratio)parts.push(part('weight','load',[0,.03902,-.011],{mass:ratio*.001*press,length:.034,height:.038}))
      const t=await simulate(machine('Bench',parts,3),hz)
      const stride=7*t.keys.length
      const samples=t.solverSamples??t.samples
      const stroke=Array.from(samples.filter((_,i)=>i%stride===1),y=>.033-y)
      expect(Math.min(...stroke)).toBeGreaterThan(-1e-7)
      expect(Math.max(...stroke)).toBeLessThan(.0095001)
      const end=stroke.slice(-hz/4)
      expect(Math.max(...end)-Math.min(...end)).toBeLessThan(.0001)
      expect(Math.abs(stroke.at(-1)!-Math.min(.0095,ratio*padStroke))).toBeLessThan(.00015)
      expect(powerAt(t,key.id,t.duration)).toBe(Number(ratio>=1))
    }
  }
},18000)

it('keeps the brief closure from an overload impact even after its light load rebounds',async()=>{
  const {design,weight,pad,lamp}=nightlight()
  weight.mass=.081
  weight.pos[1]=.526
  pad.tune!.press=280
  design.duration=2
  const {take}=await replay(design)
  const rows=take.circuit!.find(c=>c.id===lamp.id)!.rows
  const on=rows[4]/take.hz,off=rows.at(-4)!/take.hz
  expect(off-on).toBeGreaterThan(0)
  expect(off-on).toBeLessThan(.094)
  expect(powerAt(take,pad.id,on)).toBe(1)
  expect(powerAt(take,pad.id,off)).toBe(0)
  expect(timeline(take).find(s=>s.t<=on&&s.end>on)?.label).toBe(lamp.name)
})

it('renders a fixed circuit with no dummy tracks, including an unplugged battery and a 12 m lead',async()=>{
  for(const lengthMetres of [.021,.294,12]){
    const spare=part('lead','spare',[0,0,0],{width:.008,length:lengthMetres,material:'rubber'})
    const {scene,take}=await replay(machine('Spare',[spare],1))
    expect(scene.contract).toBe('rg-scene/3')
    expect(take.keys).toEqual([])
    expect(take.circuit).toEqual([{id:spare.id,rows:[0,0,0,0]}])
    const {points,pinned}=dressLeads([spare]).get(spare.id)!
    expect(pinned).toEqual([false,false])
    expect(length(points)).toBeCloseTo(spare.length,4)
    expect(Math.max(...points.map(([x])=>Math.abs(x)))).toBeLessThan(.25)
    expect(Math.min(...points.map(([,y])=>y))).toBeGreaterThanOrEqual(spare.width*.5-1e-6)
    if(lengthMetres>1)expect(Math.max(...points.map(([,y])=>y))).toBeGreaterThan(.15)
  }
  const {battery}=nightlight()
  const {scene,take}=await replay(machine('Charge',[battery],1))
  expect(scene.contract).toBe('rg-scene/3')
  expect(take.keys).toEqual([])
  expect(powerAt(take,battery.id,1)).toBe(1)
})

it('stacks plugs in document order and keeps the attached end when A is loose or B is out of reach',()=>{
  const {battery,lamp}=nightlight()
  const lead=(id:string)=>part('lead',id,[.037,0,.031],{
    ends:[terminal(battery,0),terminal(lamp,0)],length:.491,width:.004,
  })
  const a=lead('installed'),b=lead('tooShort'),c=lead('jumper'),d=lead('loose')
  b.length=.117
  d.ends![0]=null
  const routes=dressLeads([battery,lamp,a,b,c,d])
  const plug=(p:Part,n:number)=>{
    const tip=localPoint(p,post(0))
    tip[1]+=plugPitch*(.5+n)
    return tip
  }
  expect(routes.get(a.id)!.points[0]).toEqual(plug(battery,0))
  expect(routes.get(b.id)!.points[0]).toEqual(plug(battery,1))
  expect(routes.get(b.id)!.pinned).toEqual([true,false])
  expect(routes.get(c.id)!.points[0]).toEqual(plug(battery,2))
  expect(routes.get(c.id)!.points.at(-1)).toEqual(plug(lamp,1))
  expect(routes.get(d.id)!.pinned).toEqual([false,true])
  expect(routes.get(d.id)!.points.at(-1)).toEqual(plug(lamp,2))
  expect(routes.get(d.id)!.points[0][1]).toBeCloseTo(plugRadius,8)
  for(const p of [a,b,c,d])
    expect(Math.abs(length(routes.get(p.id)!.points)-p.length)).toBeLessThan(.0002)
})

it('leaves room for short plug elbows and coils the surplus between nearby or raised boards',()=>{
  const a=part('battery','pack',[0,0,0],{length:.08})
  for(const [x,y,metres] of [[.082,0,2.1],[.082,0,12],[.213,.15,1.36],[0,0,.03],[0,0,.021]]){
    const b=part('lamp','bulb',[x,y,0],{length:.08})
    for(const width of [.002,.008]){
      const lead=part('lead','red',[0,0,.03],{width,length:metres,ends:[terminal(a,1),x?terminal(b,0):null]})
      const {points,pinned}=dressLeads([a,b,lead]).get(lead.id)!
      expect(pinned).toEqual([true,Boolean(x)])
      expect(Math.abs(length(points)-metres)).toBeLessThan(.0002)
      expect(Math.max(...points.map(q=>q[1]))).toBeLessThan(.31)
      const clearance=(body:Part,i:number)=>{
        const [tx,ty,tz]=localPoint(body,post(i))
        for(const [u,v,w] of points){
          if(w<body.width*.5+width*.5&&Math.abs(u-body.pos[0])<body.length*.5+width*.5)
            if(v>body.pos[1]-.5*width&&v<body.pos[1]+.012+width*.5)throw Error('Lead crosses base')
          if(Math.hypot(u-tx,w-tz)<.007+width*.5&&v>ty-.016-width*.5&&v<ty+width*.5)
            throw Error('Lead crosses binding post')
        }
      }
      clearance(a,1)
      if(x)clearance(b,0)
    }
  }
})

it('seats both extensions on the real terminals and restacks a shared outlet after a board move',()=>{
  const rig=new Sculpture()
  try{
    for(const [kind,yaw,pin,levels,offset] of [
      ['motor',Math.PI/2,0,1,.021],['motor',0,1,1,.014],['motor',0,0,2,0],
      ['solenoid',Math.PI/2,1,3,0],['buzzer',Math.PI/2,0,4,0],
    ] as const){
      const battery=part('battery','battery',[-.27,0,0])
      const load=part(kind,'load',[0,0,0],{yaw})
      const lead=part('lead','direct',[.034,0,.036],{yaw:.71,
        ends:[terminal(battery,pin),terminal(load,pin)]})
      const jumper=part('lead','extra',[.034,0,.086],{ends:[terminal(battery,pin),null]})
      lead.length=reach(lead,[battery,load])!
      const check=(p:Part,raised:boolean)=>{
        rig.update([battery,p,lead,jumper],[])
        rig.root.updateMatrixWorld(true)
        const root=rig.root.children.find(o=>o.userData.key==='direct:base')!
        const clips=root.children.filter(g=>g.children.some(o=>o.userData.rigid))
        expect(clips).toHaveLength(2)
        for(const [i,clip] of clips.entries()){
          const body=clip.children.find(g=>g.children.some(o=>o.userData.rigid))
          const at=new Vector3(...localPoint(i?p:battery,post(pin)))
          const seat=clip.getWorldPosition(new Vector3())
          if(raised){
            expect(new Vector3(0,-levels*plugPitch,-offset).applyMatrix4(body!.matrixWorld)
              .distanceTo(at)).toBeLessThan(1e-8)
          }else{
            expect(body).toBeUndefined()
            expect(seat.distanceTo(at.add(new Vector3(0,plugPitch/2,0)))).toBeLessThan(1e-8)
          }
          if(!i){
            const upper=rig.root.children.find(o=>o.userData.key==='extra:base')!
            const next=new Vector3(...upper.userData.lead.points[0])
            expect(next.distanceTo(seat.add(new Vector3(0,plugPitch,0)))).toBeLessThan(1e-8)
          }
        }
      }
      check(load,true)
      check({...load,pos:[-.086,0,0],yaw:0},false)
      check(load,true)
    }
  }finally{rig.dispose()}
})

it('refits both the routed cable and the shank after repositioning a connected module',()=>{
  const {battery,lamp}=nightlight()
  const wire=part('lead','jumper',[.048,.002,.033],{
    ends:[terminal(battery,0),terminal(lamp,1)],yaw:-.394,length:.582,
  })
  const sculpture=new Sculpture()
  try{
    sculpture.update([wire,battery,lamp],[])
    const root=sculpture.root.children.find(o=>o.userData.key==='jumper:base')!
    const original=root.userData.lead
    const location:Part={...lamp,pos:[.087,.01,-.153],yaw:.833}
    sculpture.update([wire,battery,location],[])
    const pin=localPoint(location,post(1))
    expect(root.userData.lead.points[0]).toEqual(original.points[0])
    expect(root.userData.lead.points.at(-1)).toEqual([pin[0],pin[1]+plugPitch/2,pin[2]])
    expect(root.userData.lead.points.at(-1)).not.toEqual(original.points.at(-1))
    const centres=root.children.filter(g=>g.children.some(o=>o.userData.rigid)).map(g=>g.getWorldPosition(new Vector3()))
    expect(centres).toHaveLength(2)
    expect(centres[1].distanceTo(new Vector3(...pin).add(new Vector3(0,plugPitch/2,0)))).toBeLessThan(1e-7)
  }finally{sculpture.dispose()}
})

it('binds two real lamps in series to separate filaments at both supply voltages',async()=>{
  const results:number[][]=[]
  for(const volts of [3,6]){
    const pack=part('battery','pack',[-.308,0,0],{tune:{volts,energy:4*volts}})
    const key=part('pad','plate',[-.105,0,0])
    const weight=part('weight','weight',[-.105,.601,-.011],{mass:.116,width:.038,length:.04,height:.048})
    const pearl=part('lamp','pearl',[.083,0,0])
    const tall=part('lamp','tall',[.263,0,0],{tune:{ohms:54},height:.161,material:'walnut'})
    const wire=(id:string,a:Part,i:number,b:Part,j:number,length:number)=>
      part('lead',id,[0,0,.03],{length,ends:[terminal(a,i),terminal(b,j)],material:id==='return'?'rubber':'red'})
    const parts=[pack,key,weight,pearl,tall,wire('live',pack,0,key,0,.233),wire('supply',key,1,pearl,0,.161),
      wire('chain',pearl,1,tall,0,.158),wire('return',pack,1,tall,1,.692)]
    const {take,scene}=await replay(machine('Series',parts,2))
    expect(scene.lights).toBe(2)
    const lights:Float32Array[]=[]
    const layers=workshopMeshes(take,new Set(parts.map(p=>p.id)),[.7,0,.7],(kind,data)=>{
      if(kind==='lights')lights.push(data as Float32Array)
    })
    expect(lights[2]).toEqual(lights[0])
    const levels=[pearl,tall].map((p,i)=>{
      const level=powerAt(take,p.id,.7)
      const winding=layers.get(p.id+':base')!.find(s=>s.emitter)!
      expect(winding.emitter).toEqual([i,282])
      expect(lights[1][12*i+4]).toBe(0)
      expect(lights[0][12*i]).toBeCloseTo(p.pos[0],7)
      expect(lights[0][12*i+4]).toBeCloseTo(.052*level,7)
      return level
    })
    expect(levels[0]).toBeGreaterThan(0)
    expect(levels[1]).toBeCloseTo(levels[0]*54/32,3)
    results.push(levels)
  }
  for(const i of [0,1])expect(results[1][i]).toBeCloseTo(4*results[0][i],3)
})
