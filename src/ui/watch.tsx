import { styles, type Style } from '../direction/types'
import { occurrences } from '../direction/time'
import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpFromLine, Bookmark, Camera, ChevronDown, Film, Gauge, Maximize, Minimize,
  Pause, Pencil, Play, RotateCcw, Square, StepBack, StepForward, Volume2, VolumeX } from 'lucide-react'
import type { CameraChoice } from '../workshop'
import { speeds } from '../cinema/filmPlan'
import { chapters } from '../cinema/director'
import { IconButton, SiteToolsControl, timecode, type Props } from './common'

export function Watch({s}: Props) {
  const {clock} = s
  const [big,setBig] = useState(!!document.fullscreenElement)
  const [,force] = useState(0)
  useEffect(()=>{
    const refresh = () => setBig(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange',refresh)
    return ()=>document.removeEventListener('fullscreenchange',refresh)
  },[])
  useEffect(()=>{
    if (!clock.playing) return
    const id = setInterval(()=>force(x=>x+1), 50)
    return ()=>clearInterval(id)
  },[clock,clock.playing])
  const take = s.take!
  const draft=!!s.siteTools.draft
  const source=chapters(take)
  const studio=s.studio
  const list=source.flatMap((c,index)=>(studio.enabled?occurrences(studio.current.timing,c.t):[c.t])
    .map(t=>({...c,t,index}))).sort((a,b)=>a.t-b.t)
  const custom=studio.directions.filter(d=>!studio.preset(d))
  const mode=!studio.enabled?s.camera:studio.preset(studio.current)?studio.current.style:'version:'+studio.current.id
  const name=studio.enabled?studio.current.name:s.camera
  const t = clock.time()
  const fraction = Math.min(1,t/clock.duration)
  const current = Math.max(0,list.findLastIndex(k=>k.t<=t))
  useEffect(()=>{
    const active = document.querySelector<HTMLElement>('.shots [aria-current]')
    active?.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
  },[current])
  const frame = (d: number) => { if (!s.recording) { s.stop(); s.seek(t+d/(studio.enabled?60:take.fps)) } }
  const editing = () => { if (!s.recording) s.build() }
  const immersive = document.fullscreenEnabled
  const activeClock = clock.duration
  return <section className={'watch-overlay'+(s.camera==='Free'?' free':'')} aria-label="Watch">
    <header>
      <IconButton label={draft?'Back to draft':'Back to workshop'} icon={ArrowLeft} disabled={s.recording} onClick={editing} size={27}/>
      <h1>{draft && <small>Draft preview</small>}{s.earlierTake && <small>Earlier take</small>}{take.machine.name}</h1>
      <SiteToolsControl s={s}/>
      {s.siteTools.draft?.proposed&&<button className="watch-share" disabled={s.recording||!!s.busy}
        onClick={()=>{s.build();s.panelTo('draftChanges')}}>Review changes</button>}
      {!draft && <button className="edit-watch" title="Return to the authored positions" disabled={s.recording} onClick={editing}><Pencil size={20}/>Edit</button>}
      {!draft && <button className="edit-watch" title="Open Director Studio" disabled={s.recording} onClick={()=>void studio.enter()}>Direct</button>}
      <label className="choice camera"><Camera size={22}/><span title={name}>{name}</span><ChevronDown size={16}/>
        <select aria-label="Camera" disabled={s.recording} value={mode} onChange={e=>void studio.watch(e.target.value as CameraChoice|Style|`version:${string}`)}>
          {!draft&&styles.map(style=><option key={style}>{style}</option>)}
          {!!custom.length&&!draft&&<optgroup label="Studio versions">{custom.map(d=>
            <option key={d.id} value={'version:'+d.id}>{d.name}</option>)}</optgroup>}
          <option>Director</option><option>Wide</option><option>Free</option>
        </select>
      </label>
      {!draft && <button className="watch-share" disabled={s.recording} onClick={()=>{s.stop();void s.share()}} aria-label="Share">
        <ArrowUpFromLine size={21}/><span>Share</span></button>}
    </header>
    <footer>
      <div className="transport">
        <IconButton icon={clock.playing?Pause:Play} className="play-fill" size={24} label={clock.playing?'Pause':'Play'} onClick={()=>s.toggle()}/>
        <IconButton icon={RotateCcw} label="Restart" size={22} disabled={s.recording} onClick={()=>{s.seek(0);s.play()}}/>
        <IconButton icon={StepBack} className="step" label="Previous frame" size={18} disabled={s.recording} onClick={()=>frame(-1)}/>
        <IconButton icon={StepForward} className="step" label="Next frame" size={18} disabled={s.recording} onClick={()=>frame(1)}/>
        <span className="clock">{timecode(t)} <span>/ {timecode(clock.duration,0)}</span></span>
        <input aria-label="Scrub" className="scrubber" type="range" min="0" max={clock.duration} value={t} step="any"
          style={{background:'linear-gradient(to right,#f54734 '+fraction*100+'%,#ffffff66 0)'}}
          disabled={s.recording} onPointerDown={()=>s.stop()} onChange={e=>s.seek(e.target.valueAsNumber)}/>
        <label className="choice speed"><span>{clock.speed}×</span>
          <select aria-label="Playback speed" title={studio.enabled?"Preview rate only. Edit speed in Direct for export.":undefined} value={clock.speed} disabled={s.recording} onChange={e=>s.rate(+e.target.value)}>
            {speeds.map(n=><option key={n} value={n}>{n}×</option>)}
          </select>
        </label>
        <IconButton icon={s.muted?VolumeX:Volume2} label={s.muted?'Unmute':'Mute'} onClick={()=>s.mute()}/>
        <IconButton icon={Gauge} label="Run diagnostics" disabled={s.recording} onClick={()=>{s.stop();s.panelTo('stats')}}/>
        {!draft && <><IconButton icon={Bookmark} label="Save take" disabled={s.recording} onClick={()=>{s.stop();s.panelTo('keep')}}/>
        <IconButton icon={s.recording?Square:Film} label={s.recording?'Finish recording':'Record video'}
          className={s.recording?'recording':''} onClick={()=>s.record()}/></>}
        {immersive && <IconButton icon={big?Minimize:Maximize} label={big?'Exit full screen':'Full screen'} onClick={()=>{
          void (big?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(e=>s.warn(e))
        }}/>}
      </div>
      <div className="shots">
        {list.map((cut,i)=>{
          const end = list[i+1]?.t ?? activeClock
          return <button key={i} aria-label={'Jump to '+cut.label} aria-current={i===current?'step':undefined}
            disabled={s.recording} onClick={()=>s.seek(cut.t)}>
            {s.frames[cut.index] && <img src={s.frames[cut.index]} alt=""/>}
            <span>{cut.label}</span>
            {i===current && <i style={{left:Math.min(99,Math.max(1,(t-cut.t)/(end-cut.t)*100))+'%'}}/>}
          </button>
        })}
      </div>
    </footer>
  </section>
}
