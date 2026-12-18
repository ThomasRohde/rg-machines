import { useState } from 'react'
import { Aperture, ArrowLeftRight, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, Copy, Diamond, Eye,
  Focus, History, Images, LockKeyhole, LockKeyholeOpen, MapPin, Orbit, RefreshCw, ScanEye, Scissors,
  SplitSquareHorizontal, Trash2, TriangleAlert, Video, X } from 'lucide-react'
import type { V3 } from '../../model'
import { behaviours, styles, type Behaviour, type Ease, type Key, type Preferences, type SoundMode, type Style } from '../../direction/types'
import { occurrences, speedAt, takeAt } from '../../direction/time'
import { IconButton, NumberField, timecode } from '../common'
import { editablePose, fmt, fps, keyAt, locked, setKey, shotTitle, splitHere, tabs, type Desk } from './desk'

export function Inspector({desk,library}:{desk:Desk;library:()=>void}){
  const {s,d,tab,openTab}=desk
  const st=s.studio
  return <>
    <div className="ds-direction">
      <button className="ds-name" onClick={library} title={d.name+' · Directions'} aria-label="Manage directions">
        <span>{d.name}</span><ChevronDown size={16}/>
      </button>
      <IconButton label="Duplicate direction" icon={Copy} size={16} onClick={()=>st.duplicate()}/>
      <IconButton label="Compare directions" icon={Images} size={17} disabled={st.directions.length<2} onClick={desk.compare}/>
    </div>
    <div className="ds-tabs" role="group" aria-label="Inspector">
      {tabs.map(name=><button key={name} onClick={()=>openTab(name)} aria-pressed={name===tab}>{name}</button>)}
    </div>
    <div className="ds-body" key={tab+d.id}>
      {tab==='Shot'?<Shot desk={desk}/>:tab==='Camera'?<CameraControls desk={desk}/>:tab==='Timing'?<Timing desk={desk}/>:<Film desk={desk}/>}
    </div>
  </>
}

function JumpShot({desk}:{desk:Desk}){
  const {d,shot,index,select,seek,selection,range,edit}=desk
  const fixed=locked(d,range)
  const title=shotTitle(d,index)
  const label=shot.label===d.name||shot.label===d.style?
    d.actions.findLast(a=>a.t<=desk.takeTime&&a.end>=desk.takeTime)?.label??title:title
  function jump(i:number){select();seek(d.setups[i].t)}
  return <>
    <div className="ds-row ds-shot">
      <div>
        <small>{selection?'Selection':'Shot '+(index+1)+' of '+d.setups.length} · {fmt(range.end-range.start)} s{fixed?' · Locked':shot.manual?' · Edited':''}</small>
        <h3 title={label}>{selection?timecode(range.start,2)+' – '+timecode(range.end,2):label}</h3>
      </div>
      {selection?<IconButton icon={X} size={18} label="Clear selected range" onClick={()=>select()}/>:<>
        <IconButton icon={ChevronLeft} size={17} label="Previous shot" disabled={!index} onClick={()=>jump(index-1)}/>
        <IconButton icon={ChevronRight} size={17} label="Next shot" disabled={index>=d.setups.length-1} onClick={()=>jump(index+1)}/>
      </>}
      <IconButton label={fixed?'Unlock passage':'Lock passage'} icon={fixed?LockKeyhole:LockKeyholeOpen} size={17}
        active={fixed} onClick={()=>edit({op:'lock',range,locked:!fixed})}/>
    </div>
  </>
}

function PartPicker({desk,label,value,change,suggested}:{desk:Desk;label:string;value:string;change:(v:string)=>void;suggested?:string}){
  const parts=desk.s.take!.machine.parts
  const auto=parts.find(p=>p.id===suggested)
  const names=new Set(parts.map(p=>p.name))
  const unique=names.size===parts.length
  return <label className="ds-select"><span>{label}</span>
    <select value={value} onChange={e=>change(e.target.value)}>
      <option value="">{auto?'Auto · '+auto.name:'Automatic'}</option>
      {parts.map(p=><option key={p.id} value={p.id}>{p.name}{unique?'':' · '+p.id}</option>)}
    </select>
  </label>
}

