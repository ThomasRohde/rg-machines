// Export with the workshop, then inspect through the staged desktop bridge.
// The two bundled examples exercise v1, so a v1-only reader would pass those.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdtempSync,readFileSync,rmdirSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {makeFilm,readMovie} from '../src/documents/movie.ts'

if(!process.argv[2])throw Error('node scripts/check-directed-package.mjs RUNTIME')
const runtime=resolve(process.argv[2])
const {take,shots,choices}=await readMovie(readFileSync(new URL('../examples/Breakfast Bell.rgfilm',import.meta.url)))
const duration=take.duration*2
const movie=await makeFilm(take,{
  ...choices,muted:true,
  shots:shots.map(s=>({...s,t:s.t*2,end:s.end*2})),
  timing:{duration,sound:'Natural',spans:[{start:0,end:duration,from:0,to:take.duration}]},
})

const dir=mkdtempSync(join(tmpdir(),'RG Film v2 '))
const file=join(dir,'Half speed.rgfilm')
try {
  writeFileSync(file,new Uint8Array(await movie.arrayBuffer()))
  const output=execFileSync(join(runtime,'.tools/node_modules/node/bin/node.exe'),['renderer/desktop.ts'],{
    cwd:runtime,windowsHide:true,encoding:'utf8',timeout:60000,
    input:JSON.stringify({version:1,argv:['inspect',file]})+'\n',
  })
  const events=output.trim().split(/\r?\n/).map(line=>JSON.parse(line))
  const film=events.find(e=>e.event==='film')?.film
  assert.equal(events.at(-1)?.event,'done')
  assert.ok(film,'Expected film metadata from the packaged reader')
  assert.ok(!events.some(e=>e.event==='audioonly'))
  assert.deepEqual(film.timing,{take:take.duration,sound:'Natural'})
  assert.equal(film.duration,duration)
  assert.deepEqual(film.shots.map(s=>[s.start,s.end]),shots.map(s=>[s.t*2,s.end*2]))
  console.log('Verified packaged RG Film v2 playback timing and cuts at half speed.')
} finally {
  rmSync(file,{force:true})
  rmdirSync(dir)
}
