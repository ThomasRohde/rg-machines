/** Native settings live separately so that changing a Rust preset cannot
 * invalidate the identity of otherwise unchanged Cycles jobs. The settings
 * returned here are resolved before hashing, as are all CLI overrides. */
// These keep the compiled PTX. Aligned changes queue boundaries alone.
export const launchTests=['film-mid','footprint-film','footprint-film-sparse']
  .flatMap(stem=>['aligned','joint','tiled','joint-tiled'].flatMap(id=>
    [stem+'-'+id+'-queue',stem+'-'+id+'-temporal']))
export const surfacePrograms=[
  'footprint-mid','footprint-facing','footprint-blend',
  'footprint-shadow',
  'footprint-glass-floor','footprint-full-edge','footprint-short',
  'footprint-secondary','footprint-depth','footprint-mid-fine',
  'footprint-facing-fine','footprint-facing-shared','footprint-blend-fine',
  'footprint-blend-edge','footprint-facing-short','footprint-facing-deep',
  'footprint-facing-spare','footprint-facing-single','footprint-facing-sparse',
  'footprint-blend-sparse','footprint-facing-thrift-sparse','footprint-blend-thrift-sparse',
  'footprint-facing-rich-sparse',
]
export const surfaceTests=surfacePrograms.flatMap(name=>[name+'-queue',name+'-temporal'])
export const survivalPrograms=[
  'footprint-hinted','footprint-regroup','footprint-facing-edge',
  'footprint-facing-floor','footprint-facing-exact','footprint-facing-lacquer',
  'footprint-facing-hard','footprint-facing-direct','footprint-facing-linear',
  'footprint-facing-root','footprint-facing-refined',
]
export const depthPrograms=[
  'footprint-depth-linear','footprint-depth-spare','footprint-depth-single',
  'footprint-depth-edge','footprint-depth-hard','footprint-depth-sparse',
  'footprint-depth-edge-sparse','footprint-depth-spare-sparse','footprint-depth-rich-sparse',
  'footprint-depth-single-sparse','footprint-depth-root-sparse','footprint-depth-thin-sparse',
  'footprint-depth-rich',
]
export const survivalTests=[...survivalPrograms,...depthPrograms].flatMap(name=>[name+'-queue',name+'-temporal'])
export const mattePrograms=[
  'footprint-depth-hard-sparse','footprint-depth-one','footprint-matte',
  'footprint-matte-sparse','footprint-matte-camera','footprint-matte-indirect',
  'footprint-matte-rare','footprint-matte-glass','footprint-matte-linear',
  'footprint-matte-coated','footprint-matte-rich','footprint-matte-fine',
]
export const matteTests=mattePrograms.flatMap(name=>[name+'-queue',name+'-temporal'])
const fullEdge=[...mattePrograms,'footprint-full-edge','footprint-blend-edge',
  'footprint-facing-edge','footprint-facing-lacquer','footprint-facing-hard',
  'footprint-facing-refined','footprint-depth-edge','footprint-depth-hard',
  'footprint-depth-edge-sparse','footprint-depth-rich',
]
export const filmPrograms=[
  'coat-only','coat-soft','panel-thin','panel-mid',
  'film-uniform','film-packed','film-near','film-wide',
  'film-warp','film-angle','film-sun','film-solar',
  'film-thin','film-mid','film-grain','film-slope',
  'film-polish','film-relief','film-relief-slope','footprint-film',
  'footprint-film-sparse','film-camera','film-shadow','film-cut',
  'film-short','film-quick','film-rich','film-slim',
]
export const filmTests=filmPrograms.flatMap(name=>[name+'-queue',name+'-temporal'])
export const lightTests=[
  'packed-light','half','half-packed','half-fine','warped','half-warp',
  'bright-warp','angular','bright-angular','near','near-half','near-warp',
  'near-angle','soft-filter','light-filter','panel-glass','panel-all','panel-soft',
].flatMap(name=>[name+'-queue',name+'-temporal'])
export const layerTests=['closed','closed-glass','closed-soft','closed-all']
export const layerQueues=layerTests.flatMap(id=>[id,id+'-fine'].flatMap(
  name=>[name+'-queue',name+'-temporal']))
