import { expect, it } from 'vitest'
import type { Take } from '../model'
import { simulate } from '../physics/simulate'
import { Editor } from '../documents/editor'
import { checkedTake, machineFrom, movers, openFile, takeFile } from '../documents/format'
import { placementProblem } from '../documents/placement'
import { machine, part } from '../collection/tools'
import { orchestra } from '../collection/music'
import { auditionCue, cues, synthesize } from '../cinema/voices'
import { timeline } from '../cinema/timeline'
import { diagnostics } from '../diagnostics'
import { catalog } from '../catalog/inventory'
import { barrel, board, button, clapper, fork, keys, pins, thumb } from './music-layout'
import { music, noteHz, scale } from './music'

const voices=Object.keys(music) as (keyof typeof music)[]
const played=(t:Take,id='p')=>t.hits.filter(h=>h.type==='signal' && h.a===id)

it.each(voices)('%s · at rest, then hit or shaken',async kind=>{
  const swing=kind==='gong'||kind==='triangle',shake=kind==='tambourine'||kind==='maraca'
  const p=part(kind,'p',[0,0,0])
  const empty=await simulate(machine('Silence',[p],1))
  expect(played(empty)).toEqual([])
  if(shake)p.pos[1]=.177
  const x=kind==='musicbox'?button(p)[0]:kind==='kalimba'?.044:kind==='castanets'?.022:kind==='cymbal'?.051:0
  const z=kind==='musicbox'?button(p)[2]:0
  const drop=part('marble','ball',[x,p.height+.17,z],{length:kind==='kalimba'?.016:.024,mass:.036})
  const pendulum=part('pendulum','arm',[kind==='triangle'?-.096:-.118,0,0],{height:p.height+.038,
    length:kind==='triangle'?p.length*.877+.038:p.length*.659+.034,angle:-.99,pivot:.5,mass:.119,width:.043})
  const m=machineFrom(machine('Drum line',shake?[p]:[p,swing?pendulum:drop],kind==='musicbox'?4:1.75))
  expect(placementProblem(m.parts)).toBeUndefined()
  const t=await simulate(m)
  expect(t.keys.length).toBe(movers(m))
  const notes=played(t)
  expect(notes.length).toBeGreaterThan(0)
  expect(notes[0].t).toBeGreaterThan(.1)
  expect(cues(t).some(c=>c.signal===kind)).toBe(true)
  if(kind==='kalimba')expect(notes[0].note).toBe(2)
  if(kind==='musicbox')expect(notes.map(e=>e.note)).toEqual(pins.map(pin=>pin.key))
})

it('offers ten different audible and repeatable taps from the Parts drawer',()=>{
  const results=new Set(catalog.search({query:'make music'}).map(m=>m.family.id))
  const waveforms=new Set<string>()
  for(const id of voices){
    expect(results.has(id)).toBe(true)
    const p=catalog.sample(catalog.choose(id))
    const preview=auditionCue(p)!
    expect(preview.signal).toBe(id)
    const wave=synthesize(preview,44100)
    expect(wave.every(Number.isFinite)).toBe(true)
    expect(wave.some(n=>Math.abs(n)>.03)).toBe(true)
    expect(wave.slice(0,512)).toEqual(synthesize(preview,44100).slice(0,512))
    waveforms.add(wave.slice(0,512).join())
  }
  expect(waveforms.size).toBe(voices.length)
})

it('winds down after one turn, respects the latch and leaves the unwound cylinder still',async()=>{
  for(const [turns,latch,yaw,n] of [[1,0,1.14,17],[.4,0,-.8,6],[0,0,.47,0],[1,1,0,0]]){
    const p=part('musicbox','p',[0,0,0],{yaw,tune:{turns,latch}})
    const t=await simulate(machine('Wind',[p],5))
    const notes=played(t)
    expect(notes).toHaveLength(n)
    if(n===17){
      expect(notes.at(-1)!.t).toBeLessThan(3.21)
      expect(notes.map(e=>e.note)).toEqual(pins.map(pin=>pin.key))
    }
  }
})

