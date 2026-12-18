import { DirectionReview } from './direction-review'
import { waterHz } from '../props/water-layout'
import { filmIssue } from '../documents/filmSupport'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDownToLine, Armchair, ArrowLeft, BookmarkPlus, Check, ChevronRight, CircleHelp, Clipboard,
  Eye, Plug, FilePlus2, Film, FolderOpen, Frame, Grid3X3, Import, Library, Mountain, Pencil, Play, RotateCcw,
  Save, SlidersHorizontal, Trash2, Video, Undo2, Redo2, X } from 'lucide-react'
import type { Entry } from '../documents/library'
import { removeEntry } from '../documents/library'
import { designFile, download, openFile, takeFile } from '../documents/format'
import { electrical, reach } from '../props/power-layout'
import { powerAt } from '../props/power-recording'
import { diagnostics } from '../diagnostics'
import { Collection } from './collection'
import { ExportReview } from './export-review'
import { DraftChanges, SiteToolsDialog } from './draft'
import { Kits } from './kits'
import { movers } from '../documents/format'
import { IconButton, MenuItem, NumberField, timecode, type Props } from './common'
import type { Panel } from '../workshop'

function KeepDirection({s}:Props) {
  const [saving,setSaving]=useState(false)
  const edit=s.studio.nextUnsaved
  async function leave(save:boolean){
    setSaving(true)
    try {await s.studio.leave(save)}
    finally {setSaving(false)}
  }
  return <>
    <p>“{edit?.name}” has unsaved edits. Save all directions for this recording in an editable file before replacing it.</p>
    <div className="end-row">
      <button className="secondary" disabled={saving} onClick={()=>s.panelTo(null)}>Cancel</button>
      <button className="secondary" disabled={saving} onClick={()=>void leave(false)}>Discard edits</button>
      <button className="primary" disabled={saving} onClick={()=>void leave(true)}>{saving?'Saving…':'Save & continue'}</button>
    </div>
  </>
}

function ProjectMenu({s}: Props) {
  return <section className="menu project-menu">
    {s.isShared && <h4>Shared design</h4>}
    <div className="compact-history">
      <MenuItem icon={Undo2} disabled={!s.editor.canUndo} onClick={()=>{s.change(e=>e.undo());s.panelTo(null)}}>Undo</MenuItem>
      <MenuItem icon={Redo2} disabled={!s.editor.canRedo} onClick={()=>{s.change(e=>e.redo());s.panelTo(null)}}>Redo</MenuItem>
    </div>
    <MenuItem icon={FilePlus2} onClick={()=>s.newDesign('table')}>New tabletop</MenuItem>
    <MenuItem icon={Armchair} onClick={()=>s.newDesign('room')}>New room</MenuItem>
    <MenuItem icon={FolderOpen} onClick={()=>s.showLibrary()}>Open library or file</MenuItem>
    <MenuItem icon={Save} shortcut="Ctrl S" onClick={()=>s.panelTo('save')}>Save as…</MenuItem>
    <MenuItem icon={SlidersHorizontal} onClick={()=>s.panelTo('settings')}>Machine settings</MenuItem>
    {s.siteTools.supported && !s.siteTools.draft &&
      <MenuItem icon={Plug} onClick={()=>s.panelTo('siteTools')}>Site tools</MenuItem>}
    {s.canReview && <MenuItem icon={Film} onClick={()=>s.reviewLastSuccess()}>Replay last success</MenuItem>}
    <hr/>
    <h4>Examples</h4>
    <MenuItem icon={Library} onClick={()=>s.panelTo('collection')}>Machine collection</MenuItem>
    <MenuItem icon={Play} onClick={()=>s.example('table')}>Breakfast Bell</MenuItem>
    <MenuItem icon={Play} onClick={()=>s.example('room')}>Across the Room</MenuItem>
    <MenuItem icon={Play} onClick={()=>s.example('chime')}>Rolling Chime</MenuItem>
    {import.meta.env.MODE==='pages' && <a className="menu-item films-link" href="./review/" target="_blank" rel="noopener">
      <Film size={18} aria-hidden="true"/>Workshop films <span aria-hidden="true">↗</span>
    </a>}
    <hr/>
    <MenuItem icon={CircleHelp} shortcut="?" onClick={()=>s.panelTo('help')}>Workshop guide</MenuItem>
  </section>
}

