import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {expand,overrides,suites,calibrationCaps,pathCosts} from '../scripts/renderer-suites'
import {nativeQuality,presets,describeNative,experiments,experimentHelp,filmTests,lightTests,opticalTests,selectionTests,launchTests,surfaceTests,survivalTests,matteTests,solarTests,historyTests} from '../renderer/native-options'

describe('Paired rendering experiments',()=>{
  it('uses the same delivery programs as the Rust worker and preserves clean controls',()=>{
    const build=readFileSync('renderer/native/kernels/build.rs','utf8')
    for(const mode of ['production','cinematic'] as const){
      const preset=presets[mode]
      expect(build).toContain('"'+mode.toUpperCase()+'", "'+preset.program.replaceAll('-','_')+'_queue"')
      const options=nativeQuality(mode,false,'beauty','default')
      expect(options).toEqual({samples:preset.cap,threshold:preset.threshold,
        denoiser:preset.denoiser,chronological:preset.temporal})
      expect(describeNative(mode,'default',options.samples)).toContain(preset.program)
      if(preset.solar)expect(describeNative(mode,'default',options.samples)).toContain(preset.solar+(preset.solar>2048?' samples near solar reflections':' extra direct solar samples'))
      expect(describeNative(mode,'fixed',32)).toContain('fixed samples 32 per pixel')
      expect(describeNative(mode,'uniform',96)).toContain('adaptive cap 96 per pixel')
      for(const id of ['independent','no-denoise','fixed','uniform'])
        expect(nativeQuality(mode,false,'beauty',id).chronological).toBe(false)
      expect(nativeQuality(mode,false,'material','default').denoiser).toBe('off')
    }
  })

  it('changes one setting at a time on the delivery transport and reverses the second order',()=>{
    for(const mode of ['production','cinematic'] as const) {
      const studies=pathCosts(mode)
      const preset=presets[mode]
      expect(studies[0].settings).toEqual({samples:96,threshold:.018,denoiser:'oidn',chronological:true,experiment:'fixed'})
      expect(studies[1].settings.experiment).toBe('uniform')
      expect(studies[2].settings.experiment).toBe(preset.program+'-queue')
      expect(studies.at(-1)?.settings).toEqual({samples:preset.cap,threshold:preset.threshold,
        denoiser:preset.denoiser,chronological:true,experiment:preset.solar?'independent':preset.program+'-queue'})
      for(let i=1;i<studies.length;i++){
        const a=studies[i-1].settings,b=studies[i].settings
        const keys=Object.keys(a) as (keyof typeof a)[]
        expect(keys.filter(k=>a[k]!==b[k])).toHaveLength(1)
      }
    }
    const names=expand(['study-path-cost'])
    expect(names).toEqual([...pathCosts('cinematic'),...pathCosts('production').reverse()].map(s=>s.name))
    expect(new Set(names).size).toBe(names.length)
  })

  it('exposes both launch modes of every paired research program',()=>{
    const source=readFileSync('renderer/native/kernels/variants.rs','utf8')
    const pairs=[...source.matchAll(/\(\s*"([a-z-]+)"\s*,\s*"[A-Z,_]+"\s*,?\s*\)/g)]
    expect(pairs.length).toBeGreaterThan(0)
    const cli=[...matteTests,...survivalTests,...surfaceTests,...filmTests,...lightTests,...opticalTests,...selectionTests.filter(v=>!v.startsWith('scramble'))]
    const codes=pairs.flatMap(([,name])=>[name+'-queue',name+'-temporal'])
    expect(codes.sort()).toEqual(cli.sort())
  })

  it('calibrates Cycles with the same caps at both sizes in opposite order',()=>{
    const extract=(size:string)=>expand(['calibrate-'+size]).map(name=>{
      expect(name.startsWith('calibrate-'+size+'-')).toBe(true)
      return Number(name.split('-').at(-1))
    })
    expect(extract('4k')).toEqual(calibrationCaps)
    expect(extract('hd')).toEqual(calibrationCaps.toReversed())
    expect(calibrationCaps.toSorted((a,b)=>a-b)).toEqual([2,4,6,8,10,12,16,20,24,28,32,40,48,64,96])
  })

  it('keeps preview, numerical controls and inherited research defaults distinct',()=>{
    for(const mode of ['production','cinematic'] as const){
      const preview=nativeQuality(mode,true,'beauty','default')
      expect(preview).toMatchObject({samples:24,threshold:.055,chronological:true})
      expect(nativeQuality(mode,false,'beauty','uniform').samples).toBe(96)
      expect(nativeQuality(mode,false,'beauty','independent').samples).toBe(presets[mode].cap)
      expect(nativeQuality(mode,false,'beauty','ser').samples).toBe(mode==='production'?12:48)
      expect(nativeQuality(mode,false,'material','default').chronological).toBe(false)
    }
  })

  it('lists every research option once in a terminal-width column',()=>{
    const lines=experimentHelp().split('\n')
    expect(Math.max(...lines.map(line=>line.length))).toBeLessThanOrEqual(100)
    expect(lines.filter(line=>line.startsWith('  ')).flatMap(line=>line.trim().split(/\s+/)))
      .toEqual(experiments)
  })

  it('uses the same experiment names in studies and on the CLI',()=>{
    for(const [name,count] of [['study-optics',64],['study-visibility',34],
      ['study-coverage',42],['study-stopping',20],['study-light',80],['study-mix',124],['study-cost',28],
      ['study-step',16],['study-net',20],['study-receiver',72],['study-depth',82],['study-solar',16],['study-solar4k',8],['study-reflection',8],['study-matte',56],
      ['study-action',8],['study-pace',16],['study-detail',10],['study-fringe',8],['study-disc',5]] as const) {
      const trials=expand([name])
      expect(trials).toHaveLength(count)
      expect(new Set(trials).size).toBe(count)
      for(const path of trials) {
        const match=/^(?:test-scout|detail-scout|detail-motion|test|detail4k|detail|fast|swift)-(.+?)-\d+-(?:high|quick|fast)/.exec(path)
        expect(match).toBeTruthy()
        const option=match![1]
        expect(experiments).toContain(option==='base'?'pigment':option)
      }
    }
    expect(new Set(experiments).size).toBe(experiments.length)
  })

  it('compares the time saved on visibility at equal and increased sample counts',()=>{
    const names=expand(['study-cost'])
    expect(names.slice(0,4)).toEqual([
      'fast-closed-queue-8-quick','fast-weighted-primary-queue-8-quick',
      'fast-weighted-primary-queue-10-quick','fast-closed-queue-10-quick',
    ])
    expect(names[14]).toBe('detail-weighted-primary-queue-32-high')
    expect(names.slice(24).every(n=>n.includes('-temporal-'))).toBe(true)
  })

  it('anchors both sets and reverses the order of the lamp treatments',()=>{
    const names=expand(['study-light'])
    for(const start of [0,40]){
      const flat=names.slice(start,start+20)
      const other=names.slice(start+20,start+40).map(x=>x.replace('test-scout-','fast-').replace('detail-scout-','detail-'))
      expect(flat[0]).toContain('closed-queue')
      expect(other).toEqual([flat[0],...flat.slice(1).reverse()])
    }
    expect(describeNative('cinematic','half-warp-temporal',96)).toContain('24 base · 48 metal · 96 glass')
  })

  it('holds three anchors in the combined film study and caps sparse sets',()=>{
    const names=expand(['study-mix'])
    const n=names.length/4
    for(const start of [0,n*2]){
      const flat=names.slice(start,start+n)
      const other=names.slice(start+n,start+n*2).map(x=>x.replace('test-scout-','fast-').replace('detail-scout-','detail-'))
      expect(flat[0]).toContain('closed-queue')
      expect(flat[1]).toContain('panel-all-queue')
      expect(flat[2]).toContain('near-warp-queue')
      expect(other).toEqual([flat[0],...flat.slice(1).reverse()])
    }
    expect(describeNative('production','footprint-film-sparse-temporal',32)).toContain('6 base · 16 edge or metal · 24 metal edge · 32 glass')
    expect(describeNative('cinematic','film-slope-queue',96)).toContain('24 base · 48 metal · 96 glass')
  })

  it('separates step-only pairs from changes to the samples',()=>{
    expect(launchTests).toHaveLength(24)
    const jobs=expand(['study-step'])
    for(let i=0;i<jobs.length;i+=2){
      const pair=jobs.slice(i,i+2)
      expect(pair[0].replace('-aligned','')).toEqual(pair[1].replace('-aligned',''))
      expect(pair.filter(name=>name.includes('-aligned'))).toHaveLength(1)
      expect(pair[0].includes('-aligned')).toBe(!jobs[i<8?i+8:i-8].includes('-aligned'))
    }
    const nets=expand(['study-net'])
    expect(nets.every(k=>!k.includes('-aligned'))).toBe(true)
    expect(nets.slice(16).every(k=>k.endsWith('-temporal-8-quick-sequence'))).toBe(true)
    expect(describeNative('production','footprint-film-sparse-aligned-queue',40)).toContain('8 base')
    expect(describeNative('cinematic','film-mid-tiled-queue',96)).toContain('24 base')
  })

  it('holds a matched anchor and measures each new treatment on both sets',()=>{
    const jobs=expand(['study-receiver'])
    const keys=new Set(surfaceTests.filter(x=>x.endsWith('-queue')))
    for(const mode of ['cinematic','production']){
      const prefix=mode==='production'?['fast-','test-scout-']:['detail-','detail-scout-']
      const series=prefix.map((head,k)=>jobs.filter(n=>n.startsWith(head)&&(!n.startsWith(prefix[1])||!!k))
        .map(n=>n.slice(head.length,n.indexOf('-queue')+6)))
      const [a,b]=series
      expect(a[0]).toBe('footprint-film-queue')
      expect(b).toEqual([a[0],...a.slice(1).reverse()])
      for(const path of a.slice(1))keys.delete(path)
    }
    expect(keys.size).toBe(0)
    expect(describeNative('production','footprint-full-edge-queue',32)).toContain('32 metal edge')
    expect(describeNative('production','footprint-blend-edge-temporal',32)).toContain('32 metal edge')
  })

  it('does not expose failed schedules and labels the actual mixed-metal allocation',()=>{
    for(const mode of ['queue','temporal']){
      expect(experiments).not.toContain('footprint-unordered-'+mode)
      expect(describeNative('production','footprint-depth-edge-sparse-'+mode,40)).toContain('8 base · 20 edge or metal · 40 metal edge')
      expect(describeNative('cinematic','footprint-facing-exact-'+mode,96)).toContain('72 metal edge')
      expect(describeNative('cinematic','footprint-facing-lacquer-'+mode,160)).toContain('160 metal edge')
    }
    const names=expand(['study-depth'])
    for(const path of survivalTests.filter(x=>x.endsWith('-queue'))){
      expect(names.some(n=>n.startsWith('fast-'+path+'-'))).toBe(true)
      expect(names.some(n=>n.startsWith('test-scout-'+path+'-'))).toBe(true)
    }
  })

  it('charges only a separate solar budget to probe-classified glass',()=>{
    const source=readFileSync('renderer/native/kernels/variants.rs','utf8')
    const stems=[...source.matchAll(/\(\s*"(footprint-[a-z-]+)"\s*,\s*"([A-Z,_]+)"/g)]
      .filter(x=>x[2].split(',').includes('FOOTPRINT')).map(x=>x[1])
    expect(solarTests.slice().sort()).toEqual(stems.flatMap(stem=>
      [128,512,2048,4096,16384,65536].flatMap(n=>['-queue','-temporal'].map(k=>stem+'-solar'+n+k))).sort())
    for(const n of [128,512,2048]){
      const description=describeNative('production','footprint-depth-edge-sparse-solar'+n+'-queue',40)
      expect(description).toContain('8 base · 20 edge or metal · 40 metal edge · 40 glass')
      expect(description).toContain(n+' extra direct solar samples')
    }
    for(const n of [4096,16384,65536]){
      const description=describeNative('production','footprint-depth-hard-solar'+n+'-queue',32)
      expect(description).toContain('32 pilot rays on selected glass then '+n+' samples')
    }
    const names=expand(['study-disc'])
    expect(names.map(k=>k.match(/solar(\d+)/)![1])).toEqual(['512','4096','16384','65536','2048'])
    expect(new Set(names.map(k=>k.replace(/solar\d+/,'solar'))).size).toBe(1)
    expect(describeNative('production','footprint-depth-edge-sparse-queue',40)).not.toContain('extra')
  })

  it('limits history protection to temporal kernels that identify both edges',()=>{
    const source=readFileSync('renderer/native/kernels/variants.rs','utf8')
    const stems=[...source.matchAll(/\(\s*"(footprint-[a-z-]+)"\s*,\s*"([A-Z,_]+)"/g)]
      .filter(x=>['METAL_EDGE','OPTICAL_FLOOR','FOOTPRINT'].every(t=>x[2].split(',').includes(t)))
      .map(x=>x[1])
    expect(historyTests.slice().sort()).toEqual(stems.flatMap(stem=>
      [128,512,2048,4096,16384,65536].flatMap(n=>['-guard','-shield'].map(k=>stem+'-solar'+n+k+'-temporal'))).sort())
    const names=expand(['study-fringe'])
    for(const id of names){
      expect(names).toContain(id.replace(/-(guard-|shield-)?temporal-/,'-queue-'))
    }
    expect(describeNative('production','footprint-depth-hard-solar512-guard-temporal',32)).toContain('protect glass edges')
    expect(describeNative('cinematic','footprint-facing-hard-solar2048-shield-temporal',96)).toContain('mixed metal edges')
  })

  it('reserves the same glass treatment in each 4K sampling ladder',()=>{
    for(const [suite,solar] of [['study-pace','solar512'],['study-detail','solar2048']]){
      expect(expand([suite]).every(id=>id.includes('-'+solar+'-queue-'))).toBe(true)
    }
    const ids=expand(['study-action'])
    expect(ids.every(id=>id.endsWith('-sequence'))).toBe(true)
    for(const id of ids)expect(ids).toContain(id.includes('-queue-')?
      id.replace('-queue-','-temporal-'):id.replace('-temporal-','-queue-'))
  })

  it('protects the full mixed-metal budget while changing the visibility work',()=>{
    for(const test of matteTests){
      const mode=describeNative('production',test,40)
      expect(mode).toContain('40 metal edge · 40 glass')
      expect(mode).toContain(test.includes('-sparse-')?'8 base':'10 base')
    }
    const ids=expand(['study-matte'])
    expect(ids.every(id=>id.includes('-solar512-queue-'))).toBe(true)
    for(const [a,b,n] of [[0,22,22],[44,50,6]]){
      const first=ids.slice(a,a+n)
      const second=ids.slice(b,b+n).map(name=>name.replace('test-scout-','fast-').replace('detail-scout-','detail-'))
      expect(second).toEqual([first[0],...first.slice(1).reverse()])
    }
  })

  it('leaves normal jobs in order and separates threshold trials',()=>{
    expect(expand(['baseline-hd,native-hd','repeat-4k'])).toEqual(['baseline-hd','native-hd','repeat-4k'])
    const set=suites.get('study-stopping')!
    expect(overrides(set).size).toBe(4)
    expect(overrides(set).get('detail-closed-queue-40-high')?.map(x=>x.threshold))
      .toEqual([.018,.030,.045,.065,.09])
    expect(overrides(['detail-a-t09','detail-a-t090x','detail-a-t.4','-t015']).size).toBe(0)
    expect(describeNative('production','footprint-sparse-queue',32)).toContain('6 base · 16 edge or metal · 24 metal edge · 32 glass')
  })
})
