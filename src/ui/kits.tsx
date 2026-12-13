import { useState } from 'react'
import { Check, Pencil, Search, Trash2, X } from 'lucide-react'
import { choiceId, dimensions, equal, type Choice } from '../catalog/catalog'
import { kits } from '../catalog/kits'
import { IconButton, type Props } from './common'
import { Photo } from './photo'
import './kits.css'

export function Kits({s}:Props) {
  const p=s.parts
  const [tab,go]=useState<'Kits'|'My sets'>(p.saveTray?'My sets':'Kits')
  const [id,select]=useState(s.selectedKit)
  const [action,edit]=useState<'new'|'rename'|'remove'|undefined>(p.saveTray?'new':undefined)
  const [name,rename]=useState('')
  const [query,filter]=useState('')
  const [undo,setUndo]=useState<Choice[]>()
  const [error,warn]=useState('')
  const personal=tab==='My sets'
  const visible=(personal ? p.data.sets : kits).filter(k=>k.name.toLowerCase().includes(query.trim().toLowerCase()))
  const kit=visible.find(k=>k.id===id)??visible[0]
  const switchTab=(next:typeof tab)=>{
    edit(undefined)
    go(next)
    filter('')
    select('')
    warn('')
  }
  const attempt=(fn:()=>void)=>{
    try { warn('');fn();s.changed() } catch(e) { warn(e instanceof Error?e.message:'Could not update the tray.') }
  }
  const useTray=()=>{
    p.compact='Tray'
    p.expanded=false
    s.panelTo(null)
    requestAnimationFrame(()=>document.querySelector<HTMLElement>('.part-thumb')?.focus({preventScroll:true}))
  }
  const thumb=(c:Choice)=>{
    const f=s.catalog.get(c.family)
    return f && s.catalog.has(c) ? <Photo family={f} item={c} lazy/> : <span aria-hidden="true">?</span>
  }
  const label=(c:Choice)=>{
    const f=s.catalog.get(c.family)
    return f && s.catalog.has(c) ? f.name+' · '+f.variants.find(v=>v.id===c.variant)?.label+' · '+c.finish :
      'Unavailable · '+c.family+' / '+c.variant
  }
  const present=kit?.items.length===p.tray.length && kit.items.every((c,i)=>equal(p.tray[i],c))
  return <div className="kits-workspace" onKeyDown={e=>{
    if(e.key==='Escape' && action) {e.stopPropagation();edit(undefined);warn('')}
  }}>
    <div className="kits-head">
      <h2>Parts library</h2>
      <nav aria-label="Collections">
        <button onClick={()=>s.panelTo(null)}>Parts</button>
        {(['Kits','My sets'] as const).map(key=><button key={key} aria-pressed={tab===key} onClick={()=>switchTab(key)}>{key}</button>)}
      </nav>
      <label className="library-search">
        <Search size={18}/><input aria-label="Search collections" type="search" value={query} onChange={e=>{
          filter(e.target.value);edit(undefined)
        }} placeholder={personal?'Search sets':'Search kits'}/>
      </label>
      <IconButton icon={X} label="Close" onClick={()=>s.panelTo(null)}/>
    </div>
    <div className="kits-body">
      <nav className="kit-list" aria-label={personal?'Saved sets':'Curated kits'}>
        {visible.map(k=><button key={k.id} aria-pressed={k===kit} onClick={()=>{select(k.id);edit(undefined);warn('')}}>
          <span className="kit-photo">{thumb(k.items[0])}{k.items[1] && thumb(k.items[1])}</span>
          <span>{k.name}</span>
        </button>)}
      </nav>
      {kit ? <section className="kit-view">
        <div className="kit-title">
          <h3 title={kit.name}>{kit.name}</h3>
          <span>{kit.items.length} {kit.items.length===1?'part':'parts'}</span>
          {personal && <>
            <IconButton icon={Pencil} label="Rename set" size={18} onClick={()=>{rename(kit.name);edit('rename')}}/>
            <IconButton icon={Trash2} label="Delete set" size={18} onClick={()=>edit('remove')}/>
          </>}
          <button className="secondary" disabled={present} title="Replace the tray with these choices" onClick={()=>attempt(()=>{
            setUndo(p.tray);p.fill(kit.items)
          })}>{present ? <><Check size={17}/>In tray</> : 'Fill tray'}</button>
        </div>
        <p>Pick individual parts or fill the tray. Place each part from the shelf when you’re ready.</p>
        <div key={kit.id} className="kit-tiles" data-items={kit.items.length}>
          {kit.items.map(item=>{
            const f=s.catalog.get(item.family)
            const saved=p.tray.some(t=>equal(t,item))
            const available=f && s.catalog.has(item)
            return <button className={'kit-tile thumb-'+f?.kind} aria-pressed={saved} key={choiceId(item)}
              title={available?dimensions(s.catalog.sample(item)):label(item)} aria-label={label(item)}
              onClick={()=>attempt(()=>{p.toggle(item);setUndo(undefined)})}>
              {thumb(item)}{saved && <i><Check size={14}/></i>}
              <strong>{available?f.name:'Unavailable'}</strong>
              <small>{available?f.variants.find(v=>v.id===item.variant)?.label+' · '+item.finish:item.family+' / '+item.variant}</small>
            </button>
          })}
        </div>
      </section> : <div className="parts-empty">
        <h3>{query?'No matching collections':'Keep your favorite combinations'}</h3>
        <p>{query?'Search by collection name.':'Gather a few parts in your tray and choose Save set. Sets are kept in this browser.'}</p>
        <button className="secondary" onClick={()=>switchTab('Kits')}>Browse kits</button>
      </div>}
    </div>
    {(error || p.warning) && <div className="parts-warning" role="status">{error || p.warning}</div>}
    {action && <form className="kit-edit" onSubmit={e=>{
      e.preventDefault()
      attempt(()=>{
        if (action==='remove' && kit) p.removeSet(kit.id)
        else {
          const saved=p.saveSet(name,action==='rename'?kit?.id:undefined)
          go('My sets')
          filter('')
          select(saved.id)
        }
        edit(undefined)
      })
    }}>
      {action==='remove'? <strong>Delete “{kit?.name}” from My sets?</strong> :
        <label>Set name<input autoFocus required maxLength={48} value={name} onFocus={e=>e.currentTarget.select()}
          placeholder="Name this set" onChange={e=>rename(e.target.value)}/></label>}
      <button type="button" onClick={()=>{edit(undefined);warn('')}}>Cancel</button>
      <button className="primary" type="submit">{action==='remove'?'Delete':'Save'}</button>
    </form>}
    <footer className="kit-footer">
      <h3>My tray <small>{p.tray.length}</small></h3>
      <div className="tray-strip" aria-label="Tray items">
        {p.tray.map(c=><button key={choiceId(c)} className={'thumb-'+s.catalog.get(c.family)?.kind}
          aria-label={'Remove '+label(c)} title={'Remove '+label(c)}
          onClick={()=>attempt(()=>{p.toggle(c);setUndo(undefined)})}>
          {thumb(c)}<X size={14}/>
        </button>)}
        {!p.tray.length && <span>Choose parts above</span>}
      </div>
      {undo && <button className="restore-tray" onClick={()=>attempt(()=>{p.fill(undo);setUndo(undefined)})}>Undo fill</button>}
      <button className="secondary" disabled={!p.tray.length} onClick={()=>{edit('new');rename('')}}>Save set</button>
      <button className="primary" disabled={!p.tray.some(c=>s.catalog.has(c))} onClick={useTray}>Use tray</button>
    </footer>
  </div>
}