function ViewMenu({s}: Props) {
  const stage = s.stage!
  const act = (f:()=>void) => { f(); s.panelTo(null) }
  return <section className="menu view-menu">
    <MenuItem icon={Frame} shortcut="Home" onClick={()=>act(()=>stage.fit())}>Fit all</MenuItem>
    <MenuItem icon={ArrowLeft} disabled={!stage.previous} onClick={()=>act(()=>stage.back())}>Previous view</MenuItem>
    <div className="faces">{(['Top','Front','Right'] as const).map(x=>
      <button key={x} className="secondary small" onClick={()=>act(()=>stage.face(x))}>{x}</button>)}</div>
    <MenuItem icon={Mountain} onClick={()=>act(()=>{s.scenery=!s.scenery; s.sync()})}>{s.scenery?'Hide surroundings':'Show surroundings'}</MenuItem>
    <MenuItem icon={Grid3X3} onClick={()=>act(()=>{s.grid=!s.grid;s.sync()})}>{s.grid?'Hide grid':'Show grid'}</MenuItem>
    <hr/>
    <MenuItem icon={BookmarkPlus} disabled={s.doc.views.length>=24} onClick={()=>s.panelTo('viewName')}>Save current view</MenuItem>
    {s.doc.views.map((v,i)=><div className="saved-view" key={i}>
      <MenuItem icon={Eye} onClick={()=>act(()=>stage.recall(v))}>{v.name}</MenuItem>
      <IconButton icon={Trash2} label={'Remove view '+v.name} size={16}
        onClick={()=>s.change(e=>e.commit({...e.doc,views:e.doc.views.filter(a=>a!==v)}))}/>
    </div>)}
  </section>
}

function Share({s}: Props) {
  const [copied,confirm] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  async function copy() {
    try { await navigator.clipboard.writeText(s.link);confirm(true) }
    catch { field.current?.select(); s.toast('The link is selected. Copy it with Ctrl+C.') }
  }
  async function exportTake() {
    const take = s.watching ? s.take : s.currentTake
    try { if (take) download(await takeFile(take),take.machine.name+'.rgtake') }
    catch(e){ s.warn(e) }
  }
  const issue = s.watching && s.take ? filmIssue(s.take) : ''
  const exportable = s.watching || !!s.currentTake
  const local = ['localhost','127.0.0.1','[::1]'].includes(location.hostname)
  return <>
    <p>A design link includes every part, setting and saved view. Open it to run or edit the machine.</p>
    {s.link==='file'?<p>This machine is too large for a short link. Send its design file instead.</p>:
    <div className="link-row">
      <input aria-label="Design link" ref={field} readOnly value={s.link} onFocus={e=>e.target.select()}/>
      <button className="primary" disabled={!s.link} onClick={copy}>
        {copied?<Check size={18}/>:<Clipboard size={18}/>}{copied?'Copied':'Copy link'}</button>
    </div>}
    {local && <p className="subtle">This link uses your local server. To share beyond this computer, host the app or send the design file to someone with a copy of the app.</p>}
    <div className="export-row">
      <button className="secondary" onClick={()=>download(designFile(s.current),s.current.name+'.rg.json')}><ArrowDownToLine size={17}/>Design file</button>
      {exportable && <button className="secondary" onClick={exportTake}><Film size={17}/>Take file</button>}
    </div>
    {exportable?<p className="subtle">A take includes the design, recorded motion and impacts. Play it without running the simulation again.</p>:
      <p className="subtle">Run the machine first to export a recorded take.</p>}
    {s.watching && <div className="export-row movie-row">
      <button className="primary" onClick={()=>s.film()}><Video size={18}/>Export film</button>
      <span className="subtle">1080p · 60 fps · {s.studio.enabled?s.studio.current.name:s.camera} · {s.studio.enabled?'Edited speed':s.clock.speed+'×'}<br/>{s.muted?'Muted':'Stereo sound'} · MP4 or WebM</span>
    </div>}
    {issue && <p className="subtle" role="status">{issue} Use Export film for a video or Take file to keep the recording.</p>}
    {s.watching && s.take && !issue && <div className="export-row movie-row">
      <button className="secondary" onClick={()=>s.film(true)}><ArrowDownToLine size={17}/>Export for local rendering</button>
      <span className="subtle">.rgfilm · {[
          s.take.keys.length ? (s.take.solverSamples ? s.take.hz : s.take.fps)+' Hz motion' : '',
          s.take.water ? waterHz+' Hz water' : '',
          s.take.circuit ? 'Circuit events' : '',
        ].filter(Boolean).join(' · ') || 'Still scene'}<br/>
        {!s.take.keys.length || s.take.solverSamples || s.take.fps===s.take.hz
          ? 'Open with RG Render.'
          : 'Open with RG Render. Preview poses only. Fast impacts may be less precise.'}
      </span>
    </div>}
  </>
}

