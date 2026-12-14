/** Destructive cases touch only new test frames in an exclusively created directory.
 * Run with pinned Node after setup, on an otherwise idle RTX GPU. */
import assert from 'node:assert/strict'
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {presets} from '../renderer/native-options.ts'
import {parse,frameName} from '../renderer/arguments.ts'
import {verifyUncontended} from '../renderer/benchmark.ts'
import {execute} from '../renderer/cli.ts'
import {hash,capture,ffmpeg} from '../renderer/platform.ts'

const [input,path,cycles]=process.argv.slice(2)
if (!path || !input) throw Error('node scripts/verify-native.mjs "Breakfast Bell.rgfilm" FRESH_DIRECTORY')
const source=hash(readFileSync(input))
assert.equal(source,'591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19')
const root=resolve(path)
verifyUncontended()
mkdirSync(root,{recursive:false})
const results={source,tests:[]}
const done=(test,detail={})=>{
  results.tests.push({test,...detail})
  writeFileSync(join(root,'checks.json'),JSON.stringify(results,null,2))
  console.log('PASS',test)
}
const receipt=(dir,index)=>join(root,dir,'receipts',frameName(index)+'.json')
const record=(dir,index)=>JSON.parse(readFileSync(receipt(dir,index)))
const compare=(i,a,b)=>{
  const raw=(dir)=>capture(ffmpeg,['-v','error','-i',join(root,dir,'linear',frameName(i)+'.exr'),
    '-pix_fmt','gbrpf32le','-f','rawvideo','-'],16*1024*1024)
  assert.equal(record(a,i).png.sha256,record(b,i).png.sha256,'Display changed on seek for '+i)
  assert.equal(hash(raw(a)),hash(raw(b)),'Linear image changed on seek for '+i)
}
function run(dir,frames,extra=[],signal=new AbortController().signal) {
  verifyUncontended()
  const args=parse(['render',input,'--backend','rust','--mode','production','--width','640',
    '--out',join(root,dir),'--frames',frames,...extra])
  return execute(args,signal)
}
const abort=new AbortController()
const reason=Error('Expected test interruption after first accepted pair')
const watcher=setInterval(()=>{
  if (existsSync(receipt('cancel',14))) abort.abort(reason)
},30)
try {
  await assert.rejects(run('cancel','14-26',[],abort.signal),err=>err===reason)
} finally { clearInterval(watcher) }
assert(!readdirSync(join(root,'cancel')).some(x=>x.startsWith('.stage-')||x==='.rg-render.lock'))
const previous=record('cancel',14)
const recovery=await run('cancel','14-26',['--resume'])
assert(recovery.verified===13 && recovery.stats.completed<13 && recovery.stats.completed>0)
assert.deepEqual(record('cancel',14),previous)
done('Interrupted job cleaned up and preserved all valid pairs',{rendered:recovery.stats.completed})

const initial=await run('seek','56')
const more=await run('seek','14,41,50',['--resume'])
assert.equal(initial.id,more.id)
assert.deepEqual(more.stats.order,[14,41,50])
compare(14,'seek','cancel')
done('Out-of-order frames reproduced the same pixels')

const keep=record('seek',41)
const before=record('seek',56)
for (const [dir,ext] of [['frames','png'],['linear','exr']]) {
  const damaged=join(root,'seek',dir,'000056.'+ext)
  const bytes=readFileSync(damaged)
  bytes[Math.floor(bytes.length/2)]^=1
  writeFileSync(damaged,bytes)
  const fixed=await run('seek','14,41,50,56',['--resume'])
  assert.deepEqual(fixed.stats.order,[56])
  assert.deepEqual(record('seek',41),keep)
  assert.equal(record('seek',56).png.sha256,before.png.sha256)
  assert.equal(record('seek',56).exr.sha256,before.exr.sha256)
  done('Same-size corruption repaired for '+ext)
}
const cache=await run('seek','14,41,50,56',['--resume'])
assert.equal(cache.stats,undefined)
assert.equal(cache.verified,4)
done('All cached pairs verified and skipped')
await assert.rejects(run('seek','41',['--resume','--shutter','45']),/Job mismatch/)
await assert.rejects(run('seek','41',['--resume','--samples','4']),/Job mismatch/)
await assert.rejects(run('seek','41',['--resume','--experiment','fixed']),/Job mismatch/)
assert.deepEqual(record('seek',41),keep)
done('Changed shutter, budget and experiment rejected')

