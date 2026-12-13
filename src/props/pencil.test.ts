import { describe,it,expect } from 'vitest'
import type { Part, Take } from '../model'
import { machine,part } from '../collection/tools'
import { pencilEscape } from '../collection/pencil'
import { simulate } from '../physics/simulate'
import { placementProblem,rotate } from '../documents/placement'
import { bodies } from '../physics/layout'

const run=(parts:Part[])=>simulate(machine('Desk',parts,2.7))
const signal=(t:Take,id:string)=>t.hits.find(h=>h.a===id && h.type==='signal')?.t
const xyz=(t:Take,id:string,time:number,i=0)=>t.samples[(Math.round(time*60)*t.keys.length+t.keys.indexOf(id+':0'))*7+i]

describe('Desk drawer',()=>{
  it('a falling coin levers the jaw, the pencil hits the eraser and trips the catch',async()=>{
    const {parts}=pencilEscape()
    const result=await run(parts)
    expect(result.hits.some(h=>h.a==='fare' && h.b==='catch' && h.type==='impact')).toBe(true)
    expect(signal(result,'catch')).toBeGreaterThan(.6)
    expect(xyz(result,'lead',.5)).toBeLessThan(-.06)
    expect(result.hits.some(h=>h.a==='lead' && h.b==='brake' && h.type==='impact')).toBe(true)
    expect(signal(result,'case')).toBeGreaterThan(1.7)
    const free=await run(parts.filter(p=>p.id!=='brake'))
    expect(xyz(free,'lead',2.3)).toBeGreaterThan(xyz(result,'lead',2.3)+.012)
    const held=await run(parts.filter(p=>p.id!=='fare'))
    expect(signal(held,'catch')).toBeUndefined()
    expect(signal(held,'case')).toBeUndefined()
    expect(xyz(held,'lead',2.5)).toBeLessThan(-.06)
    const turned=rotate(parts,[0,0,0],.5)
    expect(placementProblem(turned)).toBeUndefined()
    expect(signal(await run(turned),'case')).toBeDefined()
  })
  it('a folded ruler falls onto its stop, a level leaf stays flat',async()=>{
    const ruler=part('ruler','r',[0,0,0])
    expect(signal(await run([ruler]),'r')).toBeDefined()
    expect(signal(await run([{...ruler,angle:0}]),'r')).toBeUndefined()
  })
  for(const kind of ['stapler','pen'] as const)it(kind+' only clicks after a stroke',async()=>{
    const prop=part(kind,'button',[0,0,0])
    const load=part('marble','hit',[kind==='stapler'?.04:0,.184,0],{length:.021,mass:.035})
    const t=await run([prop,load])
    expect(signal(t,'button')).toBeDefined()
    if(kind==='pen') expect(xyz(t,'button',2,1)).toBeLessThan(xyz(t,'button',0,1)-.005)
    else expect(Math.abs(xyz(t,'button',2,5))).toBeLessThan(.02)
    expect(signal(await run([prop]),'button')).toBeUndefined()
  })
  it('the core stays hollow, the hexagon contacts its edges and the eraser grips a sloping page',async()=>{
    const tape=part('tape','ring',[0,0,0])
    const ball=part('marble','check',[0,.03,0],{length:.014})
    expect(placementProblem([tape,ball])).toBeUndefined()
    expect(placementProblem([tape,{...ball,pos:[.029,.03,0]}])).toContain('overlaps')
    for(const kind of ['coin','pencil','tape','eraser'] as const){
      const book=part('book','page',[0,0,0],{length:.4,width:.22,angle:-.28})
      const prop=part(kind,'item',[-.10,.127,0])
      const t=await run([prop,book])
      if(kind==='eraser') expect(Math.abs(xyz(t,'item',1)+.1)).toBeLessThan(.01)
      else {
        expect(xyz(t,'item',1)).toBeGreaterThan(-.005)
        expect(Math.abs(xyz(t,'item',.66,5))).toBeGreaterThan(.03)
        const flat=await run([{...prop,pos:[-.1,.0242,0]},{...book,angle:0}])
        expect(xyz(flat,'item',1)).toBeCloseTo(-.1,2)
      }
      if(kind==='pencil')expect(bodies(prop)[0].shapes.filter(s=>s.tag==='facet')).toHaveLength(3)
    }
  })
})