function NameDialog({s}: Props) {
  const view = s.panel==='viewName', take = s.panel==='keep'
  const [name,set] = useState(view?'View '+(s.doc.views.length+1):s.current.name+(take?' · Take':''))
  return <form onSubmit={e=>{
    e.preventDefault()
    if (!name.trim()) return
    if (view && s.stage) {
      const v = {...s.stage.view(),name:name.trim()}
      s.change(editor=>editor.commit({...editor.doc,views:[...editor.doc.views,v]}))
      s.panelTo(null)
      s.toast('View saved.')
    } else void s.save(name,take)
  }}>
    <label className="stack">{view?'View name':take?'Take name':'Machine name'}
      <input autoFocus required value={name} onFocus={e=>e.target.select()} maxLength={76} onChange={e=>set(e.target.value)}/>
    </label>
    <p className="subtle">{view?'Recall this camera angle from the view cube.':
      take?'Preserve this performance separately from future edits.':'Save a copy in this browser’s library. The current draft also saves as you work.'}</p>
    <div className="end-row"><button type="button" className="secondary" onClick={()=>s.panelTo(null)}>Cancel</button>
      <button className="primary" disabled={!name.trim()}>Save</button></div>
  </form>
}

function LibraryDialog({s}: Props) {
  const [confirm,ask] = useState<Entry>()
  const file = useRef<HTMLInputElement>(null)
  return <>
    <input type="file" ref={file} hidden accept=".json,.rgtake,.rgdirection" aria-label="Open design or take file" onChange={async e=>{
      const upload = e.target.files?.[0]
      e.target.value=''
      if (!upload) return
      if(upload.name.toLowerCase().endsWith('.rgdirection')) {await s.studio.load(upload);return}
      try { s.requestOpen(await openFile(upload)) } catch (error) { s.warn(error) }
    }}/>
    <button className="secondary" onClick={()=>file.current?.click()}><Import size={18}/>Open design or take file</button>
    <p className="subtle">Also opens Director Studio projects (.rgdirection).</p>
    <div className="library-title"><Library size={15}/> On this browser</div>
    {s.libraryError && <p>{s.libraryError}</p>}
    {!s.library.length && !s.libraryError && <p className="subtle">Choose Save as… in the project menu or save a take in Watch to keep a copy here.</p>}
    <div className="library-list">
      {s.library.map(item=><div className="entry" key={item.id}>
        {confirm===item?<><span>Remove “{item.name}”?</span>
          <button className="secondary small" onClick={()=>ask(undefined)}>Cancel</button>
          <button className="secondary small" onClick={async()=>{
            try { await removeEntry(item.id);ask(undefined); await s.showLibrary() } catch(e){s.warn(e)}
          }}>Remove</button></>:<>
          <button onClick={()=>s.openEntry(item)} aria-label={'Open '+item.name}>
            {item.type==='take'?<Video size={20}/>:<Pencil size={18}/>}
            <span>{item.name}<small>{item.type==='take'?'Take':'Design'} · {new Date(item.saved).toLocaleString()}</small></span>
            <ChevronRight size={17}/>
          </button>
          <IconButton icon={Trash2} size={15} label={'Remove '+item.name} onClick={()=>ask(item)}/></>}
      </div>)}
    </div>
  </>
}

