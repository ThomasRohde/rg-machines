import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { Activity, AudioLines, Camera, ChevronsDown, ChevronsUp, Diamond, Focus, Gauge, LockKeyhole, Magnet,
  Minus, MoveHorizontal, Plus, ScanEye, Scissors, Video, X } from 'lucide-react'
import type { FilmShot } from '../../cinema/filmPlan'
import { chapters } from '../../cinema/director'
import { clamp, occurrences, speedAt } from '../../direction/time'
import type { Direction, Key, Setup, Timing } from '../../direction/types'
import type { Take } from '../../model'
import { IconButton, timecode } from '../common'
import { atPercent, fmt, fps, locked, shotTitle, splitHere, type Desk, type Tab } from './desk'

type Drag={
  id:number
  kind:'ruler'|'range'|'playhead'|'in'|'out'|'cut'|'speed'|'key'
  start:number
  x:number
  y:number
  shot?:Setup
  key?:Key
  moved?:boolean
  speed?:number
  at?:number
}
type Track='eye'|'target'|'focus'
type Point={t:number;y:number}

function motion(shots:FilmShot[],kind:Track) {
  const values:Point[][]=shots.map(shot=>shot.frames.map((f,i)=>{
    const step=(shot.end-shot.t)/Math.max(1,shot.frames.length-1)
    const t=shot.t+i*step
    if(kind==='focus')return {t,y:f.focus}
    const a=shot.frames[Math.max(0,i-1)][kind]
    const b=shot.frames[Math.min(shot.frames.length-1,i+1)][kind]
    const elapsed=step*(i===0||i===shot.frames.length-1?1:2)
    return {t,y:Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2])/elapsed}
  }))
  const max=Math.max(.001,...values.flat().map(p=>p.y))
  return values.map(shot=>shot.map(({t,y},i)=>(i?'L':'M')+fmt(t,5)+' '+fmt(21-18*y/max)).join('')).join('')
}
function speedPath(timing:Timing){
  return timing.spans.map((s,i)=>{
    const y=fmt(36-16*clamp((s.to-s.from)/(s.end-s.start),0,2))
    return (i?'V'+y:'M0 '+y)+'H'+fmt(s.end,5)
  }).join('')
}

interface Cue { t:number; label:string; intensity:number; main:boolean }
/** Bound work by the screen resolution. A long train of rolls can include
 * thousands of physical events. Keep per-frame peaks rather than several
 * overdrawn marks on exactly the same pixel. */
function sound(take:Take,d:Direction){
  const events=new Map<number,typeof take.hits[number]>()
  const parts=new Map(take.machine.parts.map(p=>[p.id,p.name]))
  for(const h of take.hits){
    const bin=Math.floor(h.t*60)
    const was=events.get(bin)
    if(!was||(was.type==='roll'&&h.type!=='roll')||was.type===h.type&&was.impulse<h.impulse)events.set(bin,h)
  }
  const cue:Cue[]=[]
  // Search source poses only within each continuous traversal. Respect repeats and holds.
  const sorted=[...events.values()].sort((a,b)=>a.t-b.t)
  let index=0,previous=0
  for(const span of d.timing.spans){
    if(span.from<previous)index=0
    while(index<sorted.length&&sorted[index].t<span.from)index++
    while(index<sorted.length&&sorted[index].t<=span.to) {
      const h=sorted[index++]
      const t=span.start+(span.end-span.start)*(h.t-span.from)/(span.to-span.from||1)
      cue.push({t,label:(parts.get(h.a)??h.a)+(parts.get(h.b)?' · '+parts.get(h.b):'')+' · '+h.type,
        intensity:h.type==='roll'?3:Math.min(11,5+Math.log1p(Math.max(h.impulse,0)*240)),main:h.type!=='roll'})
    }
    previous=span.to
  }
  return cue
}

function angleName(i:number){return 'Shot '+(i+1)}
function gripLabel(key:Track){return key==='eye'?'Camera':key==='target'?'Target':'Focus'}
function spanDiv(t:number,width:number){
  return {left:t+'%',width:width+'%'}
}
function majorStep(seconds:number,width:number){
  const step=seconds*68/Math.max(1,width)
  return [1/fps,2/fps,.1,.2,.25,.5,1,2,5,10,20,30,60,120].find(x=>x>=step)??240
}

