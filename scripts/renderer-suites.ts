/** Small, ordered lists for the research builds. Only the groups requested
 * by name are expanded. The normal worker comparisons use the existing CLI.
 * Keep suffixes separate, since a new study needs fresh output directories.
 */
import {presets,depthPrograms,filmPrograms,mattePrograms,surfacePrograms,survivalPrograms} from '../renderer/native-options.ts'

const layers=['base','microglass','glass-filter','regularized','layered','view','connect','connect-all',
  'unsplit','balance','balance-all','mixed','balance-glass','view-glass','view-all','reciprocal-glass',
  'reciprocal-all','closed','closed-glass','closed-soft','closed-all']
const layouts=['separate-queue','closed-queue','hold-budget-queue']
const weighted=['closed-queue','closed-soft-queue','closed-glass-queue','closed-fine-queue',
  ...['weighted','weighted-soft','weighted-glass','weighted-fine'].flatMap(x=>[x+'-queue',x+'-primary-queue'])]
const focus=['closed-queue','hold-budget-queue','closed-soft-queue','closed-fine-queue',
  'footprint-queue','footprint-sparse-queue','footprint-fine-queue','footprint-soft-queue','relief-queue']

// Pair a stable control with each lamp and interface strategy. Reverse
// the last 19 entries on the larger set to vary their thermal order.
const lamps=[
  'closed','closed-fine','packed-light','half','half-packed','half-fine','warped',
  'half-warp','bright-warp','angular','bright-angular','near','near-half','near-warp',
  'near-angle','soft-filter','light-filter','panel-glass','panel-all','panel-soft',
].map(id=>id+'-queue')
const roomLamps=[lamps[0],...lamps.slice(1).reverse()]

// The two isolated controls use the same PTX settings as study-light.
const combined=['closed','panel-all','near-warp',...filmPrograms].map(id=>id+'-queue')
const roomCombined=[combined[0],...combined.slice(1).reverse()]
const cinematic=(options:string[],room=false,n=24)=>
  options.map(op=>(room?'detail-scout-':'detail-')+op+'-'+n+'-high')
const production=(options:string[],room=false,n=8)=>
  options.map(op=>(room?'test-scout-':'fast-')+op+'-'+n+'-quick')
const motion=(options:string[])=>options.map(op=>'test-'+op+'-8-quick-sequence')
// Reinvest the time saved by selecting one shadow ray. Keep same-sample
// controls in each group and reverse the non-control rows on the room.
function reinvest(fast:boolean,room:boolean) {
  const define=fast?production:cinematic
  const base=fast?8:24, extra=fast?10:32
  const group=[
    ...define(['closed-queue','weighted-primary-queue'],room,base),
    ...define(['weighted-primary-queue','closed-queue','weighted-fine-primary-queue'],room,extra),
    ...define(['closed-fine-queue'],room,base),
  ]
  return room?[group[0],...group.slice(1).reverse()]:group
}
function step(fast:boolean,n:number,large:boolean,reverse:boolean) {
  const title=fast?(large?'swift':'fast'):(large?'detail4k':'detail')
  const stem=fast?'footprint-film-sparse':'footprint-film'
  const choices=['','-aligned']
  if(reverse)choices.reverse()
  return choices.map(op=>title+'-'+stem+op+'-queue-'+n+'-'+(fast?'quick':'high'))
}

const net=['','-joint','-tiled','-joint-tiled'].map(v=>'footprint-film'+v)
const netQueue=net.map(v=>v+'-queue')
const roomNet=[netQueue[0],...netQueue.slice(1).reverse()]

// Start each room on the same panel / lens control. Reverse the remaining
// alternatives to limit any directional bias in the thermal profile.
function surfaces(fast:boolean,room:boolean) {
  const keys=surfacePrograms.filter(x=>fast?!/-(facing-shared|facing-fine|blend-edge|blend-fine)$/.test(x):
    !/-(depth|sparse|deep|thrift|single)(-|$)/.test(x))
  const order=room?keys.reverse():keys
  return (fast?production:cinematic)(['footprint-film',...order].map(k=>k+'-queue'),room)
}

function survival(fast:boolean,room:boolean) {
  const anchors=fast?[
    'footprint-facing','footprint-facing-deep','footprint-facing-sparse',
    'footprint-facing-spare','footprint-facing-single',
  ]:['footprint-facing']
  const all=[...anchors,...survivalPrograms,...(fast?depthPrograms:[])]
  const order=room?[all[0],...all.slice(1).reverse()]:all
  return (fast?production:cinematic)(order.map(id=>id+'-queue'),room)
}

