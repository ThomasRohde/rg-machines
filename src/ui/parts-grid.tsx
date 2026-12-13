import { useLayoutEffect, useRef, useState } from 'react'
import { Star } from 'lucide-react'
import { choiceId, equal, type Match } from '../catalog/catalog'
import { Photo, dragProps } from './photo'
import type { Props } from './common'

interface GridProps extends Props {
  results:Match[]
  choose:(entry:Match)=>void
  favorite:(entry:Match)=>void
  empty:React.ReactNode
}

/** One row of overscan in each direction. The scroll anchor belongs to the
 * collection and survives unmounting for the compact shelf or Watch mode. */
export function PartsGrid({s,results,choose,favorite,empty}:GridProps) {
  const box=useRef<HTMLDivElement>(null)
  const p=s.parts
  const [size,resize]=useState({width:0,height:0})
  const [,scrolled]=useState(0)
  const focus=useRef<number|undefined>(undefined)
  useLayoutEffect(()=>{
    const grid=box.current!
    const measure=()=>{
      // A hidden drawer keeps its last measured layout and scroll anchor.
      if (grid.clientWidth && grid.clientHeight) resize({width:grid.clientWidth,height:grid.clientHeight})
    }
    const observer=new ResizeObserver(measure)
    observer.observe(grid)
    measure()
    return ()=>observer.disconnect()
  },[])
  const dense=p.data.dense, narrow=size.width<520
  const capacity=Math.max(2,Math.min(dense?9:6,Math.floor(size.width/(narrow ? dense?79:104 : dense?125:164))))
  // Balance a short final row without stretching a filtered set of one or two.
  const columns=!dense && results.length>capacity && results.length<=capacity*2 ?
    Math.ceil(results.length/2) : capacity
  const natural=Math.round(Math.min(dense?122:188,Math.max(narrow?104:114,size.width/columns*(narrow && !dense && size.height>=338 ? .94 : .69))))
  const height=Math.min(natural,Math.max(narrow?101:114,Math.floor(size.height/2)))
  const rows=Math.ceil(results.length/columns)
  // Anchor the logical item even when changing column count during a key
  // press. A negative offset places a navigated result below the top edge.
  const at=p.anchor
  const y=at ? Math.floor(Math.min(at.index,results.length-1)/columns)*height : 0
  const offset=at ? Math.min(height-1,Math.max(Math.min(0,height-size.height),at.offset)) : 0
  const top=Math.max(0,Math.min(rows*height-size.height,y+offset))
  const first=Math.max(0,Math.floor(top/height)-1)
  const end=Math.min(rows,Math.ceil((top+size.height)/height)+1)
  useLayoutEffect(()=>{
    const grid=box.current
    if (!size.width || !grid) return
    if (Math.abs(grid.scrollTop-top)>.5) grid.scrollTop=top
    if (focus.current!==undefined) {
      grid.querySelector<HTMLButtonElement>('[data-item="'+focus.current+'"]')?.focus({preventScroll:true})
      focus.current=undefined
    }
  })
  const move=(e:React.KeyboardEvent,index:number)=>{
    const step:Record<string,number>={ArrowUp:-columns,ArrowDown:columns,ArrowLeft:-1,ArrowRight:1,Home:-index,End:results.length-index-1}
    if (!(e.key in step)) return
    e.preventDefault()
    e.stopPropagation()
    const to=Math.max(0,Math.min(results.length-1,index+step[e.key]))
    const y=Math.floor(to/columns)*height
    p.anchor={index:to,offset:Math.min(0,top-y)}
    focus.current=to
    scrolled(n=>n+1)
  }
  return <div ref={box} className="parts-grid" role="list" aria-label="Matching parts"
    data-count={results.length}
    onScroll={e=>{
      const grid=e.currentTarget
      if (!size.width || size.width!==grid.clientWidth || size.height!==grid.clientHeight) return
      const next=Math.max(0,grid.scrollTop)
      if (Math.abs(next-top)<=.5) return
      p.anchor={index:Math.floor(next/height)*columns,offset:next%height}
      scrolled(n=>n+1)
    }}>
    {!results.length && empty}
    {size.width>0 && <div style={{height:rows*height,position:'relative'}}>
      <div className="part-window" style={{top:first*height,gridTemplateColumns:'repeat('+columns+',minmax(0,1fr))',gridAutoRows:height}}>
        {results.slice(first*columns,end*columns).map((match,i)=>{
          const {family:f,choice}=match
          const index=first*columns+i
          const selected=p.selected?.family===f.id && (p.section!=='Tray' || equal(p.selected,choice))
          const current=selected ? p.selected! : choice
          const starred=p.data.favorites.some(c=>equal(current,c))
          const saved=p.section==='Tray'
          const label=f.name+(saved ? ' · '+f.variants.find(v=>v.id===choice.variant)?.label+' · '+choice.finish : '')
          return <div className={'part-cell'+(selected?' picked':'')} key={choiceId(choice)}
            role="listitem" aria-posinset={index+1} aria-setsize={results.length}>
            <button type="button" className={'stock-item thumb-'+f.kind} data-item={index} aria-label={'Choose '+label}
              aria-pressed={selected} title={label+' · '+f.summary} onClick={()=>{
                p.anchor={index,offset:top-Math.floor(index/columns)*height}
                choose({family:f,choice:current})
              }}
              onKeyDown={e=>move(e,index)} {...dragProps({s},current)}>
              <Photo item={current} family={f}/><span>{f.name}</span>
              {saved && <small>{f.variants.find(v=>v.id===choice.variant)?.label} · {choice.finish}</small>}
            </button>
            <button className="star-part" aria-label={(starred?'Unfavorite ':'Favorite ')+label}
              title={starred?'Remove from Favorites':'Save this choice to Favorites'}
              onClick={()=>favorite({family:f,choice:current})}>
              <Star size={16} fill={starred?'currentColor':'none'}/>
            </button>
          </div>
        })}
      </div>
    </div>}
  </div>
}
