import {expect,it} from 'vitest'
import type {Part,V3} from '../src/model'
import {machine,part} from '../src/collection/tools'
import {bodies} from '../src/physics/layout'
import {cues} from '../src/cinema/voices'
import {trackedFocus} from '../src/cinema/timeline'
import {bunting,feather,forkSpan,grille,rotor,sockArm} from '../src/props/air'
import {replay} from './catalog-check'
import {travel} from './catalog-hinges'
import {guideGap,movingGap,subdivide,watertight} from './catalog-solids'

const origin:V3=[0,0,0]
const fan=(energy=81,speed=1050)=>part('fan','wind',[-.27,0,0],{height:.17,tune:{speed,energy}})

it('keeps the entire swept rotor inside the wire and the guard above the foot',()=>{
  const length=.455,height=.2912,p=part('fan','p',origin,{length,height})
  const cage=grille(p),drive=rotor(p)
  watertight(cage)
  watertight(drive)
  // Cylindrical bounds cover the continuous sweep, including angles
  // between the discrete poses written by the workshop.
  const extent=(v:number[],y:number)=>{
    let radius=0,depth=0
    for(let i=0;i<v.length;i+=3){
      radius=Math.max(radius,Math.hypot(v[i+1]-y,v[i+2]))
      depth=Math.max(depth,Math.abs(v[i]))
    }
    return {radius,depth}
  }
  const {radius,depth}=extent(drive.vertices,0)
  expect(radius/length).toBeGreaterThan(.49)
  expect(radius/length).toBeLessThan(.5)
  expect(height-extent(cage.vertices,height).radius).toBeGreaterThan(.095*length)
  expect(.093*length-depth).toBeGreaterThan(.01*length)
  // Supporting planes of the swept solid. The hub's full depth does
  // not extend to the outer tips. For each triangle one plane must put
  // all three corners (and hence its entire surface) outside the sweep.
  const planes=Array.from({length:15},(_,j)=>{
    const angle=Math.PI*j/28,c=Math.cos(angle),s=Math.sin(angle)
    let reach=0
    const a=drive.vertices
    for(let i=0;i<a.length;i+=3)
      reach=Math.max(reach,c*Math.hypot(a[i+1],a[i+2])+s*Math.abs(a[i]))
    return {c,s,reach}
  })
  let gap=Infinity
  const {vertices:v,indices:t}=cage
  for(let i=0;i<t.length;i+=3){
    const a=t[i]*3,b=t[i+1]*3,e=t[i+2]*3
    const y=v[a+1]-height,z=v[a+2],sign=Math.sign(v[a])
    const r=Math.hypot(y,z)||1
    const radial=(k:number)=>((v[k+1]-height)*y+v[k+2]*z)/r
    const ra=radial(a),rb=radial(b),re=radial(e)
    let clearance=-Infinity
    for(const {c,s,reach} of planes)clearance=Math.max(clearance,
      Math.min(ra*c+v[a]*sign*s,rb*c+v[b]*sign*s,re*c+v[e]*sign*s)-reach)
    gap=Math.min(gap,clearance)
  }
  expect(gap).toBeGreaterThan(.008*length)
})

it('has a closed hem but two open ends and clearance around the entire fork',()=>{
  for(const length of [.069,.0914,.345])for(const width of [.029,.145]){
    const height=Math.max(.1015,length*1.11)
    const p=part('windsock','p',origin,{length,width,height})
    const skin=bunting(p)
    watertight(skin)
    const v=skin.vertices
    let low=Infinity,side=Infinity,open=Infinity,stem=Infinity
    for(let i=0;i<v.length;i+=3){
      const x=v[i],y=v[i+1],z=v[i+2]
      // The projection of a point on the moving sleeve can be no
      // lower than its radial distance to the horizontal pivot.
      low=Math.min(low,height-Math.hypot(x,y))
      open=Math.min(open,Math.hypot(y,z))
      side=Math.min(side,width*(forkSpan-.056)-Math.abs(z))
      stem=Math.min(stem,sockArm(p)-Math.max(.026*length,.047*Math.min(length,width/.224))-
        Math.abs(y)-Math.max(0,-x,x*.01))
    }
    expect(low).toBeGreaterThan(.06*length)
    expect(open).toBeGreaterThan(.15*width)
    expect(side).toBeGreaterThan(.015*width)
    expect(stem).toBeGreaterThan(0)
  }
})

