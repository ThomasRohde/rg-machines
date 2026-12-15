import {beforeAll,expect,it} from 'vitest'
import {Mesh,Vector3} from 'three/webgpu'
import {retainPalette} from '../src/art/materials'
import {makeBody,disposeBody} from '../src/art/parts'
import {part,machine} from '../src/collection/tools'
import {bodies,worldPoint} from '../src/physics/layout'
import {cheekOutline,leverStock,pendulumStock} from '../src/physics/fittings'
import {barFrequency,bellShell,onToneBar,spanFor} from '../src/physics/chime'
import {checkedTake} from '../src/documents/format'
import {filmGeometry} from '../src/documents/filmSupport'
import {connection,overlap,placementProblem} from '../src/documents/placement'
import {cues} from '../src/cinema/voices'
import {compareStrike} from '../renderer/encode'
import {replay} from './catalog-check'

beforeAll(()=>retainPalette())

it('records and directs the launch, swinging hammer, bell and tuned bar',async()=>{
  const {scene,take}=await replay(machine('Chiming',[
    part('lever','arm',[-.27,0,-.17],{material:'red',yaw:.13}),
    part('weight','drop',[-.338,.193,-.161],{length:.028,mass:.08}),
    part('marble','lift',[-.201,.0425,-.179],{length:.024,mass:.015}),
    part('pendulum','hammer',[.126,0,-.155],{angle:-.92,width:.041,height:.179,material:'steel'}),
    part('bell','finish',[.223,0,-.155],{length:.122}),
    part('chime','bar',[0,0,.197],{material:'steel',yaw:.26}),
    part('marble','note',[0,.214,.197],{material:'maple',length:.026,mass:.018}),
  ],2.4))
  expect(filmGeometry(take.machine)).toBe(2)
  expect(scene.objects.filter(o=>o.kind!=='weight').every(o=>o.sections?.length)).toBe(true)
  expect(scene.objects.find(o=>o.key==='hammer:0')!.sections!.map(s=>s.finish))
    .toEqual(expect.arrayContaining(['brass','bronze','steel']))
  expect(take.hits.some(h=>[h.a,h.b].includes('arm')&&[h.a,h.b].includes('drop'))).toBe(true)
  const stride=7*take.keys.length
  const lift=7*take.keys.indexOf('lift:0')
  expect(Math.max(...take.samples.filter((_,i)=>i%stride===lift+1))).toBeGreaterThan(.15)
  const sound=cues(take)
  for(const kind of ['bell','chime'] as const){
    const first=take.hits.find(h=>h.type===kind)!
    expect(sound.find(c=>c.kind===kind)!.start).toBe(first.t)
  }
})

it('locates the attack of a ringing note and still detects a displaced soundtrack',()=>{
  const tone=Float32Array.from({length:6800},(_,i)=>Math.sin(Math.PI*i/32))
  for(const shift of [0,427,-321]){
    const pcm=new Int16Array(26000)
    tone.forEach((v,i)=>pcm[(i+4000+shift)*2]=Math.round(16000*v))
    expect(compareStrike(tone,pcm,4000/48000).offsetSamples).toBe(shift)
  }
})

it('uses the struck bar for pitch and alloy, and rejects a displaced strike',async()=>{
  for(const [note,material] of [[-7,'brass'],[0,'steel'],[5,'brass']] as const){
    const bar=part('chime','bar',[0,0,0],{width:spanFor(note),material,yaw:-.58})
    const puck=part('marble','puck',worldPoint(bar,[0,.141,bar.width*.276]),{length:.023,material:'maple'})
    const {take,preview}=await replay(machine('Alloy',[puck,bar],1.3))
    const hit=take.hits.find(h=>h.type==='chime')!
    expect(onToneBar(bar,hit.pos)).toBe(true)
    const voice=cues(take).find(c=>c.kind==='chime')!
    expect(voice.primary).toBe(material)
    expect(voice.pitch*880).toBeCloseTo(barFrequency(bar),6)
    expect(voice.pitch).toBeCloseTo(2**(note/12),6)
    expect(()=>checkedTake({...preview,hits:[{...hit,pos:[0,.002,0]}]},preview.samples)).toThrow(/bar strike/)
    const body=makeBody(bar,bodies(bar)[0])
    try{
      let upper=0
      for(const m of body.children)if(m instanceof Mesh){
        const v=m.geometry.getAttribute('position')
        for(let i=0;i<v.count;i++)upper=Math.max(upper,v.getY(i))
      }
      expect(upper).toBeCloseTo(bar.height,7)
    }finally{disposeBody(body)}
  }
})

