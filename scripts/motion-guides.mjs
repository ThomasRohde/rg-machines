/** Validate a real film and compute independent, two-way pinhole motion
 * vectors from its original rigid transforms. Never opens a GPU context. */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parse,sequence} from '../renderer/arguments.ts'
import {spaceCheck,writeJson} from '../renderer/job.ts'
import {hash} from '../renderer/platform.ts'
import {compileScene} from '../renderer/scene.ts'
import {MAX_FILM} from '../src/documents/archive.ts'
import {readMovie} from '../src/documents/movie.ts'

const [input,path,range,width='1920',method='scanline']=process.argv.slice(2)
if(!range||!['scanline','boxes'].includes(method))
  throw Error('node scripts/motion-guides.mjs FILM FRESH_DIRECTORY FRAMES [WIDTH] [scanline|boxes]')
const start=performance.now()
if(statSync(input).size>MAX_FILM)throw Error('Oversize movie')
const bytes=readFileSync(input)
const movie=await readMovie(bytes)
const {take,shots,choices,seed}=movie
const output=resolve(path)
const args=parse(['render',input,'--backend','rust','--width',width,'--frames',range,
  '--samples','1','--shutter','90','--out',output])
const {frames}=sequence(args,movie)
frames.sort((a,b)=>a-b)
const settings=args.settings
const pixels=settings.width*settings.height
const cpu=resolve(import.meta.dirname,'../renderer/native/target/release/examples/geometry.exe')
const exe=hash(readFileSync(cpu))
const job=join(output,'job.json')
const name=i=>String(i).padStart(6,'0')
const cuts=frames.map(i=>shots.findLast(s=>s.t<=i*choices.speed/settings.rate).t)
const expected=[]
for(let k=1;k<frames.length;k++){
  const a=frames[k-1], b=frames[k]
  if(a+1===b&&cuts[k]===cuts[k-1])expected.push([a,b],[b,a])
}
if(!expected.length)throw Error('Supply consecutive frames inside one shot')
mkdirSync(output,{recursive:false})
spaceCheck(output,expected.length*pixels*12+100*1024**2)
writeFileSync(job,JSON.stringify({...compileScene(take),...choices,...settings,shots,seed,frames,
  contract:'rg-scene/1',device:'OPTIX',materials:output}))
writeFileSync(join(output,'job.f32'),take.samples)
const folder=join(output,'vectors')
const begin=performance.now()
execFileSync(cpu,[job,folder,method==='boxes'?'--motion-boxes':'--motion',...frames.map(String)],{windowsHide:true,stdio:'inherit'})
const stop=performance.now()
const profile=JSON.parse(readFileSync(join(folder,'motion.json'),'utf8'))
assert.deepEqual(profile.frames,frames.map((i,k)=>[i,cuts[k]]))
assert.deepEqual(profile.pairs,expected)
const files={}
for(const [a,b] of expected){
  const key=name(a)+'-'+name(b)+'.rgv'
  const file=join(folder,key)
  assert.equal(statSync(file).size,pixels*12)
  files[key]=hash(readFileSync(file))
}
const seconds=(stop-begin)/1000
const total=(performance.now()-start)/1000
writeJson(join(output,'guides.json'),{schema:'rg-motion/1',source:hash(bytes),exe,method,
  rate:settings.rate,shutter:settings.shutter,width:settings.width,height:settings.height,
  speed:choices.speed,profile,seconds,total,files})
console.log(frames.length,'frames',expected.length,'directions in',seconds.toFixed(3),'s including guide output.',
  'Validation, preparation and generation took',total.toFixed(3),'s.')
