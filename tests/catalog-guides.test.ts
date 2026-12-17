import { expect,it } from 'vitest'
import { part,machine,platform } from '../src/collection/tools'
import { skinFor } from '../src/props/skin'
import { moveStarts,railPosition } from '../src/props/turns-layout'
import { placementProblem } from '../src/documents/placement'
import { replay } from './catalog-check'
import { guideGap,watertight } from './catalog-solids'

const variants=[
  part('funnel','thin',[0,0,0],{length:.094,width:.019,height:.71,material:'steel'}),
  part('funnel','saucer',[0,0,0],{length:1.3,width:.42,height:.042}),
  part('bank','steep',[0,0,0],{length:.05,width:.026,height:.72,angle:1.01,material:'red'}),
  part('bank','level',[0,0,0],{length:.35,width:.22,height:0,angle:0}),
  part('halfpipe','deep',[0,0,0],{length:.218,width:.143,height:.4175}),
  part('halfpipe','shallow',[0,0,0],{length:1.09,width:.335,height:.0835,material:'red'}),
]

it.each(variants)('closes the $id guide, including its rim, underside and feet',p=>{
  const skin=skinFor(p)
  watertight(skin)
  expect(Math.min(...skin.vertices.filter((_,i)=>i%3===1))).toBeCloseTo(0,10)
  expect(skin.patches!.flatMap(p=>p.indices).length).toBe(skin.indices.length)
  if(p.kind==='funnel'){
    const points=skin.patches!.flatMap(p=>p.points)
    expect(Math.max(...points.map(p=>p[1]))).toBeCloseTo(p.height,9)
    const radius=points.map(([x,,z])=>Math.hypot(x,z))
    expect(Math.min(...radius)).toBeCloseTo(p.width/2,9)
  }else{
    const rows=skin.rows
    expect(skin.patches!.filter(patch=>patch.coat===(p.material==='red'?'parchment':'red'))).toHaveLength(2)
    if(p.kind==='halfpipe'){
      const x=rows.map(row=>row[0][0])
      expect(x.every((v,i)=>!i||v>x[i-1])).toBe(true)
    }
  }
})

it('moves the snapped marble after editing a bank and respects hand placement',()=>{
  const p=part('bank','track',[.008,0,-.2],{yaw:.46})
  const q={...p,angle:1.01,yaw:-.31,height:.38}
  const ball=part('marble','ball',railPosition(p,.032),{length:.032})
  const other=part('marble','free',[.55,.21,.33])
  expect(moveStarts(p,q,[ball,other])).toEqual([{...ball,pos:railPosition(q,.032)}])
})

it('records the bank, catch and return in sequence with no sunken marble',async()=>{
  const corner=part('bank','corner',[-.35,.415,0],{material:'red'})
  const ball=part('marble','ball',railPosition(corner,.032),{length:.032,mass:.045})
  const x=-.115,z=.118,h=.265
  const funnel=part('funnel','catch',[x,h,z],{length:.199,width:.066,height:.12})
  const valley=part('halfpipe','return',[x+.162,0,z],{length:.452,width:.184,height:.183})
  const parts=[corner,ball,funnel,valley,
    platform('deck',[-.215,.383,-.136],.302,.032,.256),
    platform('left',[-.324,0,-.214],.062,.383,.086,'maple'),
    platform('right',[-.145,0,-.132],.081,.383,.076,'maple'),
    platform('beam',[x,0,-.046],.147,h-.025,.052),
    ...[-1,1].map((s,i)=>platform('fork'+i,[x+s*.055,h-.025,.045],.038,.025,.225,'maple'))]
  expect(placementProblem(parts)).toBeUndefined()
  const {scene,take}=await replay(machine('Around the Bend',parts,3))
  const strikes=take.hits.filter(h=>h.type==='impact').map(h=>h.a==='ball'?h.b:h.a)
  expect([...new Set(strikes)]).toEqual(['corner','catch','return'])
  for(const p of [corner,funnel,valley]){
    const skin=skinFor(p)
    const geometry=scene.objects.find(o=>o.key===p.id+':base')!.sections!
    expect(geometry.reduce((n,s)=>n+s.triangles,0)).toBe(skin.indices.length/3)
    expect(guideGap(take,p,ball,skin)).toBeGreaterThan(-.000042)
  }
  const at=(s:number)=>take.samples[Math.round(take.fps*s)*7]
  expect(at(1.5)).toBeGreaterThan(.13)
  expect(at(2.1)).toBeLessThan(-.07)
  expect(at(2.7)).toBeGreaterThan(.12)
})

it('holds the marble against the tight return through successive reversals',async()=>{
  const guide={...variants[4],yaw:.48,width:.131}
  const ball=part('marble','ball',railPosition(guide,.022),{length:.022,mass:.045})
  const {take}=await replay(machine('Tight return',[guide,ball],2))
  const gap=guideGap(take,guide,ball,skinFor(guide))
  expect(gap).toBeLessThan(.0001)
  expect(gap).toBeGreaterThan(-.000042)
})
