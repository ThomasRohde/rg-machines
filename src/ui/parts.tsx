import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Bell, Boxes, ChevronDown, ChevronUp, Circle, Grid2X2, Grid3X3, History, Inbox, Layers3,
  LayoutGrid, PanelBottom, PanelRight, Plus, Scale, Search, Spline, Sparkles, Droplets, TrainFront, Theater, Zap, Star, Wind, X } from 'lucide-react'
import { actions, choiceId, dimensions, equal, types, type Action, type Category, type Choice, type Match } from '../catalog/catalog'
import { checkFit } from '../documents/insert'
import { essentials } from '../catalog/inventory'
import type { Section } from '../catalog/collection'
import { IconButton, type Props } from './common'
import { Photo, dragProps } from './photo'
import { Audition, FinishPicker, Presets } from './choices'
import { PartsGrid } from './parts-grid'
import './parts.css'

type Refresh=Props & {refresh:()=>void}
const categories={Tracks:Spline,Motion:Scale,Objects:Circle,Structures:Boxes,Sound:Bell,Air:Wind,Water:Droplets,Toys:TrainFront,Power:Zap,Theatre:Theater,Effects:Sparkles}
const sections=[['Favorites',Star],['Recent',History],['Tray',Inbox]] as const

function Grip({s,refresh}:Refresh) {
  const d=s.parts.data
  const touch=useRef<{start:number;height:number;drag:boolean}>(null)
  const clamp=(n:number)=>Math.max(32,Math.min(70,Math.round(n)))
  const adjust=(n:number)=>{d.height=clamp(n);refresh()}
  return <div className="drawer-grip" role="separator" aria-label="Parts drawer height" title="Drag to resize · Double-click to reset"
    aria-orientation="horizontal" tabIndex={0} aria-valuenow={d.height} aria-valuemin={32} aria-valuemax={70}
    onDoubleClick={()=>{adjust(46);s.parts.save()}}
    onKeyDown={e=>{
      if(!['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return
      e.preventDefault()
      e.stopPropagation()
      adjust(e.key==='Home'?32:e.key==='End'?70:d.height+(e.key==='ArrowUp'?4:-4))
      s.parts.save()
    }}
    onPointerDown={e=>{
      if (e.button!==0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      touch.current={start:e.clientY,height:d.height,drag:false}
    }}
    onPointerMove={e=>{
      const g=touch.current
      if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return
      const diff=g.start-e.clientY
      if(Math.abs(diff)>3) g.drag=true
      if(g.drag) adjust(g.height+100*diff/window.innerHeight)
    }}
    onLostPointerCapture={()=>{touch.current=null;s.parts.save()}}/>
}

function Compact({s,refresh}:Refresh) {
  const p=s.parts
  const saved=p.compactChoices
  const choices=saved ?? essentials.map(id=>s.catalog.choose(id))
  const visible=choices.filter(c=>s.catalog.has(c))
  return <section className="compact-shelf" aria-label="Parts shelf">
    <div className="shelf-start">
      <button className="browse-button" data-browse aria-label="Browse parts" aria-expanded="false" onClick={()=>s.browse()}>
        <span>Parts</span><ChevronUp size={19}/>
      </button>
      <button className="shelf-find" aria-label="Quick insert" title="Quick insert (/)" onClick={()=>s.startInsert()}>
        <Search size={16}/> <span>Insert</span><kbd>/</kbd>
      </button>
    </div>
    <div className="shelf-parts" key={p.compact}>
      {visible.slice(0,12).map(c=>{
        const f=s.catalog.get(c.family)!
        const variant=f.variants.find(v=>v.id===c.variant)!
        const label=f.name+(saved ? ' · '+variant.label+' · '+c.finish : '')
        return <button key={choiceId(c)} aria-label={'Add '+label} title={'Click to add '+label+' or drag it onto a surface'}
          className={'part-thumb thumb-'+f.kind} {...dragProps({s},c)}
          onClick={()=>s.addChoice(c,undefined,!saved)}>
          <Photo item={c} family={f}/><span>{f.name}</span>
          {saved && <small>{variant.label} · {c.finish}</small>}
        </button>
      })}
      {!visible.length && <button className="more-parts"
        onClick={()=>{p.reset(choices.length && p.compact==='Tray' ? 'Tray' : 'All parts');s.browse()}}>
        <Plus size={16}/>{p.compact==='Tray' ? 'Collect parts' : 'Find favorites'}
      </button>}
    </div>
    {visible.length>0 && (choices.length>12 || visible.length<choices.length) &&
      <button className="shelf-more" aria-label="See all" onClick={()=>{
        p.reset(p.compact==='Tray'?'Tray':'Favorites');s.browse()
      }}>See all {choices.length}</button>}
    <div className="shelf-switch">
      {([['Essentials',LayoutGrid],['Favorites',Star],['Tray',Inbox]] as const).map(([name,Icon])=>
        <IconButton key={name} icon={Icon} size={17} label={name+' shelf'} active={p.compact===name}
          onClick={()=>{p.compact=name;refresh()}}/>)}
    </div>
  </section>
}

function Filters({s,refresh}:Refresh) {
  const p=s.parts,filter=p.filter
  const select=(type?:Category,action?:Action)=>{
    p.filter={query:filter.query,type,action}
    p.anchor=undefined
    p.selected=undefined
    refresh()
  }
  return <nav className="parts-filters" aria-label="Browse parts by">
    <div className="filter-mode">
      {[false,true].map(a=><button key={String(a)} aria-pressed={p.byAction===a}
        onClick={()=>{p.byAction=a;select()}}>By {a?'action':'type'}</button>)}
    </div>
    <select aria-label={p.byAction?'Action':'Category'} value={filter.type??filter.action??''}
      onChange={e=>{
        const value=e.target.value || undefined
        if(p.byAction) select(undefined,value as Action)
        else select(value as Category)
      }}>
      <option value="">{p.byAction?'All actions':'All parts'}</option>
      {(p.byAction?actions:types).map(value=><option key={value}>{value}</option>)}
    </select>
    <div className="filter-list">
      <button aria-pressed={!filter.type && !filter.action} onClick={()=>select()}>
        <LayoutGrid size={18}/>{p.byAction?'All actions':'All parts'}
      </button>
      {p.byAction ? actions.map(value=>
        <button key={value} aria-pressed={filter.action===value} onClick={()=>select(undefined,value)}>{value}</button>
      ) : types.map(value=>{
        const Symbol=categories[value]
        return <button key={value} aria-pressed={filter.type===value} onClick={()=>select(value)}>
          <Symbol size={18}/>{value}
        </button>
      })}
    </div>
  </nav>
}

function Detail({s,refresh,fit}:Refresh & {fit?:string}) {
  const p=s.parts, item=p.selected!
  const f=s.catalog.get(item.family)!
  const part=s.catalog.sample(item)
  const change=(c:Choice)=>{p.selected=c;refresh()}
  const inTray=p.tray.some(c=>equal(c,item))
  const saved=p.data.favorites.some(c=>equal(c,item))
  return <aside className="part-detail" aria-label="Part details">
    <header>
      <h3>{f.name}</h3>
      <Audition s={s} item={item}/>
      <button className={'icon'+(saved?' saved-choice':'')} aria-label={saved?'Remove choice from favorites':'Favorite this choice'}
        title={saved?'Remove choice from favorites':'Favorite this choice'} onClick={()=>{
          try {p.favorite(item);if(saved && p.section==='Favorites') p.selected=undefined;refresh()} catch (error) {s.warn(error)}
        }}><Star size={18} fill={saved?'currentColor':'none'}/></button>
      <IconButton label="Close part details" size={18} icon={X} onClick={()=>{p.selected=undefined;refresh()}}/>
    </header>
    <div className="part-config">
      <div className={'detail-photo thumb-'+f.kind} {...dragProps({s},item)} title="Drag onto a surface"><Photo family={f} item={item}/></div>
      <div>
        <p>{fit===undefined ? f.summary : fit ? fit+' Run to test the transfer.' : 'This choice no longer fits. Preview a different position.'}</p>
        <span className="real-size">{dimensions(part)}</span>
        {inTray && <small className="tray-indicator">In your tray</small>}
      </div>
    </div>
    <Presets s={s} item={item} onChange={change}/>
    <FinishPicker s={s} item={item} onChange={change}/>
    <div className="detail-actions">
      <button className="secondary" aria-label="Preview placement" onClick={()=>s.startInsert(item)}>Preview</button>
      <button className="primary" aria-label={'Add '+f.name.toLowerCase()} onClick={()=>s.addChoice(item)}>
        <Plus size={16}/><span>Add<span className="action-object"> {f.name.toLowerCase()}</span></span>
      </button>
      <IconButton label={inTray?'Remove from tray':'Add to tray'} icon={Inbox} active={inTray} onClick={()=>{
        try { p.toggle(item);if (inTray && p.section==='Tray') p.selected=undefined;refresh() } catch(error) { s.warn(error) }
      }}/>
    </div>
  </aside>
}

export function Shelf({s}:Props) {
  const p=s.parts
  const [,draw]=useState(0)
  const refresh=()=>draw(n=>n+1)
  const last=useRef(p.expanded)
  const find=useRef<HTMLInputElement>(null)
  useLayoutEffect(()=>{
    if(last.current!==p.expanded) {
      if(p.expanded) {
        if (!matchMedia('(pointer:coarse)').matches) find.current?.focus({preventScroll:true})
      }
      else document.querySelector<HTMLElement>('[data-browse]')?.focus({preventScroll:true})
      last.current=p.expanded
    }
  },[p.expanded])
  const target=s.snap && p.section==='All parts' ? s.selected : undefined
  const fitting=target && p.fitsTo===target.id ? target : undefined
  const fit=useMemo(()=>fitting ? checkFit(s.catalog,s.doc,fitting) : undefined,[s.catalog,s.doc,fitting])
  if(!p.expanded) return <Compact s={s} refresh={refresh}/>
  const d=p.data
  const matches=s.catalog.search(p.filter,p.saved)
  const results=fit ? matches.filter(m=>fit(m.choice)) : matches
  const absent=p.saved?.filter(c=>!s.catalog.has(c))??[]
  const browse=(section:Section='All parts')=>{
    p.reset(p.section===section?'All parts':section)
    refresh()
  }
  const favorite=({choice}:Match)=>{
    try {
      p.favorite(choice)
      if (p.section==='Favorites' && p.selected?.family===choice.family && !p.data.favorites.some(c=>equal(c,choice)))
        p.selected=undefined
      refresh()
    } catch(error) {s.warn(error)}
  }
  const visible=p.selected && s.catalog.has(p.selected)
  const label=p.section==='All parts'?'part':p.section==='Favorites'?'favorite':p.section==='Recent'?'recent part':'tray item'
  const filtered=fitting || p.filter.query || p.filter.type || p.filter.action
  return <section aria-label="Parts library" inert={s.panel==='kits'} aria-hidden={s.panel==='kits'}
    className={'parts-library'+(d.dock?' docked':'')+(visible?' configuring':'')}
    style={{'--drawer-height':d.height+'dvh'} as React.CSSProperties}
    onKeyDown={e=>{
      if (e.key==='Escape'){
        e.preventDefault()
        e.stopPropagation()
        if (p.filter.query) { p.filter.query=''; p.anchor=undefined;refresh();find.current?.focus() }
        else if(p.selected) {p.selected=undefined;refresh();find.current?.focus()}
        else s.browse(false)
      }
    }}>
    <Grip s={s} refresh={refresh}/>
    <header className="library-head">
      <h2>Parts<span> library</span></h2>
      <label className="library-search">
        <Search size={19}/>
        <input ref={find} type="search" aria-label="Find a part" maxLength={100}
          placeholder={p.saved ? 'Search '+p.section.toLowerCase() : 'Search '+s.catalog.families.length+' parts'} value={p.filter.query??''}
          onChange={e=>{p.filter.query=e.target.value;p.selected=undefined;p.anchor=undefined;refresh()}}/>
      </label>
      <div className="section-controls">
        {sections.map(([key,Icon])=><button key={key} aria-pressed={p.section===key} aria-label={key}
          title={key} onClick={()=>browse(key)}>
          <Icon size={18}/><span>{key}{key==='Tray'?' '+p.tray.length:''}</span>
        </button>)}
        <button aria-label="Kits" title="Kits and saved sets" onClick={()=>{p.saveTray=false;s.panelTo('kits')}}>
          <Layers3 size={18}/><span>Kits</span>
        </button>
      </div>
      <div className="layout-controls">
        <IconButton label={d.dense?'Larger thumbnails':'Smaller thumbnails'} icon={d.dense?Grid2X2:Grid3X3} size={19}
          onClick={()=>{d.dense=!d.dense;p.save();refresh()}}/>
        <IconButton className="dock-choice" label={d.dock?'Move parts to bottom':'Dock parts on right'} icon={d.dock?PanelBottom:PanelRight} size={19}
          onClick={()=>{d.dock=!d.dock;p.save();refresh()}}/>
        <IconButton label="Collapse parts" size={21} icon={d.dock?X:ChevronDown} onClick={()=>s.browse(false)}/>
      </div>
    </header>
    {p.warning && <div className="parts-warning" role="status">{p.warning}</div>}
    <div className="catalog-body">
      <Filters s={s} refresh={refresh}/>
      <div className="parts-results">
        <div className="result-info" role="status">
          {target && <button className="fit-filter" aria-pressed={!!fit}
            title={'Check clearance at '+target.name+'. Run to test the transfer.'}
            onClick={()=>{p.fitsTo=fit ? undefined : target.id;p.selected=undefined;p.anchor=undefined;refresh()}}>
            <span>Fits {target.name}</span>
          </button>}
          <span>{results.length} {label}{results.length===1?'':'s'}</span>
          {p.section==='Tray' && !!p.tray.length && <div className="tray-controls">
            <button data-save-set onClick={()=>{p.saveTray=true;s.panelTo('kits')}}>Save set</button>
            <button onClick={()=>{p.compact='Tray';s.browse(false)}}>Use tray</button>
          </div>}
          {(filtered || (p.section!=='All parts' && p.section!=='Tray')) && <button onClick={()=>browse()}>Show all parts</button>}
        </div>
        {!!absent.length && <div className="retired-parts">
          {absent.map(c=><button key={choiceId(c)} onClick={()=>{
            if (p.section==='Tray') p.toggle(c)
            if (p.section==='Favorites') p.favorite(c)
            if (p.section==='Recent') {d.recent=d.recent.filter(x=>!equal(x,c));p.save()}
            refresh()
          }}>Unavailable · {c.family} / {c.variant} <X size={14}/></button>)}
        </div>}
        <PartsGrid s={s} results={results}
          choose={m=>{p.selected=m.choice;refresh()}} favorite={favorite}
          empty={<div className="parts-empty"><h3>{filtered?'No matching parts':'No '+label+'s yet'}</h3>
            <p>{fitting?'No clear connection here. Turn off Fits to browse other parts.':filtered?'Try another word or clear your filters.':p.section==='Recent'?'The parts you place will appear here.':
              p.section==='Tray'?'Choose a part and add it to your tray.':'Use the star to keep a part and its finish close.'}</p>
            <button className="secondary small" onClick={()=>browse()}>Browse all parts</button>
          </div>}/>
      </div>
      {visible && <Detail s={s} refresh={refresh} fit={fit?.(p.selected!)}/>}
    </div>
  </section>
}
