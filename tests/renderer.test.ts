import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parse, rangeList, sequence, type Command } from '../renderer/arguments'
import { acquire, identity, schedule, valid, writeJson } from '../renderer/job'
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
