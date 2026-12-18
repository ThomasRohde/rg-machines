import { useState } from 'react'
import { accessLabel, allows, permitted, type Access } from '../site-tools/access'
import { Check, Copy, Frame, Play, Plug } from 'lucide-react'
import type { Part } from '../model'
import { mechanisms } from '../catalog/mechanisms'
import { dimensions } from '../catalog/catalog'
import { diagnostics } from '../diagnostics'
import { machineFrom } from '../documents/format'
import { ExperimentResults } from './experiment'
import { goalLabel } from '../site-tools/goals'
import { pin } from '../props/power-layout'
import { clocked } from '../props/gearing'
import { partDetails, position } from '../site-tools/report'
import { IconButton, Logo, SiteToolsControl, type Props } from './common'
import './draft.css'

const prompts:Record<Access,string>={
  inspect:'Explain how this machine works and which parts still need a working connection.',
  replay:'Find the last handoff in this recording. Frame both parts and replay it at quarter speed.',
  draft:'Build a temporary music machine with three instruments. Show me the design before we test it.',
  simulate:'Make a marble ring a bell. Test a few starting positions, then propose the smallest successful change.',
  prepare:'Check the key action in the Director shots and prepare an RG Render film for my review.',
}

function Prompt({level}:{level:Access}) {
  const [copy,setCopy]=useState<'ready'|'copied'|'select'>('ready')
  const prompt=prompts[level]
  const write=async()=>{
    try{await navigator.clipboard.writeText(prompt);setCopy('copied')}
    catch{setCopy('select')}
  }
  return <section className="site-prompt" aria-label="Example prompt">
    <div><strong>Try with your assistant</strong>
      <button onClick={write} aria-label="Copy prompt"><Copy size={15}/><span role="status">{copy==='copied'?'Copied':'Copy'}</span></button>
    </div>
    <p>{prompt}</p>
    {copy==='select'&&<small>Clipboard unavailable. Select and copy the text above.</small>}
  </section>
}

export function SiteToolsDialog({s}:Props) {
  const tools=s.siteTools
  const [level,setLevel]=useState<Access>(tools.enabled?tools.level:'replay')
  const build=allows(level,'draft')
  const changing=tools.enabled&&level!==tools.level
  const allow=()=>{
    s.panelTo(null)
    void tools.setAccess(level)
  }
  return <>
    <p>Let a browser assistant inspect <strong>{s.doc.name}</strong>, including unsaved edits and recorded events.</p>
    <div className="site-grant">
      <strong><Plug size={16}/>{accessLabel[level]}</strong>
      <span role="status">{tools.enabled&&!changing ?
        tools.registering?'Connecting…':tools.registeredCount+' tools registered in this tab':
        permitted(level).length+' tools · This tab only'}</span>
    </div>
    {tools.registeredCount>0&&!changing&&<p className="subtle">
      Seeing fewer tools? In your browser, select native tools and refresh the tool list without reloading this tab.
    </p>}
    <div className="site-options">
      <label>
        <input type="checkbox" checked={level!=='inspect'} onChange={e=>setLevel(e.target.checked?'replay':'inspect')}/>
        <span><strong>Guide the replay</strong><small>Move the camera, control playback and review rendered frames and clips.</small></span>
      </label>
      <label>
        <input type="checkbox" checked={build} onChange={e=>setLevel(e.target.checked?'simulate':'replay')} aria-label="Allow machine authoring"/>
        <span><strong>Allow machine authoring</strong><small>Includes replay and film direction. Edits stay in a draft until you accept.</small></span>
      </label>
      {build&&<label>
        <input type="checkbox" checked={allows(level,'simulate')} onChange={e=>setLevel(e.target.checked?'simulate':'draft')}/>
        <span><strong>Run simulations</strong><small>Test the draft and compare variations. Cancel at any time.</small></span>
      </label>}
      {allows(level,'simulate')&&<label>
        <input type="checkbox" checked={level==='prepare'} onChange={e=>setLevel(e.target.checked?'prepare':'simulate')}/>
        <span><strong>Prepare exports</strong><small>You confirm each video or RG Render download.</small></span>
      </label>}
    </div>
    <Prompt key={level} level={level}/>
    <p className="subtle">Your assistant may send results to its provider. It cannot open your library, save or share. Stopping, reloading or switching projects ends access and discards the draft.</p>
    {changing&&tools.draft&&<p className="grant-warning" role="status">
      {build?'Changing access cancels any running test and keeps the draft.':'Turning off authoring discards this draft and cancels any running test.'}
    </p>}
    <div className="end-row">
      {tools.enabled&&<button className="end-access" onClick={()=>{s.panelTo(null);tools.stop()}}>Stop access</button>}
      <button className="secondary" onClick={()=>s.panelTo(null)}>Cancel</button>
      <button className="primary" onClick={allow} disabled={tools.enabled&&!changing}>
        <Plug size={17}/>{tools.enabled?'Update access':'Allow site tools'}
      </button>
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
      <SiteToolsControl s={s}/>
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

function links(p:Part) {
  if(!p.ends)return ''
  if(clocked(p))return 'Drive '+(p.ends[0]?.part??'disconnected')
  return p.ends.slice(0,p.kind==='drum'?1:2).map((end,i)=>{
    const label=(i?'B':'A')+' '
    if(!end)return label+'loose'
    return label+end.part+(p.kind==='lead'?' terminal '+(pin(end)?'B':'A'):
      ' / '+end.body+' at '+position(end.local).join(', ')+' mm')
  }).join(' · ')
}

function description(p:Part) {
  return [dimensions(p),p.message&&'“'+p.message+'”',links(p)].filter(Boolean).join(' · ')
}

function changes(a:Part,b:Part) {
  const left=partDetails(a),right=partDetails(b)
  const result:string[]=[]
  if (a.name!==b.name) result.push('Renamed from '+a.name)
  if (a.kind!==b.kind) return a.kind+' ('+description(a)+') → '+b.kind+' ('+description(b)+')'
  if (left.positionMm.join()!==right.positionMm.join()) result.push('XYZ '+left.positionMm.join(', ')+' → '+right.positionMm.join(', ')+' mm')
  if (left.yawDegrees!==right.yawDegrees) result.push('Rotation '+left.yawDegrees+'° → '+right.yawDegrees+'°')
  if (a.group!==b.group) result.push((a.group??'Ungrouped')+' → '+(b.group??'Ungrouped'))
  if (a.message!==b.message) result.push('Sign “'+(a.message??'')+'” → “'+(b.message??'')+'”')
  if (a.material!==b.material) result.push(a.material+' → '+b.material)
  if (a.profile!==b.profile) result.push((a.profile??'curve')+' → '+(b.profile??'curve'))
  if (left.massGrams!==right.massGrams) result.push('Mass '+left.massGrams+' → '+right.massGrams+' g')
  if (a.friction!==b.friction) result.push('Friction '+a.friction+' → '+b.friction)
  if (a.bounce!==b.bounce) result.push('Bounce '+a.bounce+' → '+b.bounce)
  if (JSON.stringify(a.ends)!==JSON.stringify(b.ends)) result.push(links(a)+' → '+links(b))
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
    return [{part:p,action:before?'Edited':'Added',detail:before?changes(before,p):description(p)}]
  })
  for (const part of original.values()) changed.push({part,action:'Removed',detail:description(part)})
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
