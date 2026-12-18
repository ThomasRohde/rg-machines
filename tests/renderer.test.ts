import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parse, rangeList, sequence, type Command } from '../renderer/arguments'
import { acquire, frameBatch, identity, schedule, valid, writeJson } from '../renderer/job'
import { hash, type Runtime } from '../renderer/platform'
import { readMovie } from '../src/documents/movie'

const sources=()=>readMovie(readFileSync('review/table.rgtake'))
const runtime:Runtime={
  info:{device:'OPTIX',name:'test GPU',build:'test',version:'5.2.5',blender:'blender'},
  textures:{materials:'test',hash:'maps',count:9}, versions:[],
}
const folders:string[]=[]
function folder() {
  const dir=mkdtempSync(join(tmpdir(),'RG job test '))
  folders.push(dir)
  return dir
}
afterEach(()=>{
  for (const dir of folders.splice(0)) rmSync(dir,{recursive:true,force:true})
})
function command(...options:string[]):Command {
  return parse(['render','a path with spaces.rgfilm',...options])!
}

describe('RG Render arguments and scheduling',()=>{
  it('uses zero-based contiguous ranges, once each, without changing output time',async()=>{
    const movie=await sources()
    const args=command('--frames','119,4-6,5-9,1','--fps','24')
    expect(sequence(args,movie)).toEqual({count:120,frames:[1,4,5,6,7,8,9,119]})
    expect(args.file).toMatch(/a path with spaces\.rgfilm$/)
    expect([args.settings.width,args.settings.height,args.settings.shutter]).toEqual([3840,2160,90])
    expect(command('--preset','cinema-hd').settings.width).toBe(1920)
    const slow=sequence(command('--fps','60'),{...movie,choices:{...movie.choices,speed:.25}})
    expect(slow.count).toBe(1200)
    const {order,warm}=schedule(slow.frames,movie,60)
    expect(warm).toBeGreaterThanOrEqual(3)
    expect(order.slice().sort((a,b)=>a-b)).toEqual(slow.frames)
    expect(new Set(order).size).toBe(1200)
  })
  it('schedules a directed film on its edit clock and keeps v1 stills on the take clock',async()=>{
    const movie=await sources()
    movie.timing={duration:121,sound:'Natural',spans:[
      {start:0,end:1,from:0,to:1},
      {start:1,end:117,from:1,to:1},
      {start:117,end:121,from:1,to:5},
    ]}
    const output=sequence(command('--fps','24'),movie)
    expect(output.count).toBe(121*24)
    expect(sequence(parse(['still','a.rgfilm','--at','120'])!,movie)).toEqual({count:1,frames:[0]})
    expect(()=>sequence(parse(['still','a.rgfilm','--at','122'])!,movie)).toThrow('film seconds')
    const {order,warm}=schedule(output.frames,movie,24)
    expect(order.slice(0,warm)).toContain(Math.round((116+movie.take.hits.find(h=>h.type==='bell')!.t)*24))
  })
  it('stages neighbours on sparse or resumed OptiX jobs without crossing a cut',()=>{
    const shots=[{t:0,end:.15},{t:.15,end:.242},{t:.242,end:.4}]
    const at=(...frames:number[])=>frameBatch(frames,.5,60,shots,true).exposures
    expect(at(18)).toEqual([18,19])
    expect(at(17)).toEqual([16,17])
    expect(at(29)).toEqual([28,29])
    expect(at(30)).toEqual([30,31])
    expect(at(22,0,47,21,30)).toEqual([0,1,20,21,22,23,30,31,46,47])
    expect(at(...Array.from({length:48},(_,i)=>47-i))).toEqual(Array.from({length:48},(_,i)=>i))
  })
  it('bounds the animation stream without dropping sparse frames or blending across cuts',()=>{
    const shots=[{t:0,end:.15},{t:.15,end:.242},{t:.242,end:.4}]
    const order=[0,38,19,30,1,2,18,17,16,15,7,9,47]
    const plan=(frames:number[],n:number)=>frameBatch(frames,.5,60,shots,true,n)
    for(let n=3;n<14;n++){
      const visited:number[]=[]
      while(visited.length<order.length){
        const {frames,exposures}=plan(order.slice(visited.length),n)
        expect(exposures!.length).toBeLessThanOrEqual(n)
        expect(frames.length).toBeGreaterThan(0)
        expect(exposures).toEqual(plan(frames,Infinity).exposures)
        visited.push(...frames)
      }
      expect(visited).toEqual(order)
    }
    expect(plan([18,19],2)).toEqual({frames:[18],exposures:[18,19]})
    expect(()=>plan([19],2)).toThrow('neighbours')
    expect(frameBatch(order,.5,60,shots,false,3)).toEqual({frames:[0,38,19],exposures:undefined})
  })
  it('keeps the production lens unless the photographer chooses an aperture',()=>{
    expect(command('--f-stop','5.6').settings).toEqual(command().settings)
    for(const action of ['preview','render','still'])for(const backend of ['rust','blender']){
      for(const stop of ['1.4','11','22.4','64']){
        const {settings}=parse([action,'x.rgfilm','--backend',backend,'--f-stop',stop])!
        expect(settings.fStop).toBe(Number(stop))
        expect(settings.exposure).toBe(0)
      }
    }
    for(const s of ['0','1.39','64.01','NaN','Infinity','']){
      expect(()=>command('--f-stop',s)).toThrow('Invalid --f-stop')
    }
    expect(()=>parse(['inspect','x.rgfilm','--f-stop','32'])).toThrow('does not apply')
  })
  it('rejects invalid input without starting a worker',async()=>{
    for (const range of ['','1-0','-1','1,2,','a','0.5','4-100']) {
      expect(()=>rangeList(range,100)).toThrow()
    }
    for (const pair of [['--shutter','361'],['--width','1919'],['--fps','0'],['--samples','NaN'],
      ['--device','invalid'],['--at','0'],['--preset','other']]) expect(()=>command(...pair)).toThrow()
    expect(()=>parse(['inspect'])).toThrow()
    expect(()=>parse(['doctor','file'])).toThrow()
    expect(parse(['--help'])).toBeUndefined()
    const movie=await sources()
    const still=parse(['still','file','--at','6'])!
    expect(()=>sequence(still,movie)).toThrow(/exceeds/)
  })
})

