import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { acousticDefaults, assertWave, cacheEntry, monitorMix, readSource, scoreFor, soundtrack, studioWorker } from '../renderer/audio'
import { parse } from '../renderer/arguments'
import { clipMix } from '../renderer/encode'
import { hash } from '../renderer/platform'
import { filmPlan, speeds, type Choices } from '../src/cinema/filmPlan'
import { checkedTake, takeFile } from '../src/documents/format'
import { makeFilm, readMovie, type Movie } from '../src/documents/movie'
import { makePart, bodies } from '../src/physics/layout'
import type { Machine } from '../src/model'

const active=new AbortController().signal
const defaults={...acousticDefaults}
const dry={...defaults,ambience:0,room:0}
const file='examples/Breakfast Bell.rgfilm'
const read=()=>readMovie(readFileSync(file))
let dir:string
beforeEach(()=>{
  dir=mkdtempSync(join(tmpdir(),'RG Studio test '))
  vi.stubEnv('RG_STUDIO_CACHE',dir)
  vi.spyOn(console,'log').mockImplementation(()=>{})
})
afterEach(()=>{
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  rmSync(dir,{recursive:true,force:true})
})

// A single recorded strike that falls between poses and (on some edits)
// between output samples. No solver or browser runs in these checks.
const onset=.392407
function take(fps:number){
  const ball=makePart('marble','ball')
  const machine:Machine={version:1,name:'Impulse',space:'table',parts:[ball],views:[],duration:1}
  const [body]=bodies(ball)
  const frame=[...body.pos,...body.rot]
  const samples=new Float32Array((fps+1)*7)
  for(let i=0;i<=fps;i++)samples.set(frame,i*7)
  return checkedTake({machine,duration:1,hz:Math.max(fps,119.5),fps,computeMs:0,keys:[body.key],
    hits:[{type:'impact',a:ball.id,b:'',pos:[0,0,0],impulse:.03,t:onset}]},samples)
}
async function fixture(fps=60,speed=1,camera:Choices['camera']='Director'){
  const t=take(fps)
  const plan=filmPlan(t,{camera,speed,scenery:true,muted:true},{eye:[.6,.4,1],target:[0,0,0],fov:48})
  return readMovie(new Uint8Array(await (await makeFilm(t,plan)).arrayBuffer()))
}

