/** Destructive cases touch only new test frames in an exclusively created directory.
 * Run with pinned Node after setup, on an otherwise idle RTX GPU. */
import assert from 'node:assert/strict'
import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {parse,frameName} from '../renderer/arguments.ts'
import {verifyUncontended} from '../renderer/benchmark.ts'
import {execute} from '../renderer/cli.ts'
import {hash,capture,ffmpeg} from '../renderer/platform.ts'

const [input,path]=process.argv.slice(2)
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
verifyUncontended()
done('No background renderer left behind')
