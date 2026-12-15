import { expect,it } from 'vitest'
import { machine,part } from '../src/collection/tools'
import { skinFor } from '../src/props/skin'
import { moveStarts,railPosition,spiralStand } from '../src/props/turns-layout'
import { placementProblem } from '../src/documents/placement'
import { replay } from './catalog-check'
import { guideGap,watertight } from './catalog-solids'

const variants=[
  part('tube','chimney',[0,0,0],{length:.027,height:1.32,material:'steel'}),
  part('tube','collar',[0,0,0],{length:.37,height:.051}),
  part('loop','climb',[0,0,0],{length:.13,width:.084,height:3.8,material:'red'}),
  part('loop','low',[0,0,0],{length:.364,width:.228,height:.05}),
  part('spiral','tight',[0,0,0],{length:.16,width:.104,height:.432,tune:{turns:5}}),
  part('spiral','tall',[0,0,0],{length:.16,width:.104,height:2.6,tune:{turns:1.25}}),
]

it.each(variants)('closes the clear walls and fittings of the $id guide',p=>{
  const skin=skinFor(p)
  watertight(skin)
  const glass=skin.patches.filter(s=>s.coat==='clear')
  if(p.kind==='tube'){
    const [bore,...outer]=glass
    const radius=([x,,z]:number[])=>Math.hypot(x,z)
    const points=skin.patches.flatMap(t=>t.points)
    expect(Math.max(...points.map(v=>v[1]))).toBeCloseTo(p.height,9)
    expect(Math.min(...points.map(radius))).toBeCloseTo(p.length/2,9)
    expect(bore.points.every(v=>Math.abs(radius(v)-p.length/2)<1e-8)).toBe(true)
    expect(outer.every(t=>t.points.every(v=>radius(v)>p.length/2))).toBe(true)
    expect(skin.patches.filter(s=>['ivory','scarlet'].includes(s.coat))).toHaveLength(9)
  }else{
    expect(glass).toHaveLength(4)
    if(p.kind==='loop'){
      const launch=skin.rows.slice(0,65).map(row=>row[0][0])
      expect(launch.every((x,i)=>i===0||x>launch[i-1])).toBe(true)
      const ink=p.material==='red'?'parchment':'scarlet'
      expect(skin.patches.filter(s=>s.coat===ink&&s.indices.length===6)).toHaveLength(12)
    }else{
      const stand=spiralStand(p)
      const inner=Math.min(...glass.flatMap(s=>s.points.map(([x,,z])=>Math.hypot(x,z))))
      expect(stand.filter(s=>s.tag!=='spoke').every(s=>s.size[0]*.5<inner)).toBe(true)
      expect(stand.filter(s=>s.tag==='spoke')).toHaveLength(p.tune!.turns*4)
    }
  }
})

it.each([[.094,'returned'],[.202,'lost'],[.563,undefined]] as const)(
  'preserves the loop result and track clearance at %s m',async(height,result)=>{
    const guide=part('loop','guide',[.247,0,0],{height})
    const ball=part('marble','ball',railPosition(guide,.032),{length:.032,mass:.045})
    const {take,scene}=await replay(machine('Momentum',[guide,ball],3))
    expect(take.hits.filter(h=>h.type==='signal').map(h=>[h.a,h.b,h.result])).toEqual([['guide','ball',result]])
    expect(guideGap(take,guide,ball,skinFor(guide))).toBeGreaterThan(-.000042)
    const walls=skinFor(guide).patches.filter(s=>s.coat==='clear')
    const clear=scene.objects[0].sections!.filter(s=>s.finish==='clear')
    expect(clear.reduce((n,s)=>n+s.triangles,0)).toEqual(walls.reduce((n,s)=>n+s.indices.length/3,0))
  })

it('keeps snapped balls seated when the helical pitch changes and records a real exit',async()=>{
  const p=variants[5]
  const q=part('spiral',p.id,[0,0,0],{height:.242,yaw:.33,material:'red',tune:{turns:1.25}})
  const ball=part('marble','ball',railPosition(p,.032),{length:.032,mass:.045})
  const [moved]=moveStarts(p,q,[ball])
  expect(moved.pos).toEqual(railPosition(q,.032))
  const {take}=await replay(machine('Quarter turn',[q,moved],3))
  expect(take.hits.filter(h=>h.type==='signal').map(h=>[h.a,h.b])).toEqual([[q.id,ball.id]])
  expect(guideGap(take,q,moved,skinFor(q))).toBeGreaterThan(-.000042)
})

it('includes the projecting ferrule when placing a bracket next to the barrel',()=>{
  const tube=part('tube','tube',[0,0,0],{length:.17,height:.16})
  const side=part('support','side',[.1,0,0],{length:.018,height:.04,width:.07})
  expect(placementProblem([tube,side])).toMatch(/overlaps/)
  expect(placementProblem([tube,{...side,pos:[.1,.025,0]}])).toBeUndefined()
})

it('catches an oversize marble on the turned lip, with no floating ring',async()=>{
  const guide=part('tube','guide',[0,0,0])
  const ball=part('marble','ball',[.004,guide.height+.088,0],{length:.094,mass:.045})
  const {take,scene}=await replay(machine('The stop',[guide,ball],2))
  const skin=skinFor(guide)
  expect(scene.objects[0].sections!.reduce((n,s)=>n+s.triangles,0)).toBe(skin.indices.length/3)
  expect(take.samples.at(-6)).toBeGreaterThan(guide.height)
  expect(guideGap(take,guide,ball,skin)).toBeGreaterThan(-.000042)
})