const descriptions:Record<Behaviour,string>={
  Follow:'Travel with the moving subject.',
  Lead:'Move ahead and look back at the subject.',
  Await:'Wait for the subject at its destination.',
  Reveal:'Ease out to introduce the next mechanism.',
  Handoff:'Transfer attention from one part to another.',
  Orbit:'Move around the action and keep it in sight.',
  Hold:'Keep the camera still while the machine plays.',
  Pullback:'Withdraw to show the scene around the subject.',
}

function Movement({desk}:{desk:Desk}){
  const {shot,range,d,edit,takeTime}=desk
  const [behaviour,setBehaviour]=useState<Behaviour>(shot.behaviour??'Follow')
  const [subject,setSubject]=useState(shot.subject??'')
  const [receiver,setReceiver]=useState(shot.receiver??'')
  const action=d.actions.findLast(a=>a.t<=takeTime&&a.end>=takeTime)??d.actions.findLast(a=>a.t<=takeTime)
  return <>
    <label className="ds-select">Movement
      <select aria-label="Camera movement" value={behaviour} onChange={e=>setBehaviour(e.target.value as Behaviour)}>
        {behaviours.map(b=><option key={b}>{b}</option>)}
      </select>
    </label>
    <p>{descriptions[behaviour]}</p>
    <PartPicker desk={desk} label="Subject" value={subject} suggested={action?.subject} change={setSubject}/>
    <PartPicker desk={desk} label="Receiver" value={receiver} suggested={action?.receiver} change={setReceiver}/>
    {shot.keys.length>0&&<p>Applying a move replaces camera keys in this passage.</p>}
    <button className="primary ds-wide" onClick={()=>edit({op:'behaviour',range,behaviour,subject:subject||undefined,receiver:receiver||undefined})}>
      <Video size={16}/>Apply {behaviour.toLowerCase()}
    </button>
  </>
}

function Shot({desk}:{desk:Desk}){
  const {d,shot,index,range,t,edit,s,openTab}=desk
  const fixed=locked(d,range)
  const action=d.actions.findLast(a=>a.t<=desk.takeTime&&a.end>=desk.takeTime)
  return <>
    <section>
      <JumpShot desk={desk}/>
      <div className="ds-duet">
        <button className="secondary small" disabled={fixed||shot.t+1/fps>t||shot.end-1/fps<t} onClick={()=>splitHere(desk)}>
          <Scissors size={15}/>Split here</button>
        <button className="secondary small" disabled={fixed||!index||d.setups[index-1].locked} onClick={()=>edit({op:'merge',at:shot.t})}>
          <ArrowLeftRight size={15}/>Join left</button>
      </div>
      {index>0&&<NumberField label="Cut at" unit="s" min={d.setups[index-1].t+1/fps} max={shot.end-1/fps} step={.01}
        value={shot.t} update={to=>edit({op:'move',at:shot.t,to})}/>}
      {fixed&&<p>Unlock this passage to change its movement or timing.</p>}
    </section>
    <section>
      <div className="ds-row"><h4>Camera</h4><button className="ds-inline" onClick={()=>openTab('Camera')}>Edit keys <ChevronRight size={15}/></button></div>
      <fieldset disabled={fixed}>
        <Movement desk={desk} key={shot.t+'/'+shot.behaviour+'/'+(shot.subject??'')+'/'+(shot.receiver??'')}/>
      </fieldset>
    </section>
    <section>
      <button className="secondary ds-wide" disabled={fixed} onClick={desk.alternatives}><Images size={17}/>Try other angles</button>
      <button className="ds-wide" onClick={()=>void s.studio.generate(d.style,d.preferences,range)}>
        <RefreshCw size={15}/>Regenerate passage
      </button>
      <p>Regeneration keeps locked shots and manual edits.</p>
    </section>
    {action&&<section><h4>{action.label}</h4><p>{action.reason}</p></section>}
  </>
}