it('preserves the chord and exact positions in a take, with pitches in diagnostics',async()=>{
  const t=await simulate(orchestra())
  for(const id of ['drum','bells','harp','box','gong','bowl'])expect(played(t,id).length,id).toBeGreaterThan(0)
  expect(new Set(played(t,'harp').map(h=>h.note)).size).toBe(keys)
  const out=await openFile(await takeFile(t)) as Take
  expect(out.samples).toEqual(t.samples)
  expect(out.hits).toEqual(t.hits)
  const musicBox=t.machine.parts.find(p=>p.kind==='musicbox')!
  const melody=cues(out).filter(c=>c.signal==='musicbox')
  expect(melody).toHaveLength(pins.length)
  melody.forEach((c,i)=>expect(c.pitch*440).toBeCloseTo(noteHz(musicBox,pins[i].key),6))
  const chord=melody.slice(-4)
  expect(new Set(chord.map(c=>c.start)).size).toBe(1)
  expect(chord[0].start).toBeCloseTo(3.854,2)
  expect(chord.map(c=>Math.round(c.pitch*440))).toEqual([262,330,393,524])
  expect(diagnostics(out).outcome).toContain('Comb plucked · 262, 330, 393, 524 Hz')
  expect(timeline(out).at(-1)?.kind).toBe('musicbox')
  for(const bad of [undefined,scale.length,-1,.3]){
    const damaged=out.hits.map(h=>h.type==='signal' && h.a==='box'?{...h,note:bad}:h)
    expect(()=>checkedTake({...out,hits:damaged},out.samples)).toThrow(/note/)
  }
  expect(()=>checkedTake({...out,hits:out.hits.map(h=>({...h,note:1}))},out.samples)).toThrow(/note/)
})

it('changes tempo or misses the actuator when the player starts on a different run',async()=>{
  const editor=new Editor(machineFrom(orchestra()))
  for(const length of [.364,.352,.411]){
    editor.modify(editor.doc.parts[0],{length})
    const t=await simulate(editor.doc)
    const melody=played(t,'box')
    expect(played(t,'drum').length).toBeGreaterThan(0)
    if(length===.352)expect(melody).toEqual([])
    else expect(melody.at(-1)!.t).toBeCloseTo(length===.364?3.738:3.854,2)
  }
})

it('keeps tuning local, checks latch values and warns when the stand is too short',()=>{
  const p=catalog.sample(catalog.choose('musicbox'))
  p.tune!.pitch=400
  expect(catalog.sample(catalog.choose('musicbox')).tune!.pitch).toBe(262)
  p.tune!.latch=.32
  expect(()=>machineFrom(machine('Latch',[p]))).toThrow(/Start/)
  const gong=part('gong','s',[0,0,0],{height:.141})
  expect(placementProblem([gong])).toMatch(/stand/)
})

it('clears wooden surfaces at the mechanical stops, across sizes',()=>{
  for(const size of [.5,1,1.35,2.5]){
    const p=part('kalimba','p',[0,0,0],{length:.133*size})
    for(const height of [.023,.046,.076,.115]){
      p.height=height
      expect(board(p)).toBeGreaterThan(0)
      for(let i=0;i<keys;i++)expect(thumb(p,i)[1]-fork(p,i)*Math.sin(.064)-height*.028).toBeGreaterThan(board(p))
    }
    const c=part('castanets','c',[0,0,0],{length:.088*size,width:.064*size})
    expect(.428*c.length-c.width*.46).toBeGreaterThan(clapper(c)*.725)
    const b=part('musicbox','b',[0,0,0],{length:.179*size})
    const {hub,lane,r}=barrel(b)
    expect(button(b)[0]+b.length*.072).toBeLessThan(hub[0]-b.length*.274)
    expect(hub[1]-r*1.155).toBeGreaterThan(b.height*.231)
    for(const pin of pins)expect(Math.abs(lane(pin.key))+b.length*.009).toBeLessThan(b.length*.303)
  }
})
