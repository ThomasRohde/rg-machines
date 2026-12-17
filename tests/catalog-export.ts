import { footlights,silverLining } from './catalog-spotlight'
import { opening, atTheEdge } from './catalog-titles'
import { duet } from './catalog-scenery'
import { crossingRun,raisedSpan } from './catalog-crossings'
import { nightMail } from './catalog-cableway'
import { transfer } from './catalog-actuators'
import { holding } from './catalog-magnetic'
import { nightlight } from './catalog-circuit'
import { uphill,watercourse } from './catalog-watercourse'
import {examples} from './catalog-machines'
import { simulate } from '../src/physics/simulate'
import { download,openFile,takeFile } from '../src/documents/format'
import { exportScript } from '../src/exportScript'
import {filmPlan,viewAt} from '../src/cinema/filmPlan'
import {renderAudio} from '../src/cinema/sound'
import {pcm16} from '../src/documents/wav'
import {sha256} from '../src/documents/archive'
import {readMovie} from '../src/documents/movie'

async function record({slug,data,film,speed=1}:{slug:string,data?:string,film:boolean,speed?:number}){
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
    :slug==='wicking-test'?watercourse().design:examples.find(s=>s.slug===slug)?.build()
  if(!source)throw Error('Unknown example '+slug)
  const take='samples' in source?source:await simulate(source)
  if(film){
    const plan=filmPlan(take,{camera:'Director',speed,scenery:true,muted:false})
    await exportScript(take,plan,new AbortController().signal,()=>{})
  }else download(await takeFile(take),take.machine.name+'.rgtake')
  return {name:take.machine.name,parts:take.machine.parts.length,keys:take.keys.length,
    hits:take.hits.length,duration:take.duration,dense:!!take.solverSamples}
}
async function remix(data:string){
  const {take,shots,choices}=await readMovie(Uint8Array.from(atob(data),c=>c.charCodeAt(0)))
  const mix=await renderAudio(take,t=>viewAt(shots,t),choices.speed)
  return sha256(pcm16(mix))
}
Object.assign(window,{record,remix,examples:examples.map(({slug,build})=>({slug,machine:build()}))})
