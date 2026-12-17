import { describe,it,expect } from 'vitest'
import { existsSync,readFileSync,writeFileSync } from 'node:fs'
import { batches,inventoryForRelease } from './release-inventory'
import { catalog,essentials,families } from '../src/catalog/inventory'
import { scenes } from '../src/collection'
import { coversBySlug } from './catalog-covers'
import { choiceId } from '../src/catalog/catalog'
import { machine } from '../src/collection/tools'
import { bodies } from '../src/physics/layout'
import { machineFrom } from '../src/documents/format'
import { placementProblem } from '../src/documents/placement'
import { mechanisms } from '../src/catalog/mechanisms'
import { readPreferences } from '../src/catalog/collection'

describe('Historical catalogue',()=>{
  it('distinguishes a full set from a damaged over-capacity tray',()=>{
    const all=families.flatMap(f=>f.variants.flatMap(v=>f.finishes.map(finish=>catalog.choose(f.id,v.id,finish))))
    const preferences=(n:number)=>JSON.stringify({version:1,dock:false,dense:false,height:46,sets:[],
      favorites:[],recent:[],trays:{table:all.slice(0,n)}})
    expect(readPreferences(preferences(128)).trays.table).toHaveLength(128)
    expect(()=>readPreferences(preferences(129))).toThrow()
  })
  it('frames each example using a moment inside its own recording',()=>{
    expect(Object.keys(coversBySlug).sort()).toEqual(scenes.map(s=>s.slug).sort())
    for(const {slug,build}of scenes){
      const [time,a,b,c,fill]=coversBySlug[slug]
      expect(time).toBeGreaterThanOrEqual(0)
      expect(time).toBeLessThanOrEqual(build().duration)
      expect(Math.hypot(a,b,c)).toBeGreaterThan(0)
      expect(fill).toBeGreaterThan(.7)
      expect(fill).toBeLessThan(.95)
    }
  })
  it('keeps all released choices and eight shelf shortcuts',()=>{
    expect(batches).toHaveLength(scenes.length+1)
    expect(essentials).toEqual(batches[0].slice(0,8))
    const all=families.map(f=>({id:f.id,name:f.name,default:f.default,variants:f.variants.map(v=>v.id),
      choices:f.variants.flatMap(v=>f.finishes.map(finish=>choiceId(catalog.choose(f.id,v.id,finish))))}))
    for(const [i,s] of scenes.entries()){
      const batch=inventoryForRelease(i+1)
      expect(new Set(batch.map(f=>f.summary)).size).toBe(10)
      expect(new Set(batch.map(f=>f.name)).size).toBe(10)
      expect(existsSync('src/collection/previews/'+s.slug+'.webp')).toBe(true)
      expect(new Set(s.build().parts.map(p=>p.kind).filter(k=>batch.some(f=>f.kind===k))).size).toBeGreaterThanOrEqual(4)
    }
    const root=process.env.RG_OUT
    if(root && process.env.RG_BATCH===String(scenes.length).padStart(2,'0')){
      const prev='output/catalogue-expansion/'+String(scenes.length-1).padStart(2,'0')+'/catalogue.json'
      if(existsSync(prev)){
        const before=JSON.parse(readFileSync(prev,'utf8'))
        expect(all.slice(0,-10)).toEqual(before.families)
      }
      const record=(n:number)=>({
        count:n,presets:all.slice(0,n).reduce((s,f)=>s+f.variants.length,0),
        choices:all.slice(0,n).reduce((s,f)=>s+f.choices.length,0),families:all.slice(0,n),
      })
      if(scenes.length===1 && !existsSync(prev))writeFileSync(prev,JSON.stringify(record(10),null,2))
      writeFileSync(root+'/catalogue.json',JSON.stringify(record(all.length),null,2))
    }
  })
  it('checks rotation, impossible placement, authored calibration and independent samples',()=>{
    for(const f of families.slice(10)) {
      const c=catalog.choose(f.id)
      const specimen={...catalog.sample(c),yaw:Math.PI*.42,id:'object'}
      const snapshot=JSON.parse(JSON.stringify(machine('Archive',[specimen])))
      expect(placementProblem([specimen])).toBeUndefined()
      expect(placementProblem([{...specimen,pos:[0,-4,0]}],undefined,'room')).toBeTruthy()
      expect(bodies(specimen).every(b=>b.shapes.every(s=>s.size.every(x=>Number.isFinite(x)&&x>0)))).toBe(true)
      const fields=mechanisms[specimen.kind].parameters
      if(fields){
        const [key,setting]=Object.entries(fields)[0]
        specimen.tune![key]=setting.max+1
        expect(()=>machineFrom(machine('Out of range',[specimen]))).toThrow()
      }
      specimen.length*=1.33
      const old=machineFrom(snapshot).parts[0]
      expect(old.length).not.toEqual(specimen.length)
      expect(old.tune).toEqual(catalog.sample(c).tune)
    }
  })
})
