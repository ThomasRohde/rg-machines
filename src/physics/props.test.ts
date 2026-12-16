import { describe, it, expect } from 'vitest'
import type { Machine, Part } from '../model'
import { Editor } from '../documents/editor'
import { checkedTake, designLink, machineFrom, movers, openFile, readLink, takeFile } from '../documents/format'
import { checkFit, Insertion } from '../documents/insert'
import { connection, newPart, overlap, placementProblem, rotate, suggest, translate } from '../documents/placement'
import { catalog } from '../catalog/inventory'
import { kits } from '../catalog/kits'
import { auditionCue, cues, synthesize } from '../cinema/voices'
import { bodies, makePart } from './layout'
import { barFrequency } from './chime'
import { simulate } from './simulate'

const empty=(parts:Part[]=[]):Machine=>({version:1,name:'Rolling chime',space:'table',duration:3,parts,views:[]})
function build(size='classic') {
  const editor=new Editor(empty())
  for(const item of kits.find(k=>k.id==='roll')!.items) {
    const p=catalog.sample(item.family==='roller'?catalog.choose(item.family,size):item)
    const result=suggest(editor.doc,newPart(p.kind,editor.doc.parts,p),editor.primary)
    expect(result.problem).toBeUndefined()
    editor.add(p.kind,result.part)
  }
  return editor
}

