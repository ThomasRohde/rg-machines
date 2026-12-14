import {describe,expect,it} from 'vitest'
import {expand,overrides,suites} from '../scripts/renderer-suites'
import {describeNative,experiments} from '../renderer/native-options'

describe('Paired rendering experiments',()=>{
  it('uses the same experiment names in studies and on the CLI',()=>{
    for(const [name,count] of [['study-optics',64],['study-visibility',34],
      ['study-coverage',42],['study-stopping',20]] as const) {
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
