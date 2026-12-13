import { parseArgs } from 'node:util'
import { basename, extname, resolve } from 'node:path'
import { frameCount } from '../src/cinema/filmPlan.ts'
import type { Movie } from '../src/documents/movie.ts'

const experimentGroups: [string,string[]][] = [
  ['Quality controls',['default','fixed','no-denoise','rebuild','serial']],
  ['Transport',['ser','early-ser','regroup','single','shadow','roulette','caustic','irradiance']],
  ['Shading',['grain','inlay','guides','optics','limits','reflection','view','pigment']],
  ['Sampling',['packed','panels','tiled','joint','joint-tiled','wide','narrow','hold','compact']],
  ['Register limits',['regs-64','regs-96','regs-128']],
  ['Combined',['layered','priority','fine','lean','spread','temporal']],
  ['Pigment variants',['pigment-fine','pigment-priority','pigment-queue','pigment-hold','pigment-impact','pigment-early','pigment-temporal','pigment-cache']],
]
export const experiments = experimentGroups.flatMap(([,items])=>items)

export function experimentHelp(){
  return ['RG Render · native experiments','',
    'Use --experiment ID on a native still, preview, render or benchmark.',
    'Every setting is part of the frame cache identity. See renderer/native/BENCHMARK.md.',
    ...experimentGroups.flatMap(([label,ids])=>['',label,'  '+ids.join('  ')])].join('\n')
}

export const help = `RG Render · Morning Workshop

  rg-render doctor [--backend rust]
  rg-render inspect "Breakfast Bell.rgfilm"
  rg-render still "Breakfast Bell.rgfilm" --at 0.600 --width 3840
  rg-render preview "Breakfast Bell.rgfilm" --fps 24
  rg-render render "Breakfast Bell.rgfilm" --preset cinema-4k --resume

  rg-render render "Breakfast Bell.rgfilm" --backend rust --mode production
  rg-render benchmark "Breakfast Bell.rgfilm" --backends blender,rust,rust-production

  --backend NAME   blender (default) or rust (NVIDIA OptiX).
  --mode NAME      Native cinematic (default) or production.
  --diagnostic ID  Native material, normal, depth, albedo, variance, visibility, early, late or beauty.
  --pixel-filter X Native blackman-harris (default) or box reconstruction.
  --denoiser NAME  Native oidn, oidn-balanced, oidn-quick, oidn-spatial, oidn-fast, optix or off.
  --experiment ID  Native research mode. Use rg-render help experiments to list options.
  --backends LIST  Benchmark a comma-separated list in fresh directories.
  --repeat N       Benchmark repetitions, 1–10. Order rotates each time.
  --out DIR        Dedicated job directory. Existing jobs require --resume.
  --frames LIST    Zero-based inclusive ranges, e.g. 0,38-47,119.
  --resume         Check hashes and repair missing or damaged frames.
  --preset NAME    cinema-4k (default render) or cinema-hd.
  --fps N          Integer 1–120, default 24. Speed comes from the film.
  --width N        A multiple of 32 for 16:9. Default still width is 3840.
  --samples N      Sample cap. Native modes have their own default budgets.
  --threshold N    Override the backend's adaptive noise threshold (0–1).
  --shutter DEG    0–360. Default 90 for motion or 0 for stills.
  --exposure EV    Fixed AgX exposure offset, e.g. --exposure=-0.5.
  --device NAME    auto, optix, cuda or cpu. Auto probes each in order.
  --blender PATH   Blender executable, also settable with RG_BLENDER.
  --chronological  Render in ascending order, preserving adjacent frames.
  --profile        Collect GPU and memory counters during the worker run.
  --mp4-only       Skip the ProRes 422 HQ master for a full render.

A partial range writes numbered OpenEXR and PNG frames. Resume without
--frames to finish and encode. Legacy .rgtake files use a silent default edit.`