function reflected(fast:boolean,scene:'hd'|'4k'|'room') {
  const high=scene==='4k',room=scene==='room'
  const type=fast?(high?'swift':room?'test-scout':'fast'):(high?'detail4k':room?'detail-scout':'detail')
  const stem=fast?(high?'footprint-depth-edge-sparse':'footprint-depth-hard'):'footprint-facing-hard'
  const samples=fast?(high?'10-quick':'8-quick'):(high?'40-high':'24-high')
  const order=room||high&&!fast?[2048,512,128,0]:[0,128,512,2048]
  return order.map(n=>type+'-'+stem+(n?'-solar'+n:'')+'-queue-'+samples)
}

function matte(fast:boolean,room:boolean) {
  const define=fast?production:cinematic
  const fixed=fast?['footprint-depth-hard',...mattePrograms]:
    ['footprint-facing-hard','footprint-matte-coated','footprint-matte-rich']
  const recover=fast?['footprint-depth-hard','footprint-matte','footprint-matte-sparse',
    'footprint-depth-one','footprint-depth-hard-sparse','footprint-matte-indirect']:
    ['footprint-facing-hard','footprint-matte-coated','footprint-matte-rich']
  const suffix=(name:string)=>name+'-solar512-queue'
  const group=[
    ...define(fixed.map(suffix),room),
    ...define(recover.map(suffix),room,fast?10:32),
    ...(fast?define(['footprint-matte','footprint-matte-sparse','footprint-depth-one'].map(suffix),room,12):[]),
  ]
  return room?[group[0],...group.slice(1).reverse()]:group
}

const thresholds=(jobs:string[],levels:number[])=>jobs.flatMap(name=>
  levels.map(t=>name+'-t'+String(t).padStart(3,'0')))

// Non-monotone order and its reverse. Fix the list before inspecting the
// nearest-match results so a preferred outcome cannot change the search.
export const calibrationCaps=[12,48,4,20,32,8,64,16,6,40,2,24,10,96,28]

// Change one setting at a time on the same release transport. The last
// step adds the calibrated reflection budget while keeping history off.
// Continuous motion and the cost of seeks are measured on separate jobs.
export function pathCosts(mode:keyof typeof presets) {
  const {cap,program,threshold,denoiser,solar}=presets[mode]
  const queue=program+'-queue'
  const controls={samples:96,threshold:.018,denoiser:'oidn',chronological:true}
  const steps=[
    ['fixed',{...controls,experiment:'fixed'}],
    ['adaptive',{...controls,experiment:'uniform'}],
    ['footprint',{...controls,experiment:queue}],
    ...(cap!==96?[['limit',{...controls,experiment:queue,samples:cap}] as const]:[]),
    ...(threshold!==.018?[['error',{...controls,experiment:queue,samples:cap,threshold}] as const]:[]),
    ...(denoiser!=='oidn'?[['guides',{...controls,experiment:queue,samples:cap,threshold,denoiser}] as const]:[]),
    ...(solar?[['reflection',{...controls,experiment:'independent',samples:cap,threshold,denoiser}] as const]:[]),
  ] as const
  return steps.map(([step,settings])=>({name:'path-'+mode+'-'+step,settings}))
}
export const cinematicCosts=pathCosts('cinematic')
export const productionCosts=pathCosts('production')

