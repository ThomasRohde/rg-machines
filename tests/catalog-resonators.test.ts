import {expect,it} from 'vitest'
import {Quaternion,Vector3} from 'three/webgpu'
import {part,machine} from '../src/collection/tools'
import {overlap,placementProblem} from '../src/documents/placement'
import type {Part,Take,V3} from '../src/model'
import {simulate} from '../src/physics/simulate'
import {cues,synthesize} from '../src/cinema/voices'
import {aspect,filmPlan} from '../src/cinema/filmPlan'
import {project} from '../src/cinema/framing'
import {trackedFocus} from '../src/cinema/timeline'
import {apex,eyeHeight,eyeSpacing,playingSkin,slings} from '../src/props/resonators'
import {replay} from './catalog-check'
import {travel} from './catalog-hinges'
import {guideGap,movingGap,subdivide,watertight} from './catalog-solids'

const origin:V3=[0,0,0]
const metal=['gong','triangle','cymbal','singingbowl'] as const
const signals=(t:Take)=>t.hits.filter(h=>h.type==='signal'&&h.a==='p')

it.each(metal)('%s · one closed playing surface at both ends of the scale',kind=>{
  const basis=part(kind,'p',origin)
  for(const [length,height] of [[basis.length*.5,basis.height*2.5],[basis.length*2.5,basis.height*2.5]]){
    const p={...basis,length,height},shell=playingSkin(p)!
    watertight(shell)
    expect(shell.finishes.has(p.material==='brass'?'spunGold':'satin')).toBe(true)
    if(kind!=='gong'&&kind!=='triangle')continue
    for(const s of slings(p)){
      watertight(s)
      // Maximal Y runs over the 11/1000 spindle. The return must
      // bear on the upper edge of the bore or below the bent rod.
      const heights:number[]=[]
      let shaft=Infinity
      for(let i=0;i<s.vertices.length;i+=3){
        const x=s.vertices[i]/length,y=s.vertices[i+1]/length,z=s.vertices[i+2]/length
        shaft=Math.min(shaft,Math.hypot(x,y))
        if(kind==='gong'){
          expect(Math.abs(Math.abs(z)-eyeSpacing)).toBeLessThanOrEqual(.006001)
          if(Math.abs(x+.037)<.00001&&y<-.26)heights.push(y)
        }else if(y<apex&&Math.abs(x)<.00001)heights.push(y)
      }
      expect(shaft).toBeCloseTo(.011,4)
      expect(Math.max(...heights)).toBeCloseTo(kind==='gong'?-eyeHeight+.02:apex-.029,3)
    }
  }
})

function listen(t:Take,p:Part,other:string){
  const notes=signals(t)
  expect(notes.length).toBeGreaterThan(0)
  for(const n of notes){
    expect(n.b).toBe(other)
    const impact=t.hits.find(h=>h.type==='impact'&&h.t===n.t&&[h.a,h.b].includes(p.id))
    expect(impact?.pos).toEqual(n.pos)
  }
  const cue=cues(t).find(c=>c.signal===p.kind)!
  expect(cue.pitch*440).toBeCloseTo(p.tune!.pitch,4)
  expect(synthesize(cue,24000).some(x=>Math.abs(x)>.01)).toBe(true)
}

function strikeGap(t:Take,p:Part,arm:Part){
  const fine=subdivide(t,t.duration*t.fps,4),a=fine.samples
  const q=new Quaternion(),centre=new Vector3()
  for(let i=fine.keys.indexOf('arm:0')*7;i<a.length;i+=7*fine.keys.length){
    const bob=new Vector3(0,-arm.length,0).applyQuaternion(q.fromArray(a,i+3))
    bob.add(centre.fromArray(a,i)).toArray(a,i)
  }
  return movingGap(fine,p,{...arm,length:arm.width},playingSkin(p)!)
}

it.each(['gong','triangle'] as const)('%s · the striker swings through a complete arc against the seated metal',async kind=>{
  const tri=kind==='triangle'
  const p=part(kind,'p',origin,{material:tri?'brass':'steel',mass:tri?.0038:.0143,tune:{pitch:tri?1900:80}})
  const arm=part('pendulum','arm',[tri?-.096:-.118,0,0],{height:p.height+.038,
    length:tri?p.length*.877+.038:p.length*.659+.034,angle:-1.446,pivot:.5,mass:.175,width:.043})
  const m=machine('Sounding metal',[p,arm],2)
  expect(placementProblem(m.parts)).toBeUndefined()
  const {take,preview}=await replay(m)
  const {drift,hi,lo}=travel(take,p.id)
  expect(drift).toBeLessThan(.000001)
  expect(hi).toBeLessThanOrEqual(.986001)
  expect(lo).toBeGreaterThanOrEqual(-.986001)
  expect(hi-lo).toBeGreaterThan(tri?.06:.98)
  expect(strikeGap(take,p,arm)).toBeGreaterThan(-.00006)
  listen(take,p,arm.id)
  const plan=filmPlan(preview,{speed:1,camera:'Director',scenery:true,muted:false})
  const key=take.keys.indexOf('arm:0')
  let margin=1
  for(let i=0;i<take.duration*take.fps;i++){
    const t=i/take.fps,view=plan.view(t)
    const {x,y,scale}=project(view,trackedFocus(take,arm,key,t).p,aspect)
    const r=arm.width*.5*scale
    margin=Math.min(margin,x-r/aspect,1-x-r/aspect,y-r,1-y-r)
  }
  expect(margin).toBeGreaterThan(.04)
  expect(Math.abs(plan.view(0).eye[0]-plan.view(0).target[0])).toBeGreaterThan(.2)
})

