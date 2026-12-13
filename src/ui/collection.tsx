import { Boxes, Link2, Play } from 'lucide-react'
import { scenes } from '../collection'
import type { Props } from './common'
import './collection.css'

// Resolve filenames at build time. The browser requests a preview only
// when that machine is on display.
const images=import.meta.glob<string>('../collection/previews/*.webp',{eager:true,import:'default',query:'?url&no-inline'})
const number=(n:number)=>String(n+1).padStart(2,'0')

export function Collection({s}:Props) {
  const i=s.collectionIndex, scene=scenes[i], hash='#example='+scene.slug
  const src=images['../collection/previews/'+scene.slug+'.webp']
  return <div className="collection-body">
    {scenes.length>1 && <nav aria-label="Choose a machine">{scenes.map((item,k)=>
      <button key={item.slug} aria-pressed={i===k} onClick={()=>{s.collectionIndex=k;s.changed()}}>
        <small>{number(k)}</small>{item.name}
      </button>)}</nav>}
    <section key={scene.slug} aria-live="polite">
      {src && <img alt={scene.name+' on the workshop floor'} src={src}/>}
      <div className="plate"><small>{number(i)}</small><h3>{scene.name}</h3></div>
      <p>{scene.story}</p>
      <p className="experiment"><strong>Try this</strong> {scene.tryThis}</p>
      <div className="end-row">
        <a href={hash} target="_blank" rel="noopener" title="Open a fresh copy in another tab"><Link2 size={16}/>Direct link</a>
        <button className="secondary" onClick={()=>{s.parts.saveTray=false;s.panelTo('kits',scene.slug)}}><Boxes size={16}/>Parts kit</button>
        <button className="primary" onClick={()=>s.requestOpen(scene.build(),hash,scene.slug)}><Play size={16}/>Open machine</button>
      </div>
    </section>
  </div>
}