describe('a rolling cylinder and a tuned bar',()=>{
  it('uses the real axial extent and circular clearance, including yawed machines',()=>{
    const [track,roller]=build().doc.parts
    const [body]=bodies(roller)
    expect(body.motion).toBe('dynamic')
    expect(body.shapes[0].size).toEqual([roller.length,roller.width,roller.length])
    expect(body.shapes[0].rot).toEqual([Math.SQRT1_2,0,0,Math.SQRT1_2])
    for(const angle of [0,.38,Math.PI/2,Math.PI]) {
      const [a,b]=rotate([track,roller],[0,0,0],angle)
      expect(overlap(a,b)).toBe(false)
      expect(overlap(a,translate([b],[0,-.002,0])[0])).toBe(true)
      expect(placementProblem([a,b])).toBeUndefined()
    }
    expect(connection(roller,makePart('ramp','turn'))?.problem).toContain('straight')
    expect(connection(roller,{...track,width:.03})?.problem).toContain('wide')
    const e=new Editor(empty([track,roller]))
    expect(()=>e.modify(track,{profile:undefined,bend:.04})).toThrow(/roller/)
    expect(e.canUndo).toBe(false)
    e.modify(track,{height:.14})
    expect(e.doc.parts[1].pos).toEqual(connection(roller,e.doc.parts[0])!.part.pos)
  })
  it('checks one exact recipe at a time and rechecks on a new design revision',()=>{
    const [track,roller]=build().doc.parts
    const fit=checkFit(catalog,empty([track]),track)
    const choice=catalog.choose('roller')
    expect(fit(choice)).toContain('Axle across')
    expect(fit(catalog.choose('roller','classic','red'))).toEqual(fit(choice))
    const blocked=checkFit(catalog,empty([track,roller]),track)
    expect(blocked(choice)).toBe('')
    const query=new Insertion(catalog,empty([track]),track,[0,0,0],true)
    query.fits=true
    query.search('cylinder')
    expect(query.plan?.reason).toEqual(fit(choice))
    query.search('support')
    expect(query.results).toHaveLength(0)
    expect(query.ready).toBe(false)
  })
  it('follows the free solid cylinder acceleration on the slope, rolls and drives all three sizes',async()=>{
    for(const size of ['mini','classic','wide']) {
      const doc=build(size).doc
      const [ramp,roller,row,chime]=doc.parts
      expect(movers(doc)).toBe(9)
      const take=await simulate(doc)
      const t=.4
      const i=take.keys.length*7*(t*take.fps)
      const pitch=Math.atan2(ramp.height,ramp.length)
      const rollingDistance=9.81*Math.sin(pitch)*t*t/3
      const distance=(take.samples[i]-roller.pos[0])/Math.cos(pitch)
      expect(Math.abs(distance/rollingDistance-1)).toBeLessThan(.05)
      expect(Math.abs(take.samples[i+2])).toBeLessThan(.001)
      // Integrate the quaternion increments. A single sample can fall very
      // close to a whole revolution even for a rapidly spinning wheel.
      let angle=0
      const stride=take.keys.length*7
      for (let j=stride;j<=i;j+=stride) {
        const a=take.samples[j-stride+5],b=take.samples[j-stride+6]
        const c=take.samples[j+5],d=take.samples[j+6]
        angle+=2*Math.atan2(a*d-b*c,b*d+a*c)
      }
      expect(Math.abs(angle*roller.length*.5/distance-1)).toBeLessThan(.05)
      const hit=take.hits.find(h=>h.type==='impact' && [h.a,h.b].includes(row.id) && [h.a,h.b].includes(roller.id))!
      expect(hit.t).toBeGreaterThan(t)
      const note=take.hits.find(h=>h.type==='chime')!
      expect([note.a,note.b].sort()).toEqual([row.id,chime.id].sort())
      expect(note.t).toBeGreaterThan(hit.t)
      expect(note.impulse).toBeGreaterThan(.001)
      expect(take.hits.some(h=>h.type==='roll')).toBe(true)
      expect(cues(take).filter(c=>c.kind==='chime')).toHaveLength(1)
      expect(checkedTake(take,take.samples).hits).toEqual(take.hits)
    }
  })
  it('rests on level boards until a push, and falls when its centre clears the edge',async()=>{
    for(const hz of [60,240,960])for(const yaw of [0,.71])for(const h of [0,.073]){
      const shelf={...makePart('support','step'),length:.38,width:.224,height:h}
      const roller={...makePart('roller','log'),length:.054,mass:.112}
      roller.pos=[.184,h,-.012]
      const doc=empty(rotate(h?[shelf,roller]:[roller],[0,0,0],yaw))
      const take=await simulate(doc,hz)
      const first=take.samples.subarray(0,7)
      expect(take.samples.every((x,j)=>x===first[j%7])).toBe(true)
      expect(take.hits).toHaveLength(0)
      if(!h)continue
      roller.pos=[.199,h,-.012]
      const drop=await simulate(empty(rotate([shelf,roller],[0,0,0],yaw)),hz)
      expect(drop.samples.at(-6)).toBeLessThan(.031)
    }
  })
  it('breaks with the roller missing and restores every contact and pose on undo',async()=>{
    const e=build()
    const before=await simulate(e.doc)
    e.select(e.doc.parts[1].id)
    e.remove()
    expect((await simulate(e.doc)).hits.some(h=>h.type==='chime')).toBe(false)
    e.undo()
    const again=await simulate(e.doc)
    expect(again.hits).toEqual(before.hits)
    expect(Buffer.from(again.samples.buffer).equals(Buffer.from(before.samples.buffer))).toBe(true)
    const strike=before.hits.find(h=>h.type==='chime')!.t
    expect(strike).toBeCloseTo(242/240,6)
    for (const hz of [120,480,960]) {
      const finer=await simulate(e.doc,hz)
      expect(Math.abs(finer.hits.find(h=>h.type==='chime')!.t-strike)).toBeLessThan(.03)
    }
  })
  it('keeps the bar silent at rest and when striking only the wood or felt',async()=>{
    const bar=makePart('chime','c')
    const ball=makePart('marble','ball')
    ball.pos=[0,bar.height,0]
    const resting=await simulate(empty([ball,bar]))
    expect(resting.hits.some(h=>h.type==='chime')).toBe(false)
    const dropped=await simulate(empty([bar,{...ball,material:'steel',pos:[0,.16,0]}]))
    expect(cues(dropped).find(c=>c.kind==='chime')).toMatchObject({primary:'brass',secondary:'steel'})
    expect(dropped.hits.filter(h=>h.type==='chime').length).toBeGreaterThan(0)
    const short=makePart('weight','small')
    short.length=.004
    short.height=.003
    short.pos=[0,.019,0]
    const below=await simulate(empty([bar,short]))
    expect(below.hits.some(h=>h.type==='impact' && [h.a,h.b].includes(bar.id))).toBe(true)
    expect(below.hits.some(h=>h.type==='chime')).toBe(false)
  })
  it('tunes the actual contact and reference tap together and rejects fabricated strikes',async()=>{
    const d5=catalog.sample(catalog.choose('chime','d5'))
    const d6=catalog.sample(catalog.choose('chime','d6'))
    expect(barFrequency(d6)/barFrequency(d5)).toBeCloseTo(2,7)
    const take=await simulate(build().doc)
    const audition=auditionCue(take.machine.parts[3])!
    const live=cues(take).find(c=>c.kind==='chime')!
    expect(audition.pitch).toBe(live.pitch)
    expect(live.pitch).toBe(1)
    const signal=synthesize(live,48000)
    expect(signal.every(Number.isFinite)).toBe(true)
    const energy=(hz:number)=>{
      let x=0,y=0
      for(let i=2400;i<12000;i++){
        x+=Math.cos(i*2*Math.PI*hz/48000)*signal[i]
        y+=Math.sin(i*2*Math.PI*hz/48000)*signal[i]
      }
      return Math.hypot(x,y)
    }
    expect(energy(880)).toBeGreaterThan(energy(700)*10)
    const hits=take.hits.map(h=>h.type==='chime'?{...h,pos:[3,2,1]}:h)
    expect(()=>checkedTake({...take,hits},take.samples)).toThrow(/chime/)
    expect(()=>machineFrom(empty([{...d5,material:'glass'}]))).toThrow(/finish/)
    const reopened=await openFile(await takeFile(take))
    // The portable recording keeps preview frames. Exporting a film
    // of this kit also has the original dense track to choose from.
    const {solverSamples,...preview}=take
    expect(solverSamples).toHaveLength((take.duration*take.hz+1)*take.keys.length*7)
    expect(reopened).toEqual(preview)
    const link=await designLink(take.machine,'http://localhost:4173/')
    expect(await readLink(new URL(link).hash)).toEqual(take.machine)
  })
  it('does not change the document, selection, undo stack or draft while configuring or canceling',()=>{
    const doc=build().doc
    const e=new Editor(doc)
    e.select(e.doc.parts[0].id)
    const trial=new Insertion(catalog,doc,e.primary,[0,0,0],true)
    trial.search('cylinder')
    expect(trial.choice?.family).toBe('roller')
    expect(trial.plan?.problem).toContain('overlaps')
    expect(trial.ready).toBe(false)
    const previewId=trial.plan!.part.id
    trial.point({surface:[.42,0,.1]})
    expect(trial.ready).toBe(true)
    trial.configure(catalog.choose('roller','mini','red'))
    expect(trial.plan?.part.id).toBe(previewId)
    expect(trial.plan?.part).toMatchObject({length:.03,mass:.015,material:'red',pos:[.42,0,.1]})
    trial.point({outside:true})
    expect(trial.ready).toBe(false)
    trial.search('none here')
    expect(trial.plan).toBeUndefined()
    expect(e.doc).toBe(doc)
    expect(e.primary).toBe(doc.parts[0])
    expect(e.canUndo || e.hasChanges).toBe(false)
  })
})

it('keeps the physical gutter bed and ladder foot when replacing curved ramp geometry',async()=>{
  // These tags are also used by the straight ramp. A curved channel
  // substitutes a mesh only for the corresponding shapes on that ramp.
  const gutter={...makePart('gutter','trough'),pos:[-.18,0,0] as Part['pos']}
  const ladder={...makePart('ladder','ladder'),pos:[.18,0,0] as Part['pos']}
  const drop=(id:string,x:number):Part=>({
    ...makePart('marble',id),pos:[x,.087,0],length:.016,mass:.009,
  })
  const doc=empty([gutter,ladder,drop('water',-.18),drop('toy',.223)])
  expect(placementProblem(doc.parts)).toBeUndefined()
  const t=await simulate(machineFrom(doc))
  for(const [ball,prop] of [['water','trough'],['toy','ladder']]){
    expect(t.hits.some(h=>h.t<.15 && h.type==='impact' &&
      [h.a,h.b].includes(ball) && [h.a,h.b].includes(prop))).toBe(true)
  }
  const height=(key:string)=>t.samples[(10*t.keys.length+t.keys.indexOf(key+':0'))*7+1]
  expect(height('water')).toBeGreaterThan(.032)
  expect(height('toy')).toBeCloseTo(.017,3)
})