describe('Studio selection and the original file contract',()=>{
  it('only enables synthesis on request and rejects conflicting or invalid listening options',()=>{
    for(const action of ['render','preview','audio'])expect(parse([action,file])?.track).toBeUndefined()
    const audio=(...args:string[])=>parse(['audio',file,...args])!
    expect(audio('--compare','--at','3.011').listenAt).toBe(3.011)
    expect(audio('--soundtrack','studio').acoustics).toEqual(defaults)
    expect(audio('--soundtrack','studio','--room','0','--ambience','0').acoustics).toEqual(dry)
    for(const args of [['--status','--regenerate'],['--listen','--status'],['--compare','--listen'],
      ['--at','2'],['--room','2'],['--soundtrack','silent'],['--out','project.rgfilm'],
      ['--soundtrack','studio','--ambience','101'],['--soundtrack','studio','--room','0.5'],
      ['--soundtrack','studio','--environment','unknown']])expect(()=>audio(...args)).toThrow()
    expect(()=>parse(['preview',file,'--soundtrack','silent','--environment','room'])).toThrow()
    expect(()=>parse(['render',file,'--clip'])).toThrow()
  })

  it('exports the embedded bytes exactly, without changing the source or clobbering a file',async()=>{
    const source=hash(readFileSync(file)),movie=await read()
    const out=join(dir,'Original.wav')
    const result=await soundtrack(movie,'original',defaults,active,{out})
    expect(result.receipt.sha256).toBe(hash(movie.mix!))
    expect(readFileSync(out).equals(movie.mix!)).toBe(true)
    expect(result.receipt.lufs).toBeGreaterThan(-70)
    expect(hash(readFileSync(file))).toBe(source)
    writeFileSync(out,'user content')
    await expect(soundtrack(movie,'original',defaults,active,{out})).rejects.toThrow(/exists/)
    expect(readFileSync(out,'utf8')).toBe('user content')
    expect(hash(readFileSync(result.receipt.path!))).toBe(hash(movie.mix!))
    expect(readdirSync(dir).filter(n=>n.startsWith('.rg-wav-'))).toEqual([])
  })

  it('meters a stereo 1 kHz reference independently of the bundled example mix',async()=>{
    const movie=await read()
    const mix=Buffer.from(movie.mix!)
    for(let i=0;i<(mix.length-44)/4;i++){
      const sample=Math.round(3276.8*Math.sin(2*Math.PI*i/48))
      mix.writeInt16LE(sample,44+4*i)
      mix.writeInt16LE(sample,46+4*i)
    }
    const {receipt}=await soundtrack({...movie,mix},'original',defaults,active)
    expect(receipt.peak).toBeCloseTo(.1,4)
    expect(receipt.lufs).toBeCloseTo(-20,1)
  })

  it('opens muted films and valid legacy takes without inventing an embedded Original',async()=>{
    const raw=new Uint8Array(await (await takeFile(take(60))).arrayBuffer())
    for(const movie of [(await readSource(raw,true)).movie,await fixture()]){
      expect(movie.choices.muted).toBe(true)
      expect(movie.mix).toBeUndefined()
      await expect(soundtrack(movie,'original',defaults,active)).rejects.toThrow(/unavailable/i)
    }
    await expect(readSource(raw.subarray(0,20),true)).rejects.toThrow()
    const data=readFileSync(file)
    data[data.length-87]^=1
    await expect(readSource(data,true)).rejects.toThrow()
  })

  it('slices high-resolution tails on absolute boundaries for every output frame rate',async()=>{
    const movie=await read()
    for(const stride of [4,6]){
      const wave=Buffer.alloc(44+48000*stride*5)
      wave[34]=stride*4
      for(let i=0;i<5*48000;i++)wave.writeUInt32LE(i,44+i*stride)
      for(let fps=1;fps<=120;fps++){
        const start=Math.round((fps+1)*48000/fps)
        const end=Math.round((fps+3)*48000/fps)
        const clip=clipMix({...movie,mix:wave},fps+1,2,fps).mix!
        expect(clip.length).toBe(44+(end-start)*stride)
        expect(Buffer.from(clip.subarray(44)).equals(wave.subarray(44+start*stride,44+end*stride))).toBe(true)
        expect(new DataView(clip.buffer).getUint32(40,true)).toBe(clip.length-44)
      }
    }
  })

  it('keeps monitor attenuation, switching and seeks on one sample cursor',()=>{
    const test=(track:'studio'|'original',lufs:number)=>{
      const step=track==='studio'?3:2
      const wav=Buffer.alloc(44+2400*step*2)
      for(let i=0;i<2400;i++)for(let c=0;c<2;c++)wav.writeIntLE((i+c)*(step===3?-256:1),44+(2*i+c)*step,step)
      return {wav,receipt:{track,key:'x',path:null,cached:true,lufs,peak:.5}}
    }
    const a=test('original',-30),b=test('studio',-24)
    const mix=monitorMix(a,b,100)
    expect(mix.matched).toBe(true)
    expect(mix.block(480,'original').readInt16LE(479*4)).toBe(579)
    const cross=mix.block(480,'studio')
    expect(cross.readInt16LE(0)).toBeGreaterThan(570)
    expect(cross.readInt16LE(479*4)).toBe(Math.round(-1059*10**(-6/20)))
    expect(mix.block(480,'original').readInt16LE(479*4+2)).toBe(1540)
    expect(()=>mix.block(481,'studio')).toThrow()
    expect(()=>monitorMix(a,b,2400)).toThrow()
    expect(monitorMix(a,test('studio',-120),0).matched).toBe(false)
    expect(()=>monitorMix(a,undefined,0).block(12,'studio')).toThrow()
  })
})

