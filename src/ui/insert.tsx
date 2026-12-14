import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowDownToLine, Check, Crosshair, LocateFixed, Plus, Search, X } from 'lucide-react'
import { dimensions, type Choice } from '../catalog/catalog'
import { IconButton, type Props } from './common'
import { Audition, FinishPicker, Presets } from './choices'
import { Photo } from './photo'
import './insert.css'

export function InsertLabel({s}:Props) {
  const plan=s.insert?.plan
  if(!plan) return null
  return <div data-trial className={'trial-tag'+(plan.problem?' invalid':'')} style={{visibility:'hidden'}}>
    {plan.problem ? <X size={15}/> : <Check size={15}/>}{dimensions(plan.part)}
  </div>
}

export function QuickInsert({s}:Props) {
  const trial=s.insert!
  const input=useRef<HTMLInputElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const variants=useRef<HTMLDivElement>(null)
  const [offset,setOffset]=useState(0)
  const {index,results,plan,choice}=trial
  const family=choice && s.catalog.get(choice.family)
  const row=54
  const begin=Math.max(0,Math.floor(offset/row)-2)
  const end=Math.min(results.length,begin+13)
  useLayoutEffect(()=>{
    input.current?.focus({preventScroll:true})
    s.stage?.previewInsert(true)
  },[s])
  useLayoutEffect(()=>{
    const box=list.current
    if (!box) return
    const reveal=()=>{
      const to=row*index
      if (to<box.scrollTop) box.scrollTop=to
      else if (to+row>box.scrollTop+box.clientHeight) box.scrollTop=to+row-box.clientHeight
      setOffset(box.scrollTop)
    }
    reveal()
    const observer=new ResizeObserver(reveal)
    observer.observe(box)
    return ()=>observer.disconnect()
  },[results,index])
  const pick=(at:number)=>{
    trial.select(at)
    s.refreshInsert(!trial.location)
  }
  const configure=(item:Choice)=>{
    trial.configure(item)
    s.refreshInsert(!trial.location)
  }
  const search=(q:string)=>{
    trial.search(q)
    s.refreshInsert(!trial.location)
  }
  return <section className="insert" role="dialog" aria-label="Quick insert"
    onKeyDown={e=>{
      if(e.key==='Escape') { e.preventDefault();e.stopPropagation();s.finishInsert();return }
      if(e.key==='ArrowDown' || e.key==='ArrowUp') {
        e.preventDefault()
        if (results.length) pick((index+(e.key==='ArrowDown'?1:-1)+results.length)%results.length)
        input.current?.focus()
      }
    }}>
    <div className="insert-head">
      <Search size={20}/>
      <input ref={input} role="combobox" type="text" aria-label="Quick search" maxLength={100}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
        aria-controls="insert-list" aria-expanded="true" aria-autocomplete="list"
        aria-activedescendant={choice?'result-'+index:undefined} value={trial.query}
        onChange={e=>search(e.target.value)} placeholder="Find a part or action"
        onKeyDown={e=>{
          if(e.nativeEvent.isComposing) return
          if(e.key==='Enter') {e.preventDefault();s.finishInsert(true)}
          if(e.key==='Tab' && !e.shiftKey && choice) {
            e.preventDefault()
            variants.current?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus()
          }
        }}/>
      <button className="escape" aria-label="Cancel placement" onClick={()=>s.finishInsert()}><span>Esc</span><X size={18}/></button>
    </div>
    <div className="insert-tools">
      {trial.selected && trial.snap ?
        <button className="fit-select" aria-pressed={trial.fits} onClick={()=>{
          trial.fits=!trial.fits
          trial.location=undefined
          search(trial.query)
          input.current?.focus()
        }}><span>Fits {trial.selected.name}</span><i/></button> :
        <span>{trial.snap ? 'All parts' : 'Snap off · Free placement'}</span>}
      <span>{results.length} {results.length===1?'match':'matches'}</span>
    </div>
    <div className="insert-list" role="listbox" id="insert-list" aria-label="Quick results" ref={list}
      onScroll={e=>setOffset(e.currentTarget.scrollTop)}>
      {!results.length && <div className="insert-empty">
        <h3>No matching parts</h3>
        <button onClick={()=>{trial.fits=false;search('');input.current?.focus()}}>Show all parts</button>
      </div>}
      <div style={{height:row*results.length,position:'relative'}}>
        {results.slice(begin,end).map((match,i)=>{
          const at=begin+i
          const f=match.family
          const item=at===index && choice ? choice : match.choice
          const variant=f.variants.find(v=>v.id===item.variant)!
          return <div key={f.id} className={'insert-row thumb-'+f.kind+(at===index?' active':'')}
            style={{top:at*row,height:row}}>
            <button type="button" role="option" aria-selected={at===index} id={'result-'+at} tabIndex={-1}
              aria-setsize={results.length} aria-posinset={at+1} onClick={()=>{if(index!==at) pick(at);input.current?.focus()}}>
              <Photo item={item} family={f}/><strong>{f.name}</strong><span>{variant.label}</span>
            </button>
            <Audition s={s} item={item}/>
          </div>
        })}
      </div>
    </div>
    {choice && family && plan && <div className="insert-details">
      <Presets ref={variants} s={s} item={choice} onChange={configure}/>
      <FinishPicker item={choice} s={s} onChange={configure}/>
      <div className={'placement-result'+(plan.problem?' invalid':'')} role="status">
        <strong>{plan.problem || plan.reason}</strong>
        <span>{plan.problem ? 'Pick a different point or part.' :
          plan.target ? 'Geometric fit only. Run to test the transfer.' : 'Tap a surface to change the position.'}</span>
      </div>
      <div className="insert-actions">
        <IconButton icon={LocateFixed} label="Frame preview" onClick={()=>s.refreshInsert()}/>
        <IconButton icon={Crosshair} label="Reset placement" onClick={()=>{trial.point();s.refreshInsert()}}/>
        <IconButton icon={ArrowDownToLine} label="Drop to surface" disabled={!trial.ready} onClick={()=>s.drop()}/>
        <button className="primary" disabled={!trial.ready} onClick={()=>s.finishInsert(true)}>
          <Plus size={17}/> Place {family.name.toLowerCase()}
        </button>
      </div>
    </div>}
    <div className="insert-hints" aria-hidden="true">
      <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Place</span><span><kbd>Tab</kbd> Variants</span>
    </div>
  </section>
}
