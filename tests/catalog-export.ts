import { footlights,silverLining } from './catalog-spotlight'
import { opening, atTheEdge } from './catalog-titles'
import { duet } from './catalog-scenery'
import { crossingRun,raisedSpan } from './catalog-crossings'
import { nightMail } from './catalog-cableway'
import { transfer } from './catalog-actuators'
import { holding } from './catalog-magnetic'
import { nightlight } from './catalog-circuit'
import { uphill,watercourse } from './catalog-watercourse'
import { scenes } from '../src/collection'
import { breakfast,room } from '../src/physics/examples'
import { simulate } from '../src/physics/simulate'
import { download,openFile,takeFile } from '../src/documents/format'
import { exportScript } from '../src/exportScript'
import { filmPlan } from '../src/cinema/filmPlan'

async function record({slug,data,film}:{slug:string,data?:string,film:boolean}){
  const source=data
    ?await openFile(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))]))
    :slug==='spotlight-test'?footlights()
    :slug==='mirror-test'?silverLining()
    :slug==='titles-test'?opening()
    :slug==='gallery-test'?atTheEdge()
    :slug==='scenery-test'?duet()
    :slug==='tackle-test'?raisedSpan('tackle').design
    :slug==='drum-test'?raisedSpan('drum').design
    :slug==='crossings-test'?crossingRun()
    :slug==='cableway-test'?nightMail()
    :slug==='drive-test'?transfer().design
    :slug==='relay-test'?holding().design
    :slug==='light-test'?nightlight().design
    :slug==='uphill-test'?uphill().design
    :slug==='wicking-test'?watercourse().design:slug==='table'?breakfast():slug==='room'?room():scenes.find(s=>s.slug===slug)?.build()
  if(!source)throw Error('Unknown example '+slug)
  const take='samples' in source?source:await simulate(source)
  if(film){
    const plan=filmPlan(take,{camera:'Director',speed:1,scenery:true,muted:false})
    await exportScript(take,plan,new AbortController().signal,()=>{})
  }else download(await takeFile(take),take.machine.name+'.rgtake')
  return {name:take.machine.name,parts:take.machine.parts.length,keys:take.keys.length,
    hits:take.hits.length,duration:take.duration,dense:!!take.solverSamples}
}
Object.assign(window,{record})
