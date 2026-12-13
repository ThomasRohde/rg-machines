import { useEffect, useRef, useState } from 'react'
import { Copy, Focus, Group, Scan, Search, Settings2, Trash2, Ungroup, X } from 'lucide-react'
import { AttachmentEditor } from './ends'
import { isRail } from '../props/turns-layout'
import { materials, type Part, type V3 } from '../model'
import { IconButton, NumberField, palette, type Props } from './common'
import { barFrequency } from '../physics/chime'
import { mechanisms, type Adjustable } from '../catalog/mechanisms'
import { fixedMount, minimumY, minus, round, units } from '../documents/placement'

const metric = {unit:'mm',factor:1000,step:1,min:1,max:20000}
const fields = {
  length:{...metric,label:'Length'},
  width:{...metric,label:'Width'},
  height:{...metric,label:'Height'},
  bend:{...metric,label:'Bend',min:-6000,max:6000},
  count:{label:'Count',min:1,max:200,factor:1,step:1,unit:''},
  spacing:{...metric,label:'Spacing',max:1000},
  pivot:{label:'Pivot',min:2,max:98,factor:100,step:1,unit:'%'},
  mass:{label:'Mass',min:0.01,max:1000000,factor:1000,step:1,unit:'g'},
  angle:{label:'Tilt',min:-175,max:175,factor:180/Math.PI,step:1,unit:'°'},
  yaw:{label:'Rotation',min:-360,max:360,factor:180/Math.PI,step:1,unit:'°'},
  friction:{label:'Friction',min:0,max:3,factor:1,step:0.01,unit:''},
  bounce:{label:'Bounce',min:0,max:1,factor:1,step:0.01,unit:''}
}
type Field = keyof typeof fields
function property(p: Part,key: Field) {
  const descriptor = {...fields[key]}
  const custom = mechanisms[p.kind].labels?.[key as Adjustable]
  const range = mechanisms[p.kind].bounds?.[key as Adjustable]
  if(range) {
    descriptor.min=round(range[0]*descriptor.factor)
    descriptor.max=round(range[1]*descriptor.factor)
  }
  if (custom) descriptor.label = custom
  if (key==='bend' && p.profile==='switchback') descriptor.label='Half span'
  return descriptor
}
function FieldControl({s,k,p,slider=false}:Props & {p:Part;k:Field;slider?:boolean}) {
  const {min,max,step,label,unit,factor} = property(p,k)
  const number = p[k]*factor
  const change = (v:number, combine?: string) => {
    const n = k==='count' ? Math.round(v) : round(v/factor)
    s.modify(p,{[k]:n},combine)
  }
  const ceiling = Math.min(max,k==='spacing'?Math.max(120,number):k==='height'?Math.max(400,number):k==='mass'?Math.max(250,number):max)
  return <>
    <NumberField label={label} unit={unit} min={min} max={max} step={step} value={number} update={v=>change(v)}/>
    {slider && <input type="range" min={min} max={ceiling} step={k==='mass'?.01:step} value={number} aria-label={'Adjust '+label}
      style={{background:'linear-gradient(to right, var(--pine) '+(number-min)/(ceiling-min)*100+'%, #ded4c5 0)'}}
      onChange={e=>change(e.target.valueAsNumber,k)}/>}
  </>
}

export function QuickPanel({s}: Props) {
  const p = s.selected!
  const [first,second] = mechanisms[p.kind].fields
  return <section className="quick" data-quick aria-label="Quick adjustments" style={{visibility:'hidden'}}>
    <div className="quick-title">
      <h3 title={p.name}>{s.editor.ids.length>1?s.editor.ids.length+' parts':p.name}</h3>
      <IconButton icon={Settings2} size={17} label="Inspect selection" onClick={()=>s.setInspector(true)}/>
      <IconButton icon={X} size={16} label="Close adjustments" onClick={()=>{s.quick=false;s.changed()}}/>
    </div>
    {s.editor.ids.length===1 ? <>
      <FieldControl s={s} p={p} k={first}/>
      {p.ends?<button className="secondary small attach" onClick={()=>s.setInspector(true)}>Attach ends</button>:<FieldControl s={s} p={p} k={second} slider/>}
    </>:<SelectionActions s={s}/>}
  </section>
}

