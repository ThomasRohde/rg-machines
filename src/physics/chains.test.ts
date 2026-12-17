import { describe, expect, it } from 'vitest'
import { Editor } from '../documents/editor'
import { checkedTake, machineFrom } from '../documents/format'
import { placementProblem } from '../documents/placement'
import type { Machine, Take } from '../model'
import { Transport } from '../transport'
import { breakfast, room } from './examples'
import { physicsHz, simulate } from './simulate'

const report = process.env.RG_PHYSICS_REPORT === '1'
const long = {timeout: 120000}
const routes = [
  {
    build:breakfast, name:'Breakfast Bell', row:'dominoes',
    approach:[['marble','dominoes']],
  },
  {
    build:room, name:'Across the Room', row:'row4',
    approach:[
      ['marble','east'], ['marble','return'], ['marble','gate'], ['marble','floor'],
      ['marble','west'], ['marble','row1'], ['row1','row2'], ['row2','row3'], ['row3','row4'],
    ],
  },
]
const bellTime = (take: Take) => take.hits.find(h=>h.type==='bell')?.t
const median = (costs: number[]) => {
  const values = [...costs].sort((a,b)=>a-b)
  return (values[Math.floor(values.length/2)] + values[Math.floor((values.length-1)/2)])/2
}
const poses = (take: Take) => Buffer.from(take.samples.buffer)

function checkPlayback(take: Take, times: number[]) {
  for(const displayHz of [24,60,144]) {
    const transport=new Transport()
    transport.reset(take)
    transport.play(0)
    let hit=0
    for(let frame=0; frame<=Math.ceil(take.duration*displayHz); frame++) {
      const time=transport.time(frame*1000/displayHz)
      while(hit<times.length && times[hit]<=time) {
        expect(time-times[hit]).toBeLessThanOrEqual(1/displayHz+1e-8)
        hit++
      }
    }
    expect(hit).toBe(times.length)
  }
}

for(const {build, name, row, approach} of routes) {
  describe(name, () => {
    it('replays a causal chain from fresh worlds at different display rates', long, async () => {
      const json = JSON.stringify(build())
      const reload = () => machineFrom(JSON.parse(json))
      expect(placementProblem(reload().parts)).toBeUndefined()
      const route=[...approach,[row,'lever'],['lever','striker'],['striker','bell']]
      const trials=report ? 10 : 3
      const warmup = await simulate(reload())
      checkedTake(warmup,warmup.samples)
      const times = route.map(([a,b]) => {
        const impact=warmup.hits.find(h=>h.type!=='roll' && ((h.a===a && h.b===b) || (h.a===b && h.b===a)))
        expect(impact, 'Expected contact between '+a+' and '+b).toBeDefined()
        expect(impact!.impulse).toBeGreaterThan(0)
        return impact!.t
      })
      expect(times.every((t,i)=>!i||t>times[i-1])).toBe(true)
      expect(times.at(-1)).toBe(bellTime(warmup))
      expect(warmup.hits.filter(h=>h.type==='bell')).toHaveLength(1)
      if(name==='Across the Room') {
        expect(bellTime(warmup)).toBeGreaterThan(20)
        expect(bellTime(warmup)).toBeLessThan(30)
      }

      const costs:number[]=[]
      for(let i=0;i<trials;i++) {
        const next=await simulate(reload())
        checkPlayback(next,times)
        expect(poses(next).equals(poses(warmup))).toBe(true)
        expect(next.hits).toEqual(warmup.hits)
        costs.push(next.computeMs)
      }
      if(report) {
        const coarse:Take[]=[]
        await simulate(reload(),120)
        for(let i=0;i<trials;i++) coarse.push(await simulate(reload(),120))
        // Check a finer step as a reference for the difficult transfers.
        const finer = await simulate(reload(),480)
        const referenceBell = bellTime(finer)
        expect(referenceBell).toBeDefined()
        expect(Math.abs(referenceBell! / bellTime(warmup)! - 1)).toBeLessThan(0.02)
        console.info({name, hz:physicsHz, times, trials, medianMs:median(costs), events:warmup.hits.length,
          referenceHz:finer.hz, referenceBell,
          comparisonHz:120, comparisonMedianMs:median(coarse.map(t=>t.computeMs)),
          comparisonBell:coarse.map(bellTime), comparisonImpacts:coarse[0].hits.filter(h => h.type!=='roll')
            .slice(0,7).map(h=>[h.a,h.b,h.t])})
      }
    })

    it('removing the lever stops the bell and undo restores the chain',long,async () => {
      const editor = new Editor(build())
      editor.select('lever')
      editor.remove()
      const failed = await simulate(editor.doc)
      expect(bellTime(failed)).toBeUndefined()
      expect(failed.hits.some(h=>h.a===row || h.b===row)).toBe(true)
      checkPlayback(failed,failed.hits.map(h=>h.t))
      editor.undo()
      const restored = await simulate(editor.doc)
      expect(bellTime(restored)).toBeDefined()
      checkPlayback(restored,restored.hits.map(h=>h.t))
      if(report) console.info({name, removed:bellTime(failed), restored:bellTime(restored)})
    })

    it('stays quiet for the entire take without the starting marble',long,async () => {
      const editor = new Editor(build())
      editor.select('marble')
      editor.remove()
      const take = await simulate(editor.doc)
      expect(take.hits).toHaveLength(0)
    })

    it('measures a 3 mm lateral change in release alignment',long,async () => {
      for(const delta of [-0.003,0.003]) {
        const editor = new Editor(build())
        editor.select('marble')
        editor.shift([0,0,delta])
        expect(placementProblem(editor.doc.parts)).toBeUndefined()
        const take = await simulate(editor.doc)
        expect(bellTime(take)).toBeDefined()
        if(report) console.info({name, delta, bell:bellTime(take)})
      }
    })
  })
}