function Coordinates({label,value,update}:{label:string;value:V3;update:(p:V3)=>void}){
  return <div className="ds-coordinates">
    <h4>{label}<small>mm</small></h4>
    <div role="group" aria-label={label+' position'}>{(['X','Y','Z'] as const).map((axis,i)=><NumberField key={axis} label={axis} value={fmt(value[i]*1000,1)}
      update={n=>{const copy:V3=[...value];copy[i]=n/1000;update(copy)}}/>)}</div>
  </div>
}

function CameraControls({desk}:{desk:Desk}){
  const {s,d,t,seek,shot,dual,setDual,edit}=desk
  const st=s.studio,pose=editablePose(s,t)
  const current=keyAt(shot,t)
  const [easing,setEasing]=useState<Ease>('smooth')
  const ease=current?.ease??easing
  const times=d.setups.flatMap(s=>s.keys.map(k=>k.at+s.t))
  const before=times.findLast(at=>at<t-1e-7),after=times.find(at=>at>t+1e-7)
  function key(part:Omit<Key,'at'>){edit({op:'key',at:t,key:{ease,...part}})}
  return <>
    <section>
      <div className="ds-row"><h3>Camera</h3>
        <button className="ds-inline" aria-label="Edit paths in 3D" aria-pressed={dual} onClick={()=>setDual(!dual)}><SplitSquareHorizontal size={16}/>3D overview</button>
      </div>
      <div className="ds-duet">
        <button className="secondary small" disabled={shot.locked} aria-pressed={st.free} onClick={()=>st.setFree(!st.free)}>
          <Orbit size={16}/>{st.free?'Cancel':'Free camera'}
        </button>
        <button className="primary small" disabled={shot.locked} onClick={()=>st.free?st.capture():setKey(desk)}>
          <Camera size={16}/>{st.free?'Capture':'Set key'}</button>
      </div>
      {st.free?<p>Drag on the movie to orbit. Scroll to move closer, then capture the view.</p>:
        <p>{shot.locked?'Unlock this shot to edit its camera.':'Set a key here or edit the eye and target in the 3D overview.'}</p>}
      <div className="ds-row ds-key">
        <IconButton label="Previous key" icon={ChevronLeft} size={16} disabled={before===undefined} onClick={()=>seek(before!)}/>
        <Diamond size={12} fill={current?'currentColor':'none'}/>
        <span>{current?'Key at '+timecode(t,2):times.length+' camera '+(times.length===1?'key':'keys')}</span>
        <IconButton label="Next key" icon={ChevronRight} size={16} disabled={after===undefined} onClick={()=>seek(after!)}/>
        <IconButton label="Remove key" icon={Trash2} size={15} disabled={!current||shot.locked} onClick={()=>edit({op:'removeKey',at:t})}/>
      </div>
    </section>
    <fieldset disabled={shot.locked||st.free}>
      <section>
        <h4><Aperture size={15}/>Lens and focus</h4>
        <NumberField label="Field of view" unit="°" value={fmt(pose.fov)} min={2} max={120} update={fov=>key({fov})}/>
        <NumberField label="Focus" unit="mm" value={fmt(pose.focus*1000,1)} min={.1} max={2000000} update={v=>key({focus:v/1000})}/>
        <button className="ds-inline" onClick={()=>key({focus:Math.hypot(...pose.eye.map((n,i)=>n-pose.target[i]))})}>
          <Focus size={15}/>Focus on target</button>
      </section>
      <section>
        <label className="ds-select">Easing
          <select value={ease} onChange={e=>{
            const value=e.target.value as Ease
            setEasing(value)
            if(current)key({...current,ease:value})
          }}>
            <option value="smooth">Smooth</option><option value="linear">Linear</option><option value="in">Ease in</option><option value="out">Ease out</option>
          </select>
        </label>
        <Coordinates label="Eye" value={pose.eye} update={eye=>key({eye})}/>
        <Coordinates label="Target" value={pose.target} update={target=>key({target})}/>
      </section>
    </fieldset>
  </>
}

