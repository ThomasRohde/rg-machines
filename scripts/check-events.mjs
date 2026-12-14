// Exercise still seeks between the benchmark's 24 Hz output samples.
// With no flag print the schedule. --verify uses only the completed receipts.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, statSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {MAX_FILM} from '../src/documents/archive.ts'
import {readMovie} from '../src/documents/movie.ts'
import {parse} from '../renderer/arguments.ts'
import {verifyUncontended} from '../renderer/benchmark.ts'
import {execute} from '../renderer/cli.ts'
import {estimate, spaceCheck, writeJson} from '../renderer/job.ts'
import {hash} from '../renderer/platform.ts'

const [directory,action,...extra]=process.argv.slice(2)
if (!directory || extra.length || ![undefined,'--run','--resume','--verify'].includes(action))
  throw Error('node scripts/check-events.mjs BENCHMARK_ROOT [--run | --resume | --verify]')
const root=resolve(directory), target=join(root,'checks','events')
const keys=['blender','cinematic','production']
const tests=[]
for (const name of ['Breakfast Bell','Across the Room','Return landing 0.25x']) {
  const film=join(root,'inputs',name+'.rgfilm')
  assert(statSync(film).size<=MAX_FILM)
  const bytes=readFileSync(film), source=hash(bytes)
  const {take,shots,choices:{speed}}=await readMovie(bytes)
  const add=(slug,title,time,shutter=0)=>{
    assert(time>0 && time<take.duration && Math.abs(time*24/speed-Math.round(time*24/speed))>1e-5)
    const cut=shots.findLast(s=>time>=s.t).t
    tests.push({name,source,slug,title,time,cut,shutter,speed})
  }
  if (name==='Breakfast Bell') {
    add('strike','Striker meets bell',take.hits.find(h=>h.type==='bell').t)
  } else {
    const t=take.hits.find(h=>h.type==='impact' && h.b==='return' && h.t===2018/240).t
    const slow=speed===.25
    add(slow?'slow':'return','Return at '+speed+'×',t)
    add(slow?'slow-blur':'return-blur','Moving return at '+speed+'×',t,90)
    if (!slow) {
      const after=23.8167
      const cut=shots.findLast(s=>s.t<=after)
      // Accept both the original edit and the earlier match on the roll.
      const transfer=take.hits.find(h=>h.type==='impact' && [h.a,h.b].includes('row1'))
      assert(cut.label==='Dominoes' && cut.t<after && after<transfer.t && transfer.t<cut.end)
      add('before','Before the cut',cut.t-1/24000,90)
      add('boundary','At the cut',cut.t,90)
      add('camera','After the cut',after)
    }
  }
}
assert.equal(new Set(tests.map(t=>t.slug)).size,8)
console.table(tests.map(({source,...event})=>event))
let reserved=0

const controller=new AbortController()
process.once('SIGINT',()=>controller.abort(Error('Interrupted')))
process.once('SIGTERM',()=>controller.abort(Error('Interrupted')))
if (action==='--run') {
  mkdirSync(join(root,'checks'),{recursive:true})
  mkdirSync(target)
}
const groups=new Map()
for (const t of tests) {
  const film=join(root,'inputs',t.name+'.rgfilm')
  const dirs=groups.get(film)??[]
  t.jobs=[]
  for (const key of keys) {
    const out=join(target,t.slug,key)
    const flags=key==='blender'?['--backend','blender']:['--backend','rust','--mode',key]
    const args=parse(['still',film,'--at',String(t.time),'--width','1920','--shutter',
      String(t.shutter),'--out',out,...flags])
    if (!action) {
      reserved+=estimate(args,1,1,true)
      continue
    }
    if (action!=='--verify') {
      controller.signal.throwIfAborted()
      verifyUncontended()
      const result=await execute({...args,resume:action==='--resume',exclusive:true},controller.signal)
      assert(result.complete && result.verified===1 && result.source===t.source)
    }
    const {id,spec}=JSON.parse(readFileSync(join(out,'job.json')))
    assert.equal(hash(JSON.stringify(spec)),id)
    assert.equal(spec.input,t.source)
    assert.equal(spec.backend,args.backend)
    assert.deepEqual(spec.settings,args.settings)
    dirs.push(out)
    t.jobs.push(id)
  }
  groups.set(film,dirs)
}
if (!action) {
  spaceCheck(root,reserved)
  process.exit(0)
}
const checks=[]
for (const [film,paths] of groups) {
  const checked=JSON.parse(execFileSync(process.execPath,[join(import.meta.dirname,'check-projections.mjs'),
    film,...paths],{encoding:'utf8',windowsHide:true}))
  assert.equal(checked.frames,paths.length)
  checks.push({source:hash(readFileSync(film)),...checked})
}
console.table(checks)
writeJson(join(target,'events.json'),{tests,checks})
