/** Trace fixed-size regions of the real film. Only the diagnostic copies
 * see the optional interventions. Never use these windows as timed jobs. */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {parse} from '../renderer/arguments.ts'
import {verifyUncontended} from '../renderer/benchmark.ts'
import {assets,hash} from '../renderer/platform.ts'
import {compileScene} from '../renderer/scene.ts'
import {MAX_FILM} from '../src/documents/archive.ts'
import {readMovie} from '../src/documents/movie.ts'

const {values,positionals:[file,directory,...extra]}=parseArgs({
  allowPositionals:true,strict:true,options:{
    kernels:{type:'string',default:'film-warp-queue,film-grain-queue,film-slope-queue,film-polish-queue'},
    width:{type:'string',default:'1920'},frames:{type:'string',default:'14,41,56,91'},
    samples:{type:'string',default:'512'},windows:{type:'string'},reference:{type:'string'},plan:{type:'boolean'},'meridian-control':{type:'boolean'},
  },
})
if(!file||!directory||extra.length)throw Error(
  'node scripts/check-detail.mjs "Breakfast Bell.rgfilm" FRESH_DIRECTORY [--width 1920] [--frames 14,41,56,91] [--samples 512] [--kernels LIST] [--windows RAW_4K_DIRECTORY | --reference DIRECTORY [--meridian-control]] [--plan]')
if(values['meridian-control']) assert(values.reference,'A meridian control needs the matched raw reference')
const output=resolve(directory)
const samples=Number(values.samples),width=Number(values.width)
assert([1920,3840].includes(width))
assert(Number.isInteger(samples)&&samples>=8&&samples<=2048)
const kernels=values.kernels.split(',')
assert(kernels.length<=16&&kernels.length===new Set(kernels).size&&kernels.every(name=>/^[a-z-]+-queue$/.test(name)))
const frames=values.frames.split(',').map(Number)
const options=[
  [14,502,300,256,180], // maple rail, screw and stand
  [41,871,334,280,208], // pips and overlapping lacquer
  [50,1350,358,308,216], // lever and pivot
  [56,892,266,344,248], // moving camera on the brass crown
  [91,840,290,304,232], // settled bell
]
const scale=width/1920
let windows=options.filter(([i])=>frames.includes(i)).map(([i,...box])=>[i,...box.map(x=>x*scale)])
if (values.windows) {
  // Use exactly the sensor coordinates and times of an existing raw 4K series.
  // The analysis command independently rechecks every EXR and its recipe.
  assert(!values.reference && width===3840 && frames.length<=48)
  const raw=JSON.parse(readFileSync(join(values.windows,'exposures.json'),'utf8'))
  const id=hash(readFileSync(join(values.windows,'study.json')))
  assert(frames.every((f,k)=>Number.isInteger(f) && f>=0 && (!k || frames[k-1]<f)))
  windows=frames.map(i=>{
    const rows=raw.filter(t=>t.frame===i)
    assert(rows.length>=2 && rows.every(t=>t.study===id && t.time===i/24))
    const [x,y,w,h]=rows[0].box
    assert(w===96 && h===96 && Number.isInteger(x) && Number.isInteger(y) &&
           x>=0 && x+w<=3840 && y>=0 && y+h<=2160)
    for (const t of rows) assert.deepEqual(t.box,[x,y,w,h])
    return [i,x,y,w,h]
  })
}
assert(frames.length>0)
assert.deepEqual(frames,windows.map(w=>w[0]),'Choose ordered frames from 14,41,50,56,91')
assert(statSync(file).size<=MAX_FILM)
const bytes=readFileSync(file),source=hash(bytes)
assert.equal(source,'591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19')
const {take,choices,shots,seed}=await readMovie(bytes)
const {materials}=assets()
const modes=kernels.map(k=>parse(['render',file,'--backend','rust','--width',String(width),
  '--shutter','90','--frames',values.frames,'--samples',String(samples),'--denoiser','off','--experiment',k,'--out',output]))
const spec={...compileScene(take),...choices,...modes[0].settings,shots,seed,frames,
  contract:'rg-scene/1',device:'OPTIX',materials}
const fixed={...spec,experiment:'fixed'}
const control={schema:'rg-detail/1',source,samples,width,height:spec.height,windows,kernels,
  seed,contract:spec.contract,device:spec.device,shutter:spec.shutter,scene:hash(JSON.stringify(fixed)),
  poses:hash(new Uint8Array(take.samples.buffer,take.samples.byteOffset,take.samples.byteLength))}
const job=join(output,'job.json')
const reference=values.reference?resolve(values.reference):output
if(values.reference){
  const previous=JSON.parse(readFileSync(join(reference,'control.json'),'utf8'))
  assert.deepEqual({...previous,kernels},control,'Mismatched control')
}
if(values.plan){
  console.log(control)
}else{
  verifyUncontended()
  mkdirSync(output)
  writeFileSync(job,JSON.stringify(spec),{flag:'wx'})
  writeFileSync(join(output,'job.f32'),take.samples,{flag:'wx'})
  writeFileSync(join(output,'control.json'),JSON.stringify(control,null,2),{flag:'wx'})
  const env={...process.env,RG_TEST_SCENE:job,RG_TEST_DIR:output,RG_TEST_MERIDIAN:values['meridian-control']?'1':'0'}
  const opts={stdio:'inherit',windowsHide:true,env}
  if(!values.reference && !values.windows){
    const local=resolve('.tools/blender-5.2.5-windows-x64/blender.exe')
    const blender=process.env.RG_BLENDER||(existsSync(local)?local:'blender')
    execFileSync(blender,['--background','--factory-startup','--disable-autoexec','--python-exit-code','1',
      '--python','scripts/render_analysis/blender_detail.py','--',output],opts)
    verifyUncontended()
  }
  execFileSync('cargo',['test','--manifest-path','renderer/native/Cargo.toml','--release','--locked',
    '--features','research','--lib','-j','1','raw_detail_lab','--','--ignored','--nocapture'],opts)
  verifyUncontended()
  const capture=JSON.parse(readFileSync(join(output,'native.json'),'utf8'))
  assert.equal(capture.smooth,values['meridian-control']?'meridian':'angle')
  if (!values.windows) execFileSync('python',['-m','scripts.render_analysis.detail',reference,output],opts)
}