function CircuitMeter({s}:Props){
  const {clock}=s,take=s.take!
  const [,refresh]=useState(0)
  const [picked,pick]=useState('')
  useEffect(()=>{
    if(!clock.playing)return
    const id=setInterval(()=>refresh(x=>x+1),67)
    return ()=>clearInterval(id)
  },[clock,clock.playing])
  const parts=take.machine.parts.filter(electrical)
  const p=parts.find(p=>p.id===picked)??parts.find(p=>p.kind==='battery')??parts[0]
  const t=s.studio.time,level=powerAt(take,p.id,t),volts=powerAt(take,p.id,t,2)
  const current=powerAt(take,p.id,t,1)
  const remaining=p.kind==='battery'
  const state=p.kind==='pad'||p.kind==='reed'?level?'Closed':'Open':
    p.kind==='lead' && (reach(p,parts)??Infinity)>p.length+.0001?'Open lead':
    current?'Live':'Idle'
  return <section className="water-summary" aria-label="Circuit meter">
    <h4>Circuit meter · {t.toFixed(2)} s</h4>
    <label className="field"><span>Module</span>
      <select aria-label="Meter module" value={p.id} onChange={e=>pick(e.target.value)}>
        {parts.map((part,i)=><option key={part.id} value={part.id}>{i+1} · {part.name}</option>)}
      </select>
    </label>
    <dl>
      <div><dt>Voltage</dt><dd>{volts.toFixed(2)} V</dd></div>
      <div><dt>Current</dt><dd>{Math.round(current*1000)} mA</dd></div>
      <div><dt>{remaining?'Energy':'Status'}</dt><dd>{remaining?(level*p.tune!.energy).toFixed(2)+' J':state}</dd></div>
    </dl>
    <input type="range" className="meter-scrub" min={0} max={Math.round(take.duration*take.hz)}
      step={1} value={Math.round(t*take.hz)} aria-label="Circuit time" aria-valuetext={t.toFixed(3)+' s'}
      onChange={e=>s.seekTake(e.target.valueAsNumber/take.hz)}/>
    <p className="subtle">Readings follow the playhead. Positive current runs from A to B through the module.</p>
  </section>
}

function RunStats({s}: Props) {
  const take = s.take!
  const perf = s.stage!.performance
  const [shown,show]=useState(120)
  const {events,label,action,outcome,hasSignals} = diagnostics(take)
  return <>
    <p className="outcome">{outcome}
      {' '}{take.keys.length} moving bodies · {take.hz} Hz · {take.computeMs.toFixed(0)} ms to simulate</p>
    <p className="subtle frame-rate">{perf.backend} · {perf.size}
      {perf.frames>1 && ' · '+ perf.fps.toFixed(1)+' fps · '+perf.mean.toFixed(1)+' ms mean · '+perf.p95.toFixed(1)+' ms p95 · '+perf.frames+' frames'}
    </p>
    {perf.adapter && <p className="subtle adapter">{perf.adapter}</p>}
    {!!take.circuit?.length && <CircuitMeter s={s}/>}
    {take.water && <section className="water-summary" aria-label="Water balance">
      <h4>Water balance · mL</h4>
      <dl>{([['Start',take.water.initial],['Held',take.water.held],['Absorbed',take.water.absorbed],
        ['In flight',take.water.flying],['Drained',take.water.drained],['Spilled',take.water.spilled]] as const)
        .map(([label,vol])=><div key={label}><dt>{label}</dt><dd>{Math.round(vol*1e6)}</dd></div>)}</dl>
    </section>}
    <h4>{hasSignals?'Actions & impacts':'Impacts'}</h4>
    <div className="impact-list">
      {events.length===0 && <p>No impacts above the recording threshold.</p>}
      {events.slice(0,shown).map((hit,i)=><button key={i} className={hit.type==='bell'||hit.type==='chime'||hit.type==='signal'?'bell':''} onClick={()=>{s.seekTake(hit.t);s.panelTo(null)}}>
        <time>{timecode(hit.t,2)}</time><span>{hit.type==='signal'?(hit.b?label(hit.b)+' → ':'')+action(hit):label(hit.a)+' → '+label(hit.b)}</span>
        <small>{hit.type==='signal'?hit.t.toFixed(3)+' s':(hit.impulse*1000).toFixed(1)+' mN s'}</small></button>)}
      {shown<events.length && <button className="secondary small" onClick={()=>show(n=>n+120)}>More impacts</button>}
    </div>
  </>
}

