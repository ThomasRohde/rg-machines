import { Fragment, useState } from 'react'
import { ArrowUpFromLine, ChevronDown, Focus, Frame, Grid3X3, Magnet, MousePointer2, Move, Play, Redo2,
  RotateCw, Ruler, Search, Settings2, Undo2, X, ArrowLeft, Scan, Copy, Trash2 } from 'lucide-react'
import { kinds } from '../model'
import { IconButton, Logo, palette, type Props } from './common'
import { QuickPanel } from './inspect'

function Handles({s}: Props) {
  return <div data-handles className="handles" role="group" aria-label="Transform selection" style={{visibility:'hidden'}}>
    {s.tool==='Move' ? ['X','Y','Z'].map((name,index)=><Fragment key={name}>
      <i aria-hidden="true"/>
      <button type="button" data-axis={index} aria-label={'Move on '+name+' axis'} title={'Drag along '+name+' · Enter to nudge 1 mm'}
        onPointerDown={e=>s.stage?.tools.beginHandle(e.nativeEvent,index)}
        onClick={e=>{ if(e.detail===0) s.shift([index===0?.001:0,index===1?.001:0,index===2?.001:0]) }}>
        {name}
      </button>
    </Fragment>) : <>
      <span className="turn-ring"/>
      <button type="button" aria-label="Turn selection" title="Drag to turn · Enter to rotate 5°"
        onPointerDown={e=>s.stage?.tools.beginHandle(e.nativeEvent)}
        onClick={e=>{ if(e.detail===0)s.change(editor=>editor.turn(Math.PI/36)) }}><RotateCw size={17}/></button>
    </>}
  </div>
}

export function Header({s}: Props) {
  const e = s.editor
  return <header className="appbar">
    <div className="header-start">
      <button className="project" onClick={()=>s.panelTo('project')} aria-label="Project menu" aria-expanded={s.panel==='project'}>
        <span className="brand"><Logo/></span><span className="project-name">{s.doc.name}</span>
        {s.hasChanges && <i className="draft-dot" title="Draft has unsaved changes"/>}<ChevronDown size={20}/>
      </button>
      <div className="history">
        <IconButton label="Undo" icon={Undo2} disabled={!e.canUndo} onClick={()=>s.change(a=>a.undo())}/>
        <IconButton label="Redo" icon={Redo2} disabled={!e.canRedo} onClick={()=>s.change(a=>a.redo())}/>
      </div>
    </div>
    <nav className="modes" aria-label="Mode">
      <button className="active" aria-current="page" onClick={()=>s.stage?.fit()}>Build</button>
      <button onClick={()=>s.run(false)} title="Prepare a replay">Watch</button>
    </nav>
    <div className="header-end">
      <IconButton icon={Settings2} label="Inspector" active={s.inspector} onClick={()=>s.setInspector()}/>
      <button className="share" aria-label="Share" onClick={()=>s.share()}><ArrowUpFromLine size={21}/><span>Share</span></button>
      <button className="primary run" disabled={!s.ready || !!s.busy} onClick={()=>s.run()}><Play size={18} fill="currentColor"/>Run</button>
    </div>
  </header>
}

export function Shelf({s}: Props) {
  const [category,choose] = useState('All')
  const [search,filter] = useState<string>()
  const visible = kinds.filter(k=>search!==undefined ? palette[k].name.toLowerCase().includes(search.toLowerCase())
    : category==='All'||palette[k].category===category)
  return <section className="shelf" aria-label="Parts shelf">
    <div className="shelf-tabs">
      <h2>Parts</h2>
      {search===undefined && ['All','Tracks','Motion','Objects'].map(tab=>
        <button key={tab} onClick={()=>choose(tab)} aria-pressed={tab===category}>{tab}</button>
      )}
      {search!==undefined && <input autoFocus type="search" className="find" placeholder="Find a part" aria-label="Find a part"
        value={search} onChange={e=>filter(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){ e.stopPropagation();filter(undefined) }}}/>}
      <IconButton icon={search===undefined?Search:X} label={search===undefined?'Search parts':'Close search'}
        onClick={()=>filter(search===undefined?'':undefined)}/>
    </div>
    <div className="shelf-parts">
      {visible.map(kind=>{
        const {name,icon:Symbol} = palette[kind]
        return <button key={kind} aria-label={'Add '+name} title={'Click to add '+name.toLowerCase()+' or drag it onto a surface'}
          className={'part-thumb thumb-'+kind} draggable onClick={()=>s.add(kind)}
          onDragStart={e=>{
            e.dataTransfer.effectAllowed='copy'
            e.dataTransfer.setData('application/x-rg-part',kind)
            s.stage?.tools.startShelf(kind)
          }}>
          {s.thumbs[kind]?<img draggable={false} src={s.thumbs[kind]} alt=""/>:<Symbol size={32}/>}
          <span>{name}</span>
        </button>
      })}
      {!visible.length && <span className="nothing">No matching parts</span>}
    </div>
  </section>
}

