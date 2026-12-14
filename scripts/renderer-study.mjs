/** Named, finite experiments. Lists commands and conservative space bounds
 * by default. --run executes only the names supplied, always sequentially. */
import {parseArgs} from 'node:util'
import {spawnSync} from 'node:child_process'
import {expand,overrides,suites,calibrationCaps,cinematicCosts,productionCosts} from './renderer-suites.ts'
import {awaitIdle} from './renderer-idle.ts'
import {join,resolve} from 'node:path'
import {readFileSync,statSync,existsSync} from 'node:fs'
import {readMovie} from '../src/documents/movie.ts'
import {MAX_FILM} from '../src/documents/archive.ts'
import {benchmark,plan} from '../renderer/benchmark.ts'
import {execute} from '../renderer/cli.ts'
import {sequence} from '../renderer/arguments.ts'
import {spaceCheck,estimate} from '../renderer/job.ts'
import {hash} from '../renderer/platform.ts'
import {layerTests,layerQueues,selectionTests,opticalTests,lightTests,filmTests,launchTests,surfaceTests,survivalTests,matteTests,solarTests,historyTests} from '../renderer/native-options.ts'

const inputs=[
  ['Breakfast Bell','591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19'],
  ['Across the Room','260612615ccefc3c9d8a465ce21710f8146b2e87982e879af7eae183462a690d'],
  ['Eight finishes','460ffd5146a4b16579606577c4e8d938702cd1ed50ece04c2da8f1031e48cd67'],
  ['Free camera','b1b6739b3be6533b1dfe19046619e7ca98b28f1490e77e3d165fd5e448782f0b'],
  ['Wide muted','2fc76500168aabda281807b3b306ddf9f80f2cb2b48df51ab0549a50bdf393e9'],
  ['Return landing 0.25x','f12a9e9e151b68b339c79b2789b3f38d784dd5f369221ecbb8eb130b8b898bbb'],
  ['Edited marble','e095b3ad7ecfbfa08b1ad0fd750863f06b3d2578a68aff2aefdf473a23d1775a'],
  ['Missing lever','42eee8f3e8a2cc452f371eafb42c88d90b43523ad0fe668f6d69046741ac966e'],
]
const {values,positionals}=parseArgs({allowPositionals:true,strict:true,options:{
  score:{type:'boolean'},masks:{type:'boolean'},wait:{type:'string'},
  run:{type:'boolean'},idle:{type:'boolean'},root:{type:'string'},suffix:{type:'string'},list:{type:'boolean'},
}})
const wait=Number(values.wait??0)
if(values.idle&&!values.run)throw Error('Use --idle with --run.')
if(values.score&&values.run)throw Error('Use either --score or --run in one process.')
if((values.masks||values.wait!==undefined)&&!values.score)throw Error('Use --score for --masks or --wait.')
if(!Number.isInteger(wait)||wait<0||wait>3600)throw Error('Use 0–3600 seconds for --wait.')
const root=resolve(values.root??'output/benchmark')
const suffix=values.suffix??''
if(!/^[-a-zA-Z0-9_]*$/.test(suffix))throw Error('Use an alphanumeric --suffix.')
const group=new Map()
const all='blender,rust,rust-production',native='rust,rust-production'
const shots='14,41,50,56'
function define(name,backends,dimensions,frames,options={},inputIndex=0) {
  const [title,sha]=inputs[inputIndex]
  const film=join(root,'inputs',title+'.rgfilm')
  const args=[film,'--expect-sha256',sha,'--backends',backends,'--device','optix',
    '--preset',dimensions===3840?'cinema-4k':'cinema-hd','--out',join(root,name+suffix)]
  if(dimensions!==1920&&dimensions!==3840)args.push('--width',String(dimensions))
  if(frames)args.push('--frames',frames)
  for(const [key,value] of Object.entries(options)){
    args.push('--'+key)
    if(value!==true)args.push(String(value))
  }
  if(group.has(name))throw Error('Duplicate experiment')
  group.set(name,args)
}

