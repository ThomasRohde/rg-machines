import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { compileScene } from '../../renderer/scene'
import { direct } from '../cinema/director'
import { aspect, filmPlan, frameCount, viewAt, type Choices } from '../cinema/filmPlan'
import { cues } from '../cinema/voices'
import { filmKinds, filmIssue } from './filmSupport'
import { kinds, materials, type Take, type View } from '../model'
import { breakfast, room } from '../physics/examples'
import { bodies, makePart } from '../physics/layout'
import { simulate } from '../physics/simulate'
import { establish } from '../viewport/views'
import { sha256, unzip, utf8, zip, type Bytes, type Member } from './archive'
import { filmPoses, libraryTake, openFile, takeFile } from './format'
import { makeFilm, readMovie } from './movie'
import { allocateSolverTrack } from './recording'
import { pcm16 } from './wav'

const settings: Choices = {camera:'Director',speed:1,scenery:true,muted:true}
const bytes = async (blob:Blob)=>new Uint8Array(await blob.arrayBuffer())
const buffer = (samples:Float32Array)=>Buffer.from(samples.buffer,samples.byteOffset,samples.byteLength)
const source = (id:string)=>readFileSync('review/'+id+'.rgtake')
const quiet = (length:number)=>pcm16({sampleRate:48000, numberOfChannels:2,length,
  getChannelData:()=>new Float32Array(length)})

describe('The solver, preview and film clocks',()=>{
  for (const [id,build] of [['table',breakfast],['room',room]] as const) {
    it(id+' keeps every fourth solver pose and the original events byte-for-byte',async()=>{
      const preview=await simulate(build())
      const original=await openFile(new Blob([source(id)]))
      if (!('samples' in original)) throw Error('Expected a take')
      expect(preview.fps).toBe(60)
      expect(buffer(preview.samples).equals(buffer(original.samples))).toBe(true)
      expect(preview.hits).toEqual(original.hits)
      const plan=filmPlan(preview,settings)
      const movie=await readMovie(await bytes(await makeFilm(preview,plan)))
      const {take,shots}=movie
      expect(movie.previewHz).toBe(60)
      expect(take.fps).toBe(240)
      expect(take.hits).toEqual(original.hits)
      expect(take.keys).toEqual(original.keys)
      const stride=original.keys.length*28
      const dense=buffer(take.samples), coarse=buffer(preview.samples)
      for (let i=0;i<coarse.length;i+=stride) {
        expect(dense.subarray(4*i,4*i+stride).equals(coarse.subarray(i,i+stride))).toBe(true)
      }
      for (const shot of shots) {
        for (const t of [shot.t, (shot.t+shot.end)/2, shot.end-1e-8, shot.end]) {
          expect(viewAt(shots,t)).toEqual(direct(preview,t,aspect))
        }
      }
      const ordinary=await readMovie(await bytes(await takeFile(preview)))
      expect(ordinary.take.fps).toBe(60)
      expect(ordinary.take.solverSamples).toBeUndefined()
      expect(ordinary.warnings.join(' ')).toContain('60 Hz')
      expect(libraryTake(preview).solverSamples).toBe(preview.solverSamples)
      if (id==='room') {
        const tt=2018/240, k=take.keys.indexOf('marble:0')*7
        const n=take.keys.length*7
        const distance=Math.hypot(...[0,1,2].map(a=>take.samples[2018*n+k+a]-
          (preview.samples[504*n+k+a]+preview.samples[505*n+k+a])/2))
        expect(1000*distance).toBeCloseTo(14.811,2)
        expect(take.hits.some(h=>h.t===tt && h.b==='return')).toBe(true)
        const edit=viewAt(shots,23.8167)
        expect(edit).toEqual(direct(preview,23.8167,aspect))
        // Compare every key. An arbitrary minimum discrepancy between
        // independently planned 60 Hz and 240 Hz cameras rewards instability.
        expect(shots).toEqual(plan.shots)
        expect(shots).not.toEqual(filmPlan(take,settings).shots)
        expect(frameCount(take.duration,24,1)).toBe(648)
        expect(frameCount(take.duration,24,.25)).toBe(2592)
      }
    },30000)
  }
  it('preflights size, preserves older/oversized previews, and rejects mixed runs',async()=>{
    expect(allocateSolverTrack(60,3600,60,240,512*7)).toBeUndefined()
    expect(allocateSolverTrack(1.007,60,60,240,7)).toBeUndefined()
    const preview=await simulate(breakfast(),240,false)
    expect(preview.solverSamples).toBeUndefined()
    const movie=await readMovie(await bytes(await makeFilm(preview,filmPlan(preview,settings))))
    expect(movie.take.fps).toBe(60)
    expect(movie.warnings[0]).toContain('60 Hz')
    const recorded=await simulate(breakfast())
    recorded.solverSamples![recorded.keys.length*7*4]+=.01
    expect(()=>filmPoses(recorded)).toThrow('disagree')
    expect(()=>libraryTake(recorded)).toThrow('disagree')
    expect(frameCount(1.01,24,1)).toBe(25)
  })
  it('saves stationary Wide and Free at the selected speed, a sample-aligned mix and no artificial bell',async()=>{
    const machine=breakfast()
    machine.parts=machine.parts.filter(p=>p.kind!=='lever')
    const preview=await simulate(machine)
    const free:View={eye:[1,2,3],target:[0,.09,.04],fov:33}
    for (const camera of ['Wide','Free'] as const) {
      const view=camera==='Free' ? free : establish(machine,aspect,true)
      const plan=filmPlan(preview,{...settings,camera,speed:.25,scenery:false,muted:false},view)
      const mix=quiet(48000*preview.duration*4)
      const movie=await readMovie(await bytes(await makeFilm(preview,plan,mix)))
      expect(movie.choices).toEqual({camera,speed:.25,scenery:false,muted:false})
      expect(movie.shots).toHaveLength(1)
      expect(viewAt(movie.shots,3)).toEqual(view)
      expect(movie.mix?.length).toBe(mix.length)
      expect(cues(movie.take).some(c=>c.kind==='bell')).toBe(false)
    }
  })
})

