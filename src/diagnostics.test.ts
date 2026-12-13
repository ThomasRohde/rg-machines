import { describe, expect, it } from 'vitest'
import type { Hit, Part, Take } from './model'
import { makePart } from './catalog/mechanisms'
import { diagnostics } from './diagnostics'
import { makeAWish } from './collection/wish'

function hit(t: number, type: Hit['type'], a: string, b='', result?: Hit['result']): Hit {
  return {t,type,a,b,result,impulse:1,pos:[0,0,0]}
}
function take(parts: Part[], hits: Hit[]): Take {
  return {
    machine:{version:1,name:'Test',space:'table',parts,views:[],duration:4},
    keys:[],samples:new Float32Array(),fps:60,duration:4,hits,hz:240,computeMs:0,
  }
}

describe('Run diagnostics',()=>{
  it('distinguishes a missing candle signal from an impact and a working confetti branch',()=>{
    const recording = take(makeAWish().parts,[
      hit(.1,'roll','marble','track'),
      hit(.8,'impact','marble','cup'),
      hit(.921,'signal','pump'),
      hit(.925,'impact','candle','marble'),
      hit(.933,'signal','wheel','pump'),
      hit(.971,'signal','party','wheel'),
    ])
    const report = diagnostics(recording)
    expect(report.events).toEqual(recording.hits.slice(1))
    expect(report.hasSignals).toBe(true)
    expect(report.action(report.events[2])).toBe('Impact')
    expect(report.outcome).toBe('Puff at 0.921 s. Pinwheel turned at 0.933 s. Confetti at 0.971 s.')
    expect(report.outcomes(['candle','pump','party'])).toEqual([
      {partId:'candle',status:'not_recorded',action:null,timeSeconds:null,eventIndex:null,count:0},
      {partId:'pump',status:'recorded',action:'Puff',timeSeconds:.921,eventIndex:1,count:1},
      {partId:'party',status:'recorded',action:'Confetti',timeSeconds:.971,eventIndex:4,count:1},
    ])
  })

  it('includes events outside both the headline and the current page and preserves guide results',()=>{
    const parts = [makePart('loop','loop'),makePart('switchtrack','track'),makePart('marble','ball')]
    const report = diagnostics(take(parts,[
      hit(.1,'signal','track','ball'),
      ...Array.from({length:30},()=>hit(.2,'impact','ball','track')),
      hit(.3,'signal','loop','ball','lost'),
      hit(.4,'signal','loop','ball','returned'),
      hit(.5,'signal','loop','ball'),
      hit(.6,'signal','track','ball','alternate'),
    ]))
    expect(report.outcome).toBe('Lost contact at 0.300 s. Rolled back at 0.400 s. Over the top at 0.500 s. Second route at 0.600 s.')
    expect(report.outcomes(['track','loop','ball'])).toMatchObject([
      {action:'Route changed',count:2,eventIndex:0},
      {action:'Lost contact',count:3,eventIndex:31},
      {status:'not_recorded'},
    ])
  })

  it('identifies each struck instrument on either side of the contact',()=>{
    const parts = [makePart('bell','one'),makePart('bell','two'),makePart('chime','bar'),makePart('marble','ball')]
    const report = diagnostics(take(parts,[hit(.5,'bell','ball','two'),hit(1.00833,'chime','bar','ball')]))
    expect(report.hasSignals).toBe(false)
    expect(report.outcome).toBe('Bell struck at 0.500 s. Chime struck at 1.008 s.')
    expect(report.outcomes(['bar','one','two','ball'])).toMatchObject([
      {action:'Chime struck',timeSeconds:1.00833,eventIndex:1},
      {status:'not_recorded'},
      {action:'Bell struck',timeSeconds:.5,eventIndex:0},
      {status:'not_recorded'},
    ])
    expect(diagnostics(take(parts,[])).outcome).toBe('The bell stayed silent. The chime stayed silent.')
    expect(diagnostics(take([],[])).outcome).toBe('No bell in this design.')
  })
})