function SelectionActions({s}:Props) {
  const multiple = s.editor.ids.length>1
  const undoGroup = s.grouped
  return <div className="selection-actions">
    <IconButton icon={Copy} label="Duplicate" onClick={()=>s.change(e=>e.duplicate(),true)}/>
    <IconButton icon={undoGroup?Ungroup:Group} label={undoGroup?'Ungroup':'Group'} disabled={!multiple && !undoGroup}
      onClick={()=>s.change(e=>e.group(undoGroup))}/>
    <IconButton icon={Scan} label={s.isolated?'Show all':'Isolate'} active={!!s.isolated}
      onClick={()=>s.stage?.isolate()}/>
    <IconButton icon={Trash2} label="Delete" onClick={()=>s.change(e=>e.remove())}/>
  </div>
}

function Dimensions({s,p}:Props & {p:Part}) {
  const physical = mechanisms[p.kind].fields.filter(k=>k!=='mass' && k!=='bounce' && !(k==='bend' && p.profile==='straight'))
  const dynamic = mechanisms[p.kind].motion!=='fixed'
  return <>
    <div className="panel-section">
      <h4>Position</h4>
      {(['X','Y','Z'] as const).map((axis,i)=>
        <NumberField key={axis} label={axis} unit="mm" value={p.pos[i]*1000} min={i===1?minimumY(s.doc.space)*1000:-60000}
          update={v=>{
            const next: V3 = [...p.pos]
            next[i] = round(v/1000)
            s.shift(minus(next,p.pos))
          }}/>)}
      <FieldControl k="yaw" s={s} p={p}/>
      {p.kind==='domino' && <p className="subtle">The first tile sets the row origin.</p>}
    </div>
    <div className="panel-section">
      <h4>Geometry</h4>
      {p.kind==='ramp' && <label className="number-field">Path
        <select value={p.profile??'curve'} onChange={e=>{
          if (e.target.value==='straight') {s.modify(p,{profile:'straight',bend:0});return}
          const reverse=e.target.value==='switchback'
          const sign=Math.sign(p.bend)||1
          const bend=reverse ? Math.max(p.width*1.9,Math.min(p.length*.42,.16))*sign : Math.min(p.length*.1,.04)*sign
          s.modify(p,{profile:reverse?'switchback':undefined,bend})
        }}>
          <option value="straight">Straight</option>
          <option value="curve">Curve</option>
          <option value="switchback">Switchback</option>
        </select>
      </label>}
      {p.kind==='chime' && <p className="subtle">Tuned bar · {barFrequency(p).toFixed(1)} Hz. Longer spans lower the pitch.</p>}
      {physical.map(k=><FieldControl key={k} k={k} s={s} p={p}/>)}
      {Object.entries(mechanisms[p.kind].parameters??{}).map(([k,a])=>
        <NumberField key={k} label={a.label} unit={a.unit} min={a.min} max={a.max} step={a.step}
          value={p.tune![k]} update={v=>s.modify(p,{tune:{...p.tune,[k]:v}})}/>)}
      {p.profile==='switchback' && <p className="subtle">The full span is twice the half span. Enter a negative value to mirror both turns.</p>}
    </div>
    <div className="panel-section">
      <h4>Material &amp; physics</h4>
      <label className="number-field">Finish
        <select value={p.material} onChange={e=>s.modify(p,{material:e.target.value as Part['material']})}>
          {(mechanisms[p.kind].finishes??materials).map(m=><option key={m} value={m}>{m[0].toUpperCase()+m.slice(1)}</option>)}
        </select>
      </label>
      {dynamic && <FieldControl k="mass" s={s} p={p}/>}
      <FieldControl k="friction" s={s} p={p}/>
      <FieldControl k="bounce" s={s} p={p}/>
      <p className="subtle">{p.kind==='domino'?'Mass is per tile. ':''}Finish and physical properties can be tuned separately.</p>
    </div>
  </>
}

