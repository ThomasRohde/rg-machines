// Hardware regression for the animation budget. At quarter speed the
// stage show has over 4 GiB of animated geometry at 60 fps. Short seeks
// must give the same pictures as stepping over a worker boundary.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {workshop} from './catalog-browser.mjs'
import {sha256} from '../src/documents/archive.ts'
import {frameCount} from '../src/cinema/filmPlan.ts'
import {readMovie} from '../src/documents/movie.ts'
import {frameName} from '../renderer/arguments.ts'
import {valid} from '../renderer/job.ts'

const [root,step='record',...extra]=process.argv.slice(2)
if(!root||extra.length||!['record','workers','check'].includes(step))
  throw Error('node scripts/check-catalog-cache.mjs DIRECTORY [record | workers | check]')
const film=join(root,'slow.rgfilm')
if(step==='record'){
  assert(!existsSync(root),'Choose a fresh recording directory')
  mkdirSync(root,{recursive:true})
  await workshop('tests/catalog-export.ts',async page=>{
    await page.waitForFunction(()=>typeof window.record==='function')
    const [,download]=await Promise.all([
      page.evaluate(()=>window.record({slug:'curtain',film:true,speed:.25})),
      page.waitForEvent('download',{timeout:240000}),
    ])
    await download.saveAs(film)
    const bytes=readFileSync(film)
    const remix=await page.evaluate(data=>window.remix(data),bytes.toString('base64'))
    assert.equal(remix,await sha256((await readMovie(bytes)).mix),'Quarter-speed sound from saved poses')
  })
}
const {take,choices,mix}=await readMovie(readFileSync(film))
assert(mix&&choices.speed===.25&&choices.scenery&&take.fps===240)
const count=frameCount(take.duration,60,choices.speed)
console.log(take.machine.name,choices.speed,count,'frames')

const info=dir=>JSON.parse(readFileSync(join(dir,'summary.json'),'utf8'))
const report=(...args)=>JSON.parse(execFileSync(process.execPath,args,{encoding:'utf8',windowsHide:true}))
const proof=[]
if(step!=='record')for(const backend of ['rust','blender']){
  const out=join(root,backend),short=out+'-seek'
  const render=(dir,...flags)=>execFileSync(process.execPath,[
    'renderer/cli.ts','preview',film,'--backend',backend,'--device','optix','--out',dir,
    '--chronological','--width','512','--fps','60','--shutter','0','--samples',backend==='rust'?'16':'9',
    ...flags],{stdio:'inherit',windowsHide:true})
  if(step==='workers'&&!existsSync(join(out,'summary.json')))render(out)
  const {id,total,verified,stats,complete}=info(out)
  assert(complete&&total===count&&verified===count&&stats.completed===count)
  const cuts=stats.batchEnds
  assert(cuts.length>1&&cuts.at(-1)===count,'Expected a multi-batch render')
  assert(stats.order.every((v,i)=>v===i))
  const frames=[...new Set(cuts.slice(0,-1).flatMap(end=>
    Array.from({length:10},(_,i)=>end+i-5).filter(i=>i>=0&&i<count)))]
  if(step==='workers'){
    render(short,'--resume','--frames',frames.join(','))
    continue
  }
  assert.equal(info(short).id,id)
  const video=report('scripts/verify-render.mjs',film,out)
  const poses=report('scripts/check-projections.mjs',film,out,short)
  assert.equal(poses.frames,count+frames.length)
  const differences=[]
  for(const i of frames){
    assert(valid({id,out:short},i))
    const rgb=dir=>execFileSync(process.env.RG_FFMPEG||'ffmpeg',['-v','error',
      '-i',join(dir,'frames',frameName(i)+'.png'),'-f','rawvideo','-pix_fmt','rgb24','-'],{windowsHide:true})
    const a=rgb(out),b=rgb(short)
    assert.equal(a.length,512*288*3)
    assert.equal(b.length,a.length)
    let sum=0,peak=0
    for(let j=0;j<a.length;j++){
      const delta=Math.abs(a[j]-b[j])
      sum+=delta
      peak=Math.max(peak,delta)
    }
    const error=sum/a.length
    assert(error<.5&&peak<32,backend+' boundary mismatch at frame '+i)
    differences.push({i,error,peak})
  }
  console.log(backend,cuts,differences)
  proof.push({backend,cuts,differences,video,poses})
}
if(step==='check')writeFileSync(join(root,'comparison.json'),JSON.stringify(proof,null,2))