// The web-only checkout has no Rust prerequisite. Set RG_REQUIRE_STUDIO=1
// on release validation so a missing binary fails before any worker checks.
describe.skipIf(!existsSync(studioWorker)&&!process.env.RG_REQUIRE_STUDIO)('offline Studio worker',()=>{
  it('distinguishes every acoustic input and ignores unrelated scenery and video quality',async()=>{
    const m=await read()
    const key=(movie:Movie=m,settings=defaults)=>cacheEntry(movie,'studio',settings).key
    const base=key()
    const other=structuredClone(m)
    other.choices.scenery=!other.choices.scenery
    other.take.machine.name='Renamed'
    other.take.computeMs+=1
    other.mix=undefined
    expect(key(other)).toBe(base)
    for(const args of [['--width','160'],['--samples','56'],['--fps','119'],['--shutter','0']]){
      expect(key(m,parse(['render',file,'--soundtrack','studio',...args])!.acoustics)).toBe(base)
    }
    expect(key(m,{...defaults,environment:'room'})).not.toBe(base)
    expect(key(m,{...defaults,room:15})).not.toBe(base)
    expect(key(m,{...defaults,ambience:0})).not.toBe(base)
    for(const change of [
      (v:Movie)=>v.take.hits[0].impulse+=.02,
      (v:Movie)=>v.shots[0].frames[0].eye[0]+=.001,
      (v:Movie)=>v.take.samples[7]+=.0001,
      (v:Movie)=>v.take.machine.parts[0].mass+=.001,
      (v:Movie)=>v.choices.camera='Wide',
      (v:Movie)=>v.choices.speed=.5,
      (v:Movie)=>v.seed++,
    ]){
      const adjusted=structuredClone(m)
      change(adjusted)
      expect(key(adjusted)).not.toBe(base)
    }
  })

  it('hits the recorded sample for all edit speeds, cameras and motion clock extremes',async()=>{
    const cameras=['Director','Wide','Free'] as const
    let i=0
    for(const fps of [1,24,59,60,120,240])for(const speed of speeds){
      const movie=await fixture(fps,speed,cameras[i++%cameras.length])
      const {wav,receipt}=await soundtrack(movie,'studio',dry,active)
      assertWave(wav!,Math.ceil(48000/speed),24)
      const pcm=wav!.subarray(44)
      const sample=Math.floor(pcm.findIndex(byte=>byte!==0)/6)
      expect(sample,[fps,speed].join('/')).toBe(Math.round(onset*48000/speed))
      expect(receipt.peak).toBeLessThan(.84)
      expect(scoreFor(movie,dry).fps).toBe(fps)
    }
  },90000)

  it('remaps the same physical strike to two exact attacks and gives each sound option its own mix',async()=>{
    const movie=await fixture()
    movie.timing={duration:4,sound:'Natural',spans:[
      {start:0,end:2,from:0,to:1},
      {start:2,end:3,from:1,to:1},
      {start:3,end:4,from:0,to:1},
    ]}
    const setup=movie.shots[0]
    movie.shots=[{...setup,end:3},{...setup,t:3,end:4}]
    const generate=async()=>{
      const output=await soundtrack(movie,'studio',dry,active)
      assertWave(output.wav!,4*48000,24)
      const pcm=output.wav!.subarray(44)
      for(const [from,expected] of [[0,2*onset],[3,3+onset]]){
        const first=pcm.subarray(from*48000*6).findIndex(byte=>byte!==0)
        expect(Math.floor(first/6)).toBe(Math.round((expected-from)*48000))
      }
      return output
    }
    const natural=await generate()
    movie.timing.sound='Physical'
    const physical=await generate()
    expect(physical.receipt.key).not.toBe(natural.receipt.key)
    expect(physical.receipt.sha256).not.toBe(natural.receipt.sha256)
  })

  it('retains the room across a seek and separates reverberation from air and dry silence',async()=>{
    const m=await fixture()
    const generate=async(settings:typeof defaults)=>(await soundtrack(m,'studio',settings,active)).wav!
    const direct=await generate(dry)
    const table=await generate({...dry,room:100})
    const room=await generate({...dry,room:100,environment:'room'})
    expect(new Set([hash(direct),hash(table),hash(room)]).size).toBe(3)
    const clip=clipMix({...m,mix:room},14,2,24).mix!
    expect(clip.subarray(44).some(b=>b!==0)).toBe(true)
    expect(Buffer.from(clip.subarray(44)).equals(room.subarray(44+28000*6,44+32000*6))).toBe(true)
    m.take.hits=[]
    expect((await generate({...dry,room:100})).subarray(44).every(b=>b===0)).toBe(true)
    expect((await generate({...dry,ambience:30})).subarray(44).some(b=>b!==0)).toBe(true)
  })

  it('recovers stale work and same-size corruption, respects cancellation and never falls back',async()=>{
    const movie=await read()
    const entry=cacheEntry(movie,'studio',defaults)
    const lookup=()=>soundtrack(movie,'studio',defaults,active,{status:true})
    expect((await lookup()).receipt.cached).toBe(false)
    expect(readdirSync(dir)).toEqual([])
    const abandoned=join(dir,'pending-123456')
    mkdirSync(abandoned)
    writeFileSync(join(abandoned,'score.json'),'interrupted')
    utimesSync(abandoned,0,0)
    const controller=new AbortController()
    await expect(soundtrack(movie,'studio',defaults,controller.signal,{
      report:e=>{if(e.event==='synthesis')controller.abort(Error('Cancelled by test'))},
    })).rejects.toThrow()
    expect(readdirSync(dir)).toEqual([])
    const first=await soundtrack(movie,'studio',defaults,active)
    expect(first.receipt.sha256).not.toBe(hash(movie.mix!))
    expect((await lookup()).receipt.cached).toBe(true)
    const damaged=readFileSync(entry.path)
    damaged[49]^=0x40
    writeFileSync(entry.path,damaged)
    expect((await lookup()).receipt.cached).toBe(false)
    const repaired=await soundtrack(movie,'studio',defaults,active)
    const forced=await soundtrack(movie,'studio',defaults,active,{regenerate:true})
    expect(repaired.receipt.sha256).toBe(first.receipt.sha256)
    expect(forced.receipt.sha256).toBe(first.receipt.sha256)
    movie.take.samples[10]=Number.NaN
    await expect(soundtrack(movie,'studio',defaults,active)).rejects.toThrow()
    expect(readdirSync(dir).sort()).toEqual([entry.key+'.json',entry.key+'.wav'])
  },20000)
})