for(const trial of cinematicCosts)define(trial.name,'rust',3840,shots,trial.settings)
for(const trial of productionCosts)define(trial.name,'rust-production',3840,shots,trial.settings)
define('first','rust,blender,rust-production',640,shots,{samples:8,threshold:.018})
define('look',all,1920,shots)
define('motion',all,1920,'12-16,36-58')
define('shutter',native,1920,'14,38-39,41,46,50,53-54,56',{shutter:0})
define('glass','rust',1920,'7,12-16,21,34,41')
define('caustic','rust',1920,'7,12-16,21,34,41',{experiment:'caustic'})
// Repeat the local disagreements with exactly the shipping sample policies.
// No adjacent exposure can influence these four jobs.
for (const [size, width] of [['hd', 1920], ['4k', 3840]]) {
  const options = {experiment:'independent', chronological:true}
  define('spatial-glass-'+size, native, width, '23,24,26,43,53,113,117,118,119', options)
  define('spatial-room-'+size, native, width, '200-202,205,354,578,582,583,600', options, 1)
}
define('common',all,1920,shots,{samples:96,threshold:.018,experiment:'uniform',denoiser:'oidn',chronological:true})
for(const [size,width] of [['hd',1920],['4k',3840]]) {
  // Change only the sample ceiling in the unmodified Cycles pipeline.
  // Choose the lower-budget controls on Bell. Transfer without re-fitting
  // to the rooms, where we have independent high-sample reference frames.
  for(const samples of calibrationCaps){
    const settings={samples,threshold:.018,chronological:true}
    const id=size+'-'+samples
    define('calibrate-'+id,'blender',width,shots,settings)
    define('matched-film-'+id,'blender',width,undefined,settings)
    define('matched-room-'+id,'blender',width,size==='hd'?'201,354,571,578,585,595,600,601':'202,354,600',settings,1)
  }
  // Optional post-selection builds. Use a distinct suffix and worker.
  define('follow-room-'+size,native,width,'195-206,348-359,571-585,594-605',{chronological:true},1)
  define('follow-glass-'+size,native,width,'10-20,22-28,32-38,39-45,48,56',{chronological:true})
  define('baseline-'+size,'blender',width,undefined,{chronological:true})
  define('native-'+size,native,width,undefined,{chronological:true})
  define('repeat-'+size,all,width,shots,{repeat:3,chronological:true})
  define('repeat-motion-'+size,all,width,'13-15,37-56',{repeat:3,chronological:true})
  define('ref256-'+size,'blender',width,shots,{samples:256,threshold:.004})
  define('ref512-'+size,'blender',width,shots,{samples:512,threshold:.002})
  // Two further views per shot. These remain outside every cap selection.
  define('check512-'+size,'blender',width,'9,29,40,44,48,52,70,103',
    {samples:512,threshold:.002,chronological:true})
  define('full-'+size,all,width,undefined,{chronological:true})
}
// Full-length stretch tests use the unmodified delivery worker with explicit
// CLI overrides. These measurements do not select either official preset.
define('limit-c64','rust',3840,undefined,{samples:64,chronological:true})
define('limit-p4','rust-production',3840,undefined,{samples:4,chronological:true})
define('limit-p4-optix','rust-production',3840,undefined,{samples:4,denoiser:'optix',chronological:true})
define('room-hd',all,1920,'195-206,348-359,571-585,594-605',{chronological:true},1)
define('room-4k',all,3840,'195-206,348-359,571-585,594-605',{chronological:true},1)
define('room-look',all,960,'12,100,203,281,354,380,442,518,577,589,602',{},1)
// Additional full-resolution control stills at the locations inspected
// in the room. The gate and strike also coincide at both sizes.
define('room-ref512-hd','blender',1920,'201,354,571,578,585,595,600,601',{samples:512,threshold:.002,chronological:true},1)
define('room-ref512-4k','blender',3840,'202,354,600',{samples:512,threshold:.002,chronological:true},1)
define('finishes',all,960,'0,60,120,167',{},2)
define('free',all,960,'0,14,41,50,56,119',{},3)
define('mute',all,960,'0,41,56,119',{},4)
define('slow',all,960,'840-849,2285-2288,2398-2401',{},5)
define('edited',all,960,'14,41,56',{},6)
define('missing',all,960,'41,50,56',{},7)
define('free-film','rust-production',640,undefined,{chronological:true},3)
define('silent-film','rust-production',640,undefined,{chronological:true},4)
define('finishes-film','rust-production',640,undefined,{chronological:true},2)
for(const n of [4,8,12,16,24,32,48,64,96]){
  const engine=n<=12?'rust-production':n<=24?native:'rust'
  define('curve-'+n,engine,1920,shots,{samples:n,experiment:'fixed',chronological:true})
}
for(const option of ['default','wide','narrow','rebuild','serial','fixed','no-denoise','oidn','oidn-fast','box','oidn-box','irradiance','ser','regroup','guides','inlay','optics','limits','reflection','roulette','single','shadow','pigment','view','spread','temporal','hold','layered','priority','fine','lean','early-ser','caustic','grain','packed','panels','compact','tiled','joint','joint-tiled','regs-64','regs-96','regs-128']){
  // The initial screening series predates the final choice of defaults.
  // Keep the controls explicit when re-running these groups.
  const settings=option==='oidn-box'?{denoiser:'oidn','pixel-filter':'box'}:option==='box'?{'pixel-filter':'box',denoiser:'optix'}:
    option.startsWith('oidn')?{denoiser:option}:{experiment:option,denoiser:option==='no-denoise'?'off':'optix'}
  define('test-'+option,'rust-production',1920,'13-15,37-41,45-47,50,53-58',settings)
  define('schedule-'+option,'rust',1920,shots,settings)
  define('cost-'+option,'rust-production',3840,'14,41,50,56',settings)
}
// Follow moving silhouettes and the two sides of each editorial cut.
for (const experiment of ['priority','layered','fine','early-ser']) {
  for (const base of [8,10,12]) for (const denoiser of ['oidn','oidn-fast']) {
    const samples=experiment==='priority'?base*4:base
    define('test-'+experiment+'-'+base+(denoiser==='oidn'?'-clean':''),'rust-production',1920,
      '13-15,37-41,45-47,50,53-58',{experiment,samples,denoiser})
  }
}
// Match the camera schedule for every temporal comparison. Charge for
// all adjacent exposures even when only part of a shot was requested.
for(const option of ['layered','priority','spread','temporal','default']){
  for(const base of [6,8,10,12]) for (const denoiser of ['oidn','oidn-fast']) {
    const samples=['priority','spread','temporal'].includes(option)?4*base:base
    const name=option+'-'+base+(denoiser==='oidn'?'-clean':'')+'-stream'
    const options={experiment:option,samples,denoiser,chronological:true}
    define('test-'+name,'rust-production',1920,'13-15,37-41,45-47,50,53-58',options)
    define('test-motion-'+name,'rust-production',1920,'10-20,34-62',options)
    define('swift-'+name,'rust-production',3840,shots,options)
    define('swift-motion-'+name,'rust-production',3840,'11-16,38-41,48-51,54-58',options)
    define('test-room-'+name,'rust-production',1920,'195-206,348-359,571-585,594-605',options,1)
  }
}
for(const experiment of ['ser','early-ser','layered','shadow','view',
  'pigment','priority','spread','fine','roulette','caustic','limits','inlay','packed','panels','grain','reflection']){
  const samples=['priority','spread'].includes(experiment)?128:32
  define('tune-'+experiment,'rust',1920,shots,{experiment,samples,denoiser:'oidn',threshold:.018})
  define('sharp-'+experiment,'rust',3840,shots,{experiment,samples,denoiser:'oidn',threshold:.018})
}
for (const denoiser of ['oidn','oidn-fast','oidn-balanced','oidn-quick','oidn-spatial','optix']) {
  for (const base of [8,12]) {
    const settings={experiment:'spread',samples:4*base,denoiser,chronological:true}
    define('test-filter-'+base+'-'+denoiser,'rust-production',1920,'13-15,37-41,45-47,50,53-58',settings)
    define('swift-filter-'+base+'-'+denoiser,'rust-production',3840,shots,settings)
  }
}
// The film candidates include several surface models. Priority caps are
// four times the base on glass. Keep all cost comparisons chronological.
const list=expand(positionals)
const requested=new Set(list)
const alternate=overrides(list)
function candidate(name,mode,width,frames,options,film){
  if(requested.has(name))define(name,mode,width,frames,options,film)
  for(const selection of alternate.get(name)??[])
    define(selection.name,mode,width,frames,{...options,threshold:selection.threshold},film)
}
for(const option of ['pigment','pigment-fine','pigment-priority','pigment-queue','pigment-hold',
  'pigment-impact','pigment-early','pigment-temporal','pigment-cache','microglass','glass-filter',
  'connect','connect-all','unsplit','balance','balance-all','mixed','balance-glass','view-glass','view-all','reciprocal-glass','reciprocal-all',
  ...layerTests,...layerQueues,...selectionTests,...opticalTests,...lightTests,...filmTests,...launchTests,...surfaceTests,...survivalTests,...matteTests,...solarTests,...historyTests,
  'view','layered','regularized','quick-queue','quick-temporal','finish-queue','studio-queue','studio-temporal']) {
  const multiple=['pigment','pigment-fine','pigment-cache','microglass','glass-filter','regularized','view','layered','connect','connect-all','unsplit','balance','balance-all','mixed','balance-glass','view-glass','view-all','reciprocal-glass','reciprocal-all',...layerTests].includes(option)?1:4
  const label=option==='pigment'?'base':option.replace(/^pigment-/,'')
  for(const [mode,bases] of [['rust',[16,24,32,40,48]],['rust-production',[4,6,8,10,12,16]]]){
    const fast=mode==='rust-production'
    for(const n of bases)for(const d of ['oidn','oidn-fast','oidn-quick','oidn-balanced','oidn-spatial']){
      const id=label+'-'+n+'-'+d.slice(5).replace(/^$/,'high')
      const options={experiment:option,samples:multiple*n,denoiser:d,chronological:true}
      candidate((fast?'fast-':'detail-')+id,mode,1920,shots,options)
      candidate((fast?'swift-':'detail4k-')+id,mode,3840,shots,options)
      candidate((fast?'test-':'detail-motion-')+id+'-cuts',mode,1920,'13-15,37-41,45-47,50,53-58',options)
      candidate((fast?'test-':'detail-motion-')+id+'-sequence',mode,1920,'10-20,34-62',options)
      candidate((fast?'swift-':'detail4k-')+id+'-sequence',mode,3840,'11-16,38-41,48-51,54-58',options)
      candidate((fast?'swift-':'detail4k-')+id+'-roll',mode,3840,'10-20',options)
      candidate((fast?'test-scout-':'detail-scout-')+id,mode,960,'12,100,203,281,354,380,442,518,577,589,602',options,1)
      candidate((fast?'test-':'detail-motion-')+id+'-room',mode,1920,'195-206,348-359,571-585,594-605',options,1)
    }
  }
}
// Isolate the integrator from either neural denoiser. The first shot
// exposes the glass insert and the third shot exposes the moving lever.
for (const option of ['default','ser','regroup','packed','compact','hold','single','roulette','limits','inlay']) {
  define('raw-'+option,'rust',1920,'14,50',{experiment:option,denoiser:'off'})
}
// Sample-budget trials. The cap for priority and lean is the limit
// on glass. Opaque dielectrics take one fourth and metals one half.
for (const [prefix,width,mode,caps] of [
  ['trial',1920,'rust',[24,32,48]],
  ['fast',1920,'rust-production',[6,8,12]],
  ['max',3840,'rust',[24,32]],
  ['swift',3840,'rust-production',[6,8]]
]) {
  const denoiser=mode==='rust'?'oidn':'oidn-fast'
  for(const base of caps) for(const experiment of ['default','ser','early-ser','layered','fine','priority','lean']) {
    const samples=['priority','lean'].includes(experiment)?base*4:base
    define(prefix+'-'+experiment+'-'+base,mode,width,shots,{experiment,samples,denoiser})
  }
}
for(const [id,threshold] of [['03',.03],['05',.05],['07',.07],['09',.09]]) {
  for(const experiment of ['layered','priority','compact','hold']) {
    define('threshold-'+experiment+'-'+id,'rust',1920,shots,
      {samples:experiment==='priority'?128:48,experiment,denoiser:'oidn',threshold})
  }
}
if(values.list||positionals.length===0){
  console.log('node scripts/renderer-study.mjs NAME ... [--suffix=-v2] [--root DIRECTORY] [--run]')
  console.log('Score a native candidate or suite with --score [--masks] [--wait SECONDS].')
  console.log('Use --run --idle on a single NVIDIA GPU to wait for quiet periods between workers. A PAUSE file under the root holds the next start.')
  console.log('Research suites:',[...suites.keys()].join(' '))
  console.log([...group.keys()].join(' '))
  console.log('Pigment trials use e.g. detail-fine-32-high, swift-priority-8-spatial or test-impact-8-balanced-cuts. See renderer/native/BENCHMARK.md.')
  process.exit(0)
}