function Settings({s}:Props) {
  return <>
    <NumberField label="Run length" unit="s" min={1} max={60} value={s.doc.duration}
      update={t=>s.change(e=>e.commit({...e.doc,duration:t}))}/>
    <div className="setting-row">Workspace <strong>{s.doc.space==='room'?'Room':'Tabletop'}</strong></div>
    <div className="setting-row">Moving pieces <strong>{movers(s.doc)}</strong></div>
    <div className="setting-row">Graphics <strong>{s.stage?.backend}</strong></div>
    <p className="subtle">The current draft saves in this browser. Use Save as… to keep a revision or Share to export it.</p>
    <div className="end-row"><button className="primary" onClick={()=>s.panelTo(null)}>Done</button></div>
  </>
}
function Guide() {
  return <div className="guide">
    <h4>Make your first chain</h4>
    <p>Start a new tabletop with Snap on. Click Ramp, Marble, Domino, then Bell. Press Run. For a longer chain add Lever and Pendulum between Domino and Bell.</p>
    <p>Clicks suggest a place for each new part. A pendulum added after a lever gets a light maple bob. Drag a part from the shelf for free placement.</p>
    <h4>Find and collect parts</h4>
    <p>Open Parts to browse by type or action. Select a family for sizes, finishes and a full-scale preview. A star keeps that choice in Favorites. Use the tray icon to collect several variants.</p>
    <p>Open Kits to fill your project tray or save it as a reusable set. Use tray brings those choices to the shelf. Click or drag one at a time to build.</p>
    <p>Press / to search, ↑ and ↓ to browse, Enter to place, or Esc to cancel. Tap a surface to change the preview position. A green outline shows physical clearance. Run to check the handoff.</p>
    <p>Try Rolling Chime from the Project menu, or build it on a new tabletop. Open Kits, choose Rolling chime and fill your tray. Add the straight ramp, roller, dominoes and chime in that order with Snap on. Press Run to hear the final tile strike the bar.</p>
    <h4>Look around</h4>
    <p>Drag the background to orbit. Right-drag to pan and use the wheel to zoom. On touch, use two fingers to pan or pinch. Double-click a part to focus. The cube opens views.</p>
    <h4>Arrange parts</h4>
    <p>Choose Move and drag a part along its surface. Hold Shift to lift or lower it. Hold Alt to bypass snapping. Drop a marble onto a ramp to seat it at the start.</p>
    <p>Press D or choose Drop to surface to lower a selection straight down until the first part touches. The parts keep their spacing. In Quick insert, use the Drop to surface button to lower just the preview.</p>
    <p>Shift-click several parts, then choose Group. Use the inspector to enter dimensions in millimetres. Measure between two surfaces with the ruler.</p>
    <h4>Shortcuts</h4>
    {[
      ['Quick insert','/'],['Run or pause','Space'],['Select · Move · Rotate · Measure','V · G · R · M'],['Inspector · Focus · Fit all','I · F · Home'],
      ['Drop to surface','D'],['Nudge by 1 mm','Arrows · PgUp / PgDn'],['Nudge by 10 mm','Shift + nudge'],['Group · Duplicate','Ctrl G · Ctrl D'],
      ['Undo · Redo','Ctrl Z · Ctrl Y'],['Watch frame by frame','← →'],
    ].map(([label,key])=><div className="setting-row" key={label}>{label}<kbd>{key}</kbd></div>)}
  </div>
}

