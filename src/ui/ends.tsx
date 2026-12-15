import { useLayoutEffect, useState } from 'react'
import type { Ends, Eyelet, Part, V3 } from '../model'
import { mechanisms } from '../catalog/mechanisms'
import { clocked, gearProblem, shaft, transmission, inputPort, outputPort } from '../props/gearing'
import { localPoint } from '../props/rig'
import { device, validPin } from '../props/power-layout'
import { cable, line } from '../props/cables'
import { eyelets, span } from '../props/anchors'
import { NumberField, type Props } from './common'
import './ends.css'

const mm=(x:number)=>+(x*1000).toFixed(2)
const letters=['A','B']

export function AttachmentEditor({s,p}:Props & {p:Part}) {
  const [preview,set]=useState<Part>()
  const q=preview??p
  const ends=q.ends!
  const wire=q.kind==='lead'
  const options=s.doc.parts.filter(t=>wire?device(t):!t.ends||clocked(t))
  const pointsOn=(t:Part)=>eyelets(t).filter(a=>!wire||validPin(t,a.eye))
  const [a,b]=span(q,s.doc.parts)
  const distance=cable(q,a,b,0,s.doc.parts).length, stretch=distance-q.length
  const [min,max]=mechanisms[q.kind].bounds?.length??[.01,3]
  const shown=ends.slice(0,q.kind==='drum'?1:2)
  const label=shown.every(Boolean)?(stretch>.0001?(line(q)||wire?'Short by ':'Stretched ')+mm(stretch):
    stretch<-.0001?'Slack '+mm(-stretch):'Taut')+(Math.abs(stretch)>.0001?' mm':''):'Loose ends'
  const edit=(i:number,e:Eyelet|null)=>{
    const next:Ends=[...ends]
    next[i]=e
    set({...q,ends:next})
  }
  useLayoutEffect(()=>{
    const stage=s.stage
    if(!stage || !preview || s.insert || s.watching) return
    stage.model.update(s.doc.parts.map(t=>t.id===p.id?preview:t),[p.id],s.isolated)
    stage.invalidate()
    return ()=>{
      if(s.watching || s.insert || s.siteTools.draft) return
      stage.model.update(s.doc.parts,s.editor.ids,s.isolated,!!s.issue)
      stage.invalidate()
    }
  },[s,p,preview,s.isolated,s.insert])
  if(clocked(q)){
    const drives=s.doc.parts.filter(t=>clocked(t)&&t.id!==p.id)
    const issue=gearProblem(s.doc.parts,q)
    const pick=ends[0]
    const src=drives.find(t=>t.id===pick?.part)
    const length=src?Math.hypot(...localPoint(src,outputPort(src)).map((n,i)=>n-localPoint(q,inputPort(q))[i])):0
    return <section className="panel-section links" aria-label="Drive shaft"
      onKeyDown={e=>{if(preview&&e.key==='Escape'){e.stopPropagation();set(undefined)}}}>
      <h4>Drive shaft</h4>
      <label className="field"><span>Drive from</span>
        <select aria-label="Drive from" value={pick?.part??''}
          onChange={e=>{
            const source=drives.find(t=>t.id===e.target.value)
            edit(0,source?shaft(source):null)
          }}>
          <option value="">Free axle</option>
          {drives.map((t,i)=><option key={t.id} value={t.id}>{i+1} · {t.name}</option>)}
        </select>
      </label>
      <div className="link-span" role="status">{issue??(src?mm(length)+' mm shaft · '+transmission(q):transmission(q))}</div>
      {!drives.length && <p className="subtle">Add a wind-up motor or a flywheel to power this shaft.</p>}
      {preview && <div className="pair-actions">
        <button className="secondary small" onClick={()=>set(undefined)}>Cancel</button>
        <button className="primary small" disabled={!!issue} onClick={()=>{s.modify(p,{ends});set(undefined)}}>Apply shaft</button>
      </div>}
    </section>
  }
  return <section className="panel-section links" aria-label="Attachments"
    onKeyDown={e=>{if(preview && e.key==='Escape'){e.stopPropagation();set(undefined)}}}>
    <h4>{wire?'Wire terminals':'Attach ends'}</h4>
    {q.kind==='tackle' && <p className="subtle">A pulls · B lifts at half speed with two strands.</p>}
    {q.kind==='drum' && <p className="subtle">Attach the load to A. Positive prewind reels it in.</p>}
    {shown.map((end,i)=>{
      const target=options.find(t=>t.id===end?.part)
      const points=target?pointsOn(target):[]
      const match=end?points.findIndex(e=>e.eye.body===end.body && e.eye.local.every((v,n)=>Math.abs(end.local[n]-v)<1e-6)):-1
      return <div key={i}>
        <div className="end-controls">
          <strong>{letters[i]}</strong>
          <select aria-label={'Part '+letters[i]} value={end?.part??''}
            onChange={e=>{
              const t=options.find(o=>o.id===e.target.value)
              edit(i,t?pointsOn(t)[0].eye:null)
            }}>
            <option value="">Loose</option>
            {options.map((t,j)=><option key={t.id} value={t.id} disabled={t.id===ends[1-i]?.part}>{j+1} · {t.name}</option>)}
          </select>
          <select aria-label={'Anchor '+letters[i]} value={match} disabled={!end}
            onChange={e=>edit(i,points[Number(e.target.value)].eye)}>
            {match===-1 && <option value={-1} disabled>{end?'Custom':'Point'}</option>}
            {points.map(({label},j)=><option value={j} key={j}>{label}</option>)}
          </select>
        </div>
        {end && !wire && <details>
          <summary>Local point {letters[i]} · {end.local.map(mm).join(', ')} mm</summary>
          {['X','Y','Z'].map((axis,n)=><NumberField key={n} label={letters[i]+' '+axis} value={mm(end.local[n])}
            min={-20000} max={20000} step={.5} unit="mm" update={v=>{
              const local:V3=[...end.local]
              local[n]=v/1000
              edit(i,{...end,local})
            }}/>)}
        </details>}
      </div>
    })}
    {!wire && shown.length===2 && shown.some(e=>!e) && <p className="subtle">Choose two different parts. Each point moves with its body.</p>}
    {wire && <p className="subtle">Pick two modules and a terminal on each. Share a terminal to branch the circuit.</p>}
    <div className="link-span" role="status">Span {mm(distance)} mm · {label}
      {wire && (!ends.every(Boolean)||stretch>.0001?' · Open lead':' · Connected')}
    </div>
    {wire && ends.every(Boolean) && <button className="secondary small"
      disabled={distance>max} onClick={()=>set({...q,length:Math.min(max,Math.max(min,Math.ceil(distance*1080)*.001))})}>
      Fit with slack</button>}
    {line(q)&&shown.every(Boolean)&&<button className="secondary small"
      disabled={distance<min||distance>max} onClick={()=>set({...q,length:distance})}>Take up slack</button>}
    {preview && <>
      <NumberField label={wire?'Preview cable length':'Preview rest length'} unit="mm" min={mm(min)} max={mm(max)} step={1} value={mm(q.length)}
        update={v=>set({...q,length:v/1000})}/>
      <div className="pair-actions">
        <button className="secondary small" onClick={()=>set(undefined)}>Cancel</button>
        <button className="primary small" onClick={()=>{s.modify(p,{ends,length:q.length});set(undefined)}}>Apply ends</button>
      </div>
    </>}
  </section>
}
