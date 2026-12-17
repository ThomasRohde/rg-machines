import { useState } from 'react'
import { permitted, type Access } from '../site-tools/access'
import { Check, Frame, Play, Plug } from 'lucide-react'
import type { Part } from '../model'
import { mechanisms } from '../catalog/mechanisms'
import { dimensions } from '../catalog/catalog'
import { diagnostics } from '../diagnostics'
import { machineFrom } from '../documents/format'
import { ExperimentResults } from './experiment'
import { goalLabel } from '../site-tools/goals'
import { partDetails } from '../site-tools/report'
import { IconButton, Logo, StopSiteTools, type Props } from './common'
import './draft.css'

export function SiteToolsDialog({s}:Props) {
  const [level,setLevel]=useState<Access>(s.siteTools.enabled?s.siteTools.level:'replay')
  const build=level==='draft'||level==='simulate'||level==='prepare'
  const allow=()=>{
    s.panelTo(null)
    if (s.siteTools.enabled) s.siteTools.stop()
    void s.siteTools.enable(level)
  }
  return <>
    <p>Let a browser assistant inspect <strong>{s.doc.name}</strong>, including unsaved edits, and read recorded events.</p>
    <label className="allow-drafts">
      <input type="checkbox" checked={level!=='inspect'} onChange={e=>setLevel(e.target.checked?'replay':'inspect')}/>
      <span><strong>Guide the replay</strong><span>Allow temporary changes to the view and playhead.</span></span>
    </label>
    <label className="allow-drafts">
      <input type="checkbox" checked={build} onChange={e=>setLevel(e.target.checked?'simulate':'replay')} aria-label="Allow machine authoring"/>
      <span><strong>Allow machine authoring</strong>
        <span>Includes replay. Build a temporary draft that you can review before accepting.</span>
      </span>
    </label>
    {build && <label className="allow-drafts">
      <input type="checkbox" checked={level!=='draft'} onChange={e=>setLevel(e.target.checked?'simulate':'draft')}/>
      <span><strong>Run simulations</strong><span>Test the draft locally. Cancel a run at any time.</span></span>
    </label>}
    {(level==='simulate'||level==='prepare')&&<label className="allow-drafts">
      <input type="checkbox" checked={level==='prepare'} onChange={e=>setLevel(e.target.checked?'prepare':'simulate')}/>
      <span><strong>Prepare exports</strong><span>Review each video or RG Render download before it starts.</span></span>
    </label>}
    <p className="subtle">{permitted(level).length} tools for this project. Your assistant may send results to its provider. Tools cannot open your library, save or share.</p>
    <p className="subtle">Stopping site tools, opening another machine or reloading ends access and discards any temporary draft.</p>
    <div className="end-row">
      <button className="secondary" onClick={()=>s.panelTo(null)}>Cancel</button>
      <button className="primary" onClick={allow} disabled={s.siteTools.enabled && level===s.siteTools.level}><Plug size={17}/>Allow site tools</button>
    </div>
  </>
}

export function DraftHeader({s}:Props) {
  const d=s.siteTools.draft!
  return <header className="appbar draft-header">
    <div className="header-start">
      <span className="brand"><Logo/></span>
      <div>
        <strong>{d.proposed?'Proposed machine':'Assistant draft'}</strong>
        <h1 title={d.doc.name}>{d.doc.name}</h1>
      </div>
    </div>
    <div className="header-end">
      <IconButton icon={Frame} label="Fit all" onClick={()=>s.stage?.fit()}/>
      <StopSiteTools s={s}/>
    </div>
  </header>
}

export function DraftBar({s}:Props) {
  const d=s.siteTools.draft!
  const {doc,validation}=d
  const n=doc.parts.length
  const label=d.stale ? 'The original changed. Discard this draft to start again.' :
    d.progress ? 'Testing '+d.progress.done+' of '+d.progress.total : d.running ? 'Simulating…' : d.proposed ? 'Ready for review' :
    d.current ? 'Run '+d.trials+' complete' : n===0 ? 'Waiting for parts' : 'Building'
  return <footer className="draft-bar">
    <div role="status">
      <strong>{label}</strong>
      <span>{n} {n===1?'part':'parts'} · {doc.duration} s · {doc.space==='table'?'Tabletop':'Room'}</span>
      {d.progress&&<progress aria-label="Experiment trials" value={d.progress.done} max={d.progress.total}/>}
      {!d.running&&<ExperimentResults draft={d}/>}
      <p className="subtle">{n>0 && validation.error || 'Your original machine is unchanged.'}</p>
    </div>
    <div className="draft-actions">
      <button className="secondary" onClick={()=>s.siteTools.discard()}>Discard draft</button>
      {d.running ? <button className="secondary" onClick={()=>d.cancel()}>Cancel run</button> :
        d.current && <button className={d.proposed?'secondary':'primary'} onClick={()=>s.previewDraft()}><Play size={16}/>Preview run</button>}
      {d.proposed && <button className="primary" onClick={()=>s.panelTo('draftChanges')}>Review changes</button>}
    </div>
  </footer>
}

