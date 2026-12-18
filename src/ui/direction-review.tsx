import { useEffect, useRef, useState } from 'react'
import { X, Play } from 'lucide-react'
import { compile } from '../direction/compiler'
import { IconButton, type Props } from './common'
import './direction-review.css'

function Frames({s}:Props) {
  const review=s.siteTools.director.review
  if(!review)return null
  return review.video?<video src={review.video} autoPlay loop muted playsInline controls/>:
    <div className="proof-grid">{review.frames.map(({image,label},i)=><figure key={i}>
      <img src={image} alt={'Film preview at '+label}/><figcaption>{label}</figcaption>
    </figure>)}</div>
}

export function FilmEvidence({s}:Props){
  const desk=s.siteTools.director
  return <section className="proof" aria-label="Director evidence">
    <header><h2>{desk.review?.title}</h2><IconButton label="Dismiss film preview" icon={X} onClick={()=>desk.close()}/></header>
    <Frames s={s}/>
  </section>
}

export function DirectionReview({s}:Props) {
  const desk=s.siteTools.director,d=desk.draft!.direction
  const [url,setUrl]=useState('')
  const [rendering,setRendering]=useState('')
  const task=useRef<AbortController|undefined>(undefined)
  useEffect(()=>()=>{task.current?.abort();if(url)URL.revokeObjectURL(url)},[url])
  async function watch(){
    if(task.current){task.current.abort();return}
    const run=task.current=new AbortController()
    try{
      setRendering('Preparing preview…')
      const plan=compile(d,s.take!)
      const file=await s.stage!.movie({...plan,muted:s.muted},run.signal,setRendering,{width:640,height:360,frameRate:24})
      if(!run.signal.aborted)setUrl(URL.createObjectURL(file))
    }catch(e){if(!run.signal.aborted)s.warn(e)}
    finally{task.current=undefined;setRendering('')}
  }
  return <>
    <p><strong>{d.name}</strong> · {d.style} · {d.timing.duration.toFixed(2)} s · {d.setups.length} {d.setups.length===1?'shot':'shots'}</p>
    <p>{desk.draft?.note}</p>
    {url?<video src={url} autoPlay controls playsInline/>:<Frames s={s}/>}
    {!!d.findings.length&&<details><summary>{d.findings.length} camera notes</summary>
      {d.findings.map((f,i)=><p key={i}>{f.t.toFixed(2)} s · {f.message}</p>)}</details>}
    <p className="subtle">Accept to keep a new editable version in Direct. Your earlier directions and recording stay intact.</p>
    <div className="end-row">
      {!url&&<button className="secondary" onClick={()=>void watch()}><Play size={15}/>{rendering?rendering+' · Cancel':'Preview film'}</button>}
      <button className="secondary" onClick={()=>desk.clear()}>Discard</button>
      <button className="primary" disabled={!!rendering} onClick={()=>desk.accept()}>Accept direction</button>
    </div>
  </>
}