const headings: Record<Exclude<Panel,null>,string> = {
  collection:'Machine collection',kits:'Parts library',project:'Project',views:'Camera views',share:'Share',open:'Open',save:'Save a copy',keep:'Save a take',
  keepDirection:'Keep this film?',directionReview:'Review direction',exportReview:'Review film export',siteTools:'Site tools',draftChanges:'Review changes',help:'Workshop guide',viewName:'Save view',settings:'Machine settings',stats:'Run diagnostics',replace:'Keep this design?',
}

export function Panels({s}: Props) {
  const current = s.panel!
  const menu = current==='project'||current==='views'
  const ref = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const active = document.activeElement as HTMLElement
    const before=current==='kits' && (active===document.body || ref.current?.contains(active))
      ? document.querySelector<HTMLElement>(s.parts.saveTray ? '[data-save-set]' : '.parts-library [aria-label="Kits"]') : active
    if (!ref.current?.contains(active)) ref.current?.focus()
    const trap = (e:KeyboardEvent)=>{
      if (e.key!=='Tab') return
      const nodes = [...ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not([hidden]), select')]
      if (!nodes.length) return
      if (e.shiftKey && (document.activeElement===nodes[0] || document.activeElement===ref.current)) {
        e.preventDefault(); nodes.at(-1)?.focus()
      } else if (!e.shiftKey && document.activeElement===nodes.at(-1)) {
        e.preventDefault();nodes[0].focus()
      }
    }
    document.addEventListener('keydown',trap)
    return ()=>{
      document.removeEventListener('keydown',trap)
      const trigger=current==='kits' && !before?.isConnected
        ? document.querySelector<HTMLElement>('.parts-library [aria-label="Kits"]') : before
      trigger?.focus({preventScroll:true})
    }
  },[])
  let content: ReactNode
  switch(current) {
    case 'collection': content=<Collection s={s}/>; break
    case 'kits': content=<Kits s={s}/>;break
    case 'project': content=<ProjectMenu s={s}/>;break
    case 'views': content=<ViewMenu s={s}/>;break
    case 'save': case 'keep': case 'viewName': content=<NameDialog s={s}/>;break
    case 'open': content=<LibraryDialog s={s}/>;break
    case 'share': content=<Share s={s}/>;break
    case 'help': content=<Guide/>;break
    case 'settings': content=<Settings s={s}/>;break
    case 'stats': content=<RunStats s={s}/>;break
    case 'directionReview': content=<DirectionReview s={s}/>;break
    case 'exportReview': content=<ExportReview s={s}/>;break
    case 'siteTools': content=<SiteToolsDialog s={s}/>;break
    case 'draftChanges': content=<DraftChanges s={s}/>;break
    case 'keepDirection': content=<KeepDirection s={s}/>;break
    case 'replace': content=<>
      <p>Save a copy of “{s.doc.name}” before replacing the current draft?</p>
      <div className="end-row"><button className="secondary" onClick={()=>s.replace(false)}><RotateCcw size={15}/>Discard changes</button>
      <button className="primary" onClick={()=>s.replace(true)}>Save &amp; open</button></div>
    </>
  }
  return <div className={'shade '+(menu?'popup':'')} onPointerDown={e=>{ if(e.target===e.currentTarget)s.panelTo(null) }}>
    <div role="dialog" aria-modal="true" tabIndex={-1} aria-label={headings[current]} ref={ref}
      className={(menu?'popover ':'dialog ')+current}>
      {!menu && current!=='kits' && <header><h2>{headings[current]}</h2><IconButton icon={X} label="Close" onClick={()=>s.panelTo(null)}/></header>}
      {content}
    </div>
  </div>
}