export const suites=new Map<string,string[]>([
  ['study-path-cost',[...cinematicCosts,...productionCosts.toReversed()].map(study=>study.name)],
  ['calibrate-4k',calibrationCaps.map(n=>'calibrate-4k-'+n)],
  ['calibrate-hd',calibrationCaps.toReversed().map(n=>'calibrate-hd-'+n)],
  ['study-optics',[
    ...cinematic(layers),
    ...cinematic(layers.filter(x=>x!=='unsplit'),true),
    ...production(layers.filter(x=>!['base','microglass','regularized','unsplit'].includes(x))),
    ...production(layouts),...production(layouts,true),
  ]],
  ['study-visibility',[
    ...production(weighted),...production(weighted,true),
    ...cinematic(weighted.filter(x=>['closed-queue','closed-fine-queue','weighted-queue',
      'weighted-primary-queue','weighted-fine-queue','weighted-fine-primary-queue'].includes(x))),
    ...motion(['closed-queue','scramble-queue','scramble-temporal','closed-temporal']),
  ]],
  ['study-coverage',[
    ...cinematic(focus),...cinematic(focus,true),
    ...production(focus),...production(focus,true),
    ...motion(['closed-queue','closed-temporal','footprint-queue','footprint-temporal',
      'footprint-sparse-queue','footprint-sparse-temporal']),
  ]],
  ['study-cost',[
    ...reinvest(true,false),...reinvest(true,true),
    ...reinvest(false,false),...reinvest(false,true),
    'test-closed-temporal-8-quick-sequence','test-weighted-primary-temporal-10-quick-sequence',
    'test-weighted-fine-primary-temporal-10-quick-sequence','test-closed-fine-temporal-8-quick-sequence',
  ]],
  ['study-light',[
    ...cinematic(lamps),...cinematic(roomLamps,true),
    ...production(lamps),...production(roomLamps,true),
  ]],
  ['study-mix',[
    ...cinematic(combined),...cinematic(roomCombined,true),
    ...production(combined),...production(roomCombined,true),
  ]],
  ['study-step',[false,true].flatMap(large=>[
    ...step(false,24,large,large),...step(false,40,large,!large),
    ...step(true,8,large,!large),...step(true,10,large,large),
  ])],
  ['study-net',[
    ...cinematic(netQueue),...cinematic(roomNet,true),
    ...production(netQueue),...production(roomNet,true),
    ...motion(net.map(v=>v+'-temporal')),
  ]],
  ['study-receiver',[
    ...surfaces(false,false),...surfaces(false,true),
    ...surfaces(true,false),...surfaces(true,true),
  ]],
  ['study-depth',[
    ...survival(false,false),...survival(false,true),
    ...survival(true,false),...survival(true,true),
  ]],
  ['study-solar',[
    ...reflected(true,'hd'),...reflected(false,'hd'),
    ...reflected(false,'room'),...reflected(true,'room'),
  ]],
  ['study-solar4k',[
    ...reflected(true,'4k'),...reflected(false,'4k'),
  ]],
  ['study-reflection',[0,128,512,2048].flatMap(n=>{
    const suffix=(n?'-solar'+n:'')+'-temporal-'
    return ['test-footprint-depth-hard'+suffix+'8-quick-sequence',
      'detail-motion-footprint-facing-hard'+suffix+'24-high-sequence']
  })],
  ['study-matte',[
    ...matte(true,false),...matte(true,true),
    ...matte(false,false),...matte(false,true),
  ]],
  ['study-action',[
    ...motion(['film-mid-queue','film-shadow-queue','film-shadow-temporal','film-mid-temporal']),
    ...motion(['footprint-depth-hard-solar512-queue','footprint-depth-hard-solar512-temporal']),
    'test-footprint-matte-sparse-solar512-temporal-10-quick-sequence',
    'test-footprint-matte-sparse-solar512-queue-10-quick-sequence',
  ]],
  ['study-pace',[
    ...['6-quick','8-quick','8-fast','10-fast','10-quick'].map(b=>'swift-footprint-depth-hard-solar512-queue-'+b),
    ...['10-quick','8-quick'].map(b=>'swift-footprint-depth-hard-sparse-solar512-queue-'+b),
    ...['8-quick','10-quick','12-quick'].map(b=>'swift-footprint-matte-solar512-queue-'+b),
    ...['12-quick','12-fast','10-fast','10-quick','8-quick'].map(b=>'swift-footprint-matte-sparse-solar512-queue-'+b),
    'swift-footprint-matte-coated-solar512-queue-10-quick',
  ]],
  ['study-detail',[
    ...['24-high','40-high','48-high','32-high','16-high','32-high-t030','40-high-t030','40-quick']
      .map(b=>'detail4k-footprint-facing-hard-solar2048-queue-'+b),
    ...['40-high','32-high'].map(b=>'detail4k-footprint-matte-coated-solar2048-queue-'+b),
  ]],
  ['study-disc',[512,4096,16384,65536,2048].map(n=>
    'swift-footprint-depth-hard-solar'+n+'-queue-8-quick-roll')],
  ['study-fringe',[
    ...['queue','temporal','guard-temporal','shield-temporal']
      .map(variant=>'test-footprint-depth-hard-solar512-'+variant+'-8-quick-sequence'),
    ...['shield-temporal','guard-temporal','temporal','queue']
      .map(variant=>'detail-motion-footprint-facing-hard-solar2048-'+variant+'-24-high-sequence'),
  ]],
  ['study-stopping',[
    ...thresholds(cinematic(['closed-queue'],false,40),[18,30,45,65,90]),
    ...thresholds(cinematic(['closed-queue'],true,40),[90,65,45,30,18]),
    ...thresholds(production(['closed-queue'],true,12),[18,55,80,105,130]),
    ...thresholds(production(['closed-queue'],false,12),[130,105,80,55,18]),
  ]],
])

export function expand(names:string[]) {
  return names.flatMap(v=>v.split(',')).flatMap(k=>suites.get(k)??[k])
}

/** A threshold suffix is available only on individual native trials.
 * A request for e.g. baseline-4k-t032 is never a recognized baseline. */
export function overrides(list:string[]) {
  const values=new Map<string, {name:string, threshold:number}[]>()
  for(const name of list) {
    const fit=/^(.+)-t(\d{3})$/.exec(name)
    if(!fit)continue
    const [,base,code]=fit
    const group=values.get(base)??[]
    group.push({name,threshold:Number(code)/1000})
    values.set(base,group)
  }
  return values
}