it('drives the lower bar all the way to its stop and returns without piercing the striker',async()=>{
  const p=part('triangle','p',origin,{mass:.0038,material:'brass',tune:{pitch:1900}})
  const arm=part('pendulum','arm',[-.1,0,.011],{height:.221,length:.16,angle:-1.446,pivot:.5,mass:.175,width:.043})
  const m=machine('The lower bar',[p,arm],2)
  expect(placementProblem(m.parts)).toBeUndefined()
  const {take}=await replay(m)
  const {drift,hi,lo}=travel(take,p.id)
  expect(drift).toBeLessThan(.000001)
  expect(hi).toBeCloseTo(.986,5)
  expect(lo).toBeLessThan(-.9)
  expect(lo).toBeGreaterThanOrEqual(-.986001)
  expect(strikeGap(take,p,arm)).toBeGreaterThan(-.00006)
  listen(take,p,arm.id)
})

it.each([false,true])('keeps the striker above the felt and rim through recovery · central %s',async central=>{
  const p=part('cymbal','p',origin,central?{tune:{pitch:120,tilt:171}}:
    {material:'steel',mass:.007,tune:{pitch:1520,tilt:6}})
  const ball=part('marble','ball',central?[0,.353,0]:[-.061,.511,0],
    {length:central?.031:.042,mass:central?.041:.074,material:'red'})
  const {take}=await replay(machine('Dished plate',[p,ball],2))
  const {hi,lo,drift}=travel(take,p.id)
  expect(drift).toBeLessThan(.000001)
  expect(hi).toBeLessThanOrEqual(.374001)
  expect(lo).toBeGreaterThanOrEqual(-.374001)
  expect(hi).toBeCloseTo(central?0:.374,4)
  const gap=movingGap(subdivide(take,480,4),p,ball,playingSkin(p)!)
  expect(gap).toBeGreaterThan(-.00009)
  expect(gap).toBeLessThan(.0002)
  listen(take,p,ball.id)
  expect(signals(take)).toHaveLength(central?2:1)
})

it.each([false,true])('rolls across the curved bowl floor · shallow %s',async shallow=>{
  const p=part('singingbowl','p',origin,shallow?{material:'steel',length:.3475,height:.038,tune:{pitch:180}}:{})
  const ball=part('marble','ball',shallow?[.087,.394,0]:[.038,.286,0],
    {length:shallow?.029:.021,mass:shallow?.063:.03,material:'red'})
  expect(overlap(p,{...ball,pos:[0,.59*p.height,0],length:p.height*.23})).toBe(false)
  expect(overlap(p,{...ball,pos:[.48*p.length,.86*p.height,0]})).toBe(true)
  const {take}=await replay(machine('Resonance',[p,ball],2))
  const gap=guideGap(subdivide(take,480,2),p,ball,playingSkin(p)!)
  expect(gap).toBeGreaterThan(-.00005)
  expect(gap).toBeLessThan(.0001)
  expect(take.samples.filter((_,i)=>i%7===0).some(x=>x<-p.length*.16)).toBe(true)
  listen(take,p,ball.id)
  expect(signals(take)).toHaveLength(2)
})

it('admits a block into a yawed bowl but refuses one cutting through the rim',()=>{
  const bowl=part('singingbowl','bowl',[.026,.03,-.014],{yaw:.89})
  const block=part('support','block',[.026,.073,-.014],{length:.024,width:.027,height:.019,yaw:-.58})
  expect(overlap(block,bowl)).toBe(false)
  expect(overlap(bowl,{...block,pos:[.089,.073,-.014]})).toBe(true)
})

it('striking the stand alone does not play a note',async()=>{
  const p=part('gong','p',origin)
  const t=await simulate(machine('The crossbar',[p,part('marble','ball',[0,.36,0])],.6))
  expect(t.hits.some(h=>h.type==='impact')).toBe(true)
  expect(signals(t)).toHaveLength(0)
})