function changes(a:Part,b:Part) {
  const left=partDetails(a),right=partDetails(b)
  const result:string[]=[]
  if (a.name!==b.name) result.push('Renamed from '+a.name)
  if (a.kind!==b.kind) return a.kind+' → '+b.kind
  if (left.positionMm.join()!==right.positionMm.join()) result.push('XYZ '+left.positionMm.join(', ')+' → '+right.positionMm.join(', ')+' mm')
  if (left.yawDegrees!==right.yawDegrees) result.push('Rotation '+left.yawDegrees+'° → '+right.yawDegrees+'°')
  if (a.kind!==b.kind) result.push(a.kind+' → '+b.kind)
  if (a.group!==b.group) result.push((a.group??'Ungrouped')+' → '+(b.group??'Ungrouped'))
  if (a.message!==b.message) result.push('Sign “'+(a.message??'')+'” → “'+(b.message??'')+'”')
  if (a.material!==b.material) result.push(a.material+' → '+b.material)
  if (a.profile!==b.profile) result.push((a.profile??'curve')+' → '+(b.profile??'curve'))
  if (left.massGrams!==right.massGrams) result.push('Mass '+left.massGrams+' → '+right.massGrams+' g')
  if (a.friction!==b.friction) result.push('Friction '+a.friction+' → '+b.friction)
  if (a.bounce!==b.bounce) result.push('Bounce '+a.bounce+' → '+b.bounce)
  if (JSON.stringify(a.ends)!==JSON.stringify(b.ends)) result.push('Connections changed')
  for (const field of [...right.geometry,...right.settings??[]]) {
    const before=[...left.geometry,...left.settings??[]].find(other=>other.key===field.key)
    if (before && before.value!==field.value) result.push(field.label+' '+before.value+' → '+field.value+' '+field.unit)
  }
  return result.join(' · ') || 'Part settings changed'
}

export function DraftChanges({s}:Props) {
  const d=s.siteTools.draft!
  const {base,doc,validation}=d
  const fresh=d.source!=='current'
  const original=new Map((fresh ? [] : machineFrom(base).parts).map(p=>[p.id,p]))
  const changed=doc.parts.flatMap(p=>{
    const before=original.get(p.id)
    original.delete(p.id)
    if (JSON.stringify(before)===JSON.stringify(p)) return []
    return [{part:p,action:before?'Edited':'Added',detail:before?changes(before,p):dimensions(p)}]
  })
  for (const part of original.values()) changed.push({part,action:'Removed',detail:dimensions(part)})
  const {outcomes,label}=diagnostics(d.current!.take)
  const targets=doc.parts.filter(p=>mechanisms[p.kind].voice || mechanisms[p.kind].signal)
  const results=outcomes(targets.map(p=>p.id)).sort((a,b)=>(a.timeSeconds??Infinity)-(b.timeSeconds??Infinity))
  const revise=()=>{
    d.proposed=false
    s.panelTo(null)
  }
  return <>
    <p>{fresh ? <>Replace <strong>{base.name}</strong> ({base.parts.length} parts) with <strong>{doc.name}</strong>?</> :
      <>Apply these edits to <strong>{base.name}</strong>?</>} This updates the local autosave. One Undo restores the original.</p>
    {d.reason&&<p><strong>Assistant’s note</strong> · {d.reason}</p>}
    <div className="draft-report" role="region" aria-label="Simulation and design changes">
      <ExperimentResults draft={d}/>
      {d.assessment&&<>
        <h4>Goals · {d.assessment.met?'All requirements met':d.assessment.failed.length+' missed'}</h4>
        {d.assessment.results.map((r,i)=><div className="draft-entry" key={i}>
          <span>{r.objective?'Optimize':r.met?'Met':'Missed'}</span>
          <div><b>{goalLabel(d.goalSet!.goals[i])}</b><small>{r.summary}</small></div>
        </div>)}
      </>}
      <h4>Run {d.trials} · {doc.duration} s</h4>
      {!targets.length && <p>No signal parts or instruments. Use Preview run to check the motion.</p>}
      {results.map(result=><div className="draft-entry" key={result.partId}>
        <span>{result.timeSeconds===null?'—':result.timeSeconds.toFixed(3)+' s'}</span>
        <div><b>{label(result.partId)}</b><small>{result.action??'No event recorded'}{result.count>1 && ' × '+result.count}</small></div>
      </div>)}
      {!!validation.openEnds.length && <p>Loose ends on {validation.openEnds.map(label).join(', ')}.</p>}
      {!!validation.unsupportedMounts.length && <p>{validation.unsupportedMounts.map(label).join(', ')} fixed above open space.</p>}
      <h4>{fresh?'New machine':'Design changes'}</h4>
      {!fresh && base.name!==doc.name && <p>Renamed to {doc.name}.</p>}
      {base.space!==doc.space && <p>Workspace changed from {base.space} to {doc.space}.</p>}
      {base.duration!==doc.duration && <p>Run length {base.duration} s → {doc.duration} s</p>}
      {base.views.length!==doc.views.length && <p>Saved views {base.views.length} → {doc.views.length}</p>}
      {changed.map(({part,action,detail})=><div key={part.id} className="draft-entry">
        <span>{action}</span><div><b>{part.name}</b><small>{detail}</small></div>
      </div>)}
      {!changed.length && <p>No part changes.</p>}
    </div>
    <div className="end-row">
      <button className="secondary" onClick={revise}>Return for changes</button>
      <button className="primary" disabled={d.stale} onClick={()=>{s.panelTo(null);s.acceptDraft()}}><Check size={17}/>Accept machine</button>
    </div>
  </>
}