layerQueues.push('hold-budget-queue','separate-queue')
export const opticalTests=['footprint','footprint-sparse','footprint-fine','footprint-soft','relief']
  .flatMap(name=>[name+'-queue',name+'-temporal'])
export const selectionTests=['weighted','weighted-soft','weighted-glass','weighted-fine']
  .flatMap(id=>[id,id+'-primary'])
  .concat(['scramble','scramble-soft','scramble-glass','scramble-all'])
  .flatMap(name=>[name+'-queue',name+'-temporal'])

// The reflection split is compatible with the standard sample sequence
// of the five-probe kernels. Keep the budget visible in the experiment ID.
const solarCounts=[128,512,2048,4096,16384,65536]
export const solarTests=[...filmTests,...surfaceTests,...survivalTests,...matteTests,...opticalTests]
  .filter(id=>id.startsWith('footprint-') && !['footprint-queue','footprint-temporal'].includes(id))
  .flatMap(id=>solarCounts.map(n=>id.replace(/-(queue|temporal)$/, '-solar'+n+'-$1')))

// These programs alone both spend the full cap at mixed metal edges
// and suppress early stopping on those paths. The solar pass marks glass.
const historyPrograms=['footprint-depth-hard','footprint-facing-hard',...mattePrograms]
export const historyTests=historyPrograms.flatMap(name=>solarCounts.flatMap(count=>
  ['guard','shield'].map(mask=>name+'-solar'+count+'-'+mask+'-temporal')))

const controls=['default','independent','fixed','uniform','no-denoise','rebuild','serial']
export const presets={
  cinematic:{program:'footprint-facing-hard',solar:65536,mask:'glass',cap:192,threshold:0.018,denoiser:'oidn',temporal:true},
  production:{program:'footprint-depth-hard-sparse',solar:16384,mask:'glass',cap:40,threshold:0.055,denoiser:'oidn-quick',temporal:true},
}
const selected=(mode:string)=>mode==='production'?presets.production:presets.cinematic

const experimentGroups: [string,string[]][] = [
  ['Quality controls',controls],
  ['Transport',['ser','early-ser','regroup','single','shadow','roulette','caustic','irradiance']],
  ['Shading',['grain','inlay','guides','optics','limits','reflection','view','pigment']],
  ['Sampling',['packed','panels','tiled','joint','joint-tiled','wide','narrow','hold','compact']],
  ['Register limits',['regs-64','regs-96','regs-128']],
  ['Glass controls',['microglass','glass-filter','regularized']],
  ['Light transport',['connect','connect-all','unsplit','balance','balance-all','mixed','balance-glass','view-glass','view-all','reciprocal-glass','reciprocal-all']],
  ['Energy tests',[...layerTests,...layerQueues]],
  ['Visibility and scrambles',selectionTests],
  ['Emitter selection and rough interfaces',lightTests],
  ['Combined workshop treatments',filmTests],
  ['Queue steps and sampling patterns',launchTests],
  ['Receiver and lens tests',surfaceTests],
  ['Path depth and hard surfaces',survivalTests],
  ['Shadow selection at edges',matteTests],
  ['Direct glass reflection',solarTests],
  ['Temporal edge protection',historyTests],
  ['Coverage and surface detail',opticalTests],
  ['Workshop',['quick-queue','quick-temporal','finish-queue','studio-queue','studio-temporal']],
  ['Combined',['layered','priority','fine','lean','spread','temporal']],
  ['Pigment variants',['pigment-fine','pigment-priority','pigment-queue','pigment-hold','pigment-impact','pigment-early','pigment-temporal','pigment-cache']],
]
export const experiments = experimentGroups.flatMap(([,items])=>items)

function columns(ids:string[]) {
  // Avoid a multi-kilobyte line when listing every paired solar budget.
  const lines:string[]=[]
  let line=''
  for(const name of ids){
    if(line && line.length+name.length+2>100){
      lines.push(line)
      line=''
    }
    line+='  '+name
  }
  return line?[...lines,line]:lines
}