function Timing({desk}:{desk:Desk}){
  const {s,d,range,shot,selection,select,mark,t,edit}=desk
  const [rate,setRate]=useState(.5)
  const [ramp,setRamp]=useState(.15)
  const [hold,setHold]=useState(.6)
  const [replay,setReplay]=useState<Behaviour>('Orbit')
  const current=speedAt(d.timing,t)
  const fixed=locked(d,range)
  return <>
    <section>
      <JumpShot desk={desk}/>
      <label className="ds-select">Go to event
        <select value="" onChange={e=>{if(e.target.value)desk.seek(+e.target.value)}}>
          <option value="">Choose a cue…</option>
          {d.actions.flatMap(a=>occurrences(d.timing,a.t).map(at=>({a,at}))).sort((a,b)=>a.at-b.at).map(({a,at},i)=>
            <option key={i} value={at}>{timecode(at,3)} · {a.label}</option>)}
        </select>
      </label>
      <div className="ds-duet">
        <NumberField label="In" unit="s" min={0} step={1/fps} max={range.end-1/fps} value={fmt(range.start,4)}
          update={start=>select({start,end:range.end})}/>
        <NumberField label="Out" unit="s" min={range.start+1/fps} step={1/fps} max={d.timing.duration} value={fmt(range.end,4)}
          update={end=>select({start:range.start,end})}/>
      </div>
      <div className="ds-duet">
        <button className="secondary small" onClick={()=>mark('start')}>Mark in <kbd>I</kbd></button>
        <button className="secondary small" onClick={()=>mark('end')}>Mark out <kbd>O</kbd></button>
      </div>
      <p>{selection?'Selection':'Shot'} in the take · {timecode(takeAt(d.timing,range.start),3)} – {timecode(takeAt(d.timing,range.end),3)}</p>
    </section>
    <section>
      <div className="ds-row"><h4>Speed</h4><small>{current?fmt(current)+'× now':'Holding'}</small></div>
      <fieldset disabled={fixed}>
        <div className="ds-chips">
          {[.25,.5,.75,1,1.5].map(speed=><button key={speed} aria-pressed={rate===speed} onClick={()=>setRate(speed)}>{speed}×</button>)}
        </div>
        <NumberField label="Target speed" unit="×" value={rate} min={.1} max={2} step={.05} update={setRate}/>
        <NumberField label="Ease each end" unit="s" value={ramp} min={0} max={5} step={.05} update={setRamp}/>
        <button className="primary ds-wide" onClick={()=>edit({op:'speed',range,speed:rate,ramp})}>Apply speed</button>
      </fieldset>
      <p>{fixed?'Unlock the passage to change speed.':'Ease time uses seconds of recorded motion. Zero gives a constant speed.'}</p>
    </section>
    <section>
      <NumberField label="Hold at playhead" unit="s" value={hold} min={.1} max={10} step={.1} update={setHold}/>
      <button className="secondary ds-wide" disabled={shot.locked} onClick={()=>edit({op:'hold',at:t,seconds:hold})}>
        <MapPin size={15}/>Insert hold</button>
      <label className="ds-select">Replay angle
        <select value={replay} onChange={e=>setReplay(e.target.value as Behaviour)}>
          {behaviours.map(b=><option key={b}>{b}</option>)}
        </select>
      </label>
      <button className="secondary ds-wide" disabled={fixed} onClick={()=>edit({op:'replay',range,behaviour:replay})}>
        <History size={15}/>Insert replay</button>
    </section>
    <section>
      <label className="ds-select">Sound
        <select aria-label="Sound treatment" value={d.timing.sound}
          onChange={e=>edit({op:'sound',sound:e.target.value as SoundMode})}>
          <option>Natural</option><option>Physical</option>
        </select>
      </label>
      <p>{d.timing.sound==='Natural'?'Impacts keep their pitch and natural ring.':'Pitch and duration follow the changing speed.'}</p>
      {!!s.take?.keys.length&&!s.take.solverSamples&&s.take.fps<s.take.hz&&
        <p>Only {s.take.fps} poses per second were saved. Fast contacts may look less precise in slow motion.</p>}
    </section>
  </>
}

