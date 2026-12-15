import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { families, catalog } from '../src/catalog/inventory'
import { mechanisms } from '../src/catalog/mechanisms'
import { kinds, materials } from '../src/model'
import { barFrequency } from '../src/physics/chime'

const root='renderer/studio/'
const read=(path:string)=>readFileSync(path,'utf8').trim().replace(/\r/g,'')
const rows=(path:string)=>read(root+path+'.tsv').split('\n').map(line=>line.split('\t'))
const profiles=rows('bodies').slice(1)
const substances=rows('materials').slice(1)
const signals=rows('src/special/signals')
const scenes:Record<string,string[]>=JSON.parse(read('scripts/listening/parts.json'))

const movement:Record<string,string>={
  track:'Passing roller, sliding object or wheel excites this surface',
  none:'No continuous dry motion layer',
  roll:'Spin, translation, recorded roll momentum, slip and change of support',
  slide:'Surface slip or travel along a constrained guide',
  fall:'Angular motion and damped landing by physical body',
  hinge:'Rotation about the axle',
  gear:'Shaft travel and engaged tooth count',
  rack:'Engaged sliding tooth travel',
  crank:'Rotating pin and sliding return',
  cam:'Cam travel and variable follower pressure',
  index:'Shaft friction while indexing, separate detent on signal',
  rock:'Changing speed of the rocking base',
  wheels:'Wheel motion and axle load, rail joints on a locomotive',
  spring:'Constrained travel under load',
  sling:'Sliding cord or suspended carriage motion',
  cable:'Moving attachment points under tension',
  spin:'Spin speed, bearing pressure and slowing travel',
  spindle:'Axle rotation with irregular bearing friction',
  fabric:'Sliding fabric and guide movement',
}
const limitations:Record<string,string>={
  passive:'No acoustic output for an electrical, optical or field change alone',
  contact:'The solver does not record every surface normal or microscopic contact',
  pulse:'Release and return details within a signal are procedural',
  pose:'Motion between recorded poses is interpolated',
  motion:'Bearing clearance and contact pressure are estimated from movement',
  instrument:'Tuned modal approximation with finite decay and no inter-object sympathetic strings',
  air:'Wake and restriction are inferred from motion and signals, without an air pressure field',
  circuit:'Uses sparse circuit changes and moving poses, with no simulated electrical interference',
  water:'Receiver path and spray are approximate, with no trace of individual droplets',
}
const activation:Record<string,string>={
  passive:'No additional sound on signal',
  contact:'Contact only, no extra marker sound',
  pulse:'Recorded signal onset',
  pose:'Measured movement, with a trigger where recorded',
  motion:'Motion only, no additional marker sound',
  instrument:'Recorded strike or note, overlapping tails',
  air:'Measured wind source, rotor or flight with recorded activation where available',
  circuit:'Recorded change of electrical state and mechanical travel where applicable',
  water:'Water levels, transfer and movement, or a recorded wet release',
}