if(cycles){
  // Copy only the identity of a genuine Cycles run. Its data and the
  // original benchmark directory are never targeted by recovery checks.
  const sourceJob=readFileSync(join(cycles,'job.json'))
  const {id,spec}=JSON.parse(sourceJob)
  assert.equal(id,hash(JSON.stringify(spec)))
  assert.equal(spec.input,source)
  assert.equal(spec.backend,'blender')
  const target=join(root,'opposite')
  mkdirSync(target)
  writeFileSync(join(target,'job.json'),sourceJob)
  const {width,samples,rate,exposure,shutter,threshold,preset}=spec.settings
  const args=parse(['render',input,'--backend','rust','--out',target,'--resume','--frames','41',
    '--width',String(width),'--samples',String(samples),'--fps',String(rate),'--preset',preset,
    '--threshold',String(threshold),'--exposure',String(exposure),'--shutter',String(shutter)])
  await assert.rejects(execute(args,new AbortController().signal),/Job mismatch/)
  assert.deepEqual(readdirSync(target),['job.json'])
  assert.deepEqual(readFileSync(join(target,'job.json')),sourceJob)
  done('Real Blender job rejected by Rust at the same dimensions, exposure, shutter and sample settings')
}

const atlas=['--experiment','irradiance']
await run('temporal','37-41,44-47,53-56',atlas)
const target=[38,39,41,46,54,56]
for (const i of target.slice().reverse()) {
  await run('isolated-'+i,String(i),atlas)
  compare(i,'temporal','isolated-'+i)
  const {gpu:{reuse},cut}=record('temporal',i)
  const interval=cut<1?[0,38]:cut<1.8?[39,45]:cut<2?[46,53]:[54,119]
  assert(reuse.frames.every(j=>j>=interval[0]&&j<=interval[1]),'Mixed history across cut')
  done('Exact seek with irradiance '+i,{...reuse,cut})
}
// The GPU filter is independent of request order. Warm-up may trace a
// neighbour that was never requested, but must never write its receipt.
const motion=['--experiment','temporal','--samples','32','--denoiser','oidn']
const span=await run('window','35-57',motion)
const list=(first,last)=>Array.from({length:last-first+1},(_,i)=>i+first)
assert.deepEqual(span.stats.order,list(35,57))
const cost=[], coverage=[]
for (const i of span.stats.order) {
  const {gpu:{temporal:t}}=record('window',i)
  const [first,last]=i<39?[0,38]:i<46?[39,45]:i<54?[46,53]:[54,119]
  const expected=[i,...[i-1,i+1].filter(j=>first<=j&&j<=last)]
  assert.deepEqual(t.frames,expected,'Wrong warm-up on frame '+i)
  assert(t.coverage>=0&&t.coverage<=1)
  assert(t.generated.every(k=>expected.includes(k)))
  assert(t.filter>0&&t.correspondence>0)
  cost.push(...t.generated)
  coverage.push(t.coverage)
}
assert(coverage.some(v=>v>0),'GPU motion filter rejected everything')
assert.deepEqual(cost.toSorted((a,b)=>a-b),list(34,58))
assert.equal(readdirSync(join(root,'window','receipts')).length,23)
done('GPU window stayed within shots, each required exposure traced once',
  {generated:cost,outputs:23,meanCoverage:coverage.reduce((a,b)=>a+b)/coverage.length})
for(const i of target.toReversed()){
  const dir='single-window-'+i
  await run(dir,String(i),motion)
  compare(i,'window',dir)
  const {gpu:{temporal:t}}=record(dir,i)
  assert.deepEqual(t.generated,t.frames)
  assert.equal(readdirSync(join(root,dir,'receipts')).length,1)
  assert.equal(t.coverage,record('window',i).gpu.temporal.coverage)
  done('Exact GPU motion seek '+i,t)
}
await assert.rejects(run('window','41',['--resume','--experiment','spread',
  '--samples','32','--denoiser','oidn']),/Job mismatch/)
