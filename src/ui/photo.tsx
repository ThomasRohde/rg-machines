import { useEffect, useRef, useState } from 'react'
import { imageUrl, photos } from '../catalog/photos'
import type { Choice, Family } from '../catalog/catalog'
import { palette, type Props } from './common'

export function Photo({item,family,lazy=false}:{item:Choice;family:Family;lazy?:boolean}) {
  const marker=useRef<HTMLSpanElement>(null)
  const [visible,reveal]=useState(!lazy)
  useEffect(()=>{
    if(visible || !marker.current) return
    const observer=new IntersectionObserver(entries=>{
      if (entries.some(e=>e.isIntersecting)) reveal(true)
    })
    observer.observe(marker.current)
    return ()=>observer.disconnect()
  },[visible])
  const url=imageUrl(item,family)
  const [loaded,show]=useState<string>()
  useEffect(()=>url && visible ? photos.request(url,show) : undefined,[url,visible])
  if(!visible) return <span ref={marker} className="photo-marker"/>
  const Icon=palette[family.kind]
  return url && (loaded===url || photos.has(url)) ?
    <img alt="" src={url} draggable={false}/> : <Icon size={28} aria-hidden="true"/>
}
export function dragProps({s}:Props,choice:Choice) {
  return {
    draggable:true,
    onDragStart:(e:React.DragEvent)=>{
      e.dataTransfer.effectAllowed='copy'
      e.dataTransfer.setData('application/x-rg-part',choice.family)
      s.stage?.tools.startShelf(choice)
    },
  }
}