const blurbs:Record<Style,string>={
  'One Take':'One continuous camera journey through the entire performance.',
  Cinematic:'Deliberate cuts with selective slow motion for fast exchanges.',
  Documentary:'Clear mechanical relationships at real speed.',
  Spectacular:'Energetic movement and bolder changes of speed.',
}
const preferences:[keyof Preferences,string][]=[
  ['pace','Pace'],['energy','Energy'],['intimacy','Closeness'],['slow','Slow motion'],['cuts','Cuts'],
]

function Film({desk}:{desk:Desk}){
  const {s,d,review}=desk
  const [style,setStyle]=useState<Style>(d.style)
  const [prefs,setPrefs]=useState(d.preferences)
  const n=s.studio.findings.filter(f=>f.severity==='warning').length
  return <>
    <section>
      <div className="ds-row"><h3>Direct a film</h3><span>{d.setups.length} {d.setups.length===1?'shot':'shots'}</span></div>
      <label className="ds-select">Style
        <select value={style} onChange={e=>setStyle(e.target.value as Style)}>{styles.map(name=><option key={name}>{name}</option>)}</select>
      </label>
      <p>{blurbs[style]}</p>
      {preferences.filter(([key])=>!(style==='One Take'&&key==='cuts'||style==='Documentary'&&(key==='slow'||key==='pace'))).map(([key,title])=>
        <label className="ds-pref" key={key}><span>{title}</span>
          <input type="range" min={0} max={100} value={Math.round(100*prefs[key])} aria-label={title}
            onChange={e=>setPrefs({...prefs,[key]:e.target.valueAsNumber/100})}/>
          <small>{Math.round(100*prefs[key])}</small>
        </label>)}
      <button className="primary ds-wide" onClick={()=>void s.studio.generate(style,prefs)}>Create new direction</button>
      <p>Your current edit stays in the direction library.</p>
    </section>
    <section>
      <button className="secondary ds-wide" onClick={()=>void s.studio.generate(style,prefs,desk.range)}>
        <RefreshCw size={16}/>Regenerate passage</button>
      <p>Only automatic, unlocked sections in this {desk.selection?'selection':'shot'} will change.</p>
    </section>
    <section>
      <button className="secondary ds-wide" onClick={review}><ScanEye size={16}/>Check movie{n?' · '+n+' warnings':''}</button>
      <p>Review movement, visibility and clearance.</p>
    </section>
  </>
}

export function Review({desk,close}:{desk:Desk;close:()=>void}){
  const {s,d,seek,select}=desk
  const list=s.studio.findings
  return <div className="ds-body ds-review">
    <div className="ds-row"><h3>Film check</h3><IconButton label="Close film check" icon={X} size={17} onClick={close}/></div>
    <p>Choose a finding to inspect that moment in the film.</p>
    {list.length?list.map((f,i)=><button key={i} onClick={()=>{
      seek(f.t);select({start:Math.max(0,f.t),end:Math.min(d.timing.duration,f.end)})
    }}>
      {f.severity==='warning'?<TriangleAlert size={16}/>:<Eye size={16}/>}
      <span><b>{timecode(f.t,2)} · {f.kind}</b>{f.message}</span>
    </button>):<p><Check size={16}/> No route issues reported.</p>}
  </div>
}
