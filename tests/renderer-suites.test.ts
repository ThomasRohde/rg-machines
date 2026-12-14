import {readFileSync} from 'node:fs'
import {describe,expect,it} from 'vitest'
import {expand,overrides,suites} from '../scripts/renderer-suites'
import {describeNative,experiments,filmTests,lightTests,opticalTests,selectionTests} from '../renderer/native-options'

describe('Paired rendering experiments',()=>{
  it('exposes both launch modes of every paired research program',()=>{
    const source=readFileSync('renderer/native/kernels/variants.rs','utf8')
    const pairs=[...source.matchAll(/\(\s*"([a-z-]+)"\s*,\s*"[A-Z,_]+"\s*,?\s*\)/g)]
    expect(pairs.length).toBeGreaterThan(0)
    const cli=[...filmTests,...lightTests,...opticalTests,...selectionTests.filter(v=>!v.startsWith('scramble'))]
    const codes=pairs.flatMap(([,name])=>[name+'-queue',name+'-temporal'])
    expect(codes.sort()).toEqual(cli.sort())
  })

  it('uses the same experiment names in studies and on the CLI',()=>{
    for(const [name,count] of [['study-optics',64],['study-visibility',34],
      ['study-coverage',42],['study-stopping',20],['study-light',80],['study-mix',124],['study-cost',28]] as const) {
      const trials=expand([name])
      expect(trials).toHaveLength(count)
      expect(new Set(trials).size).toBe(count)
      for(const path of trials) {
        const match=/^(?:test-scout|detail-scout|test|detail|fast)-(.+?)-\d+-(?:high|quick)/.exec(path)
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
