import { afterEach, expect, it, vi } from 'vitest'
import { machine, part } from '../src/collection/tools'
import { makeAWish } from '../src/collection/wish'
import { simulate } from '../src/physics/simulate'
import { checkGoals, evaluate, type Goal } from '../src/site-tools/goals'
import { siteHost } from './site-host'

afterEach(()=>vi.unstubAllGlobals())

it('measures outcomes, order, a sampled path, changes and impact objectives on a real take',async()=>{
  const doc=makeAWish()
  const take=await simulate(doc)
  const targets:Goal[]=[
    {type:'event',partId:'candle',fromSeconds:.914,toSeconds:.92,maxCount:1},
    {type:'order',partIds:['pump','candle','wheel','party']},
    {type:'route',partId:'marble',trackId:'track',toSeconds:.3,toleranceMm:25},
    {type:'changes',maxCount:0},
    {type:'impacts'},
  ]
  const result=evaluate(take,targets,doc)
  expect(result.results.map(r=>r.summary)).toHaveLength(5)
  expect(result).toMatchObject({met:true,failed:[]})
  expect(result.results[0].measurements).toMatchObject({firstSeconds:expect.closeTo(220/240)})
  expect(result.results[4].objective).toBe(true)
  expect(evaluate(take,[
    {type:'event',partId:'candle',fromSeconds:.93},
    {type:'order',partIds:['candle','pump']},
    {type:'route',partId:'marble',trackId:'track',toSeconds:1.5,toleranceMm:5},
    {type:'event',partId:'candle',maxCount:0},
    {type:'water',metric:'spilled',maxMl:0},
  ])).toMatchObject({met:false,failed:[1,2,3,4,5]})
})

it('scores musical note indices and nominal pitch in the same recorded order',async()=>{
  const doc=machine('Pins',[part('musicbox','score',[0,0,0],{tune:{latch:0,speed:30}})],2)
  const take=await simulate(doc)
  const indices=take.hits.flatMap(h=>h.note===undefined?[]:[h.note]).slice(0,4)
  expect(indices).toHaveLength(4)
  const target:Goal={type:'notes',partId:'score',noteIndices:indices}
  expect(evaluate(take,[target])).toMatchObject({met:true})
  expect(evaluate(take,[{...target,noteIndices:[(indices[0]+1)%7]},{type:'notes',partId:'score',pitchesHz:[99]}]))
    .toMatchObject({failed:[1,2]})
})

it('rejects invalid goal combinations and bounds at the untrusted callback boundary',async()=>{
  const {call,edit,tools}=await siteHost()
  call('new_machine',{source:'current'})
  expect(edit('define_goals',{goals:[{type:'event',partId:'candle'}]})).toHaveProperty('goalId')
  const before=tools.draft!.goalSet
  for(const g of [{type:'event'},{type:'event',partId:'candle',fromSeconds:3,toSeconds:2},
    {type:'water',metric:'outlet',partId:'cup',minMl:10},{type:'water',metric:'drained'},
    {type:'impacts',fromSeconds:1},{type:'order',partIds:['marble','nowhere']},
    {type:'route',partId:'marble',trackId:'pump',toSeconds:1,toleranceMm:4},
    {type:'notes',partId:'wheel',pitchesHz:[262],noteIndices:[3]},{type:'changes',maxCount:-1}])
    expect(edit('define_goals',{goals:[g]}),JSON.stringify(g)).toHaveProperty('error')
  expect(tools.draft!.goalSet).toBe(before)
  expect(()=>checkGoals(makeAWish(),[{type:'changes'}],false)).toThrow('baseline')
})