export function Timeline({desk}:{desk:Desk}){
  const {s,d,selection,range,select,t,seek,index,edit,openTab}=desk
  const st=s.studio
  const scroll=useRef<HTMLDivElement>(null)
  const strip=useRef<HTMLDivElement>(null)
  const drag=useRef<Drag|undefined>(undefined)
  const [zoom,setZoom]=useState(1)
  const [width,setWidth]=useState(1000)
  const [snap,setSnap]=useState(true)
  const [advanced,setAdvanced]=useState(desk.tab==='Camera')
  useEffect(()=>setAdvanced(desk.tab==='Camera'),[desk.tab])
  const [ghost,setGhost]=useState<{at:number;rate?:number}>()
  const tracks=advanced
  const duration=d.timing.duration
  const scale=width*zoom
  const major=majorStep(duration,scale)
  const step=major/(major<=1/fps?1:major<=2/fps?2:5)
  const chaptersAt=useMemo(()=>chapters(s.take!),[s.take])
  const action=useMemo(()=>d.actions.flatMap(a=>occurrences(d.timing,a.t).map(at=>({at,a,
    image:chaptersAt.findIndex(ch=>ch.label===a.label&&Math.abs(ch.t-a.t)<1e-4)
  }))).sort((a,b)=>a.at-b.at),[d,chaptersAt])
  const events=useMemo(()=>sound(s.take!,d),[s.take,d])
  const snapTimes=useMemo(()=>[0,duration,...action.map(a=>a.at),...d.setups.map(shot=>shot.t),
    ...events.filter(cue=>cue.main).map(cue=>cue.t)], [d,duration,action,events])
  const cueLine=useMemo(()=>events.map(cue=>'M'+fmt(cue.t,5)+' '+fmt(12-cue.intensity)+'v'+fmt(2*cue.intensity)).join(''),[events])
  const curve=useMemo(()=>speedPath(d.timing),[d.timing])
  const angles=useMemo(()=>{
    if(!tracks)return []
    return (['eye','target','focus'] as const).map(track=>({track,path:motion(st.plan.shots,track)}))
  },[st.plan,tracks])
  const keyframes=useMemo(()=>d.setups.flatMap((shot,i)=>shot.keys.map(key=>({shot,key,at:key.at+shot.t,i}))),[d])
  useEffect(()=>{
    const box=scroll.current!
    const observer=new ResizeObserver(()=>setWidth(box.clientWidth))
    observer.observe(box)
    return ()=>observer.disconnect()
  },[])
  useEffect(()=>{
    const box=scroll.current!
    const x=t/duration*scale
    if(!drag.current&&zoom>1&&(x<box.scrollLeft||x>box.scrollLeft+box.clientWidth-4))box.scrollLeft=x-width*.23
  },[t,scale,zoom,duration,width])
  function position(e:PointerEvent,magnetic=snap){
    const b=strip.current!.getBoundingClientRect()
    const time=clamp((e.clientX-b.left)*duration/b.width,0,duration)
    if(magnetic){
      let best=Infinity,at=time
      for(const x of snapTimes){
        const dist=Math.abs(x-time)
        if(dist<best&&dist*b.width/duration<7){best=dist;at=x}
      }
      if(best<Infinity)return at
    }
    return time
  }
  function begin(e:PointerEvent,kind:Drag['kind'],start=position(e),shot?:Setup,key?:Key){
    if(e.button!==0||drag.current)return
    e.stopPropagation()
    if(s.clock.playing)s.stop()
    drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,kind,start,shot,key}
    strip.current!.setPointerCapture(e.pointerId)
    if(kind==='ruler'||kind==='range'||kind==='playhead')seek(start)
    if(kind==='cut'||kind==='key')seek(start)
  }
  function move(e:PointerEvent){
    const g=drag.current
    if(!g||e.pointerId!==g.id)return
    const at=position(e,snap&&!e.altKey)
    if(!g.moved&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<3)return
    g.moved=true
    g.at=at
    switch(g.kind){
      case 'in':select({start:Math.min(at,range.end-1/fps),end:range.end});break
      case 'out':select({start:range.start,end:Math.max(at,range.start+1/fps)});break
      case 'range':
        select({start:Math.min(g.start,at),end:Math.max(g.start,at)})
        break
      case 'key':case 'cut':setGhost({at});break
      case 'speed':{
        const speed=speedAt(d.timing,g.start)
        const rate=clamp(Math.round((speed+(g.y-e.clientY)/70)*20)/20,.1,2)
        g.speed=rate
        setGhost({at:g.start,rate})
        break
      }
      case 'ruler':case 'playhead':seek(at);break
    }
  }
  function end(e:PointerEvent,cancel=false) {
    const g=drag.current
    if(!g||g.id!==e.pointerId)return
    drag.current=undefined
    setGhost(undefined)
    if(cancel)return
    const {at,start,key}=g
    if(!g.moved||at===undefined){
      if(g.kind==='speed'){seek(start);openTab('Timing')}
      if(g.kind==='range')select()
      if(g.kind==='key')openTab('Camera')
      return
    }
    if(g.kind==='in'||g.kind==='out'||g.kind==='range')seek(at)
    if(g.kind==='cut'&&edit({op:'move',at:start,to:at})){select();seek(at)}
    if(g.kind==='key'&&key&&at!==start){
      const next={eye:key.eye,target:key.target,fov:key.fov,focus:key.focus,ease:key.ease}
      if(!keyframes.some(k=>Math.abs(k.at-at)<1e-7)&&
        edit({op:'removeKey',at:start},{op:'key',at,key:next}))seek(at)
    }
    if(g.kind==='speed'&&g.speed)edit({op:'speed',range,speed:g.speed,ramp:.12})
  }
  function changeZoom(next:number,centre=t){
    const z=clamp(next,1,32)
    setZoom(z)
    requestAnimationFrame(()=>{if(scroll.current)scroll.current.scrollLeft=centre/duration*width*z-width/2})
  }
  function zoomRange(){changeZoom(duration/(range.end-range.start)*.86,(range.start+range.end)/2)}
  function at(time:number){return atPercent(time,duration)}
  function label(name:string,icon:React.ReactNode,tab:Tab,cls:string){
    return <button className={cls} aria-label={name+' track'} title={name+' track'} onClick={()=>openTab(tab)}>{icon}<span>{name}</span></button>
  }
  const gesture='Drag to select a passage. Hold Alt to ignore snapping.'
  let lastBadge=-Infinity
  const maxBadge=Math.min(118,Math.max(64,scale/action.length))
  return <section className={'ds-timeline'+(tracks?' ds-tracks':'')} aria-label="Film timeline">
    <div className="ds-toolbar">
      <button className="ds-track-switch" aria-label="Camera tracks" aria-expanded={tracks}
        onClick={()=>setAdvanced(!tracks)}>
        Timeline {tracks?<ChevronsDown size={16}/>:<ChevronsUp size={16}/>}
      </button>
      <div className="ds-cut-tools">
        <IconButton label="Split shot" icon={Scissors} size={16} disabled={st.previewing||desk.shot.locked||t<=desk.shot.t||t>=desk.shot.end}
          onClick={()=>splitHere(desk)}/>
        <IconButton label="Snap to events" icon={Magnet} size={16} active={snap} onClick={()=>setSnap(!snap)}/>
        <button className="ds-mark" title="Mark in · I" aria-label="Set selection start" onClick={()=>desk.mark('start')}>[</button>
        <button className="ds-mark" title="Mark out · O" aria-label="Set selection end" onClick={()=>desk.mark('end')}>]</button>
      </div>
      {selection?<div className="ds-selection-time">
        <button title="Edit selection timing" onClick={()=>openTab('Timing')}>{timecode(range.start,2)} – {timecode(range.end,2)}</button>
        <IconButton label="Clear range" icon={X} size={15} onClick={()=>select()}/>
      </div>:<span className="ds-hint">Drag across a track to select a passage</span>}
      <div className="ds-zoom">
        <IconButton label="Check movie" icon={ScanEye} size={17} onClick={desk.review}/>
        <IconButton label="Zoom out" icon={Minus} disabled={zoom===1} size={15} onClick={()=>changeZoom(zoom/2)}/>
        <button onClick={()=>changeZoom(1)} aria-label="Fit film" title="Fit film">{zoom===1?'Fit':fmt(zoom,1)+'×'}</button>
        <IconButton label="Zoom in" icon={Plus} disabled={zoom>=32} size={15} onClick={()=>changeZoom(zoom*2)}/>
        <IconButton label="Zoom to range" icon={MoveHorizontal} size={17} onClick={zoomRange}/>
      </div>
    </div>
    <div className="ds-lanes">
      <div className="ds-lane-labels">
        <div className="ds-ruler">Film</div>
        {label('Action',<Activity size={14}/>,'Shot','ds-action')}
        {label('Shots',<Video size={14}/>,'Shot','ds-shots')}
        {tracks&&<>
          {label('Camera',<Camera size={14}/>,'Camera','ds-key-lane')}
          {label('Target',<Focus size={14}/>,'Camera','ds-key-lane')}
          {label('Focus',<Diamond size={12}/>,'Camera','ds-key-lane')}
        </>}
        {label('Speed',<Gauge size={14}/>,'Timing','ds-speed')}
        {label('Cues',<AudioLines size={14}/>,'Timing','ds-cues')}
      </div>
      <div ref={scroll} className="ds-scroll">
        <div ref={strip} className="ds-strip" style={{width:zoom*100+'%'}} onPointerMove={move}
          onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}
          onPointerDown={e=>begin(e,'range')}>
          <div className="ds-ruler" role="slider" aria-label="Film position" tabIndex={0} aria-valuenow={fmt(t,4)} aria-valuemin={0} aria-valuemax={duration}
            aria-valuetext={timecode(t,3)} title="Drag to scrub the film" onPointerDown={e=>begin(e,e.shiftKey?'range':'ruler')}>
            {Array.from({length:Math.floor(duration/step)+1},(_,i)=>{
              const time=i*step
              const big=Math.abs(Math.round(time/major)-time/major)<1e-6
              return <i key={i} style={{left:at(time)}} className={big?'ds-major':''}>{big&&(duration-time)*scale/duration>34&&
                <span>{time===0?'':major>=1?timecode(time,0):fmt(time,3)+'s'}</span>}</i>
            })}
          </div>
          <div className="ds-action" title={gesture}>
            {action.map(({at:time,a,image},i)=>{
              const x=time/duration*scale
              const badge=x-lastBadge>maxBadge&&(a.event===undefined||a.importance>.75||image!==-1)&&scale-x>46
              const maxWidth=Math.min(scale-x,maxBadge-3)
              if(badge)lastBadge=x
              return <button key={i} style={{left:at(time),maxWidth:badge?maxWidth:9}} className={badge?'ds-event-name':'ds-event-tick'}
                title={timecode(time,3)+' · '+a.label+' · '+a.reason} aria-label={'Jump to '+a.label+' at '+fmt(time,3)}
                onPointerDown={e=>begin(e,'range',time)} onClick={e=>{if(!e.detail)seek(time)}}>
                {badge&&s.frames[image]&&<img alt="" src={s.frames[image]}/>}
                {badge&&<span>{a.label}</span>}
              </button>
            })}
          </div>
          <div className="ds-shots" title={gesture}>
            {d.setups.map((shot,i)=><div className="ds-clip" key={i} style={spanDiv(shot.t/duration*100,(shot.end-shot.t)/duration*100)}>
              <button aria-current={index===i?'true':undefined} aria-label={angleName(i)+' · '+shot.label}
                onClick={e=>{if(!e.detail){select();seek(shot.t)}}} title={angleName(i)+' · '+shot.label+' · '+fmt(shot.end-shot.t)+' s. '+gesture}>
                {shot.locked&&<LockKeyhole size={12}/>}<span>{shotTitle(d,i)}</span>
              </button>
              {i>0&&<button className="ds-cut" aria-label={'Cut before '+angleName(i)} title="Drag to move this cut"
                onPointerDown={e=>begin(e,'cut',shot.t,shot)} onClick={e=>{if(!e.detail)seek(shot.t)}}/>}
            </div>)}
          </div>
          {angles.map(({track,path})=><div key={track} className={'ds-key-lane ds-'+track} title={track==='focus'?'Focus distance':gripLabel(track)+' speed'}>
            <svg viewBox={'0 0 '+duration+' 24'} preserveAspectRatio="none"><path d={path}/></svg>
            {keyframes.filter(k=>k.key[track]!==undefined||track==='eye'&&k.key.fov!==undefined).map(({shot,key,at:time,i},j)=>
              <button key={i+' '+j} title={'Drag '+gripLabel(track).toLowerCase()+' key at '+timecode(time,3)}
                aria-label={gripLabel(track)+' key at '+fmt(time,3)} style={{left:at(time)}}
                onPointerDown={e=>begin(e,'key',time,shot,key)} onClick={e=>{if(!e.detail)seek(time)}}><Diamond size={11}/></button>
            )}
          </div>)}
          <div className="ds-speed" title="Drag vertically to change the speed of the selection or current shot"
            onPointerDown={e=>{if(!locked(d,range)&&!st.previewing)begin(e,'speed')}}>
            <svg viewBox={'0 0 '+duration+' 40'} preserveAspectRatio="none">
              <path className="ds-speed-fill" d={curve+'V40H0Z'}/><path className="ds-speed-edge" d={curve}/>
            </svg>
          </div>
          <div className="ds-cues" title={gesture}>
            <svg viewBox={'0 0 '+duration+' 24'} preserveAspectRatio="none"><path d={cueLine}/></svg>
            {events.filter(cue=>cue.main).slice(0,500).map(({t:time,label},i)=>
              <button key={i} tabIndex={-1} aria-label={label+' at '+fmt(time,3)} title={timecode(time,3)+' · '+label}
                style={{left:at(time)}} onPointerDown={e=>begin(e,'range',time)}/>)}
          </div>
          {selection&&<div className="ds-range" style={{left:at(range.start),width:at(range.end-range.start)}}>
            <button aria-label="Drag selection start" onPointerDown={e=>begin(e,'in',range.start)}/>
            <button aria-label="Drag selection end" onPointerDown={e=>begin(e,'out',range.end)}/>
          </div>}
          {ghost&&<div className="ds-ghost" style={{left:at(ghost.at)}}><span>{ghost.rate?ghost.rate+'×':timecode(ghost.at,3)}</span></div>}
          <div className="ds-needle" style={{left:at(t)}}>
            <button aria-label="Drag playhead" onPointerDown={e=>begin(e,'playhead',t)}/>
          </div>
        </div>
      </div>
    </div>
  </section>
}
