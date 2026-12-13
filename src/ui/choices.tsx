import type { Ref } from 'react'
import { Volume2 } from 'lucide-react'
import type { Choice } from '../catalog/catalog'
import { mechanisms } from '../catalog/mechanisms'
import { IconButton, type Props } from './common'

export function Audition({s,item}:Props & {item:Choice}) {
  const family=s.catalog.get(item.family)!
  return mechanisms[family.kind].voice || family.actions.includes('Make sound') ||
    ['blower','confetti','bellows','pinwheel','trampoline','spring','measure','toaster','whisk','spinner'].includes(family.kind) ?
    <IconButton label={'Hear '+family.name} icon={Volume2} size={19} onClick={()=>s.audition(item)}/> : null
}

type Picker=Props & {item:Choice;onChange:(c:Choice)=>void}

export function Presets({s,item,onChange,ref}:Picker & {ref?:Ref<HTMLDivElement>}) {
  const f=s.catalog.get(item.family)!
  const custom=item.finish!==s.catalog.choose(f.id,item.variant).finish
  return <div role="group" aria-label="Choose preset" className="presets" ref={ref}>
    {f.variants.map(v=><button key={v.id} aria-pressed={item.variant===v.id}
      onClick={()=>onChange(s.catalog.choose(f.id,v.id,custom ? item.finish : undefined))}>{v.label}</button>)}
  </div>
}

export function FinishPicker({s,item,onChange}:Picker) {
  const f=s.catalog.get(item.family)!
  return <div className="finish-options" role="group" aria-label="Choose finish">
    <span>Finish</span>
    {f.finishes.map(finish=><button key={finish} title={finish}
      aria-label={'Finish '+finish} aria-pressed={finish===item.finish} onClick={()=>onChange({...item,finish})}>
      <i className={'material-'+finish}/>
    </button>)}
    <strong>{item.finish}</strong>
  </div>
}
