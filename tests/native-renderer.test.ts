import { describe,expect,it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { parse } from '../renderer/arguments'
import { distribution, plan } from '../renderer/benchmark'
import { identity } from '../renderer/job'
import { summarize, backgroundWorkers } from '../renderer/telemetry'
import type { Runtime } from '../renderer/platform'

const film='movie with spaces.rgfilm'
const cmd=(...args:string[])=>parse(['render',film,...args])!
const rust=(...args:string[])=>cmd('--backend','rust',...args)
const runtime:Runtime={
  textures:{materials:'stock',hash:'maps',count:9},versions:[],
  info:{device:'OPTIX',name:'test GPU',version:'0.1.0',build:'shader',binaryHash:'exe',
    lookup:'agx',driver:'581',api:'OptiX',gpu:{compute:'8.9',cudaDriver:13000,uuid:'gpu-A',totalMib:8192}},
}

describe('Independent execution and cache keys',()=>{
  it('keeps reference settings intact and resolves both native modes',()=>{
    expect(cmd().backend).toBe('blender')
    expect(cmd().settings).toEqual({width:3840,height:2160,rate:24,preview:false,preset:'cinema-4k',
      samples:96,threshold:.018,shutter:90,exposure:0})
    expect(cmd('--backend','blender')).toEqual(cmd())
    expect(rust().settings.mode).toBe('cinematic')
    expect(rust().settings.denoiser).toBe('oidn')
    expect(rust('--mode','production').settings.denoiser).toBe('oidn-quick')
    expect(parse(['doctor','--backend','rust','--denoiser','off'])?.settings.denoiser).toBe('off')
    expect(rust('--diagnostic','depth').settings.denoiser).toBe('off')
    expect(()=>parse(['doctor','--backend','blender','--denoiser','oidn'])).toThrow()
    expect(rust('--mode','production').settings.samples).toBeLessThan(rust().settings.samples)
    expect(rust('--mode','production').settings.width).toBe(3840)
    expect(rust('--samples','96','--threshold','.018').settings.samples).toBe(96)
    expect(rust().out).not.toEqual(cmd().out)
    expect(rust('--mode','production').out).not.toEqual(rust().out)
  })
  it('uses the same ascending order for every backend in a temporal comparison',()=>{
    for(const flags of [['--experiment','temporal'],['--experiment','quick-temporal'],
      ['--experiment','studio-temporal'],['--experiment','pigment-temporal'],['--chronological']]){
      const {jobs}=plan([film,'--backends','blender,rust,rust-production',...flags])
      expect(jobs.map(x=>x.args.chronological)).toEqual([true,true,true])
    }
    expect(cmd().chronological).toBe(false)
    expect(rust('--experiment','temporal').chronological).toBe(true)
    const native=identity('film',rust('--experiment','priority'),runtime)
    expect(identity('film',rust('--experiment','priority','--chronological'),runtime)).toEqual(native)
  })
  it('rejects unknown modes and incompatible devices instead of falling back',()=>{
    for (const pair of [['--backend','other'],['--mode','production'],['--diagnostic','material'],
      ['--experiment','fixed'],['--threshold','-1']]) expect(()=>cmd(...pair)).toThrow()
    for (const pair of [['--mode','other'],['--device','cuda'],['--device','cpu'],['--experiment','wrong'],
      ['--experiment','query-ordered'],['--experiment','query'],['--experiment','split'],
      ['--diagnostic','shader'],['--blender','app.exe']]) expect(()=>rust(...pair)).toThrow()
  })
  it('never shares receipts between backends, builds, device identities, modes or experiments',()=>{
    const native=identity('film',rust(),runtime)
    expect(identity('film',cmd(),runtime).id).not.toBe(native.id)
    expect(identity('film',rust('--frames','8-10','--resume','--profile'),runtime)).toEqual(native)
    for (const opt of [['--mode','production'],['--diagnostic','normal'],['--experiment','rebuild'],
      ['--experiment','ser'],['--experiment','regroup'],
      ['--experiment','independent'],['--experiment','uniform'],
      ['--experiment','limits'],['--experiment','roulette'],['--experiment','single'],['--experiment','reflection'],
      ['--experiment','hold'],['--experiment','layered'],['--experiment','priority'],
      ['--experiment','fine'],['--experiment','lean'],['--experiment','early-ser'],
      ['--experiment','shadow'],['--experiment','pigment'],['--experiment','view'],
      ['--experiment','microglass'],['--experiment','regularized'],['--experiment','glass-filter'],
      ['--experiment','quick-queue'],['--experiment','quick-temporal'],['--experiment','finish-queue'],
      ['--experiment','studio-queue'],['--experiment','studio-temporal'],
      ['--experiment','pigment-fine'],
      ['--experiment','pigment-priority'],
      ['--experiment','pigment-queue'],
      ['--experiment','pigment-hold'],
      ['--experiment','pigment-impact'],
      ['--experiment','pigment-early'],
      ['--experiment','pigment-temporal'],
      ['--experiment','pigment-cache'],
      ['--experiment','spread'],['--experiment','temporal'],
      ['--experiment','guides'],['--experiment','inlay'],['--experiment','optics'],
      ['--experiment','grain'],['--experiment','compact'],['--experiment','regs-96'],['--experiment','tiled'],['--experiment','joint-tiled'],
      ['--samples','300'],['--shutter','0']]) expect(identity('film',rust(...opt),runtime).id).not.toBe(native.id)
    for (const change of [{driver:'new'},{binaryHash:'new'},{build:'new'},{lookup:'new'},
      {gpu:{...runtime.info.gpu!,uuid:'gpu-B'}}]) {
      expect(identity('film',rust(),{...runtime,info:{...runtime.info,...change}}).id).not.toBe(native.id)
    }
    const gpu={...runtime.info.gpu!,initialFreeMib:1234}
    expect(identity('film',rust(),{...runtime,info:{...runtime.info,gpu}})).toEqual(native)
    expect(()=>identity('film',rust(),{...runtime,info:{...runtime.info,binaryHash:undefined}})).toThrow()
  })
  it('rejects malformed input before any worker is probed',()=>{
    const child=spawnSync(process.execPath,['renderer/cli.ts','render','package.json','--backend','rust'],
      {env:{...process.env,RG_NATIVE:'nonexistent-worker.exe'},encoding:'utf8',windowsHide:true})
    expect(child.status).toBe(1)
    expect(child.stderr).toMatch(/RG Render:/)
    expect(child.stderr).not.toMatch(/worker missing|OptiX|texture/)
  })
})

describe('Benchmark experiment design',()=>{
  it('uses identical inputs and common settings with a fresh job per round',()=>{
    const args=plan([film,'--backends','blender,rust,rust-production','--out','out','--repeat','3',
      '--preset','cinema-hd','--frames','4,8-10','--shutter','120','--samples','24','--exposure=-1'])
    expect(args.jobs.map(j=>j.engine)).toEqual(['blender','rust','rust-production',
      'rust','rust-production','blender','rust-production','blender','rust'])
    expect(new Set(args.jobs.map(j=>j.args.out)).size).toBe(9)
    for (const {args:a} of args.jobs) {
      expect(a.exclusive).toBe(true)
      expect(a.profile).toBe(true)
      expect(a.resume).toBe(false)
      expect(a.device).toBe('OPTIX')
      expect(a.settings).toMatchObject({width:1920,height:1080,samples:24,shutter:120,exposure:-1})
      expect(a.range).toBe('4,8-10')
    }
    for (const bad of [['--repeat','0'],['--repeat','2.1'],['--resume'],['--backends','rust,rust'],
      ['--backends','cpu'],['--expect-sha256','bad']]) expect(()=>plan([film,...bad])).toThrow()
  })
  it('guards benchmark workers without changing normal render or profile behaviour',()=>{
    expect(('exclusive' in cmd('--profile'))).toBe(false)
    expect(backgroundWorkers(42)).toContain('ProcessId <> 42')
    expect(backgroundWorkers()).toContain('--background')
    for (const id of [-1,1.5,NaN,Infinity]) expect(()=>backgroundWorkers(id)).toThrow()
  })
  it('applies experimental switches only to the native jobs',()=>{
    const args=plan([film,'--experiment','irradiance'])
    expect(args.jobs.map(j=>j.args.settings.experiment)).toEqual([undefined,'irradiance','irradiance'])
    expect(()=>plan([film,'--backends','blender','--experiment','fixed'])).toThrow()
  })
  it('separates spatial reconstruction and denoising with stable cache identities',()=>{
    const args=plan([film,'--pixel-filter','box','--denoiser','oidn','--experiment','irradiance'])
    expect(args.jobs.map(j=>j.args.settings.denoiser)).toEqual([undefined,'oidn','oidn'])
    expect(args.jobs.map(j=>j.args.settings.pixelFilter)).toEqual([undefined,'box','box'])
    const keys=[[],['--pixel-filter','box'],['--denoiser','optix'],['--denoiser','oidn-fast'],['--denoiser','off'],
      ['--denoiser','oidn-spatial'],['--denoiser','oidn-quick'],['--denoiser','oidn-balanced']]
    expect(new Set(keys.map(opts=>identity('film',rust(...opts),runtime).id)).size).toBe(keys.length)
    expect(()=>rust('--denoiser','optix','--experiment','no-denoise')).toThrow()
    expect(()=>cmd('--pixel-filter','box')).toThrow()
    expect(()=>rust('--denoiser','automatic')).toThrow()
  })
  it('reports median, nearest rank p95 and missing counters explicitly',()=>{
    expect(distribution([4,1,2,3])).toMatchObject({count:4,mean:2.5,median:2.5,min:1,max:4,p95:4})
    expect(distribution(Array.from({length:20},(_,i)=>i+1))?.p95).toBe(19)
    expect(distribution([])).toBeNull()
    expect(summarize([],[])).toMatchObject({adapterMiB:null,workerPeakMiB:null,thermalLimitedFraction:null})
    const t={seconds:1,state:'P3',memory:2200,utilization:98,watts:null,temperature:73,clock:900,
      powerLimit:true,thermalLimit:false}
    expect(summarize([t,{...t,memory:4000,thermalLimit:true}],[{seconds:1,peakWorkingSetMiB:750}]))
      .toMatchObject({adapterMiB:{peak:4000,mean:3100},workerPeakMiB:750,thermalLimitedFraction:.5,powerW:null})
  })
})