done('Temporal and independent exposure jobs are distinct')
// Run the actual shipping modes. Include the first and last frame, all
// three cuts, and a multi-launch sample count that the denoiser cannot hide.
for(const [mode,preset] of Object.entries(presets)){
  const fetch=(folder,index)=>record(mode+'-'+folder,index)
  const render=async(folder,range,options=[])=>{
    verifyUncontended()
    const base=['--backend','rust','--mode',mode,'--width','320','--out',join(root,mode+'-'+folder)]
    const args=range===null?parse(['still',input,'--at','0.5',...base,...options]):
      parse(['render',input,'--frames',range,...base,...options])
    const result=await execute(args,new AbortController().signal)
    assert.equal(result.verified,result.stats.completed)
    const startup=result.stats.readyEvent.startup
    assert.match(startup.transportSha256,/^[a-f0-9]{64}$/)
    if(folder!=='span')assert.equal(startup.transportSha256,delivery.transportSha256)
    const limit=['fixed','uniform','normal'].includes(folder)?0:preset.solar
    assert.equal(startup.solarSamples,limit)
    if(limit)assert.match(startup.solarSha256,/^[a-f0-9]{64}$/)
    if(limit>2048)assert.deepEqual(startup.solarFocus,{pilot:32,base:128})
    else assert.equal(startup.solarFocus,undefined)
    assert.equal(startup.historyMask,startup.temporal?preset.mask:undefined)
    return startup
  }
  const delivery=await render('span','0-1,13-15,37-40,44-47,52-55,118-119')
  assert.equal(delivery.temporal,preset.temporal)
  assert(delivery.compact)
  const cuts=[[0,38],[39,45],[46,53],[54,119]]
  const generated=[],requested=[0,1,13,14,15,...list(37,40),...list(44,47),...list(52,55),118,119]
  for(const frame of requested){
    const {gpu}=fetch('span',frame)
    assert(gpu.distribution.maximum<=preset.cap && gpu.distribution.minimum>0)
    if(preset.solar){
      const {pixels,focused,cameraSamples,pilotBatches,seconds}=gpu.solar
      assert(0<=focused && focused<=pixels && seconds<=gpu.trace)
      if(preset.solar>2048){
        assert.equal(cameraSamples,pixels*32+128*(pixels-focused)+preset.solar*focused)
        assert.equal(pilotBatches>0,pixels>0)
      }else{
        assert.equal(cameraSamples,pixels*preset.solar)
        assert.equal(focused+pilotBatches,0)
      }
    }
    if(preset.temporal){
      const [a,b]=cuts.find(([a,b])=>frame>=a&&frame<=b)
      assert.deepEqual(gpu.temporal.frames,[frame,...[frame-1,frame+1].filter(i=>i>=a&&i<=b)])
      assert.deepEqual(gpu.temporal.operations,gpu.temporal.generated.map(()=>'build'))
      generated.push(...gpu.temporal.generated)
    }else assert(!gpu.temporal)
  }
  if(preset.temporal){
    const expected=new Set(requested.flatMap(i=>fetch('span',i).gpu.temporal.frames))
    assert.deepEqual(generated.toSorted((a,b)=>a-b),[...expected].sort((a,b)=>a-b))
  }
  for(const i of [119,54,46,39,38,14,0]){
    const folder='seek-'+i
    await render(folder,String(i))
    compare(i,mode+'-span',mode+'-'+folder)
    assert.equal(fetch('span',i).exr.sha256,fetch(folder,i).exr.sha256)
    assert.equal(readdirSync(join(root,mode+'-'+folder,'receipts')).length,1)
  }
  const fixed=await render('fixed','14',['--experiment','fixed','--samples','19','--denoiser','off'])
  assert(!fixed.temporal && !fetch('fixed',14).gpu.solar)
  const {minimum,maximum,mean}=fetch('fixed',14).gpu.distribution
  assert.deepEqual([minimum,maximum,mean],[19,19,19])
  const uniform=await render('uniform','14',['--experiment','uniform','--samples','19','--threshold','1'])
  assert(!uniform.temporal && !fetch('uniform',14).gpu.solar)
  const {distribution:s}=fetch('uniform',14).gpu
  assert(s.maximum<=19&&s.minimum>0&&s.mean<19)
  for(const [name,opts] of [
    ['independent',['--experiment','independent']],['off',['--denoiser','off']],
    ['raw',['--experiment','no-denoise']],['normal',['--diagnostic','normal']],
  ])assert(!(await render(name,'14',opts)).temporal)
  compare(14,mode+'-raw',mode+'-off')
  assert(!(await render('still',null)).temporal)
  done('Delivery on cuts, endpoints, seeks and sample controls · '+mode,
    {preset,outputs:requested.length,generated,transport:delivery.transportSha256})
}
verifyUncontended()
done('No background renderer left behind')
