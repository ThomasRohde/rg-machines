/** Trace a film crop at the same shutter, focus and sample count without
 * either neural filter. Re-render the glass alone and with its inlay.
 * These are diagnostic interventions. Never use as delivery footage. */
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
    kernel:{type:'string',default:'pigment'},seeds:{type:'string',default:'0'},
    samples:{type:'string',default:'512'},reference:{type:'string'},
  },
})
if(!file||!directory||extra.length)throw Error(
  'node scripts/check-marble.mjs "Breakfast Bell.rgfilm" FRESH_DIRECTORY [--samples 512] [--seeds 24] [--kernel pigment] [--reference DIRECTORY]')
const output=resolve(directory)
const samples=Number(values.samples),seeds=Number(values.seeds)
assert(seeds===0||Number.isInteger(seeds)&&seeds>=8&&seeds<=64)
assert(Number.isInteger(samples)&&samples>=8&&samples<=2048)
assert(statSync(file).size<=MAX_FILM)
const bytes=readFileSync(file)
const source=hash(bytes)
assert.equal(source,'591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19')
const {take,choices,shots,seed}=await readMovie(bytes)
const {materials}=assets()
const args=parse(['render',file,'--backend','rust','--preset','cinema-hd','--frames','14',
  '--shutter','90','--samples',String(samples),'--denoiser','off','--experiment',values.kernel,'--out',output])
const spec={...compileScene(take),...choices,...args.settings,shots,seed,frames:[14],
  contract:'rg-scene/1',device:'OPTIX',materials}
verifyUncontended()
mkdirSync(output)
const job=join(output,'job.json')
writeFileSync(job,JSON.stringify(spec),{flag:'wx'})
writeFileSync(join(output,'job.f32'),take.samples,{flag:'wx'})
const control={source,samples,...(seeds?{seeds,materialSeed:seed}:{}),kernel:values.kernel,crop:[840,252,200,200],
  frame:14,device:spec.device,shutter:spec.shutter,poses:hash(new Uint8Array(take.samples.buffer,take.samples.byteOffset,take.samples.byteLength))}
writeFileSync(join(output,'control.json'),JSON.stringify(control,null,2),{flag:'wx'})
const env={...process.env,RG_TEST_SCENE:job,RG_TEST_DIR:output,
  RG_TEST_KERNEL:values.kernel,RG_TEST_SPP:String(samples),RG_TEST_SEEDS:String(seeds)}
const opts={stdio:'inherit',windowsHide:true,env}
const reference=values.reference?resolve(values.reference):output
if(!values.reference){
  const local=resolve('.tools/blender-5.2.5-windows-x64/blender.exe')
  const blender=process.env.RG_BLENDER||(existsSync(local)?local:'blender')
  execFileSync(blender,['--background','--factory-startup','--disable-autoexec','--python-exit-code','1',
    '--python','scripts/render_analysis/blender_marble.py','--',output],opts)
  verifyUncontended()
}else{
  const {kernel,...previous}=JSON.parse(readFileSync(join(reference,'control.json'),'utf8'))
  assert.deepEqual({...previous,kernel:values.kernel},control,'Mismatched control')
}
execFileSync('cargo',['test','--manifest-path','renderer/native/Cargo.toml','--release','--locked',
  '--features','research','--lib','-j','1','raw_marble_lab','--','--ignored','--nocapture'],opts)
verifyUncontended()
execFileSync('python',['-m',seeds?'scripts.render_analysis.glints':'scripts.render_analysis.marble_lab',reference,output],opts)