test('every real workshop preset and finish has an explicit, reviewed Studio response',()=>{
  const keys=(rows:string[][])=>rows.map(r=>r[0]).sort()
  const inventory=[...kinds].sort()
  if(existsSync('renderer/COVERAGE.md')){
    const visual=[...read('renderer/COVERAGE.md').matchAll(/^`([a-z0-9]+)` \|/gm)].map(m=>m[1]).sort()
    expect(visual).toEqual(inventory)
  }
  expect(families.map(f=>f.kind).sort()).toEqual(inventory)
  expect(keys(profiles)).toEqual(inventory)
  expect(keys(signals)).toEqual(kinds.filter(k=>!!mechanisms[k].signal).sort())
  expect(new Set(keys(substances)).size).toBe(substances.length)
  expect(materials.every(m=>keys(substances).includes(m))).toBe(true)
  const shapes='beam frame hollow plank plate rail sheet solid sphere tile vessel wire'.split(' ')
  const all=Object.values(scenes).flat()
  const materialLibrary=substances.map(([name,h,e,p,t,g,b,r,description])=>({
    name,hardness:+h,elasticity:+e,pitch:+p,sustain:+t,grain:+g,brightness:+b,radiation:+r,description,
  }))
  const entries=families.map(f=>{
    const mech=mechanisms[f.kind]
    const [,construction,resonator,span,hz,t60,motion,drive,listen,character]=profiles.find(p=>p[0]===f.kind)!
    const signal=signals.find(r=>r[0]===f.kind)
    const route=mech.voice?'instrument':signal?.[1]??(motion==='none'||motion==='track'?'contact':'motion')
    expect([...keys(substances),'wood','metal','finish']).toContain(construction)
    expect(shapes).toContain(resonator)
    expect(movement[motion]).toBeTruthy()
    expect(activation[route]).toBeTruthy()
    expect(limitations[route]).toBeTruthy()
    expect(character.length).toBeGreaterThan(15)
    expect([+span,+hz,+t60].every(x=>Number.isFinite(x)&&x>0)).toBe(true)
    expect(+drive>=0 && (+drive>0 || motion==='none')).toBe(true)
    expect(motion==='roll').toBe(!!mech.rolls)
    expect(scenes[listen]).toBeTruthy()
    const presets=f.variants.map(v=>{
      const choice=catalog.choose(f.id,v.id)
      const part=catalog.sample(choice)
      const {id:_id,name:_name,pos:_pos,yaw:_yaw,material:_material,kind:_kind,...geometry}=part
      const pitch=f.kind==='chime'?barFrequency(part):f.kind==='bell'?1141*Math.max(.48,Math.min(1.65,(.126/part.length)**.84)):undefined
      for (const finish of f.finishes){
        const actual=catalog.sample(catalog.choose(f.id,v.id,finish))
        expect(actual).toEqual({...part,material:finish})
      }
      return {id:v.id,label:v.label,finishes:f.finishes,geometry,pitch}
    })
    const recorded=['impact.time/position/impulse/pair','part material and geometry']
    if (mech.motion!=='fixed'||motion==='track'||motion==='cable')recorded.push('body poses')
    if (mech.rolls||motion==='track')recorded.push('roll momentum and support')
    if (mech.link)recorded.push('attachment points when connected')
    if (mech.voice||mech.signal)recorded.push(mech.voice??'signal')
    if (route==='circuit')recorded.push('circuit transitions')
    if (route==='water'&&f.kind!=='cork')recorded.push('water levels and flow')
    // Some workshop limits are calculated in millimetres, others in metres.
    // Normalize only the displayed dimensional bounds to avoid one-ULP noise.
    const bounds=Object.fromEntries(Object.entries(mech.bounds??{}).map(([field,range])=>[
      field,['length','height','width'].includes(field)?range.map(v=>+v.toPrecision(15)):range,
    ]))
    return {
      family:f.id,kind:f.kind,name:f.name,category:f.category,presets,
      controls:{fields:mech.fields,parameters:mech.parameters,bounds:mech.bounds?bounds:undefined},
      motion:mech.motion,rolls:!!mech.rolls,
      construction,resonator,nominal:{spanMm:+span,hz:+hz,t60Seconds:+t60},character,
      excitation:['pair impact and support vibration',activation[route]],
      continuous:{model:motion,scale:+drive,condition:movement[motion]},
      action:{route,marker:mech.voice??mech.signal,response:signal?.[2]??character},
      recorded,limitation:limitations[route],
      validation:['catalog.contact',...(signal?['special.signal']:[]),...(mech.voice?['special.pitch']:[])],
      listening:{related:listen,presentIn:Object.keys(scenes).filter(id=>scenes[id].includes(f.kind))},
    }
  })
  const presets=entries.flatMap(e=>e.presets)
  const counts={
    families:entries.length,presets:presets.length,combinations:presets.flatMap(p=>p.finishes).length,
    visibleFinishes:materials.length,acousticMaterials:substances.length,signalRoutes:signals.length,
    galleryScenes:Object.keys(scenes).length,familiesPresentInGallery:new Set(all).size,
  }
  expect([counts.families,counts.presets,counts.combinations]).toEqual([130,189,411])
  const report={counts,notes:[
    'SI units unless indicated. Nominal values precede size, material and mounting corrections.',
    'Every body is idle until excited. Passive markers add no separate sound.',
    'Geometry and authored controls affect sound directly or through captured motion and events.',
    'Related is a listening example for this model. PresentIn only means the part occurs in the recording.',
    'Validation keys refer to the contact matrix, signal policy and pitch tests in the Rust suite.',
  ],materialLibrary,entries}
  // Keep the 411 combinations inspectable and Git diffs local to a single family.
  const text=JSON.stringify(report,(_k,v)=>v===entries?'FAMILY_ROWS':v,2)
    .replace('"FAMILY_ROWS"','[\n'+entries.map(e=>'    '+JSON.stringify(e)).join(',\n')+'\n  ]')
  const target=root+'coverage.json'
  if(process.env.RG_WRITE_AUDIO_MATRIX==='1')writeFileSync(target,text+'\n')
  expect(read(target),'Review the changed recipes and update the acoustic matrix deliberately').toBe(text)
})