export function Inspector({s}:Props) {
  const p = s.selected, selected = s.editor.ids, ref=useRef<HTMLButtonElement>(null)
  const [query,filter]=useState<string>()
  const results=s.doc.parts.filter(part=>!query || [part.name,part.kind,part.group].join(' ').toLowerCase().includes(query.toLowerCase()))
  useEffect(()=>{
    if (p && !ref.current) filter(undefined)
    else ref.current?.scrollIntoView({block:'nearest'})
  },[p?.id])
  const problem = s.issue
  return <aside className="inspector" aria-label="Inspector">
    <header>
      {query===undefined ? <h2>Assembly</h2> : <input className="assembly-find" type="search" value={query} autoFocus
        placeholder="Find in assembly" aria-label="Find in assembly" onChange={e=>filter(e.target.value)}
        onKeyDown={e=>{
          if(e.key==='Escape'){ e.stopPropagation();filter(undefined) }
          if(e.key==='Enter' && results.length) { s.select(results[0].id,false,true); s.stage?.focus(); filter(undefined) }
        }}/>}
      <IconButton icon={Search} label="Search assembly" active={query!==undefined} size={16}
        onClick={()=>filter(query===undefined?'':undefined)}/>
      <IconButton icon={X} label="Close inspector" size={19} onClick={()=>s.setInspector(false)}/>
    </header>
    <div className="assembly">
      {results.map(part=>{
        const Symbol = palette[part.kind]
        return <div key={part.id} className={'joint'+(selected.includes(part.id)?' selected':'')}>
          <button ref={p===part?ref:null} aria-pressed={selected.includes(part.id)} aria-label={'Select '+part.name}
            title={part.group?part.group+' · Alt-click for individual part':part.name}
            onClick={e=>s.select(part.id,e.shiftKey || e.ctrlKey || e.metaKey,e.altKey)}
            onDoubleClick={()=>s.stage?.focus([part])}>
            <Symbol size={15}/><span>{part.name}</span>
            {part.group && <Group size={14}/>}
            {part.kind==='domino' && <small>×{part.count}</small>}
          </button>
          <IconButton icon={Focus} label={'Focus '+part.name} size={15} onClick={()=>{s.select(part.id,false,true);s.stage?.focus()}}/>
        </div>
      })}
      {!s.doc.parts.length && <p>Add parts from the shelf.</p>}
      {!!s.doc.parts.length && !results.length && <p>No matching parts.</p>}
    </div>
    <div className="inspector-body" key={p?.id}>
      {problem && <p className="problem">{problem}</p>}
      {p?<><div className="panel-section part-editor">
        <input aria-label="Part name" className="part-name" defaultValue={p.name} key={p.name} maxLength={76}
          onBlur={e=>{ const name=e.target.value.trim();if (name && name!==p.name) s.modify(p,{name}); else e.target.value=p.name }}
          onKeyDown={e=>{ if (e.key==='Enter') e.currentTarget.blur() }}/>
        <SelectionActions s={s}/>
        {p.group && <p className="subtle">{p.group} · Alt-click to select one part</p>}
        {fixedMount(p) && <p className="subtle">{p.kind==='pendulum' || p.kind==='lever' ? 'Fixed stand · Free pivot' : 'Fixed mount'}</p>}
        {p.kind==='ramp' && <button className="secondary small" onClick={()=>s.change(e=>e.seatMarble(p))}>Place marble on ramp</button>}
        {isRail(p) && <button className="secondary small" onClick={()=>s.change(e=>e.seatMarble(p))}>Place marble at start</button>}
      </div>
      {p.ends && <AttachmentEditor key={JSON.stringify([p.ends,p.length,s.doc.parts.map(t=>t.id)])} s={s} p={p}/>}
      <Dimensions p={p} s={s}/></>:
      <div className="panel-section">
        <h4>Machine</h4>
        <span className="setting-row">Parts <strong>{s.doc.parts.length}</strong></span>
        <NumberField label="Run length" value={s.doc.duration} unit="s" min={1} max={60}
          update={n=>s.change(e=>e.commit({...e.doc,duration:n}))}/>
        <p className="subtle">Choose any part to see its dimensions. Shift-click to select several.</p>
      </div>}
    </div>
    <footer><span>{s.doc.space==='table'?'Tabletop':'Room'}</span><span>{p ? 'Size '+units(p.length) : 'Gravity 9.81 m/s²'}</span></footer>
  </aside>
}
