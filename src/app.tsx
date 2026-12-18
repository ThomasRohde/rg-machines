import { FilmEvidence } from './ui/direction-review'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { RotateCcw } from 'lucide-react'
import { Stage } from './viewport/stage'
import { QuickInsert, InsertLabel } from './ui/insert'
import { Shelf } from './ui/parts'
import { Header, BuildTools } from './ui/build'
import { Inspector } from './ui/inspect'
import { Watch } from './ui/watch'
import { DraftBar, DraftHeader } from './ui/draft'
import { Panels } from './ui/panels'
import type { Props } from './ui/common'
import { shortcuts } from './ui/keys'
import './ui/style.css'

const Studio=lazy(()=>import('./ui/studio').then(({Studio})=>({default:Studio})))

function ViewGuide({s}:Props) {
  const guide=s.siteTools.presentation
  if(!guide.active||s.recording||s.busy||s.insert)return null
  return <div className="view-guide">
    <span>{guide.marks?.label??(guide.following?'Following '+guide.following.bodyId:guide.range?
      'Replay '+guide.range.start+'–'+guide.range.end+' s':guide.isolate?'Isolated view':'Guided view')}</span>
    <button onClick={()=>guide.restore()} aria-label="Restore previous view"><RotateCcw size={15}/>Restore</button>
  </div>
}

function Viewport({s}:Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const host = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const stage = new Stage(s, canvas.current!, host.current!)
    stage.mount().catch((e: unknown)=>{
      console.error(e)
      s.error = e instanceof Error ? e.message : 'Graphics initialization failed.'
      s.changed()
    })
    return ()=>stage.dispose()
  },[s])
  useLayoutEffect(()=>{ s.stage?.layout(); s.stage?.invalidate() })
  return <div ref={host} className={'viewport tool-'+(s.siteTools.draft?'select':s.tool.toLowerCase())} data-renderer={s.stage?.backend}>
    <canvas ref={canvas} aria-label="3D workshop" tabIndex={0}/>
    <ViewGuide s={s}/>
    {s.studio.open ? <Suspense fallback={<div className="busy">Opening Director Studio…</div>}><Studio s={s}/></Suspense> : s.watching ? <Watch s={s}/> : s.insert ? <InsertLabel s={s}/> : !s.siteTools.draft && <BuildTools s={s}/>}
  </div>
}
export function Application({s}:Props) {
  useSyncExternalStore(s.subscribe,s.snapshot)
  const supported=s.siteTools.supported
  useEffect(()=>s.siteTools.watchSupport(supported),[s,supported])
  useEffect(()=>{
    const key = (e: KeyboardEvent)=>shortcuts(s,e)
    const hide = ()=>{ if (document.hidden && s.clock.playing) s.stop() }
    document.addEventListener('keydown',key)
    const confirmLeave = (event:BeforeUnloadEvent)=>{
      if(s.studio.dirty){event.preventDefault();event.returnValue=true}
    }
    window.addEventListener('beforeunload',confirmLeave)
    const revoke = ()=>s.siteTools.stop()
    window.addEventListener('pagehide',revoke)
    window.addEventListener('hashchange',s.openSharedLink)
    document.addEventListener('visibilitychange',hide)
    return ()=>{
      document.removeEventListener('keydown',key)
      window.removeEventListener('beforeunload',confirmLeave)
      window.removeEventListener('pagehide',revoke)
      window.removeEventListener('hashchange',s.openSharedLink)
      document.removeEventListener('visibilitychange',hide)
      s.dispose()
    }
  },[s])
  useEffect(()=>{ document.title = s.current.name + ' · RG Machines' },[s.current.name])
  return <main className={s.watching?'film':'build'}>
    {!s.watching && (s.siteTools.draft ? <DraftHeader s={s}/> : <Header s={s}/>)}
    <div className="work-area">
      <Viewport s={s}/>
      {!s.watching && !s.siteTools.draft && s.inspector && <Inspector s={s}/>}
    </div>
    {!s.watching && (s.siteTools.draft ? <DraftBar s={s}/> : <Shelf s={s}/>)}
    {s.insert && <QuickInsert s={s}/>}
    {s.siteTools.director.review && !s.panel && <FilmEvidence s={s}/>}
    {s.panel && <Panels s={s} key={s.panel}/>}
    {(s.busy || !s.ready || s.error) && <div className={'busy'+(!s.ready?' initial':'')} role="status">
      <div>
        {s.error ? <><b>3D workshop unavailable</b><p>{s.error}</p>
          <button className="primary" onClick={()=>location.assign('?gpu=gl'+location.hash)}><RotateCcw size={15}/> Try WebGL 2</button></>
          :<><span className="loading-ball"/>{s.busy || 'Setting up the workshop…'}
          {s.busy && <button className="secondary small" onClick={()=>s.cancelBusy()}>Cancel</button>}</>}
      </div>
    </div>}
    {s.notice && <div className="notice" role="status" onClick={()=>s.toast('')}>{s.notice}</div>}
  </main>
}