const duplicate=list.find((name,i)=>list.indexOf(name)!==i)
if(duplicate!==undefined)throw Error('Repeated '+duplicate+'. Use separate invocations with distinct --suffix values.')
const missing=list.find(name=>!group.has(name))
if(missing!==undefined)throw Error('Unknown experiment '+missing+'. See --list.')
const cache=new Map()
const analysis=[]
let required=0
for(const name of list) {
  const args=group.get(name)
  const {jobs,out,expected}=plan(args)
  const {file}=jobs[0].args
  if(!cache.has(file)){
    if(statSync(file).size>MAX_FILM)throw Error('Movie too large')
    const bytes=readFileSync(file)
    if(hash(bytes)!==expected)throw Error('Input digest mismatch')
    cache.set(file,await readMovie(bytes))
  }
  const {frames,count}=sequence(jobs[0].args,cache.get(file))
  if(values.score){
    const trial=jobs[0]
    if(jobs.length!==1||trial.args.backend!=='rust'||!trial.args.chronological)
      throw Error('Use --score only with named, chronological, single-worker Rust trials.')
    analysis.push({name:name+suffix,source:expected,settings:trial.args.settings,engine:trial.engine,frames})
    continue
  }
  const projected=jobs.reduce((sum,j)=>sum+estimate(j.args,frames.length,count,frames.length===count),0)
  required+=projected
  console.log(name,frames.length,'frames ×',jobs.length,'jobs ·',(projected/2**30).toFixed(2),'GiB reserved')
  console.log('.\\rg-render.cmd benchmark '+args.map(x=>/[ ,]/.test(x)?'"'+x+'"':x).join(' '))
  if(values.run && existsSync(out))throw Error('Choose a fresh --suffix for '+out)
}
if(values.score){
  const child=spawnSync('python',['-m','scripts.render_analysis.screen'],{
    stdio:['pipe','inherit','inherit'],windowsHide:true,
    input:JSON.stringify({root,wait,masks:!!values.masks,jobs:analysis}),
    env:{...process.env,CUDA_VISIBLE_DEVICES:'-1',OMP_NUM_THREADS:'1',OPENBLAS_NUM_THREADS:'1'},
  })
  if(child.error)throw child.error
  process.exit(child.status??1)
}
spaceCheck(root,required)
if(!values.run)process.exit(0)
const controller=new AbortController()
const cancel=()=>controller.abort(Error('Cancelled study. Only completed and verified pairs are reusable.'))
process.on('SIGINT',cancel)
process.on('SIGTERM',cancel)
for(const name of list){
  controller.signal.throwIfAborted()
  await benchmark(group.get(name),controller.signal,execute,
    values.idle?signal=>awaitIdle(root,signal):undefined)
}