describe('Versioned data only',()=>{
  it('preserves every moving binding, material and local pivot for all eight part kinds',async()=>{
    const machine=breakfast()
    machine.parts=filmKinds.map((kind,i)=>({...makePart(kind,'test'+i),material:materials[i],pos:[i*.13,0,0]}))
    const preview=await simulate(machine)
    const scene=compileScene(preview)
    expect(new Set(scene.objects.map(o=>o.kind))).toEqual(new Set(filmKinds))
    expect(new Set(scene.objects.map(o=>o.material))).toEqual(new Set(materials))
    expect(scene.objects.filter(o=>o.index!==undefined).map(o=>o.key)).toEqual(preview.keys)
    expect(scene.objects.map(o=>o.pos)).toEqual(machine.parts.flatMap(p=>bodies(p).map(b=>b.pos)))
    expect(scene.objects.find(o=>o.kind==='weight')?.profiles.length).toBeGreaterThan(1)
    expect(scene.objects.find(o=>o.kind==='domino')?.dots).toEqual([[0,8],[0,4,8]])
    expect(scene.objects.find(o=>o.kind==='ramp')?.track?.path.length).toBeGreaterThan(2)
    const corner=await readMovie(source('corner'))
    expect(corner.choices.muted).toBe(true)
    expect(compileScene(corner.take).objects.length).toBeGreaterThan(0)
  })
  it('rejects bad names, CRCs, directories, lengths, missing hashes and trailing data',async()=>{
    const take=await simulate(breakfast())
    const input=await bytes(await makeFilm(take,filmPlan(take,settings)))
    const files=unzip(input)
    expect([...files.keys()]).toEqual(['manifest.json','take.rgtake','shots.json'])
    for (const byte of [0,6,8,18,30,55,input.length-23,input.length-1]) {
      const data=input.slice()
      data[byte]^=1
      await expect(readMovie(data)).rejects.toThrow()
    }
    const traversal=input.slice()
    traversal.set(utf8.encode('../evil.json'),30)
    await expect(readMovie(traversal)).rejects.toThrow('entry')
    await expect(readMovie(input.slice(0,-1))).rejects.toThrow()
    await expect(readMovie(new Uint8Array([...input,0]))).rejects.toThrow()
    files.get('shots.json')![5]^=1
    await expect(readMovie(await bytes(zip(files)))).rejects.toThrow('SHA-256')
  })
  it('validates structure, clocks, lens, audio and poses even with matching checksums',async()=>{
    const take=await simulate(breakfast())
    const plan=filmPlan(take,{...settings,muted:false})
    const data=await bytes(await makeFilm(take,plan,quiet(48000*take.duration)))
    async function changed(name:Member, change:(source:Bytes)=>Bytes) {
      const files=unzip(data.slice())
      const modified=change(files.get(name)!)
      files.set(name,modified)
      if (name!=='manifest.json') {
        const meta=JSON.parse(new TextDecoder().decode(files.get('manifest.json')))
        meta.sha256[name]=await sha256(modified)
        files.set('manifest.json',utf8.encode(JSON.stringify(meta)))
      }
      return readMovie(await bytes(zip(files)))
    }
    const json=(obj:unknown)=>utf8.encode(JSON.stringify(obj))
    for (const bad of [{version:2},{geometry:7},{look:'other'},{speed:0},{seed:-1},{muted:true},
      {camera:'exec'},{duration:70},{previewHz:30},{sha256:{}},{path:'x'}]) {
      await expect(changed('manifest.json',b=>json({...JSON.parse(new TextDecoder().decode(b)),...bad}))).rejects.toThrow()
    }
    for (const bad of [{end:0},{t:.03},{fov:1},{frames:[]},
      {frames:[{eye:[0,0,0],target:[0,0,0],focus:1}]},
      {frames:[{eye:[1,0,0],target:[0,0,0],focus:Infinity}]}]) {
      await expect(changed('shots.json',()=>json([{...plan.shots[0],...bad},...plan.shots.slice(1)]))).rejects.toThrow()
    }
    await expect(changed('mix.wav',b=>b.slice(0,-4))).rejects.toThrow('48 kHz')
    await expect(changed('mix.wav',b=>{b[24]=0;return b})).rejects.toThrow('48 kHz')
    const broken:Take={...take,samples:take.samples.slice()}
    broken.samples[17]=NaN
    const invalid=await bytes(await takeFile(broken))
    await expect(changed('take.rgtake',()=>invalid)).rejects.toThrow('frame data')
    await expect(makeFilm(take,plan)).rejects.toThrow('mute')
  })
})