it('fits all four vanes of the compass between the moving tail and the foot',()=>{
  for(const length of [.088,.44])for(const height of [.084,.42]){
    const p=part('vane','p',origin,{length,height})
    const plates=bodies(p)[0].shapes.filter(s=>s.tag==='plate')
    expect(plates).toHaveLength(4)
    for(const arrow of [true,false]){
      const wing=feather(p,arrow)
      watertight(wing)
      const low=height+Math.min(...wing.vertices.filter((_,i)=>i%3===1))
      for(const {pos,size} of plates){
        expect(pos[1]-size[1]/2).toBeGreaterThan(.075*length)
        expect(pos[1]+size[1]/2).toBeLessThan(low)
      }
    }
  }
})

it('moves the lightest pointer progressively against maximum drag without reversing each solver step',async()=>{
  const p=part('vane','p',origin,{length:.088,height:.19,mass:.0013,yaw:-1.57,material:'steel',tune:{bearing:660}})
  const source=part('fan','src',[-.33,0,0],{height:.159,length:.2,tune:{speed:1680,energy:520}})
  const {take}=await replay(machine('Light bearing',[source,p],2))
  const {samples,drift,last}=travel(take,p.id)
  expect(drift).toBeLessThan(.00001)
  expect(last).toBeGreaterThan(.8)
  expect(last).toBeLessThan(1.57)
  expect(Math.min(...samples.slice(1).map((a,i)=>a-samples[i]))).toBeGreaterThan(-1e-6)
  expect(take.hits.find(h=>h.a===p.id&&h.type==='signal')?.b).toBe(source.id)
  expect(cues(take).map(c=>c.signal)).toContain('vane')
})

it('spends the charge, raises the cloth and drops it as the fan coasts',async()=>{
  const p=part('windsock','p',origin,{material:'ivory',mass:.0016})
  const source={...fan(2.1,1680),height:.163}
  const {take,scene}=await replay(machine('A short squall',[source,p],2))
  const spin=travel(take,source.id)
  const speed=spin.samples.slice(1).map((a,i)=>Math.sin(a-spin.samples[i])*take.fps)
  expect(Math.max(...speed)).toBeGreaterThan(90)
  expect(speed.at(-1)).toBeLessThan(25)
  expect(spin.drift).toBeLessThan(.00001)
  const {samples,last,drift}=travel(take,p.id)
  expect(drift).toBeLessThan(.00001)
  expect(samples[60]).toBeGreaterThan(-.41)
  expect(last).toBeLessThan(-1.25)
  expect(cues(take).map(c=>c.signal)).toEqual(expect.arrayContaining(['fan','windsock']))
  expect(scene.objects.map(o=>o.key)).toEqual(['wind:base','wind:0','p:base','p:0'])
  const end=trackedFocus(take,p,take.keys.indexOf('p:0'),take.duration)
  expect(end.p[1]).toBeCloseTo(p.height+.418*p.length*Math.sin(last),6)
})

const drop=async(p:Part,pos:V3,length:number)=>{
  const ball=part('marble','ball',pos,{length,mass:.0018})
  const {take}=await replay(machine('Into the opening',[p,ball],2))
  expect(take.hits.some(h=>h.type==='impact'&&[h.a,h.b].includes(p.id))).toBe(true)
  return {take,ball}
}
it('admits a bead between the grille wires and deflects it from a rotating paddle',async()=>{
  const p=part('fan','p',origin)
  const {take,ball}=await drop(p,[-.003,.37,.014],.006)
  expect(movingGap(take,p,ball,rotor(p))).toBeGreaterThan(-.00004)
  expect(guideGap(take,p,ball,grille(p))).toBeGreaterThan(-.00004)
  const motion=subdivide(take,72,12)
  expect(movingGap(motion,p,ball,rotor(p))).toBeGreaterThan(.0005)
  expect(guideGap(motion,p,ball,grille(p))).toBeGreaterThan(.0001)
  const y=take.samples[(40*take.keys.length+take.keys.indexOf('ball:0'))*7+1]
  expect(y).toBeLessThan(p.height+.48*p.length)
})
it('catches a large marble inside the taper instead of stopping it at the hoop',async()=>{
  const p=part('windsock','p',origin)
  const {take,ball}=await drop(p,[.014,.54,0],.022)
  const y=take.samples.at(-6)!
  expect(y).toBeGreaterThan(p.height-p.length)
  expect(y).toBeLessThan(p.height-p.length*.79)
  expect(movingGap(take,p,ball,bunting(p))).toBeGreaterThan(-.00004)
})