it('lets off-axis marbles follow the vaulted shell instead of settling in midair',async()=>{
  const bell=part('bell','cap',[0,0,0],{length:.16})
  const {take}=await replay(machine('Shell',[bell,
    part('marble','red',[.046,.102,0],{material:'red',length:.019,bounce:0}),
    part('marble','wood',[-.063,.089,0],{material:'maple',length:.017,bounce:0}),
  ],1))
  expect(filmGeometry(take.machine)).toBe(1)
  for(const id of ['red','wood']){
    const h=take.hits.find(h=>h.type==='bell'&&[h.a,h.b].includes(id))!
    const x=Math.hypot(h.pos[0],h.pos[2]),y=h.pos[1]
    let distance=Infinity
    for(let i=1;i<bellShell.length;i++){
      const a=bellShell[i-1],b=bellShell[i]
      const u=x-a[0]*bell.length,v=y-a[1]*bell.length
      const dx=(b[0]-a[0])*bell.length,dy=(b[1]-a[1])*bell.length
      const k=Math.max(0,Math.min(1,(u*dx+v*dy)/(dx*dx+dy*dy)))
      distance=Math.min(distance,Math.hypot(u-k*dx,v-k*dy))
    }
    expect(distance).toBeLessThan(.00012)
    expect(take.samples.at(-14+take.keys.indexOf(id+':0')*7+1)).toBeLessThan(.011)
  }
})

it('leaves space between the lever feet and fits the moving eye across pivot settings',async()=>{
  for(const pivot of [0,.24,.5,.75,1]){
    const p=part('lever','arm',[0,0,0],{pivot,yaw:.61})
    const {fixed,axle,thickness}=leverStock(p)
    for(const s of fixed.filter(s=>s.tag!=='axis')){
      expect(Math.abs(s.pos[2])-s.size[2]/2).toBeGreaterThan(p.width/2)
      if(s.tag==='cheek'){
        const top=Math.max(...cheekOutline(p,s).map(point=>point[1]))+s.pos[1]
        expect(top).toBeGreaterThan(axle[1]+.5*thickness)
      }
    }
    expect(bodies(p)[1].pos).toEqual(worldPoint(p,axle))
  }
  const p=part('lever','arm',[0,0,0])
  const ball=part('marble','ball',[0,.012,0],{length:.01})
  expect(overlap(p,ball)).toBe(false)
  const {take}=await replay(machine('Open trestle',[p,ball],1))
  expect(take.samples.at(-6)).toBeCloseTo(.005,3)
})

it('sweeps the rod clear of the post, beam and both stops and seats the bell on its circular foot',()=>{
  for(const [width,length,height] of [[.032,.145,.211],[.052,.09,.126],[.045,.195,.32]]){
    const p=part('pendulum','swing',[0,0,0],{width,length,height,yaw:1.04})
    const {fixed,face,post}=pendulumStock(p)
    expect(placementProblem([{...p,length:p.width*.6}])).toMatch(/bearing/)
    const foot=fixed.find(s=>s.tag==='base')!
    expect(foot.pos[2]+foot.size[2]/2).toBeLessThan(-width/2)
    const body=makeBody(p,bodies(p)[1])
    try{
      let z=0
      for(const m of body.children)if(m instanceof Mesh){
        const v=m.geometry.getAttribute('position')
        for(let i=0;i<v.count;i++){
          const a=new Vector3().fromBufferAttribute(v,i)
          if(a.length()<post*.5)z=Math.max(z,Math.abs(a.z))
        }
      }
      expect(z).toBeGreaterThan(.1*width)
      expect(z).toBeLessThan(Math.min(-face-.094*width,(.22-.071-.043/2)*width))
    }finally{disposeBody(body)}
    const bell=connection(part('bell','bell',[0,0,0]),p)!.part
    expect(overlap(p,bell)).toBe(false)
  }
})