export function parse(argv:string[]) {
  const string={type:'string'} as const, flag={type:'boolean'} as const
  const {values:v, positionals:[action,file,...extra]}=parseArgs({
    args:argv,allowPositionals:true,strict:true,options:{
      help:{...flag,short:'h'}, out:string, at:string, fps:string, width:string, frames:string,
      samples:string, shutter:string, exposure:string, device:string, blender:string,
      backend:string, mode:string, diagnostic:string, experiment:string, threshold:string,
      'pixel-filter':string, denoiser:string,
      preset:string, profile:flag, resume:flag, chronological:flag, 'mp4-only':flag,
    },
  })
  if (v.help || !action || action==='help') return
  if (action!=='doctor' && action!=='inspect' && action!=='preview' && action!=='still' && action!=='render')
    throw Error('Unknown command '+action+'. Run rg-render --help.')
  if (extra.length || (action==='doctor' ? file!==undefined : !file))
    throw Error(action==='doctor' ? 'doctor takes no input.' : 'Supply one .rgfilm or .rgtake path. Quote paths containing spaces.')
  const device=(v.device ?? 'auto').toUpperCase()
  if (!['AUTO','OPTIX','CUDA','CPU'].includes(device)) throw Error('Choose auto, optix, cuda or cpu.')
  const backend=v.backend??'blender'
  if (backend!=='blender' && backend!=='rust') throw Error('Choose --backend blender or rust.')
  const native=backend==='rust'
  if (native && device!=='AUTO' && device!=='OPTIX') throw Error('Rust requires --device optix or auto.')
  const mode=v.mode??'cinematic'
  if (!['cinematic','production'].includes(mode)) throw Error('Choose --mode cinematic or production.')
  const diagnostic=v.diagnostic??'beauty', experiment=v.experiment??'default'
  if (!['beauty','normal','material','depth','albedo','variance','visibility','early','late'].includes(diagnostic))
    throw Error('Unknown --diagnostic. Run rg-render --help.')
  if (!experiments.includes(experiment))
    throw Error('Unknown --experiment. Run rg-render help experiments.')
  const pixelFilter=v['pixel-filter']??'blackman-harris'
  const denoiser=v.denoiser??(experiment==='no-denoise'||diagnostic!=='beauty'?'off':mode==='production'?'oidn-fast':'oidn')
  if (!['box','blackman-harris'].includes(pixelFilter)) throw Error('Unknown --pixel-filter.')
  if (!['optix','oidn','oidn-fast','oidn-balanced','oidn-quick','oidn-spatial','off'].includes(denoiser)) throw Error('Unknown --denoiser.')
  if (experiment==='no-denoise' && denoiser!=='off') throw Error('Conflicting --denoiser and --experiment.')
  const allowed:string[] = action==='inspect' ? [] : ['device','backend',...native?[]:['blender']]
  if (native&&action==='doctor') allowed.push('denoiser')
  if (['preview','still','render'].includes(action)) {
    allowed.push('profile','width','samples','shutter','exposure','out','resume','fps','threshold')
    if (native) allowed.push('mode','diagnostic','experiment','denoiser','pixel-filter')
    if (action==='still') allowed.push('at')
    else allowed.push('frames','chronological')
    if (action==='render') allowed.push('preset','mp4-only')
  }
  for (const key of Object.keys(v)) if (!allowed.includes(key)) throw Error('--'+key+' does not apply to '+action+'.')
  const preset=action==='render' ? v.preset ?? 'cinema-4k' : action
  if (action==='render' && preset!=='cinema-4k' && preset!=='cinema-hd')
    throw Error('Choose cinema-4k or cinema-hd.')
  const preview=action==='preview', still=action==='still'
  function number(s:string|undefined, fallback:number, key:string, min:number, max:number, step=0) {
    if (s===undefined) return fallback
    const n=Number(s)
    if (!s.trim() || !Number.isFinite(n) || n<min || n>max || (step && n%step!==0))
      throw Error('Invalid --'+key+'. Expected '+min+' to '+max+(step?' in steps of '+step:'')+'.')
    return n
  }
  const width=number(v.width, preview?960:preset==='cinema-hd'?1920:3840,'width',160,7680,32)
  const at=still ? number(v.at,0,'at',0,60.1) : undefined
  const production=native && mode==='production'
  const sampleCap=native ? preview?8:production?12:48 : preview?16:96
  const settings={
    preset, width, height:width*9/16, rate:number(v.fps,24,'fps',1,120,1), preview,
    ...(at===undefined?{}:{at}),
    samples:number(v.samples,sampleCap,'samples',1,4096,1),
    threshold:number(v.threshold,preview || production ? .055 : .018,'threshold',0,1), shutter:number(v.shutter,still?0:90,'shutter',0,360),
    exposure:number(v.exposure,0,'exposure',-4,4),
    ...(native?{mode,diagnostic,experiment,denoiser,pixelFilter}:{}),
  }
  const label=file ? basename(file,extname(file)).replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,72) : ''
  const out=resolve(v.out ?? 'output/rg-render/'+label+'-'+preset+'-'+width+(still?'-'+at:'')+(native?'-rust-'+mode:''))
  return {action,file:file && resolve(file),backend,device,blender:v.blender,out,settings,
    range:v.frames,chronological:v.chronological??(experiment==='temporal'||experiment==='pigment-temporal'),profile:v.profile??false,resume:v.resume??false,master:action==='render' && !v['mp4-only']}
}

export type Command = NonNullable<ReturnType<typeof parse>> & {readonly exclusive?:boolean}

export function sequence(args: Command, movie: Movie) {
  const {duration}=movie.take, {speed}=movie.choices
  if (args.action==='still') {
    if ((args.settings.at ?? 0)>duration) throw Error('Still time exceeds '+duration+' take seconds.')
    return {count:1,frames:[0]}
  }
  const count=frameCount(duration,args.settings.rate,speed)
  return {count,frames:rangeList(args.range,count)}
}

export function rangeList(range:string|undefined,count:number) {
  if (range===undefined) return Array.from({length:count},(_,i)=>i)
  const frames=new Set<number>()
  for (const item of range.split(',')) {
    const m=/^(\d+)(?:-(\d+))?$/.exec(item.trim())
    const first=m?Number(m[1]):-1, last=m?Number(m[2]??m[1]):-1
    if (first<0 || last<first || last>=count)
      throw Error('Invalid frame range '+item+'. Expected 0 through '+(count-1)+' inclusive.')
    for (let i=first;i<=last;i++) frames.add(i)
  }
  return [...frames].sort((a,b)=>a-b)
}

export const frameName=(index:number)=>String(index).padStart(6,'0')
