import type {Part} from '../src/model'
import {part,machine,platform} from '../src/collection/tools'
import {reach,terminal} from '../src/props/power-layout'

/** The plunger sends a roller across the end of the shelf. Only the
 * landing on the spring key can start the second circuit. */
export function transfer(force=1.35,mass=.44,h=.073,spring=15,charge=2.52,energy=1.58,duration=3.2){
  const first=part('battery','start',[-.414,h,0],{tune:{energy:charge}})
  const pusher=part('solenoid','arm',[-.238,h,0],{mass,tune:{force,spring}})
  const runway=platform('step',[-.3,0,0],.38,h,.094)
  const log=part('roller','log',[-.131,h,-.012],{length:.054,mass:.112})
  const pad=part('pad','plate',[-.03,0,0],{length:.152,tune:{press:56}})
  const stop=platform('stop',[.063,0,-.013],.028,.084,.067,'maple')
  const sound=part('buzzer','voice',[.15,0,0],{tune:{pitch:467}})
  const motor=part('motor','wheel',[.314,0,0],{height:.138,length:.152,tune:{brake:21,ratio:84}})
  const pack=part('battery','pack',[.493,0,.054],{tune:{energy}})
  const parts=[first,pusher,runway,log,pad,stop,sound,motor,pack]
  const lead=(id:string,a:Part,i:number,b:Part,j:number,reserve:number)=>{
    const wire=part('lead',id,[0,0,.03],{ends:[terminal(a,i),terminal(b,j)],
      material:i===1?'rubber':'red'})
    wire.length=Math.ceil((reach(wire,parts)!+reserve)*1000)*.001
    parts.push(wire)
  }
  lead('draw',first,0,pusher,0,.028)
  lead('close',first,1,pusher,1,.028)
  lead('feed',pack,1,pad,0,.012)
  lead('ring',pad,1,sound,1,.013)
  lead('drive',sound,0,motor,0,.023)
  lead('back',sound,1,motor,1,.02)
  lead('return',motor,0,pack,0,.018)
  return {design:machine('The Night Porter',parts,duration),first,pusher,runway,log,pad,stop,sound,motor,pack}
}
