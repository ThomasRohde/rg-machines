import { describe, expect, it } from 'vitest'
import type { Machine, Take } from '../model'
import { scenes } from './index'
import { simulate } from '../physics/simulate'
import { Editor } from '../documents/editor'
import { checkedTake, designLink, machineFrom, openFile, readLink, takeFile } from '../documents/format'
import { placementProblem } from '../documents/placement'
import { kits } from '../catalog/kits'
import { timeline } from '../cinema/timeline'
import { cues } from '../cinema/voices'

/** One removable link and a measurable downstream event for each example. */
const controls:Record<string,[string,(take:Take)=>boolean]>={
  wish:['tie',t=>t.hits.some(h=>h.a==='party'&&h.b==='wheel'&&h.type==='signal')],
  pencil:['fare',t=>t.hits.some(h=>h.type==='signal' && h.a==='case' && h.b==='lead')],
  turns:['red',t=>t.hits.some(h=>h.type==='chime' && [h.a,h.b].includes('blue'))],
  wire:['load',t=>t.hits.some(h=>h.type==='signal' && h.a==='twang')],
  breakfast:['bread',t=>t.hits.some(h=>h.type==='signal' && h.a==='mug' && h.b==='egg')],
  clock:['motor',t=>t.hits.filter(h=>h.type==='signal' && h.a==='index').length===4 && t.hits.some(h=>h.type==='signal' && h.a==='mug')],
  wind:['pull',t=>t.hits.some(h=>h.type==='chime' && [h.a,h.b].includes('chute'))],
  music:['harp',t=>t.hits.filter(h=>h.type==='signal' && h.a==='box').length===17],
  water:['mill',t=>t.hits.some(h=>h.type==='chime' && [h.a,h.b].includes('runner'))],
  toy:['turn',t=>t.hits.filter(h=>h.type==='signal' && h.a==='cascade').length===6],
  power:['live',t=>t.hits.some(h=>h.type==='signal' && h.a==='buzz')],
  curtain:['ball',t=>t.hits.some(h=>h.type==='signal' && h.a==='candle')],
}

async function trial(doc:Machine) {
  const take=await simulate(doc)
  return checkedTake(take,take.samples)
}

for(const scene of scenes) describe(scene.name,()=>{
  const [cut,succeeds]=controls[scene.slug]
  const doc=machineFrom(scene.build())
  it('is an editable, shareable design with clearance and an available kit',async()=>{
    expect(doc.name).toBe(scene.name)
    expect(kits.find(k=>k.id===scene.slug)).toBeDefined()
    expect(placementProblem(doc.parts,undefined,doc.space)).toBeUndefined()
    const url=new URL(await designLink(doc,'https://example.test/workshop/'))
    expect(await readLink(url.hash)).toEqual(doc)
  })
  it('repeats from fresh worlds, breaks when edited and recovers on undo',async()=>{
    const editor=new Editor(doc)
    const reference=await trial(doc)
    expect(succeeds(reference)).toBe(true)
    expect(cues(reference).length).toBeGreaterThan(0)
    expect(timeline(reference).length).toBeGreaterThan(0)
    const replay=await openFile(await takeFile(reference)) as Take
    expect(replay.hits).toEqual(reference.hits)
    expect(replay.circuit).toEqual(reference.circuit)
    expect(replay.water).toEqual(reference.water)
    expect(Buffer.from(replay.samples.buffer).equals(Buffer.from(reference.samples.buffer))).toBe(true)
    editor.select(cut)
    editor.remove()
    expect(succeeds(await trial(editor.doc))).toBe(false)
    editor.undo()
    const count=process.env.RG_TRIALS===scene.slug ? 10 : 2
    for(let i=1;i<count;i++) {
      const t=await trial(editor.doc)
      expect(t.hits).toEqual(reference.hits)
      expect(t.circuit).toEqual(reference.circuit)
      expect(t.water).toEqual(reference.water)
      expect(Buffer.from(reference.samples.buffer).equals(Buffer.from(t.samples.buffer))).toBe(true)
    }
  },60000)
})
