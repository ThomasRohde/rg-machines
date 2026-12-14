/** Regression for first-hit invariance under secondary path transport.
 * Exercise the actual film, raygen program, shutter and moving meshes.
 * This intentionally reads the raw GPU guides, before either denoiser. */
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {mkdirSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {parseArgs} from 'node:util'
import {parse,sequence} from '../renderer/arguments.ts'
import {verifyUncontended} from '../renderer/benchmark.ts'
import {assets,hash} from '../renderer/platform.ts'
import {compileScene} from '../renderer/scene.ts'
import {MAX_FILM} from '../src/documents/archive.ts'
import {readMovie} from '../src/documents/movie.ts'

const {values,positionals:[file,directory,...extra]}=parseArgs({
  allowPositionals:true,strict:true,options:{
    kernels:{type:'string',default:'default'},modes:{type:'string',default:'cinematic,production'},
    samples:{type:'string',default:'2,16,32'},exposure:{type:'string',default:'full'},
    diagnostic:{type:'boolean'},solar:{type:'boolean'},visibility:{type:'boolean'},
  },
})
if(!file||!directory||extra.length)throw Error(
  'node scripts/check-native-motion.mjs "Breakfast Bell.rgfilm" FRESH_DIRECTORY [--kernels default,layered] [--modes cinematic,production] [--samples 2,16,32] [--exposure full,still,camera,bodies] [--diagnostic] [--solar] [--visibility]')
const list=(s,valid)=>{
  const items=s.split(',')
  assert(items.every(valid)&&new Set(items).size===items.length,'Invalid list '+s)
  return items
}
const kernels=list(values.kernels,x=>/^[a-z0-9-]+$/.test(x)&&!['optics','guides'].includes(x))
const qualities=list(values.modes,x=>['cinematic','production'].includes(x))
const samples=list(values.samples,x=>/^[1-9][0-9]?$/.test(x)&&Number(x)<=64)
const exposure=list(values.exposure,x=>['full','still','camera','bodies'].includes(x))
assert(statSync(file).size<=MAX_FILM)
const bytes=readFileSync(file)
const source=hash(bytes)
assert.equal(source,'591b05478d319d9b5053819e26b39a50107f139475cd37d47cddac9ddade8f19')
const movie=await readMovie(bytes)
const {take,choices,shots,seed}=movie
const output=resolve(directory)
const {materials}=assets()
const options=kernel=>parse(['render',file,'--backend','rust','--preset','cinema-hd','--frames','14,50',
  '--shutter','90','--denoiser','off','--experiment',kernel,'--out',output])
for(const k of kernels)options(k)
const args=options('default')
const {frames}=sequence(args,movie)
verifyUncontended()
mkdirSync(output)
const job=join(output,'job.json')
writeFileSync(job,JSON.stringify({...compileScene(take),...choices,...args.settings,shots,seed,frames,
  contract:'rg-scene/1',device:'OPTIX',materials}),{flag:'wx'})
writeFileSync(join(output,'job.f32'),take.samples,{flag:'wx'})
writeFileSync(join(output,'control.json'),JSON.stringify({source,frames,kernels,qualities,samples,exposure},null,2),{flag:'wx'})
const env={...process.env,RG_TEST_SCENE:job,RG_TEST_DIR:output,RG_TEST_MAPS:materials,
  RG_TEST_KERNELS:kernels.join(' '),RG_TEST_QUALITY:qualities.join(' '),
  RG_TEST_EXPOSURE:exposure.join(' '),RG_TEST_SAMPLES:samples.join(' ')}
const opts={stdio:'inherit',windowsHide:true,env}
execFileSync('cargo',['test','--manifest-path','renderer/native/Cargo.toml','--release','--locked',
  ...(values.solar||values.visibility||kernels.some(k=>k!=='default')?['--features','research']:[]),
  '--lib','-j','1','raw_film_guides','--','--ignored','--nocapture'],opts)
execFileSync('python',['-m','scripts.render_analysis.guide_check',output,
  ...values.diagnostic?[]:['--strict'],'--show',...kernels.slice(0,4)],opts)
for(const [enabled,test] of [[values.solar,'reflected_solar_closure'],[values.visibility,'protected_visibility']]){
  if(!enabled)continue
  verifyUncontended()
  execFileSync('cargo',['test','--manifest-path','renderer/native/Cargo.toml','--release','--locked',
    '--features','research','--lib','-j','1',test,'--','--ignored','--nocapture'],opts)
}
verifyUncontended()