describe('RG Film v1 compatibility',()=>{
  for (const name of ['Breakfast Bell','Across the Room']) {
    it('replays the archived '+name+' cameras without replanning',async()=>{
      const file = readFileSync('examples/'+name+'.rgfilm')
      const saved = JSON.parse(new TextDecoder().decode(unzip(file).get('shots.json')!))
      const {shots} = await readMovie(file)
      expect(shots).toEqual(saved)
      for (const shot of shots) {
        const {t,end,fov,frames} = shot
        const {eye,target} = frames[0]
        expect(viewAt(shots,t)).toEqual({eye,target,fov})
        if (frames.length < 2) continue
        // The first half-key uses the old file's own sampling density.
        const view = viewAt(shots,t+(end-t)/(2*(frames.length-1)))
        for (const axis of [0,1,2]) {
          expect(view.eye[axis]).toBeCloseTo((eye[axis]+frames[1].eye[axis])/2,10)
          expect(view.target[axis]).toBeCloseTo((target[axis]+frames[1].target[axis])/2,10)
        }
      }
    })
  }

  it('only admits the original eight kinds, including switchback rails',async()=>{
    const take=await simulate(breakfast())
    expect(filmKinds).toEqual(['marble','ramp','domino','lever','weight','pendulum','bell','support'])
    for(const kind of kinds) {
      const part=makePart(kind,'probe')
      part.name='My custom part'
      const issue=filmIssue({...take,machine:{...take.machine,parts:[part]}})
      if(filmKinds.includes(kind)) expect(issue).toBe('')
      else expect(issue).toContain(part.name)
    }
    const ramp=take.machine.parts.find(p=>p.kind==='ramp')!
    ramp.profile='switchback'
    expect(filmIssue(take)).toBe('')
    ramp.profile='straight'
    ramp.bend=0
    expect(filmIssue(take)).toContain(ramp.name)
    expect(()=>compileScene(take)).toThrow(/ramp profile/)
    await expect(makeFilm(take,filmPlan(take,settings))).rejects.toThrow(/ramp profile/)
  })

  it('rejects unsupported metadata even when the ordinary take reader normalizes it',async()=>{
    const take=await simulate(breakfast())
    take.machine.parts[0].tune={extra:1}
    const file=await takeFile(take)
    expect(await openFile(file)).toHaveProperty('samples')
    await expect(readMovie(await bytes(file))).rejects.toThrow(/mechanism settings/)
  })
})