describe('Recovery is scoped to a matching job',()=>{
  it('lets the read-only verifier reject active, incomplete and mistimed output before calling FFmpeg',()=>{
    const file=join('review','table.rgtake')
    const info=identity(hash(readFileSync(file)),command('--fps','1'),runtime)
    const out=folder()
    const check=(input=file)=>{
      const result=spawnSync(process.execPath,['scripts/verify-render.mjs',input,out],
        {windowsHide:true,encoding:'utf8'})
      expect(result.status).toBe(1)
      return result.stderr
    }
    const job=acquire(out,true,info)
    try { expect(check()).toContain('Wait for the render') } finally { job.close() }
    const summary={id:info.id,source:info.spec.input,settings:info.spec.settings,total:5,verified:5,
      complete:true,films:[{file:'film.mp4'}]}
    writeJson(join(out,'summary.json'),summary)
    expect(check(join('review','corner.rgtake'))).toContain('Wrong job or input file')
    expect(check()).toContain('Missing or damaged image pair at frame 0')
    // Dummy bytes with matching digests are enough to exercise the receipt timing check.
    const expected={bytes:1,sha256:hash('x')}
    writeFileSync(join(out,'linear','000000.exr'),'x')
    writeFileSync(join(out,'frames','000000.png'),'x')
    const path=join(out,'receipts','000000.json')
    const receipt={id:info.id,index:0,time:.2,cut:0,png:expected,exr:expected}
    writeJson(path,receipt)
    expect(check()).toContain('Unexpected time or cut at frame 0')
    expect(JSON.parse(readFileSync(path,'utf8'))).toEqual(receipt)
  })
  it('identifies inputs, maps, look, device and render settings independent of range',()=>{
    const original=identity('take',command(),runtime)
    expect(identity('take',command('--resume','--frames','30'),runtime)).toEqual(original)
    expect(identity('other',command(),runtime).id).not.toBe(original.id)
    expect(identity('take',command('--exposure','1'),runtime).id).not.toBe(original.id)
    expect(identity('take',command('--fps','60'),runtime).id).not.toBe(original.id)
    expect(identity('take',command(),{...runtime,textures:{...runtime.textures,hash:'changed'}}).id).not.toBe(original.id)
    expect(identity('take',command(),{...runtime,info:{...runtime.info,build:'new'}}).id).not.toBe(original.id)
  })
  it('preserves unrelated files, locks out concurrent jobs and detects same-size corruption',()=>{
    const dir=folder(), occupied=folder()
    const info=identity('take',command(),runtime)
    writeFileSync(join(occupied,'unrelated'),'keep')
    expect(()=>acquire(occupied,true,info)).toThrow(/unrelated/)
    const job=acquire(dir,true,info)
    try {
      expect(()=>acquire(dir,true,info)).toThrow(/running/)
      expect(valid(job,0)).toBe(false)
      const png=join(dir,'frames','000000.png')
      writeFileSync(png,'png')
      writeFileSync(join(dir,'linear','000000.exr'),'exr')
      writeJson(join(dir,'receipts','000000.json'),{id:job.id,index:0,
        png:{bytes:3,sha256:hash('png')},exr:{bytes:3,sha256:hash('exr')}})
      expect(valid(job,0)).toBe(true)
      writeFileSync(png,'bad')
      expect(valid(job,0)).toBe(false)
      writeFileSync(join(dir,'keep.txt'),'still here')
    } finally { job.close() }
    expect(()=>acquire(dir,false,info)).toThrow(/exists/)
    expect(()=>acquire(dir,true,identity('other',command(),runtime))).toThrow(/mismatch/)
    acquire(dir,true,info).close()
    expect(readFileSync(join(dir,'keep.txt'),'utf8')).toBe('still here')
  })
})