export function experimentHelp(){
  return ['RG Render · native experiments','',
    'Use --experiment ID on a native still, preview, render or benchmark.',
    'Every setting is part of the frame cache identity. See renderer/native/BENCHMARK.md.',
    'For all experiments use scripts/setup-rg-native.ps1 -Research.',
    ...experimentGroups.flatMap(([label,ids])=>['',label,...columns(ids)])].join('\n')
}

export type NativeQuality = {
  samples:number
  threshold:number
  denoiser:string
  chronological:boolean
}

export function nativeQuality(mode:string,preview:boolean,diagnostic:string,experiment:string):NativeQuality {
  const production=mode==='production'
  const beauty=diagnostic==='beauty'
  const preset=selected(mode)
  const delivery=controls.includes(experiment)
  const temporal=delivery?preset.temporal && ['default','rebuild','serial'].includes(experiment):
    experiment==='temporal'||experiment.endsWith('-temporal')
  // An explicit cap always wins at the argument parser. Keep the historical
  // research defaults separate from the calibrated delivery modes.
  const limit=experiment==='uniform'?96:preset.cap
  const samples=preview?24:limit
  const threshold=preview ? .055 : preset.threshold
  return {
    samples:delivery?samples:preview?8:production?12:48,
    threshold:delivery?threshold:preview||production ? .055 : .018,
    denoiser:!beauty||experiment==='no-denoise'?'off':delivery?preset.denoiser:production?'oidn-fast':'oidn',
    chronological:beauty && temporal,
  }
}

export function describeNative(mode:string,experiment:string,cap:number):string {
  if(experiment==='fixed'||experiment==='uniform'){
    const kind=experiment==='fixed'?'fixed samples':'adaptive cap'
    return 'Rust '+mode+' · '+selected(mode).program+' · '+kind+' '+cap+' per pixel'
  }
  if(controls.includes(experiment)){
    const {program,solar,mask,temporal}=selected(mode)
    const lines=describeNative(mode,program+(solar?'-solar'+solar:'')+'-queue',cap)
    const used=temporal && ['default','rebuild','serial'].includes(experiment)
    const guard=used?(mask==='optical'?' · temporal guard for glass and metal edges (filtered motion only)':
      mask==='glass'?' · temporal guard for glass edges (filtered motion only)':''):''
    return lines.replace('-queue ·',' · '+experiment+' ·')+(solar?' (beauty only)':'')+guard
  }
  if(experiment.startsWith('footprint-')){
    const solar=/-solar(128|512|2048|4096|16384|65536)-/.exec(experiment)
    const reflection=solar?(Number(solar[1])>2048?
      ' · 32 pilot rays on selected glass then '+solar[1]+' samples near solar reflections or 128 elsewhere':
      ' · '+solar[1]+' extra direct solar samples on glass'):''
    const guard=experiment.endsWith('-guard-temporal')?' · protect glass edges':
      experiment.endsWith('-shield-temporal')?' · protect glass and mixed metal edges':''
    const base=experiment.includes('-sparse-')?Math.ceil(3*cap/16):Math.ceil(cap/4)
    const full=fullEdge.some(x=>experiment.startsWith(x+'-'))
    return 'Rust '+mode+' · '+experiment+' · sample limits '+base+' base · '+Math.ceil(cap/2)+
      ' edge or metal · '+(full?cap:Math.ceil(3*cap/4))+' metal edge · '+cap+' glass'+
      reflection+guard
  }
  const priority=launchTests.includes(experiment)||filmTests.includes(experiment)||lightTests.includes(experiment)||opticalTests.includes(experiment)||layerQueues.includes(experiment)||selectionTests.includes(experiment)||['priority','lean','spread','temporal','pigment-priority','pigment-queue',
    'pigment-hold','pigment-impact','pigment-early','pigment-temporal',
    'quick-queue','quick-temporal','finish-queue','studio-queue','studio-temporal'].includes(experiment)
  const budget=priority ? Math.ceil(cap/4)+' base · '+Math.ceil(cap/2)+' metal'+
    (experiment==='pigment-impact'?' and enamel':'')+' · '+cap+' glass' : cap+' per pixel'
  return 'Rust '+mode+' · '+experiment+' · sample limits '+budget
}