export function BuildTools({s}: Props) {
  const hints = {Select:'',Move:'Drag an axis or the part · Shift to lift · Alt for fine control',Rotate:'Drag left or right to turn · Alt for fine control',Measure:'Select two points to measure'}
  return <>
    <div className="tools" role="toolbar" aria-label="Workshop tools">
      {([['Select',MousePointer2],['Move',Move],['Rotate',RotateCw],['Measure',Ruler]] as const).map(([name,icon])=>
        <IconButton label={name} icon={icon} key={name} active={name===s.tool} onClick={()=>s.setTool(name)}/>)}
      <div className="divider"/>
      <IconButton label="Snap" icon={Magnet} active={s.snap} onClick={()=>{s.snap=!s.snap;s.changed()}}/>
      <IconButton label="Grid" icon={Grid3X3} active={s.grid} onClick={()=>{s.grid=!s.grid;s.sync()}}/>
    </div>
    <div className="navigation">
      {s.stage?.previous && <IconButton label="Previous view" icon={ArrowLeft} onClick={()=>s.stage?.back()}/>}
      {s.selected && <IconButton label="Focus selection" icon={Focus} onClick={()=>{s.quick=false;s.stage?.focus()}}/>}
      <IconButton label="Fit all" icon={Frame} onClick={()=>s.stage?.fit()}/>
      {s.grid && <span data-grid/>}
    </div>
    <button className="view-cube" aria-label="Views" title="Views and camera bookmarks" onClick={()=>s.panelTo('views')}>
      <span className="cube" data-cube><span>Front</span><span>Right</span><span>Top</span><span>Left</span><span>Back</span></span>
    </button>
    {s.doc.parts.length===0 && <div className="empty-guide">Choose a part below or drag it onto the {s.doc.space==='room'?'floor':'table'}.</div>}
    {s.tool!=='Select' && <div className="tool-hint">{hints[s.tool]}</div>}
    <svg className="leaders" aria-hidden="true">
      <defs><marker id="dot" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5"><circle cx="2.5" cy="2.5" r="2" fill="currentColor"/></marker></defs>
      {s.quick && s.selected && !s.inspector && <line data-leader markerEnd="url(#dot)" />}
      <line data-rule markerStart="url(#dot)" markerEnd="url(#dot)" style={{visibility:'hidden'}}/>
    </svg>
    <span className="distance" data-distance style={{visibility:'hidden'}}/>
    {s.selected && (s.tool==='Move' || s.tool==='Rotate') && <Handles s={s}/>}
    <span className="drag-label" data-drag hidden/>
    <div className="build-status">
      {s.isolated && <button className="isolate" onClick={()=>s.stage?.isolate()}><Scan size={18}/>Show all</button>}
      {!s.inspector && s.issue && <button className="placement-warning" onClick={()=>s.setInspector(true)}>{s.issue} Inspect</button>}
      {s.floating && <button className="placement-warning mounting" onClick={()=>{s.select(s.floating!.id,false,true);s.setInspector(true);s.stage?.focus()}}>
        {s.floating.name} is fixed above open space. Inspect
      </button>}
    </div>
    {s.selected && s.quick && !s.inspector && <QuickPanel key={s.selected.id} s={s}/>}
    {s.selected && !s.quick && !s.inspector && !s.isolated && s.tool==='Select' && <div className="mini-actions">
      <button onClick={()=>s.setInspector(true)}>{s.selected.name} <Settings2 size={17}/></button>
      <IconButton icon={Copy} label="Duplicate selection" onClick={()=>s.change(e=>e.duplicate(),true)}/>
      <IconButton icon={Trash2} label="Delete selection" onClick={()=>s.change(e=>e.remove())}/>
    </div>}
  </>
}
