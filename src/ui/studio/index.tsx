import { useEffect, useRef, useState } from 'react'
import { ArrowUpFromLine, ChevronDown, Copy, Download, FileUp, Film, FolderOpen, History, Images,
  Maximize, Minimize, PanelRight, Pause, Play, Redo2, Repeat2, Save, ScanEye, SplitSquareHorizontal,
  StepBack, StepForward, Undo2, Video, Volume2, VolumeX, X } from 'lucide-react'
import type { Direction, Edit, Range } from '../../direction/types'
import { clamp, filmAt, speedAt, takeAt } from '../../direction/time'
import { IconButton, Logo, MenuItem, SiteToolsControl, timecode, type Props } from '../common'
import { fmt, fps, keyAt, nextFrame, previousFrame, setKey, shotAt, splitHere, type Desk, type Tab } from './desk'
import { Timeline } from './timeline'
import { Inspector, Review } from './inspector'
import { Overview } from './overview'
import './studio.css'

type Menu='library'|'export'|'rename'|'restore'|'keys'
type Versions={original:Direction; list:Direction[]; kind:'versions'|'angles'; range:Range}

function Top({desk,menu,show}:{desk:Desk;menu?:Menu;show:(m?:Menu)=>void}){
  const {s,d,compare,openTab}=desk
  const st=s.studio
  const file=useRef<HTMLInputElement>(null)
  const rename=useRef<HTMLInputElement>(null)
  function act(fn:()=>void) {show();fn()}
  return <header className="appbar ds-top">
    <div className="header-start">
      <button className="project" aria-label="Direction library" aria-expanded={menu==='library'}
        title={s.current.name+' · Directions'} onClick={()=>show(menu==='library'?undefined:'library')}>
        <span className="brand"><Logo/></span><span className="project-name">{s.current.name}</span><ChevronDown size={18}/>
      </button>
      <div className="history">
        <IconButton label="Undo edit" icon={Undo2} disabled={!st.canUndo||st.previewing} onClick={()=>st.undo()}/>
        <IconButton label="Redo edit" icon={Redo2} disabled={!st.canRedo||st.previewing} onClick={()=>st.redo()}/>
      </div>
    </div>
    <nav className="modes" aria-label="Mode">
      <button onClick={()=>s.build()}>Build</button>
      <button onClick={()=>st.close()}>Watch</button>
      <button className="active" aria-current="page" onClick={()=>openTab('Film')}>Direct</button>
    </nav>
    <div className="header-end">
      <SiteToolsControl s={s}/>
      <button className="share" aria-label="Save directions" disabled={st.previewing} title="Save directions and take · Ctrl+S"
        onClick={()=>void st.save()}><Save size={18}/><span>Save</span></button>
      <button className="primary run" aria-label="Export" aria-expanded={menu==='export'} disabled={st.previewing||st.free}
        onClick={()=>show(menu==='export'?undefined:'export')}><ArrowUpFromLine size={17}/><span>Export</span></button>
    </div>
    <input type="file" ref={file} hidden accept=".rgdirection" aria-label="Open direction file" onChange={e=>{
      const f=e.currentTarget.files?.[0];e.currentTarget.value=''
      if(f)void st.load(f)
    }}/>
    {menu&&<>
      <div className="ds-dismiss" onClick={()=>show()}/>
      <div className={'ds-menu '+(menu==='export'?'ds-menu-end':'')} role="dialog" aria-label={
        menu==='export'?'Export film':menu==='rename'?'Rename direction':menu==='restore'?'Restore direction':
        menu==='keys'?'Keyboard shortcuts':'Directions'}>
        <div className="ds-row">
          <h3>{menu==='export'?'Export film':menu==='rename'?'Rename':menu==='restore'?'Restore original?':menu==='keys'?'Keyboard shortcuts':'Directions'}</h3>
          <IconButton label="Close menu" icon={X} onClick={()=>show()} size={17}/>
        </div>
        {menu==='library'&&<>
          <div className="ds-saved">
            {st.directions.map(item=><button key={item.id} aria-current={d.id===item.id&&!st.previewing?'true':undefined}
              title={item.name} onClick={()=>act(()=>st.select(item.id))}>
              <Film size={16}/><span>{item.name}</span><small>{timecode(item.timing.duration)}</small>
            </button>)}
          </div>
          <fieldset disabled={st.previewing}>
            <div className="ds-mobile-history">
              <MenuItem icon={Undo2} disabled={!st.canUndo} onClick={()=>act(()=>st.undo())}>Undo edit</MenuItem>
              <MenuItem icon={Redo2} disabled={!st.canRedo} onClick={()=>act(()=>st.redo())}>Redo edit</MenuItem>
            </div>
            <MenuItem icon={Copy} onClick={()=>act(()=>st.duplicate())} shortcut="Ctrl+D">Duplicate</MenuItem>
            <MenuItem icon={FolderOpen} onClick={()=>show('rename')}>Rename</MenuItem>
            <MenuItem icon={Images} disabled={st.directions.length<2} onClick={()=>act(compare)}>Compare versions</MenuItem>
            <MenuItem icon={History} onClick={()=>show('restore')}>Restore original direction</MenuItem>
            <hr/>
            <MenuItem icon={FileUp} onClick={()=>act(()=>file.current?.click())}>Open directions…</MenuItem>
            <MenuItem icon={Download} onClick={()=>act(()=>void st.save())} shortcut="Ctrl+S">Save directions</MenuItem>
          </fieldset>
          <MenuItem icon={ScanEye} onClick={()=>show('keys')}>Keyboard shortcuts</MenuItem>
        </>}
        {menu==='rename'&&<form onSubmit={e=>{e.preventDefault();const name=rename.current!.value.trim()
          if(name&&desk.edit({op:'rename',name}))show()}}>
          <input ref={rename} autoFocus onFocus={e=>e.currentTarget.select()} aria-label="Direction name" defaultValue={d.name} required maxLength={70}/>
          <button type="submit" className="primary">Rename</button>
        </form>}
        {menu==='restore'&&<>
          <p>Restore the first edit of “{d.name}”? You can undo this change.</p>
          <button className="secondary small" onClick={()=>act(()=>st.restore())}>Restore</button>
        </>}
        {menu==='keys'&&<dl>
          {Object.entries({'Space':'Play or pause','← / →':'Step one frame','Shift + ← / →':'Move one second','I / O':'Mark in or out',
            'S':'Split at the playhead','K':'Set camera key','L':'Loop the selection','M':'Mute','Esc':'Leave preview or clear range',
            'Ctrl + Z / Y':'Undo or redo','Ctrl + S':'Save all directions'}).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>}
        {menu==='export'&&<>
          <p><b>{d.name}</b> · {timecode(d.timing.duration,2)} · {s.muted?'Silent':d.timing.sound+' sound'}</p>
          <MenuItem icon={Video} onClick={()=>act(()=>void s.film(false))}>Video · 1080p, 60 fps</MenuItem>
          <MenuItem icon={Film} onClick={()=>act(()=>void s.film(true))}>RG Render · .rgfilm</MenuItem>
          <hr/><p>Save editable directions separately to keep your shots and controls.</p>
        </>}
      </div>
    </>}
  </header>
}

function Clock({desk}:{desk:Desk}){
  const {s,t,seek}=desk
  const [value,setValue]=useState<string>()
  const cancel=useRef(false)
  return <input className="ds-clock" type="text" inputMode="decimal" aria-label="Film time" title="Enter seconds or minutes:seconds"
    value={value??timecode(t,3)} onFocus={e=>{
      cancel.current=false
      if(s.clock.playing)s.stop()
      e.currentTarget.select()
    }} onChange={e=>setValue(e.target.value)} onBlur={()=>{
      if(value!==undefined&&!cancel.current){
        const typed=value.trim().replace(',','.')
        const match=/^(?:(\d+):)?(\d*\.?\d+)$/.exec(typed)
        if(match)seek(Number(match[1]??0)*60+Number(match[2]))
        else s.toast('Enter film seconds or a time such as 0:02.500.')
      }
      setValue(undefined)
    }} onKeyDown={e=>{
      if(e.key==='Escape'||e.key==='Enter'){cancel.current=e.key==='Escape';e.stopPropagation();e.currentTarget.blur()}
    }}/>
}

function Monitor({desk,expanded,expand,inspector,panel}:{desk:Desk;expanded:boolean;expand:()=>void;inspector:boolean;panel:()=>void}){
  const {s,d,t,takeTime,seek,dual,setDual,loop}=desk
  const st=s.studio
  const rate=speedAt(d.timing,t)
  return <div className="ds-monitor">
    <div className={'ds-screens'+(dual&&!expanded?' ds-dual':'')}>
      <div className="ds-screen"><div id="studio-screen"/></div>
      {dual&&!expanded&&<Overview s={s}/>}
    </div>
    <div className="ds-transport">
      <div className="ds-time">
        <Clock desk={desk}/>
        <span className="ds-total">/ {timecode(d.timing.duration,3)}</span>
        <span className="ds-original" title="Original physical recording time">Take {timecode(takeTime,2)}</span>
      </div>
      <div className="ds-controls">
        <IconButton icon={Repeat2} label="Loop range" size={18} active={!!st.loop} onClick={loop}/>
        <IconButton icon={StepBack} label="Previous frame" size={18} onClick={()=>seek(previousFrame(t))}/>
        <IconButton icon={s.clock.playing?Pause:Play} className="ds-play" label={s.clock.playing?'Pause':'Play'}
          size={19} onClick={()=>s.toggle()}/>
        <IconButton icon={StepForward} label="Next frame" size={18} onClick={()=>seek(nextFrame(t))}/>
        <IconButton icon={s.muted?VolumeX:Volume2} label={s.muted?'Unmute':'Mute'} size={18} onClick={()=>s.mute()}/>
      </div>
      <div className="ds-view">
        <span className="ds-rate" title="Current take speed">{rate?fmt(rate)+'×':'Hold'}</span>
        {!expanded&&<IconButton label="3D overview" icon={SplitSquareHorizontal} size={19} active={dual} onClick={()=>setDual(!dual)}/>}
        {!expanded&&<IconButton label="Studio inspector" icon={PanelRight} size={18} active={inspector} onClick={panel}/>}
        <IconButton label={expanded?'Return to timeline':'Expand preview'} icon={expanded?Minimize:Maximize} size={17} onClick={expand}/>
      </div>
    </div>
  </div>
}

export function Studio({s}:Props){
  const st=s.studio
  const d=st.current
  const duration=d.timing.duration
  const [,tick]=useState(0)
  const [menu,setMenu]=useState<Menu>()
  const [tab,setTab]=useState<Tab>('Shot')
  const [inspector,setInspector]=useState(true)
  const [expanded,setExpanded]=useState(false)
  const [dual,setDual]=useState(false)
  const [versions,setVersions]=useState<Versions>()
  const [audit,setAudit]=useState(false)
  const [active,setActive]=useState<{id:string;range:Range}>()
  useEffect(()=>{
    if(!s.clock.playing)return
    const id=window.setInterval(()=>tick(x=>x+1),42)
    return ()=>window.clearInterval(id)
  },[s,s.clock.playing])
  const t=clamp(s.clock.time(),0,duration)
  const takeTime=takeAt(d.timing,t)
  const index=shotAt(d,t)
  const shot=d.setups[index]
  const selection=active?.id===d.id&&active.range.end<=duration+1e-6?active.range:undefined
  const range=selection??{start:shot.t,end:shot.end}
  useEffect(()=>{
    // Old candidates belong to the exact version they were generated from.
    if(versions&&versions.original!==st.accepted)setVersions(undefined)
  },[st.accepted,versions])
  function show(m?:Menu){
    if(m&&s.clock.playing)s.stop()
    if(m&&versions)dismiss()
    setMenu(m)
  }
  function seek(time:number){
    if(s.clock.playing)s.stop()
    s.seek(clamp(time,0,duration))
  }
  function select(next?:Range){
    const r=next&&{start:clamp(next.start,0,duration),end:clamp(next.end,0,duration)}
    const valid=r&&r.end-r.start>=1/fps-1e-7?r:undefined
    setActive(valid?{id:d.id,range:valid}:undefined)
    if(st.loop){st.loop=valid;s.changed()}
  }
  function mark(edge:'start'|'end'){
    const a=selection??{start:0,end:duration}
    if(edge==='start')select({start:Math.min(t,duration-1/fps),end:t>=a.end-1/fps?duration:a.end})
    else select({start:t<=a.start+1/fps?0:a.start,end:Math.max(t,1/fps)})
  }
  function loop(){
    if(st.loop)st.loop=undefined
    else {
      st.loop={...range}
      if(t<range.start||t>=range.end)s.seek(range.start)
    }
    s.changed()
  }
  function edit(...changes:Edit[]){
    if(st.previewing||s.busy||versions)return false
    if(s.clock.playing)s.stop()
    if(!st.apply(...changes))return false
    const delta=st.current.timing.duration-duration
    if(delta&&selection){
      const size=st.current.timing.duration
      const hold=changes.find(e=>e.op==='hold')
      const start=Math.min(selection.start+(hold&&hold.at<selection.start?delta:0),size)
      const end=Math.min(selection.end+(hold&&hold.at>selection.end?0:delta),size)
      if(end>start)setActive({id:d.id,range:{start,end}})
      else setActive(undefined)
    }
    return true
  }
  function dismiss(){
    if(versions&&st.previewing) {
      const cursor=versions.kind==='versions'?filmAt(versions.original.timing,takeTime):t
      st.preview()
      s.seek(cursor)
    }
    setVersions(undefined)
    setAudit(false)
  }
  function openTab(next:Tab){dismiss();setTab(next);setInspector(true);setExpanded(false)}
  function compare(){setInspector(true);setVersions({original:d,list:st.directions.filter(x=>x.id!==d.id),kind:'versions',range})}
  function alternatives(){
    try{
      const list=st.alternatives(range)
      if(!list.length){s.toast('Unlock the passage to try another angle.');return}
      setInspector(true)
      setVersions({original:d,list,kind:'angles',range})
      seek(range.start)
    }catch(error){s.warn(error)}
  }
  function review(){dismiss();setInspector(true);setAudit(true);void st.audit()}
  const desk:Desk={s,d,t,takeTime,index,shot,range,selection,seek,select,edit,tab,openTab,dual,setDual,compare,alternatives,review,loop,mark}
  function variantName(item:Direction,i:number){
    if(!i)return 'Original'
    if(versions?.kind==='angles')return item.setups[shotAt(item,versions.range.start)].behaviour??'Angle '+i
    return item.name
  }
  function switchPreview(item?:Direction,play=false){
    if(!versions)return
    if(s.clock.playing)s.stop()
    const cut=item??versions.original
    const to=versions.kind==='angles'?(play?versions.range.start:t):filmAt(cut.timing,takeTime)
    st.preview(item)
    s.seek(to)
    if(play){
      st.loop=versions.kind==='angles'?versions.range:undefined
      s.play()
    }
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(s.panel||s.busy||e.defaultPrevented)return
      if(e.key==='Escape'){
        if(menu)show()
        else if(expanded)setExpanded(false)
        else if(versions||audit)dismiss()
        else if(st.free)st.setFree(false)
        else if(selection)select()
        else st.close()
        e.preventDefault();return
      }
      if(menu||e.target instanceof HTMLElement&&e.target.matches('input,select,textarea,[contenteditable]'))return
      const mod=e.ctrlKey||e.metaKey
      const k=e.key.toLowerCase()
      const op=mod?(
        k==='z'?()=>e.shiftKey?st.redo():st.undo():k==='y'?()=>st.redo():k==='s'?()=>void st.save():
        k==='d'?()=>st.duplicate():undefined
      ):k===' '?()=>{if(!e.repeat)s.toggle()}:
        k==='arrowleft'?()=>seek(e.shiftKey?t-1:previousFrame(t)):
        k==='arrowright'?()=>seek(e.shiftKey?t+1:nextFrame(t)):
        k==='home'?()=>seek(0):k==='end'?()=>seek(duration):
        k==='m'?()=>s.mute():k==='l'?loop:k==='i'?()=>mark('start'):k==='o'?()=>mark('end'):
        k==='s'?()=>splitHere(desk):k==='k'?()=>setKey(desk):
        k==='delete'&&keyAt(shot,t)?()=>edit({op:'removeKey',at:t}):undefined
      if(op){e.preventDefault();if(!mod||!st.previewing)op()}
    }
    document.addEventListener('keydown',key)
    return ()=>document.removeEventListener('keydown',key)
  })
  return <section className={'ds'+(expanded?' ds-expanded':'')+(inspector?'':' ds-closed')} aria-label="Director Studio">
    <Top desk={desk} menu={menu} show={show}/>
    <div className="ds-work">
      <Monitor desk={desk} expanded={expanded} expand={()=>setExpanded(!expanded)} inspector={inspector} panel={()=>setInspector(!inspector)}/>
      {!expanded&&inspector&&<aside aria-label="Director controls" className="ds-side">
        {versions?<div className="ds-body ds-variants">
          <div className="ds-row"><h3>{versions.kind==='angles'?'Other angles':'Compare versions'}</h3>
            <IconButton label="Close comparison" icon={X} onClick={dismiss} /></div>
          <p>{versions.kind==='angles'?'Preview the passage, then keep the angle you prefer.':'Switch between edits at the same moment in the take.'}</p>
          {[versions.original,...versions.list].map((item,i)=><div className="ds-version" key={i}>
            <button aria-pressed={i===0?!st.previewing:item===d} onClick={()=>switchPreview(i?item:undefined)}>
              <span>{variantName(item,i)}</span><small>{item.setups.length} {item.setups.length===1?'shot':'shots'} · {timecode(item.timing.duration,1)}</small>
            </button>
            <IconButton icon={Play} size={17} label={'Play '+variantName(item,i)} onClick={()=>switchPreview(i?item:undefined,true)}/>
          </div>)}
          <button className="primary ds-wide" disabled={!st.previewing} onClick={()=>{
            if(s.clock.playing)s.stop()
            if(versions.kind==='versions'){const id=d.id;st.preview();st.select(id)}
            else st.acceptPreview()
            st.loop=undefined;setVersions(undefined);s.changed()
          }}>{versions.kind==='angles'?'Use this angle':'Open this version'}</button>
        </div>:audit?<Review desk={desk} close={dismiss}/>:<Inspector desk={desk} library={()=>show('library')}/>}
      </aside>}
    </div>
    {!expanded&&<Timeline desk={desk}/>}
  </section>
}
