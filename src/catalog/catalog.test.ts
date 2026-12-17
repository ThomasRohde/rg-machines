import { describe, expect, it } from 'vitest'
import { kinds, type Machine } from '../model'
import { machineFrom, designFile, movers, openFile } from '../documents/format'
import { connection, placementProblem } from '../documents/placement'
import { Catalog, dimensions, type Family } from './catalog'
import { catalog, essentials, families } from './inventory'
import { Collection, readPreferences, storageKey } from './collection'
import { kits } from './kits'
import { mechanisms } from './mechanisms'
import { bodies } from '../physics/layout'
import { imageUrl, photoFile, photoFiles } from './photos'

const empty:Machine={name:'Bench',version:1,duration:3,space:'table',parts:[],views:[]}
const marble=catalog.get('marble')!
const example=(values:Partial<Family>)=>new Catalog([{...marble,...values}])
const small=catalog.choose('marble','small','steel')
const ramp=catalog.choose('ramp','straight')
const retired={...small,variant:'retired'}
function store() {
  const values=new Map<string,string>()
  return {getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value)}}
}
describe('catalog integrity',()=>{
  it('resolves every choice to authored geometry, behavior, dimensions and a shelf photo',()=>{
    expect(essentials).toEqual(kinds.slice(0,8))
    for (const f of families) {
      expect(mechanisms[f.kind].fields.length).toBeGreaterThanOrEqual(2)
      for (const v of f.variants) for(const finish of f.finishes) {
        const c=catalog.choose(f.id,v.id,finish)
        const p=catalog.sample(c)
        expect(catalog.has(c)).toBe(true)
        const file=photoFile(c)
        expect(photoFiles[file],file).toBeTruthy()
        expect(imageUrl(c,f),file).toBe(photoFiles[file])
        expect(p.material).toBe(finish)
        expect(dimensions(p)).toContain('mm')
        expect(bodies(p).some(b=>b.motion===mechanisms[p.kind].motion)).toBe(true)
        expect(movers({...empty,parts:[p]}),f.id).toBe(bodies(p).filter(b=>b.motion!=='fixed').length)
        expect(placementProblem([p])).toBeUndefined()
      }
    }
    const ids=kits.map(k=>k.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const kit of kits) for(const c of kit.items) expect(catalog.has(c)).toBe(true)
  })
  it('rejects duplicate IDs, broken references, impossible dimensions and behavior-specific values',()=>{
    expect(()=>new Catalog([marble,marble])).toThrow(/duplicate/)
    expect(()=>example({variants:[...marble.variants,marble.variants[0]]})).toThrow(/duplicate/)
    expect(()=>example({default:'lost'})).toThrow(/default/)
    expect(()=>example({id:'../broken'})).toThrow(/Invalid/)
    expect(()=>example({finishes:['steel']})).toThrow(/finish/)
    for (const values of [{length:-1},{mass:Infinity},{length:NaN},{width:1},{count:4}]) {
      expect(()=>example({variants:[{id:'classic',label:'Illegal',values}]})).toThrow()
    }
    expect(()=>catalog.choose('bogus')).toThrow()
    expect(()=>catalog.sample(retired)).toThrow(/unavailable/)
    expect(()=>machineFrom({...empty,parts:[{...catalog.sample(ramp),bend:.04}]})).toThrow(/profile/)
  })
  it('finds families by synonym, action, dimensions, preset and material without a duplicate card',()=>{
    expect(catalog.search({query:'  SpHÈre   steel 24 mm  '}).map(m=>m.choice)).toEqual([small])
    expect(catalog.search({query:'steel ball 24mm'})[0]?.choice).toEqual(small)
    expect(catalog.search({query:'straight'}).map(m=>m.choice)).toEqual([ramp,catalog.choose('railway')])
    expect(catalog.search({query:'block'})[0]?.family.id).toBe('support')
    expect(catalog.search({query:'block and tackle'})[0]?.family.id).toBe('tackle')
    expect(catalog.search({query:'pull a gate'}).map(m=>m.family.id)).toContain('pulley')
    expect(catalog.search({query:'guide a marble'})[0].family.id).toBe('ramp')
    const sounds=catalog.search({query:'sound'}).map(m=>m.family.id)
    expect(sounds.slice(0,2)).toEqual(['bell','chime'])
    expect(sounds).toContain('doorstop')
    expect(catalog.search({query:'swing',type:'Motion'})[0].family.id).toBe('pendulum')
    expect(catalog.search({action:'Support a track',type:'Sound'})).toEqual([])
    expect(catalog.search({},[small,retired,ramp]).map(m=>m.choice)).toEqual([small,ramp])
    expect(catalog.search({query:'walnut'},[small,ramp])).toEqual([])
  })
  it('remembers the familiar lever handoff as its maple Striker preset',()=>{
    const source=catalog.choose('pendulum')
    const lever=catalog.sample(catalog.choose('lever'))
    const striker=connection(catalog.sample(source),lever,true)!.part
    expect(catalog.placedChoice(source,striker)).toEqual(catalog.choose('pendulum','striker'))
  })
  it('adds a data-only preset and keeps old document values when the inventory changes',async()=>{
    const extra={id:'pearl',label:'Pearl 18 mm',values:{length:.018,mass:.0075}}
    const expanded=example({variants:[...marble.variants,extra]})
    const [match]=expanded.search({query:'pearl'})
    const p=expanded.sample(match.choice)
    expect(p.length).toBe(.018)
    expect(p.mass).toBe(.0075)
    expect(expanded.search()).toHaveLength(1)
    const file=designFile({...empty,parts:[p]})
    extra.values.mass=.027
    const newer=example({variants:[...marble.variants,extra]})
    expect(newer.sample(match.choice).mass).toBe(.027)
    expect(await openFile(file)).toEqual({...empty,parts:[p]})
    expect(catalog.has(match.choice)).toBe(false)
  })
})
describe('local parts preferences',()=>{
  it('keeps bounded recency and a favorite finish without mutating the scene',()=>{
    const collection=new Collection()
    collection.favorite(small)
    collection.remember(ramp)
    collection.remember(small)
    collection.remember(ramp)
    expect(collection.data.recent).toEqual([ramp,small])
    const other=catalog.choose('marble','large')
    collection.favorite(other)
    expect(collection.data.favorites).toEqual([other])
    collection.favorite(other)
    expect(collection.data.favorites).toEqual([])
    for (let i=0;i<36;i++) collection.remember({...small,family:'part-'+i})
    expect(collection.data.recent).toHaveLength(24)
  })
  it('keeps a named snapshot across reloads while project trays change independently',()=>{
    const storage=store()
    const first=new Collection()
    first.restore(()=>storage)
    first.fill([ramp,small,retired])
    const set=first.saveSet('Start here')
    first.toggle(ramp)
    first.saveSet('My kit',set.id)
    expect(()=>first.saveSet(' MY Kit ')).toThrow(/name/)
    const next=new Collection()
    next.restore(()=>storage)
    expect(next.tray).toEqual([small,retired])
    next.useProject('room')
    expect(next.tray).toEqual([])
    expect(next.data.sets[0]).toEqual({id:set.id,name:'My kit',items:[ramp,small,retired]})
    next.fill(next.data.sets[0].items)
    next.removeSet(set.id)
    expect(next.tray).toHaveLength(3)
    next.useProject('table')
    expect(next.tray).toEqual([small,retired])
    expect(()=>next.fill([small,small])).toThrow()
    expect(()=>next.saveSet('  ')).toThrow()
  })
  it('preserves unreadable preferences, tolerates denied storage, and rejects oversized arrays',()=>{
    const storage=store()
    storage.setItem(storageKey,'not json')
    const p=new Collection()
    p.restore(()=>storage)
    expect(p.warning).toContain('session only')
    p.favorite(small)
    expect(storage.getItem(storageKey)).toBe('not json')
    const q=new Collection()
    q.restore(()=>({getItem:()=>null,setItem:()=>{throw Error('quota')}}))
    q.toggle(ramp)
    expect(q.warning).toContain('session')
    expect(q.tray).toEqual([ramp])
    for(const broken of [{recent:[{}]},{version:2},{sets:[null]},{favorites:Array(1000).fill(small)},
      {trays:{constructor:[small]}},{height:900}])
      expect(()=>readPreferences(JSON.stringify({...q.data,...broken}))).toThrow()
  })
})