it('assembles a third running machine from independent shelf parts',long,async () => {
  const blank: Machine = {version:1, space:'table', name:'Short run', duration:4, views:[], parts:[]}
  const editor = new Editor(blank)
  for(const kind of ['ramp','marble','domino','bell'] as const) editor.add(kind)
  expect(placementProblem(editor.doc.parts)).toBeUndefined()
  const t = await simulate(editor.doc)
  const hit = t.hits.find(h=>h.type==='bell')!
  expect(hit).toBeDefined()
  expect([hit.a,hit.b]).toContain(editor.doc.parts[2].id)
  editor.select(editor.doc.parts[2].id)
  editor.remove()
  expect(bellTime(await simulate(editor.doc))).toBeUndefined()
})

it('can build a mirrored switchback entirely from the parts shelf',long,async () => {
  for (const sign of [-1,1]) {
    const e=new Editor({version:1,name:'Turning',space:'table',parts:[],duration:5,views:[]})
    e.add('ramp')
    e.add('marble')
    const ramp=e.doc.parts[0]
    e.select(ramp.id)
    e.modify(ramp,{profile:'switchback',bend:ramp.length*.42*sign})
    e.add('domino')
    e.add('bell')
    expect(placementProblem(e.doc.parts)).toBeUndefined()
    const take=await simulate(e.doc)
    const strike=take.hits.find(h=>h.type==='bell')
    expect(strike).toBeDefined()
    expect([strike!.a,strike!.b]).toContain(e.doc.parts[2].id)
    e.select(e.doc.parts[2].id)
    e.remove()
    expect(bellTime(await simulate(e.doc))).toBeUndefined()
  }
})

it('connects the long shelf chain with five physical handoffs',long,async () => {
  for (const span of [0,.1596,-.1596]) {
    const e=new Editor({version:1,name:'First mechanism',space:'table',parts:[],duration:5,views:[]})
    e.add('ramp')
    if (span) e.modify(e.primary!,{profile:'switchback',bend:span})
    for (const kind of ['marble','domino','lever','pendulum','bell'] as const) e.add(kind)
    const doc=e.doc
    expect(placementProblem(doc.parts)).toBeUndefined()
    const take=await simulate(doc)
    const sequence=doc.parts.slice(1).map((part,i)=>take.hits.find(h=>
      [h.a,h.b].includes(part.id) && [h.a,h.b].includes(doc.parts[i].id)))
    expect(sequence.every(h=>!!h)).toBe(true)
    expect(sequence.every((h,i)=>!i || h!.t>sequence[i-1]!.t)).toBe(true)
    expect(sequence.at(-1)?.type).toBe('bell')
    expect(take.hits.filter(h=>h.type==='bell')).toHaveLength(1)
    for (const piece of doc.parts) {
      e.select(piece.id)
      e.remove()
      expect(bellTime(await simulate(e.doc)),piece.kind).toBeUndefined()
      e.undo()
      expect(e.doc).toBe(doc)
    }
  }
})

it('separates a delayed bell strike from a bob that never reaches the fitted shell',long,async()=>{
  const editor=new Editor({version:1,name:'Striker reach',space:'table',parts:[],duration:5,views:[]})
  for(const kind of ['ramp','marble','domino','lever','pendulum','bell'] as const)editor.add(kind)
  const {doc}=editor,[,,,lever,bob,bell]=doc.parts
  for(const hz of [240,480,960]){
    let earlier=0
    for(const mass of [.014,.036,.115]){
      const run=await simulate({...doc,parts:doc.parts.map(p=>p===bob?{...p,mass}:p)},hz)
      const contact=(id:string)=>run.hits.find(h=>
        [h.a,h.b].includes(bob.id)&&[h.a,h.b].includes(id))
      const push=contact(lever.id)
      expect(push?.impulse).toBeGreaterThan(0)
      const hit=contact(bell.id)
      if(mass===.115){
        expect(hit).toBeUndefined()
        expect(bellTime(run)).toBeUndefined()
      }else{
        expect(hit?.type).toBe('bell')
        expect(hit!.t).toBeGreaterThan(Math.max(push!.t,earlier))
        earlier=hit!.t
      }
    }
  }
})

it('depends on the first rebound plate and loses time through the swing gate',long,async () => {
  const remove = (id: string) => {
    const editor = new Editor(room())
    editor.select(id)
    editor.remove()
    return simulate(editor.doc)
  }
  const noPlate = await remove('east')
  expect(bellTime(noPlate)).toBeUndefined()
  const noGate = await remove('gate')
  const original = await simulate(room())
  expect(bellTime(original)! - bellTime(noGate)!).toBeGreaterThan(1)
  if(report) console.info({withoutEast:bellTime(noPlate),withoutGate:bellTime(noGate)})
})
